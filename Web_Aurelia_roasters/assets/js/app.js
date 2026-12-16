let allProducts = [];
let filteredProducts = [];
let userFavorites = [];
let stockAlertSubscriptions = [];
let currentCategory = 'All';
let currentUser = null;
let csrfToken = '';
let cart = JSON.parse(localStorage.getItem('aurelia_cart') || '[]');
let activePromo = null;
let myOrdersCache = [];
let customerNotifications = [];
let notificationUnreadCount = 0;
let modalReturnFocus = null;

function esc(str) {
  const d = document.createElement('div');
  d.textContent = str ?? '';
  return d.innerHTML;
}

function money(val) {
  return '₱' + Number(val || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function showToast(msg) {
  const wrap = document.getElementById('toastContainer');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function showAlert(id, msg, type = 'error') {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = 'alert-box ' + type;
  el.textContent = msg;
}

function clearAlert(id) {
  const el = document.getElementById(id);
  if (el) {
    el.className = 'alert-box';
    el.textContent = '';
  }
}

function getPasswordRequirementIssues(password) {
  const issues = [];
  const length = Array.from(password).length;

  if (length < 8 || length > 64) issues.push('8–64 characters');
  if (/\s/.test(password)) issues.push('no spaces');
  if (!/[^A-Za-z0-9]/.test(password)) issues.push('at least one special character');
  if (new TextEncoder().encode(password).length > 72) issues.push('no more than 72 UTF-8 bytes');

  return issues;
}

function updatePasswordFeedback(inputId, feedbackId) {
  const input = document.getElementById(inputId);
  const feedback = document.getElementById(feedbackId);
  if (!input || !feedback) return;

  if (inputId === 'authPassword' && document.getElementById('authAction').value !== 'signup') {
    feedback.textContent = '';
    feedback.className = 'password-feedback';
    input.setCustomValidity('');
    return;
  }

  const issues = getPasswordRequirementIssues(input.value);
  if (!input.value) {
    feedback.textContent = 'Use 8–64 characters, including one special character, no spaces, and no more than 72 UTF-8 bytes.';
    feedback.className = 'password-feedback';
    input.setCustomValidity('');
    return;
  }

  const isStrong = issues.length === 0;
  const message = isStrong
    ? 'Strong password.'
    : `Weak password. Needs ${issues.join(', ')}.`;
  feedback.textContent = message;
  feedback.className = `password-feedback ${isStrong ? 'strong' : 'weak'}`;
  input.setCustomValidity(isStrong ? '' : message);
}

function togglePasswordVis(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const isHidden = input.type === 'password';
  input.type = isHidden ? 'text' : 'password';
  btn.innerHTML = isHidden
    ? '<i class="fa-regular fa-eye-slash"></i>'
    : '<i class="fa-regular fa-eye"></i>';
}

/* Session & Auth */
async function checkSession() {
  const res = await fetch('api/auth.php?action=session', { cache: 'no-store' });
  const data = await res.json();
  csrfToken = data.csrf_token || '';
  currentUser = data.logged_in ? data.user : null;
  renderNavAuth();
  if (currentUser) {
    const ph = document.getElementById('checkoutPhone');
    const ad = document.getElementById('checkoutAddress');
    if (ph && !ph.value) ph.value = currentUser.phone || '';
    if (ad && !ad.value) ad.value = currentUser.saved_address || '';
  }
}

function renderNavAuth() {
  const area = document.getElementById('navAuthArea');
  if (!area) return;
  if (currentUser) {
    const adminBtn = currentUser.role === 'admin'
      ? `<a href="admin.html" class="btn btn-gold btn-sm"><i class="fa-solid fa-gauge"></i> Admin</a>`
      : '';
    const rewardsBadge = currentUser.role === 'customer'
      ? `<span class="loyalty-nav-badge" title="Available loyalty points"><i class="fa-solid fa-award"></i> ${Number(currentUser.loyalty_points || 0)} pts</span>`
      : '';
    const notificationButton = currentUser.role === 'customer'
      ? `<button class="notification-toggle" onclick="toggleNotifications()" aria-label="Notifications">
          <i class="fa-regular fa-bell"></i>
          <span class="notification-badge" id="notificationBadge">${notificationUnreadCount}</span>
        </button>`
      : '';
    area.innerHTML = `
      ${adminBtn}
      ${rewardsBadge}
      <button class="btn btn-outline btn-sm" onclick="openOrdersModal()"><i class="fa-solid fa-box"></i> My Orders</button>
      ${notificationButton}
      <button class="btn btn-outline btn-sm" onclick="openProfileModal()"><i class="fa-regular fa-user"></i> ${esc(currentUser.full_name.split(' ')[0])}</button>
      <button class="btn btn-outline btn-sm" onclick="logoutUser()">Logout</button>
      <button class="cart-btn" onclick="openCart()" aria-label="Shopping Cart">
        <i class="fa-solid fa-bag-shopping"></i>
        <span class="cart-badge" id="cartBadge">0</span>
      </button>
    `;
    if (currentUser.role === 'customer') loadNotifications();
  } else {
    area.innerHTML = `
      <button class="btn btn-outline btn-sm" onclick="openAuthModal('login')">Sign In / Join</button>
      <button class="cart-btn" onclick="openCart()" aria-label="Shopping Cart">
        <i class="fa-solid fa-bag-shopping"></i>
        <span class="cart-badge" id="cartBadge">0</span>
      </button>
    `;
    customerNotifications = [];
    notificationUnreadCount = 0;
    closeNotificationsPanel();
  }
  updateCartBadge();
}

function toggleMobileNav() {
  const nav = document.getElementById('primaryNavigation');
  const button = document.getElementById('navMenuToggle');
  if (!nav || !button) return;
  const isOpen = nav.classList.toggle('open');
  button.setAttribute('aria-expanded', String(isOpen));
  button.setAttribute('aria-label', isOpen ? 'Close navigation menu' : 'Open navigation menu');
  button.innerHTML = isOpen
    ? '<i class="fa-solid fa-xmark"></i>'
    : '<i class="fa-solid fa-bars"></i>';
}

function closeMobileNav() {
  const nav = document.getElementById('primaryNavigation');
  const button = document.getElementById('navMenuToggle');
  if (!nav || !button) return;
  nav.classList.remove('open');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-label', 'Open navigation menu');
  button.innerHTML = '<i class="fa-solid fa-bars"></i>';
}

function showModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modalReturnFocus = document.activeElement;
  document.getElementById('modalBackdrop')?.classList.add('open');
  modal.classList.add('open');
  requestAnimationFrame(() => {
    const firstFocusable = modal.querySelector('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]');
    (firstFocusable || modal).focus();
  });
}

document.addEventListener('keydown', event => {
  const dialog = document.querySelector('.modal.open, .cart-drawer.open');
  if (!dialog) return;
  if (event.key === 'Escape') {
    closeAllModals();
    return;
  }
  if (event.key !== 'Tab') return;

  const focusable = Array.from(dialog.querySelectorAll(
    'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
  )).filter(element => element.getClientRects().length > 0);
  if (!focusable.length) {
    event.preventDefault();
    dialog.focus();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

async function loadNotifications() {
  if (!currentUser || currentUser.role !== 'customer') return;
  try {
    const res = await fetch('api/notifications.php', { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Unable to load notifications.');
    }
    customerNotifications = data.notifications || [];
    notificationUnreadCount = Number(data.unread_count || 0);
    const badge = document.getElementById('notificationBadge');
    if (badge) {
      badge.textContent = notificationUnreadCount;
      badge.classList.toggle('visible', notificationUnreadCount > 0);
    }
    renderNotificationsPanel();
  } catch (error) {
    console.error('Notification loading error:', error);
    const panel = document.getElementById('notificationsPanel');
    if (panel?.classList.contains('open')) {
      panel.innerHTML = '<p class="notification-empty">Notifications are temporarily unavailable.</p>';
    }
  }
}

function renderNotificationsPanel() {
  const panel = document.getElementById('notificationsPanel');
  if (!panel || !panel.classList.contains('open')) return;
  panel.innerHTML = `
    <div class="notifications-head">
      <strong>Notifications</strong>
      <button type="button" class="close-btn" onclick="closeNotificationsPanel()" aria-label="Close notifications">
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>
    ${customerNotifications.length
      ? customerNotifications.map(notification => `
        <div class="notification-item ${Number(notification.is_read) ? '' : 'unread'}">
          <p>${esc(notification.message)}</p>
          <small>${esc(notification.created_at)}</small>
          ${Number(notification.is_read) ? '' : `<button type="button" class="notification-read-btn" onclick="markNotificationRead(${Number(notification.id)})">Mark as read</button>`}
        </div>
      `).join('')
      : '<p class="notification-empty">You’re all caught up. Restock alerts will appear here.</p>'}
  `;
}

function toggleNotifications() {
  const panel = document.getElementById('notificationsPanel');
  if (!panel) return;
  panel.classList.toggle('open');
  if (panel.classList.contains('open')) loadNotifications();
}

function closeNotificationsPanel() {
  document.getElementById('notificationsPanel')?.classList.remove('open');
}

async function markNotificationRead(notificationId) {
  const res = await fetch('api/notifications.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ action: 'mark_read', notification_id: notificationId }),
  });
  const data = await res.json();
  if (!data.success) {
    showToast(data.message);
    return;
  }
  await loadNotifications();
}

function openAuthModal(tab = 'login') {
  closeAllModals();
  switchAuthTab(tab);
  showModal('authModal');
}

function switchAuthTab(tab) {
  clearAlert('authAlert');
  document.getElementById('authAction').value = tab;
  const passwordInput = document.getElementById('authPassword');
  const passwordFeedback = document.getElementById('authPasswordFeedback');
  if (tab === 'signup') {
    passwordInput.minLength = 8;
    passwordInput.pattern = '(?=.*[^A-Za-z0-9\\s])\\S{8,64}';
    passwordInput.title = 'Password must be 8–64 characters long, include at least one special character, contain no spaces, and stay within 72 UTF-8 bytes.';
    passwordInput.autocomplete = 'new-password';
    updatePasswordFeedback('authPassword', 'authPasswordFeedback');
  } else {
    passwordInput.removeAttribute('minlength');
    passwordInput.removeAttribute('pattern');
    passwordInput.removeAttribute('title');
    passwordInput.setCustomValidity('');
    passwordInput.autocomplete = 'current-password';
    passwordFeedback.textContent = '';
    passwordFeedback.className = 'password-feedback';
  }
  document.getElementById('tabLogin').classList.toggle('active', tab === 'login');
  document.getElementById('tabSignup').classList.toggle('active', tab === 'signup');
  document.getElementById('nameField').style.display = tab === 'signup' ? 'block' : 'none';
  document.getElementById('phoneField').style.display = tab === 'signup' ? 'block' : 'none';
  document.getElementById('authSubmitBtn').textContent = tab === 'signup' ? 'Create Account' : 'Sign In';
}

async function submitAuth(e) {
  e.preventDefault();
  clearAlert('authAlert');
  if (!csrfToken) {
    await checkSession();
    if (!csrfToken) {
      showAlert('authAlert', 'Security token is not ready. Please try again.', 'error');
      return;
    }
  }
  const action = document.getElementById('authAction').value;
  if (action === 'signup') {
    const issues = getPasswordRequirementIssues(document.getElementById('authPassword').value);
    if (issues.length) {
      showAlert('authAlert', `Weak password. Needs ${issues.join(', ')}.`, 'error');
      updatePasswordFeedback('authPassword', 'authPasswordFeedback');
      document.getElementById('authPassword').focus();
      return;
    }
  }
  const payload = {
    action,
    csrf_token: csrfToken,
    full_name: document.getElementById('authName').value.trim(),
    phone: document.getElementById('authPhone').value.trim(),
    email: document.getElementById('authEmail').value.trim(),
    password: document.getElementById('authPassword').value,
  };

  const res = await fetch('api/auth.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.success) {
    showAlert('authAlert', data.message, 'error');
    return;
  }
  if (data.redirect) {
    window.location.href = data.redirect;
    return;
  }
  csrfToken = data.csrf_token || csrfToken;
  currentUser = data.user;
  const loyaltyInput = document.getElementById('checkoutLoyaltyPoints');
  if (loyaltyInput) loyaltyInput.value = '0';
  renderNavAuth();
  await loadCatalog();
  closeAllModals();
  showToast(data.message);
}

async function logoutUser() {
  const res = await fetch('api/auth.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ action: 'logout' }),
  });
  const data = await res.json();
  csrfToken = data.csrf_token || '';
  currentUser = null;
  const loyaltyInput = document.getElementById('checkoutLoyaltyPoints');
  if (loyaltyInput) loyaltyInput.value = '0';
  userFavorites = [];
  renderNavAuth();
  applyCatalogFilters();
  showToast('Signed out.');
}

function openProfileModal() {
  if (!currentUser) return openAuthModal('login');
  closeAllModals();
  clearAlert('profileAlert');
  document.getElementById('profName').value = currentUser.full_name || '';
  document.getElementById('profPhone').value = currentUser.phone || '';
  document.getElementById('profAddress').value = currentUser.saved_address || '';
  updatePasswordFeedback('newPassword', 'newPasswordFeedback');
  showModal('profileModal');
}

async function saveProfile(e) {
  e.preventDefault();
  const res = await fetch('api/auth.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({
      action: 'update_profile',
      full_name: document.getElementById('profName').value.trim(),
      phone: document.getElementById('profPhone').value.trim(),
      saved_address: document.getElementById('profAddress').value.trim(),
    }),
  });
  const data = await res.json();
  if (!data.success) return showAlert('profileAlert', data.message, 'error');
  currentUser = data.user;
  renderNavAuth();
  showAlert('profileAlert', data.message, 'success');
}

async function changePassword(e) {
  e.preventDefault();
  const newPassword = document.getElementById('newPassword').value;
  const issues = getPasswordRequirementIssues(newPassword);
  if (issues.length) {
    showAlert('profileAlert', `Weak password. Needs ${issues.join(', ')}.`, 'error');
    updatePasswordFeedback('newPassword', 'newPasswordFeedback');
    document.getElementById('newPassword').focus();
    return;
  }

  const res = await fetch('api/auth.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({
      action: 'change_password',
      current_password: document.getElementById('curPassword').value,
      new_password: newPassword,
    }),
  });
  const data = await res.json();
  if (!data.success) return showAlert('profileAlert', data.message, 'error');
  document.getElementById('curPassword').value = '';
  document.getElementById('newPassword').value = '';
  updatePasswordFeedback('newPassword', 'newPasswordFeedback');
  showAlert('profileAlert', data.message, 'success');
}

/* Catalog & Quick View */
async function loadCatalog() {
  const res = await fetch('api/products.php');
  const data = await res.json();
  allProducts = data.products || [];
  userFavorites = data.favorites || [];
  stockAlertSubscriptions = data.alert_subscriptions || [];
  applyCatalogFilters();
  renderQuizStep(0);
}

function filterCategory(cat, btn) {
  currentCategory = cat;
  document.querySelectorAll('#categoryTabs .pill').forEach(p => p.classList.remove('active'));
  if (btn) btn.classList.add('active');
  applyCatalogFilters();
}

function applyCatalogFilters() {
  const q = (document.getElementById('catalogSearch')?.value || '').toLowerCase().trim();
  const sort = document.getElementById('catalogSort')?.value || 'featured';

  filteredProducts = allProducts.filter(p => {
    if (currentCategory === 'Favorites' && !userFavorites.includes(Number(p.id))) return false;
    if (currentCategory !== 'All' && currentCategory !== 'Favorites' && p.category !== currentCategory) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.origin_region.toLowerCase().includes(q) ||
      p.notes.toLowerCase().includes(q) ||
      (p.blend_code || '').toLowerCase().includes(q)
    );
  });

  if (sort === 'price_asc') filteredProducts.sort((a, b) => Number(a.price) - Number(b.price));
  if (sort === 'price_desc') filteredProducts.sort((a, b) => Number(b.price) - Number(a.price));
  if (sort === 'rating_desc') filteredProducts.sort((a, b) => Number(b.rating) - Number(a.rating));

  renderProductGrid();
}

function renderProductGrid() {
  const grid = document.getElementById('productGrid');
  if (!grid) return;
  if (!filteredProducts.length) {
    grid.innerHTML = `<div class="loading-state">No coffee blends match your current filter.</div>`;
    return;
  }

  grid.innerHTML = filteredProducts.map(p => {
    const pid = Number(p.id);
    const isFav = userFavorites.includes(pid);
    const outOfStock = Number(p.stock) <= 0;
    const hasStockAlert = stockAlertSubscriptions.includes(pid);
    const tastingTags = p.notes.split(/,| and /i).map(note => note.trim()).filter(Boolean).slice(0, 3);
    return `
      <article class="product-card">
        <div class="product-media">
          <img src="${esc(p.image_url)}" alt="${esc(p.name)}">
          <span class="product-cat-tag">${esc(p.category)}</span>
          <button type="button" class="fav-heart-btn ${isFav ? 'active' : ''}" onclick="event.stopPropagation(); toggleFavorite(${pid})" aria-label="Save to Wishlist">
            <i class="fa-${isFav ? 'solid' : 'regular'} fa-heart"></i>
          </button>
        </div>
        <div class="product-body">
          <div class="product-meta-top">
            <span>${esc(p.roast_level)} · ${esc(p.origin_region)}</span>
            <span>★ ${Number(p.rating).toFixed(1)} (${p.review_count || 0})</span>
          </div>
          <h3 class="serif product-title"><button type="button" class="product-title-trigger" onclick="openQuickView(${pid})">${esc(p.name)}</button></h3>
          <p class="product-notes">${esc(p.notes)}</p>
          <div class="product-tasting-tags">${tastingTags.map(note => `<span>${esc(note.replace(/\.$/, ''))}</span>`).join('')}</div>

          <div class="product-options-row">
            <select id="weight-${pid}" onchange="updateCardPrice(${pid})" aria-label="Bag weight">
              <option value="250g">250g Bag</option>
              <option value="1kg">1kg Roaster Bag (Save 15%)</option>
            </select>
            <select id="grind-${pid}" aria-label="Grind setting">
              <option value="Whole Bean">Whole Bean</option>
              <option value="Espresso">Espresso</option>
              <option value="Pour-Over / V60">Pour-Over / V60</option>
              <option value="French Press">French Press</option>
            </select>
          </div>

          <div class="product-footer">
            <div class="product-price">
              <strong id="priceLabel-${pid}">${money(p.price)}</strong>
              <small>${outOfStock ? 'Sold Out' : p.stock + ' bags in stock'}</small>
            </div>
            <div style="display:flex; gap:0.4rem;">
              <button type="button" class="btn btn-outline btn-sm" onclick="openQuickView(${pid})">Details</button>
              ${outOfStock
                ? `<button type="button" class="btn btn-outline btn-sm" ${hasStockAlert ? 'disabled' : ''} onclick="subscribeStockAlert(${pid})">
                    <i class="fa-regular fa-bell"></i> ${hasStockAlert ? 'Alert Set' : 'Notify Me'}
                  </button>`
                : `<button type="button" class="btn btn-gold btn-sm" onclick="addToCart(${pid})">
                    <i class="fa-solid fa-plus"></i> Add
                  </button>`}
            </div>
          </div>
        </div>
      </article>
    `;
  }).join('');
}

async function subscribeStockAlert(productId) {
  if (!currentUser) return openAuthModal('login');
  const res = await fetch('api/notifications.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ action: 'subscribe_stock_alert', product_id: productId }),
  });
  const data = await res.json();
  showToast(data.message);
  if (data.success) await loadCatalog();
}

function updateCardPrice(pid) {
  const p = allProducts.find(x => Number(x.id) === pid);
  if (!p) return;
  const weight = document.getElementById(`weight-${pid}`).value;
  const price = weight === '1kg' ? Number(p.price) * 3.4 : Number(p.price);
  document.getElementById(`priceLabel-${pid}`).textContent = money(price);
}

async function toggleFavorite(pid) {
  if (!currentUser) return openAuthModal('login');
  const res = await fetch('api/orders.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ action: 'toggle_favorite', product_id: pid }),
  });
  const data = await res.json();
  if (!data.success) return;
  if (data.favorited) {
    if (!userFavorites.includes(pid)) userFavorites.push(pid);
    showToast('Saved to your Wishlist');
  } else {
    userFavorites = userFavorites.filter(id => id !== pid);
    showToast('Removed from Wishlist');
  }
  applyCatalogFilters();
}

async function openQuickView(pid) {
  const p = allProducts.find(x => Number(x.id) === pid);
  if (!p) return;
  closeAllModals();
  document.getElementById('qvTitle').textContent = `${p.name} (${p.blend_code || 'LOT'})`;
  const body = document.getElementById('quickViewBody');
  body.innerHTML = `
    <div class="qv-grid">
      <div>
        <img src="${esc(p.image_url)}" alt="${esc(p.name)}">
        <div class="tasting-bars">
          <div class="tbar-row"><span>Acidity</span><div class="tbar-track"><div class="tbar-fill" style="width:${p.acidity * 20}%"></div></div><span>${p.acidity}/5</span></div>
          <div class="tbar-row"><span>Body</span><div class="tbar-track"><div class="tbar-fill" style="width:${p.body * 20}%"></div></div><span>${p.body}/5</span></div>
          <div class="tbar-row"><span>Sweetness</span><div class="tbar-track"><div class="tbar-fill" style="width:${p.sweetness * 20}%"></div></div><span>${p.sweetness}/5</span></div>
        </div>
      </div>
      <div>
        <span class="badge-gold">${esc(p.category)} · ${esc(p.roast_level)}</span>
        <p style="color:var(--muted); margin:0.5rem 0;">${esc(p.notes)}</p>
        <p class="product-allergen-info"><strong>Allergen &amp; cross-contact information:</strong> ${esc(p.allergen_info || 'Not specified; contact the roastery to confirm.')}</p>
        <div class="qv-specs">
          <div class="qv-spec-item"><small style="color:var(--muted);display:block;">Origin</small><strong>${esc(p.origin_region)}</strong></div>
          <div class="qv-spec-item"><small style="color:var(--muted);display:block;">Elevation</small><strong>${esc(p.altitude)}</strong></div>
          <div class="qv-spec-item"><small style="color:var(--muted);display:block;">Process</small><strong>${esc(p.process_method)}</strong></div>
          <div class="qv-spec-item"><small style="color:var(--muted);display:block;">Roast Date</small><strong>${esc(p.roast_date || 'Fresh Batch')}</strong></div>
        </div>

        <div class="brew-calc-box">
          <strong><i class="fa-solid fa-scale-balanced"></i> Barista Brew Ratio Calculator</strong>
          <div class="brew-calc-row">
            <input type="number" id="brewGrams" value="18" min="5" max="100" style="width:90px;" oninput="recalcBrew()">
            <span>g coffee</span>
            <select id="brewRatio" style="width:auto;" onchange="recalcBrew()">
              <option value="2">1:2 Espresso (36g yield)</option>
              <option value="15">1:15 AeroPress</option>
              <option value="16" selected>1:16 V60 Pour-Over</option>
              <option value="12">1:12 French Press</option>
            </select>
          </div>
          <p id="brewResultText" style="color:var(--gold); font-size:0.85rem; margin-top:0.55rem;">Use 288ml water at 93°C · Target brew time 2:45.</p>
        </div>
      </div>
    </div>
    <div style="margin-top:1.2rem;">
      <h4 class="serif" style="margin-bottom:0.6rem;">Verified Buyer Reviews</h4>
      <div id="qvReviewsList" style="color:var(--muted); font-size:0.86rem;">Loading reviews...</div>
    </div>
  `;

  showModal('quickViewModal');

  const revRes = await fetch(`api/products.php?action=reviews&product_id=${pid}`);
  const revData = await revRes.json();
  const list = document.getElementById('qvReviewsList');
  if (!revData.reviews || !revData.reviews.length) {
    list.innerHTML = '<p>No verified reviews yet. Complete an order to share your tasting notes!</p>';
  } else {
    list.innerHTML = revData.reviews.map(r => `
      <div style="background:var(--surface-2); padding:0.75rem; border-radius:8px; margin-bottom:0.5rem;">
        <div style="display:flex; justify-content:space-between;">
          <strong style="color:var(--text);">${esc(r.full_name)}</strong>
          <span style="color:var(--gold);">${'★'.repeat(r.rating)}</span>
        </div>
        <p style="margin-top:0.25rem;">${esc(r.comment)}</p>
      </div>
    `).join('');
  }
}

function recalcBrew() {
  const g = Math.max(1, Number(document.getElementById('brewGrams')?.value || 18));
  const ratio = Number(document.getElementById('brewRatio')?.value || 16);
  const water = Math.round(g * ratio);
  const res = document.getElementById('brewResultText');
  if (res) res.textContent = `Use ${water}ml water (${g}g × 1:${ratio}) at 93°C for balanced extraction.`;
}

/* 3-Step Roast Matchmaker Quiz */
const quizSteps = [
  {
    q: 'Step 1 of 3: How do you usually brew at home?',
    opts: [
      { label: 'Pour-Over / V60 / Drip', desc: 'Clean, aromatic, and nuanced', val: 'Single Origin' },
      { label: 'Espresso Machine / Moka Pot', desc: 'Rich, syrupy crema & body', val: 'Espresso' },
      { label: 'Cold Brew / Iced Latte', desc: 'Smooth, sweet, low acidity', val: 'Cold Brew' },
    ],
  },
  {
    q: 'Step 2 of 3: Which flavor notes appeal to you most?',
    opts: [
      { label: 'Floral & Stone Fruit', desc: 'Jasmine, bergamot, peach, citrus', val: 'Light' },
      { label: 'Caramel & Red Apple', desc: 'Balanced sweetness and milk chocolate', val: 'Medium' },
      { label: 'Dark Cacao & Toasted Nuts', desc: 'Bold, smoky, bittersweet finish', val: 'Dark' },
    ],
  },
  {
    q: 'Step 3 of 3: Do you add milk or drink it black?',
    opts: [
      { label: 'Black / Straight', desc: 'Highlight origin clarity', val: 'black' },
      { label: 'Oat / Dairy Milk', desc: 'Needs bold structure to cut through milk', val: 'milk' },
    ],
  },
];
let quizAnswers = [];

function renderQuizStep(stepIdx) {
  const box = document.getElementById('quizBody');
  if (!box) return;
  if (stepIdx >= quizSteps.length) {
    const preferredCat = quizAnswers[0] || 'Single Origin';
    const match = allProducts.find(p => p.category === preferredCat) || allProducts[0];
    if (!match) return;
    box.innerHTML = `
      <div style="text-align:center;">
        <span class="badge-gold">YOUR ROAST MATCH</span>
        <h3 class="serif" style="font-size:1.5rem; margin:0.4rem 0;">${esc(match.name)}</h3>
        <p style="color:var(--muted); max-width:520px; margin:0 auto 1rem;">${esc(match.notes)} (${esc(match.roast_level)} · ${money(match.price)})</p>
        <div style="display:flex; gap:0.7rem; justify-content:center; flex-wrap:wrap;">
          <button class="btn btn-gold" onclick="addToCart(${match.id})">Add Match to Cart</button>
          <button class="btn btn-outline" onclick="quizAnswers=[]; renderQuizStep(0)">Retake Quiz</button>
        </div>
      </div>
    `;
    return;
  }

  const s = quizSteps[stepIdx];
  box.innerHTML = `
    <p style="font-weight:600; color:var(--gold);">${s.q}</p>
    <div class="quiz-options">
      ${s.opts.map(o => `
        <button type="button" class="quiz-opt-btn" onclick="selectQuizOpt(${stepIdx}, '${o.val}')">
          <strong>${o.label}</strong>
          <span>${o.desc}</span>
        </button>
      `).join('')}
    </div>
  `;
}

function selectQuizOpt(stepIdx, val) {
  quizAnswers[stepIdx] = val;
  renderQuizStep(stepIdx + 1);
}

/* Cart & Checkout */
function saveCartStorage() {
  localStorage.setItem('aurelia_cart', JSON.stringify(cart));
  updateCartBadge();
}

function updateCartBadge() {
  const badge = document.getElementById('cartBadge');
  if (badge) {
    badge.textContent = cart.reduce((sum, item) => sum + item.qty, 0);
  }
}

function addToCart(pid) {
  const p = allProducts.find(x => Number(x.id) === Number(pid));
  if (!p) return;
  const weight = document.getElementById(`weight-${pid}`)?.value || '250g';
  const grind = document.getElementById(`grind-${pid}`)?.value || 'Whole Bean';
  const unitPrice = weight === '1kg' ? Number(p.price) * 3.4 : Number(p.price);

  const existing = cart.find(i => i.id === pid && i.weight === weight && i.grind === grind);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ id: pid, name: p.name, weight, grind, price: unitPrice, qty: 1 });
  }
  saveCartStorage();
  showToast(`Added ${p.name} (${weight}) to bag`);
}

function openCart() {
  closeAllModals();
  renderCart();
  showModal('cartDrawer');
}

function changeCartQty(idx, delta) {
  if (!cart[idx]) return;
  cart[idx].qty += delta;
  if (cart[idx].qty <= 0) cart.splice(idx, 1);
  saveCartStorage();
  renderCart();
}

function renderCart() {
  const container = document.getElementById('cartItemsContainer');
  const footer = document.getElementById('cartFooter');
  if (!container) return;

  if (!cart.length) {
    container.innerHTML = `<p style="color:var(--muted); text-align:center; padding:2.5rem 0;">Your roastery bag is empty.</p>`;
    footer.style.display = 'none';
    document.getElementById('shipProgressBar').style.width = '0%';
    document.getElementById('shipProgressText').textContent = 'Add ₱2,500.00 for Free Express Shipping';
    return;
  }

  footer.style.display = 'block';
  container.innerHTML = cart.map((item, idx) => `
    <div class="cart-item">
      <div class="cart-item-info">
        <strong>${esc(item.name)}</strong>
        <small>${esc(item.weight)} · ${esc(item.grind)} · ${money(item.price)} each</small>
        <div class="cart-qty-controls">
          <button type="button" class="qty-btn" onclick="changeCartQty(${idx}, -1)">-</button>
          <span>${item.qty}</span>
          <button type="button" class="qty-btn" onclick="changeCartQty(${idx}, 1)">+</button>
        </div>
      </div>
      <strong>${money(item.price * item.qty)}</strong>
    </div>
  `).join('');

  const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
  let discount = 0;
  let freeShipByPromo = false;

  if (activePromo && activePromo.valid) {
    if (subtotal < Number(activePromo.min_order || 0)) {
      activePromo = null;
      document.getElementById('promoMsg').textContent = 'Promo removed: subtotal dropped below minimum order.';
    } else if (activePromo.discount_type === 'percent') {
      discount = Math.round(subtotal * (Number(activePromo.discount_value) / 100) * 100) / 100;
    } else if (activePromo.discount_type === 'fixed') {
      discount = Math.min(subtotal, Number(activePromo.discount_value));
    } else if (activePromo.discount_type === 'freeship') {
      freeShipByPromo = true;
    }
  }

  const discountedSub = Math.max(0, subtotal - discount);
  const fulfillmentType = document.querySelector('input[name="fulfillmentType"]:checked')?.value || 'delivery';
  const pointsInput = document.getElementById('checkoutLoyaltyPoints');
  const requestedPoints = Number(pointsInput?.value || 0);
  const pointsBalance = Number(currentUser?.loyalty_points || 0);
  const validPoints = Number.isInteger(requestedPoints)
    && requestedPoints >= 0
    && requestedPoints % 100 === 0
    && requestedPoints <= pointsBalance
    && requestedPoints <= discountedSub;
  const loyaltyDiscount = validPoints ? requestedPoints : 0;
  const shipping = fulfillmentType === 'pickup'
    ? 0
    : ((discountedSub >= 2500 || freeShipByPromo) ? 0 : 150);
  const total = discountedSub - loyaltyDiscount + shipping;

  const pct = fulfillmentType === 'pickup' ? 100 : Math.min(100, (discountedSub / 2500) * 100);
  document.getElementById('shipProgressBar').style.width = pct + '%';
  document.getElementById('shipProgressText').textContent = fulfillmentType === 'pickup'
    ? 'Free pickup at your selected branch'
    : (shipping === 0
      ? 'Unlocked Complimentary Express Shipping!'
      : `Add ${money(2500 - discountedSub)} more for Free Express Shipping`);

  document.getElementById('cartSubtotal').textContent = money(subtotal);
  const discRow = document.getElementById('discountRow');
  if (discount > 0) {
    discRow.style.display = 'flex';
    document.getElementById('cartDiscount').textContent = '-' + money(discount);
  } else {
    discRow.style.display = 'none';
  }
  const loyaltyRow = document.getElementById('loyaltyDiscountRow');
  if (loyaltyDiscount > 0) {
    loyaltyRow.style.display = 'flex';
    document.getElementById('cartLoyaltyDiscount').textContent = '-' + money(loyaltyDiscount);
  } else {
    loyaltyRow.style.display = 'none';
  }
  document.getElementById('fulfillmentChargeLabel').textContent = fulfillmentType === 'pickup' ? 'Branch Pickup' : 'Express Shipping';
  document.getElementById('cartShipping').textContent = fulfillmentType === 'pickup' || shipping === 0 ? 'FREE' : money(shipping);
  document.getElementById('cartTotal').textContent = money(total);

  const loyaltyField = document.getElementById('loyaltyCheckoutField');
  const loyaltyBalanceLabel = document.getElementById('loyaltyBalanceLabel');
  if (loyaltyField) loyaltyField.style.display = currentUser?.role === 'customer' ? 'block' : 'none';
  if (loyaltyBalanceLabel) loyaltyBalanceLabel.textContent = String(pointsBalance);
  if (pointsInput) {
    const maxRedeemable = Math.min(
      Math.floor(pointsBalance / 100) * 100,
      Math.floor(discountedSub / 100) * 100
    );
    pointsInput.max = String(maxRedeemable);
  }
}

async function applyPromoCode() {
  const code = document.getElementById('promoCodeInput').value.trim();
  const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const res = await fetch(`api/orders.php?action=validate_promo&code=${encodeURIComponent(code)}&subtotal=${subtotal}`);
  const data = await res.json();
  const msgEl = document.getElementById('promoMsg');
  if (!data.valid) {
    activePromo = null;
    msgEl.style.color = 'var(--danger)';
    msgEl.textContent = data.message;
  } else {
    activePromo = data;
    msgEl.style.color = 'var(--success)';
    msgEl.textContent = data.message;
  }
  renderCart();
}

function toggleGcashBox() {
  const method = document.getElementById('checkoutPayment').value;
  document.getElementById('gcashBox').style.display = method === 'GCash / E-Wallet' ? 'block' : 'none';
}

function selectedFulfillmentType() {
  return document.querySelector('input[name="fulfillmentType"]:checked')?.value || 'delivery';
}

function manilaDateParts() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  return Object.fromEntries(parts.map(part => [part.type, part.value]));
}

function populatePickupSlots() {
  const select = document.getElementById('pickupTime');
  if (!select) return;
  const now = manilaDateParts();
  const date = `${now.year}-${now.month}-${now.day}`;
  const nowMinutes = Number(now.hour) * 60 + Number(now.minute);
  const options = [];
  for (let minutes = 7 * 60; minutes <= 20 * 60 + 30; minutes += 30) {
    if (minutes <= nowMinutes) continue;
    const hour = Math.floor(minutes / 60);
    const minute = minutes % 60;
    const labelHour = hour % 12 || 12;
    const meridiem = hour < 12 ? 'AM' : 'PM';
    const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    options.push(`<option value="${date}T${time}">${labelHour}:${String(minute).padStart(2, '0')} ${meridiem}</option>`);
  }
  select.innerHTML = options.length
    ? options.join('')
    : '<option value="">No later pickup slots available today</option>';
}

function onFulfillmentChange() {
  const isPickup = selectedFulfillmentType() === 'pickup';
  const addressField = document.getElementById('deliveryAddressField');
  const addressInput = document.getElementById('checkoutAddress');
  const scheduleField = document.getElementById('pickupScheduleField');
  const branchNote = document.getElementById('checkoutBranchNote');
  const addressLabel = document.querySelector('label[for="checkoutAddress"]');
  if (addressField) addressField.style.display = isPickup ? 'none' : 'block';
  if (addressInput) addressInput.required = !isPickup;
  if (scheduleField) scheduleField.style.display = isPickup ? 'block' : 'none';
  if (branchNote) {
    branchNote.textContent = isPickup
      ? 'Choose the branch where you want to collect your order.'
      : 'Delivery is available strictly in Cabadbaran City & Butuan City.';
  }
  if (addressLabel) addressLabel.textContent = 'Street & Barangay *';
  if (isPickup && document.getElementById('pickupSchedule')?.value === 'slot') populatePickupSlots();
  renderCart();
}

function onPickupScheduleChange() {
  const isSlot = document.getElementById('pickupSchedule')?.value === 'slot';
  const slotField = document.getElementById('pickupSlotField');
  const timeSelect = document.getElementById('pickupTime');
  if (slotField) slotField.style.display = isSlot ? 'block' : 'none';
  if (timeSelect) timeSelect.required = Boolean(isSlot);
  if (isSlot) populatePickupSlots();
}

function onCheckoutCityChange() {
  const city = document.getElementById('checkoutCity')?.value || '';
  const branchNote = document.getElementById('checkoutBranchNote');
  if (!branchNote || !city) return;
  branchNote.textContent = selectedFulfillmentType() === 'pickup'
    ? `Pickup will be at the ${city} branch.`
    : `Delivery is available within ${city}.`;
}

async function submitOrder() {
  if (!currentUser) {
    openAuthModal('login');
    showAlert('authAlert', 'Please sign in or create an account to complete your order.', 'error');
    return;
  }
  clearAlert('checkoutAlert');

  const city = document.getElementById('checkoutCity')?.value || '';
  if (!['Cabadbaran City', 'Butuan City'].includes(city)) {
    showAlert('checkoutAlert', 'Choose the Cabadbaran City or Butuan City branch.', 'error');
    return;
  }
  const fulfillmentType = selectedFulfillmentType();
  const pickupSchedule = document.getElementById('pickupSchedule')?.value || 'asap';
  const pickupTime = pickupSchedule === 'slot' ? document.getElementById('pickupTime')?.value || '' : '';
  if (fulfillmentType === 'delivery' && document.getElementById('checkoutAddress').value.trim().length < 5) {
    showAlert('checkoutAlert', 'Please enter a valid street/barangay delivery address.', 'error');
    return;
  }
  if (fulfillmentType === 'pickup' && pickupSchedule === 'slot' && !pickupTime) {
    showAlert('checkoutAlert', 'Choose an available pickup time or select ASAP pickup.', 'error');
    return;
  }

  const btn = document.getElementById('placeOrderBtn');
  btn.disabled = true;
  btn.textContent = 'Processing Order...';

  const fd = new FormData();
  fd.append('action', 'create_order');
  fd.append('csrf_token', csrfToken);
  fd.append('items', JSON.stringify(cart));
  fd.append('fulfillment_type', fulfillmentType);
  fd.append('pickup_schedule', pickupSchedule);
  if (pickupTime) fd.append('pickup_at', pickupTime);
  fd.append('delivery_city', city);
  fd.append('customer_phone', document.getElementById('checkoutPhone').value.trim());
  fd.append('delivery_address', document.getElementById('checkoutAddress').value.trim());
  fd.append('payment_method', document.getElementById('checkoutPayment').value);
  fd.append('payment_reference', document.getElementById('paymentRefInput').value.trim());
  fd.append('promo_code', activePromo && activePromo.valid ? activePromo.code : '');
  fd.append('loyalty_points_to_redeem', document.getElementById('checkoutLoyaltyPoints')?.value || '0');

  const proofInput = document.getElementById('paymentProofInput');
  if (proofInput && proofInput.files[0]) {
    fd.append('payment_proof', proofInput.files[0]);
  }

  try {
    const res = await fetch('api/orders.php', { method: 'POST', body: fd });
    const data = await res.json();
    if (!data.success) {
      showAlert('checkoutAlert', data.message, 'error');
      return;
    }

    cart = [];
    activePromo = null;
    saveCartStorage();
    const loyaltyInput = document.getElementById('checkoutLoyaltyPoints');
    if (loyaltyInput) loyaltyInput.value = '0';
    const deliveryOption = document.querySelector('input[name="fulfillmentType"][value="delivery"]');
    if (deliveryOption) deliveryOption.checked = true;
    onFulfillmentChange();
    if (data.user) {
      currentUser = data.user;
      renderNavAuth();
    }
    if (data.order_code) {
      localStorage.setItem('aurelia_track_code', data.order_code);
      const trackInput = document.getElementById('trackCodeInput');
      if (trackInput) trackInput.value = data.order_code;
      trackOrderByCode(data.order_code);
    }
    await loadCatalog();
    showToast(data.message);
    await openOrdersModal(data.order_code);
  } finally {
    updateOperatingHoursSign();
  }
}

/* My Orders, Tracking, Cancellation, Reviews & Official Receipt */
async function openOrdersModal(autoReceiptCode = null) {
  if (!currentUser) return openAuthModal('login');
  closeAllModals();
  showModal('ordersModal');

  const container = document.getElementById('ordersListContainer');
  container.innerHTML = '<p style="color:var(--muted);">Loading your roast orders...</p>';

  const res = await fetch('api/orders.php?action=my_orders');
  const data = await res.json();
  myOrdersCache = data.orders || [];
  currentUser.loyalty_points = Number(data.loyalty_points || 0);
  renderNavAuth();
  const rewardsSummary = `
    <div class="loyalty-summary">
      <i class="fa-solid fa-award"></i>
      <span><strong>${currentUser.loyalty_points} points</strong> available · Earn 1 point per ₱100 eligible spend; redeem 100 points for ₱100 off.</span>
    </div>
  `;

  if (!myOrdersCache.length) {
    container.innerHTML = `${rewardsSummary}<p style="color:var(--muted);">You have not placed any orders yet.</p>`;
    return;
  }

  container.innerHTML = rewardsSummary + myOrdersCache.map(o => {
    const stages = o.fulfillment_type === 'pickup'
      ? ['Pending', 'Brewing & Roasting', 'Ready for Pickup', 'Completed']
      : ['Pending', 'Brewing & Roasting', 'Out for Delivery', 'Completed'];
    const stageIdx = stages.indexOf(o.status);
    const stepperHtml = o.status === 'Cancelled'
      ? `<p style="color:var(--danger); font-size:0.84rem; margin:0.5rem 0;">Order Cancelled — Inventory Restored</p>`
      : `<div class="stepper">
          ${stages.map((st, idx) => `<div class="step ${idx <= stageIdx ? 'done' : ''}">${st}</div>`).join('')}
        </div>`;

    const itemsHtml = (o.items || []).map(it => `
      <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.84rem; padding:0.3rem 0;">
        <span>${it.quantity}× ${esc(it.name)} (${esc(it.bag_weight)}, ${esc(it.grind_size)})</span>
        <span>
          ${money(it.unit_price * it.quantity)}
          ${o.status === 'Completed'
            ? (it.user_rating
                ? `<small style="color:var(--gold); margin-left:0.5rem;">★ ${it.user_rating}/5</small>`
                : `<button class="btn btn-outline btn-sm" style="margin-left:0.5rem;" onclick="openReviewModal(${o.id}, ${it.product_id}, '${esc(it.name)}')">Rate</button>`)
            : ''}
        </span>
      </div>
    `).join('');

    return `
      <div class="order-card">
        <div class="order-card-head">
          <div>
            <strong>${esc(o.order_code)}</strong>
            <small style="color:var(--muted); display:block;">${esc(o.created_at)} · ${esc(o.payment_method)}</small>
          </div>
          <span class="status-pill">${esc(o.status)}</span>
        </div>
        <p class="order-fulfillment">
          <i class="fa-solid ${o.fulfillment_type === 'pickup' ? 'fa-store' : 'fa-truck'}"></i>
          ${o.fulfillment_type === 'pickup'
            ? `Pickup · ${esc(o.branch)} Branch · ${o.pickup_at ? esc(formatPickupTime(o.pickup_at)) : 'ASAP'}`
            : `Delivery · ${esc(o.delivery_address)}`}
        </p>
        ${stepperHtml}
        <div style="border-top:1px solid var(--border); padding-top:0.5rem; margin-top:0.5rem;">
          ${itemsHtml}
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:0.8rem; padding-top:0.6rem; border-top:1px solid var(--border);">
          <div>
            <strong>Total: ${money(o.total_amount)}</strong>
            ${Number(o.loyalty_points_redeemed) > 0 ? `<small class="muted" style="display:block;">${Number(o.loyalty_points_redeemed)} points redeemed</small>` : ''}
            ${o.status === 'Completed' && Number(o.loyalty_points_earned) > 0 ? `<small class="muted" style="display:block;">${Number(o.loyalty_points_earned)} points earned</small>` : ''}
          </div>
          <div style="display:flex; gap:0.5rem;">
            ${o.status === 'Pending' ? `<button class="btn btn-danger-outline btn-sm" onclick="cancelMyOrder(${o.id})">Cancel Order</button>` : ''}
            <button class="btn btn-outline btn-sm" onclick="reorderOrder(${o.id})"><i class="fa-solid fa-rotate-right"></i> Reorder</button>
            <button class="btn btn-outline btn-sm" onclick="openReceiptModal('${esc(o.order_code)}')"><i class="fa-solid fa-receipt"></i> Receipt</button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  if (autoReceiptCode) {
    openReceiptModal(autoReceiptCode);
  }
}

function formatPickupTime(value) {
  if (!value) return 'ASAP';
  const date = new Date(`${String(value).replace(' ', 'T')}+08:00`);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function reorderOrder(orderId) {
  const order = myOrdersCache.find(item => Number(item.id) === Number(orderId));
  if (!order) return;

  const grouped = new Map();
  for (const item of order.items || []) {
    const productId = Number(item.product_id);
    const existing = grouped.get(productId) || [];
    existing.push(item);
    grouped.set(productId, existing);
  }

  let added = 0;
  let unavailable = false;
  grouped.forEach((items, productId) => {
    const product = allProducts.find(item => Number(item.id) === productId);
    const alreadyInCartUnits = cart
      .filter(item => Number(item.id) === productId)
      .reduce((sum, item) => sum + item.qty * (item.weight === '1kg' ? 4 : 1), 0);
    const requestedUnits = items.reduce(
      (sum, item) => sum + Number(item.quantity) * (item.bag_weight === '1kg' ? 4 : 1),
      0
    );
    if (!product || Number(product.stock) < alreadyInCartUnits + requestedUnits) {
      unavailable = true;
      return;
    }

    items.forEach(item => {
      const weight = item.bag_weight;
      const grind = item.grind_size;
      const price = weight === '1kg' ? Number(product.price) * 3.4 : Number(product.price);
      const existing = cart.find(
        entry => Number(entry.id) === productId && entry.weight === weight && entry.grind === grind
      );
      if (existing) existing.qty += Number(item.quantity);
      else cart.push({
        id: productId,
        name: product.name,
        weight,
        grind,
        price,
        qty: Number(item.quantity),
      });
      added += Number(item.quantity);
    });
  });

  if (!added) {
    showToast('None of the items from that order are currently available in sufficient stock.');
    return;
  }
  saveCartStorage();
  openCart();
  showToast(unavailable
    ? 'Available items were added at current prices; some blends are unavailable or low in stock.'
    : 'Your previous order was added using current prices and stock.');
}

async function cancelMyOrder(orderId) {
  if (!confirm('Cancel this pending order and restore the coffee bags back to inventory?')) return;
  const res = await fetch('api/orders.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ action: 'cancel_order', order_id: orderId }),
  });
  const data = await res.json();
  showToast(data.message);
  await loadCatalog();
  openOrdersModal();
}

function openReviewModal(orderId, productId, blendName) {
  closeAllModals();
  clearAlert('reviewAlert');
  document.getElementById('revOrderId').value = orderId;
  document.getElementById('revProductId').value = productId;
  document.getElementById('reviewBlendLabel').textContent = `Reviewing: ${blendName}`;
  showModal('reviewModal');
}

async function submitReview(e) {
  e.preventDefault();
  const res = await fetch('api/orders.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({
      action: 'submit_review',
      order_id: document.getElementById('revOrderId').value,
      product_id: document.getElementById('revProductId').value,
      rating: document.getElementById('revRating').value,
      comment: document.getElementById('revComment').value.trim(),
    }),
  });
  const data = await res.json();
  if (!data.success) return showAlert('reviewAlert', data.message, 'error');
  showToast(data.message);
  await loadCatalog();
  openOrdersModal();
}

function openReceiptModal(orderCode) {
  const o = myOrdersCache.find(x => x.order_code === orderCode);
  if (!o) return;
  closeAllModals();
  const body = document.getElementById('receiptBody');
  const itemSubtotal = (o.items || []).reduce(
    (sum, item) => sum + Number(item.unit_price) * Number(item.quantity),
    0
  );
  const loyaltyDiscount = Number(o.loyalty_points_redeemed || 0);
  const shipping = Math.max(
    0,
    Number(o.total_amount) - itemSubtotal + Number(o.discount_amount || 0) + loyaltyDiscount
  );
  body.innerHTML = `
    <div style="text-align:center;">
      <h3 class="serif" style="font-size:1.35rem;">AURELIA ROASTERS</h3>
      <p style="font-size:0.78rem; color:#5e5248;">Small-Batch Specialty Coffee · Official Order Receipt</p>
    </div>
    <hr>
    <div class="receipt-row"><span>Order Code:</span><strong>${esc(o.order_code)}</strong></div>
    <div class="receipt-row"><span>Date:</span><span>${esc(o.created_at)}</span></div>
    <div class="receipt-row"><span>Customer:</span><span>${esc(currentUser?.full_name || '')}</span></div>
    <div class="receipt-row"><span>Phone:</span><span>${esc(o.customer_phone)}</span></div>
    <div class="receipt-row"><span>Fulfillment:</span><span>${o.fulfillment_type === 'pickup'
      ? `Pickup at ${esc(o.branch)} Branch${o.pickup_at ? ` · ${esc(formatPickupTime(o.pickup_at))}` : ' · ASAP'}`
      : `Delivery · ${esc(o.delivery_address)}`}</span></div>
    <div class="receipt-row"><span>Payment:</span><span>${esc(o.payment_method)} ${o.payment_reference ? '(' + esc(o.payment_reference) + ')' : ''}</span></div>
    <hr>
    ${(o.items || []).map(i => `
      <div class="receipt-row">
        <span>${i.quantity}× ${esc(i.name)} (${esc(i.bag_weight)}, ${esc(i.grind_size)})</span>
        <span>${money(i.unit_price * i.quantity)}</span>
      </div>
    `).join('')}
    <hr>
    <div class="receipt-row"><span>Subtotal:</span><span>${money(itemSubtotal)}</span></div>
    ${Number(o.discount_amount) > 0 ? `<div class="receipt-row"><span>Promo (${esc(o.promo_code)}):</span><span>-${money(o.discount_amount)}</span></div>` : ''}
    ${loyaltyDiscount > 0 ? `<div class="receipt-row"><span>Loyalty rewards:</span><span>-${money(loyaltyDiscount)} (${loyaltyDiscount} points)</span></div>` : ''}
    <div class="receipt-row"><span>${o.fulfillment_type === 'pickup' ? 'Pickup' : 'Shipping'}:</span><span>${shipping ? money(shipping) : 'FREE'}</span></div>
    <div class="receipt-row" style="font-size:1.05rem;"><strong>TOTAL PAID:</strong><strong>${money(o.total_amount)}</strong></div>
  `;
  showModal('receiptModal');
}

function closeAllModals() {
  document.getElementById('modalBackdrop')?.classList.remove('open');
  document.getElementById('cartDrawer')?.classList.remove('open');
  document.querySelectorAll('.modal').forEach(m => m.classList.remove('open'));
  if (modalReturnFocus && modalReturnFocus.isConnected) modalReturnFocus.focus();
  modalReturnFocus = null;
}

/* Lounge Music Player */
let loungeTracks = [];
let trackIndex = 0;
const audioPlayer = new Audio();
audioPlayer.volume = 0.35;

async function initLoungePlayer() {
  try {
    const res = await fetch('api/music.php');
    const data = await res.json();
    loungeTracks = data.tracks || [];
  } catch (e) {
    loungeTracks = [];
  }

  const list = document.getElementById('musicTrackList');
  if (!loungeTracks.length) {
    document.getElementById('musicTitle').textContent = 'Cafe Jazz (Add MP3)';
    if (list) list.innerHTML = '<div class="music-track-item">Upload MP3 tracks in Admin → Lounge Music</div>';
    return;
  }

  trackIndex = Number(localStorage.getItem('aurelia_track_idx') || 0) % loungeTracks.length;
  loadTrack(trackIndex, false);
}

function loadTrack(idx, autoPlay = true) {
  if (!loungeTracks.length) return;
  trackIndex = (idx + loungeTracks.length) % loungeTracks.length;
  localStorage.setItem('aurelia_track_idx', String(trackIndex));
  const tr = loungeTracks[trackIndex];
  audioPlayer.src = tr.src;
  document.getElementById('musicTitle').textContent = tr.title;

  const list = document.getElementById('musicTrackList');
  if (list) {
    list.innerHTML = loungeTracks.map((t, i) => `
      <div class="music-track-item ${i === trackIndex ? 'active' : ''}" onclick="loadTrack(${i}, true)">
        ${i === trackIndex ? '▶ ' : ''}${esc(t.title)}
      </div>
    `).join('');
  }
  if (autoPlay) {
    audioPlayer.play().catch(() => {});
  }
  updatePlayStateUI();
}

function toggleMusicPlay() {
  if (!loungeTracks.length) {
    showToast('Upload MP3 tracks in Admin → Lounge Music to play audio.');
    return;
  }
  if (audioPlayer.paused) {
    audioPlayer.play().catch(() => {});
  } else {
    audioPlayer.pause();
  }
  updatePlayStateUI();
}

function nextMusicTrack() {
  if (loungeTracks.length) loadTrack(trackIndex + 1, true);
}

function toggleMusicDrawer() {
  document.getElementById('musicDrawer')?.classList.toggle('open');
}

function setMusicVolume(v) {
  audioPlayer.volume = Number(v);
}

function updatePlayStateUI() {
  const playing = !audioPlayer.paused;
  const btn = document.getElementById('musicPlayBtn');
  const bars = document.getElementById('musicBars');
  if (btn) btn.innerHTML = playing ? '<i class="fa-solid fa-pause"></i>' : '<i class="fa-solid fa-play"></i>';
  if (bars) bars.classList.toggle('playing', playing);
}

audioPlayer.addEventListener('ended', () => nextMusicTrack());
audioPlayer.addEventListener('play', updatePlayStateUI);
audioPlayer.addEventListener('pause', updatePlayStateUI);

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    closeMobileNav();
    closeNotificationsPanel();
  }
});

document.addEventListener('click', event => {
  const panel = document.getElementById('notificationsPanel');
  if (panel?.classList.contains('open')
    && !panel.contains(event.target)
    && !event.target.closest('.notification-toggle')) {
    closeNotificationsPanel();
  }
});

document.addEventListener('DOMContentLoaded', async () => {
  await checkSession();
  await loadCatalog();
  await initLoungePlayer();
});

/* Operating Hours & Automatic Closed Sign (7:00 AM – 9:00 PM Asia/Manila) */
function updateOperatingHoursSign() {
  const nowPH = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Manila' }));
  const hour = nowPH.getHours();
  const isOpen = hour >= 7 && hour < 21;

  const badge = document.getElementById('storeStatusBadge');
  const orderBtn = document.getElementById('placeOrderBtn');

  if (badge) {
    if (isOpen) {
      badge.textContent = 'OPEN NOW';
      badge.style.background = '#1f4e32';
      badge.style.color = '#7ef2a9';
    } else {
      badge.textContent = 'CLOSED • Opens at 7:00 AM';
      badge.style.background = '#5c1d1d';
      badge.style.color = '#ff9b9b';
    }
  }

  if (orderBtn) {
    orderBtn.disabled = !isOpen;
    orderBtn.textContent = isOpen ? 'Complete Order' : 'Store Closed (Hours: 7 AM – 9 PM)';
  }
}

/* V2: Live Delivery Map & Status Tracker */
let deliveryMap = null;
let trackingRequestInFlight = false;

function initDeliveryTrackerMap() {
  const mapEl = document.getElementById('liveDeliveryMap');
  if (!mapEl) return;

  if (typeof L !== 'undefined') {
    deliveryMap = L.map('liveDeliveryMap').setView([9.035, 125.537], 11);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(deliveryMap);

    L.marker([9.1228, 125.5347]).addTo(deliveryMap).bindPopup('<strong>Aurelia Roasters — Cabadbaran City Branch</strong>');
    L.marker([8.9475, 125.5406]).addTo(deliveryMap).bindPopup('<strong>Aurelia Roasters — Butuan City Branch</strong>');
  }

  const savedCode = localStorage.getItem('aurelia_track_code') || '';
  const input = document.getElementById('trackCodeInput');
  if (input && !input.value) input.value = savedCode;
  if (savedCode) trackOrderByCode(savedCode);
  setInterval(() => {
    const activeCode = document.getElementById('trackCodeInput')?.value.trim();
    if (activeCode && !document.hidden) trackOrderByCode(activeCode);
  }, 10000);
}

function renderOrderStatusTimeline(order) {
  const timeline = document.getElementById('orderStatusTimeline');
  if (!timeline) return;
  if (order.status === 'Cancelled') {
    timeline.className = 'order-status-timeline cancelled';
    timeline.innerHTML = '<li>Order cancelled.</li>';
    return;
  }

  const stages = order.fulfillment_type === 'pickup'
    ? ['Pending', 'Brewing & Roasting', 'Ready for Pickup', 'Completed']
    : ['Pending', 'Brewing & Roasting', 'Out for Delivery', 'Completed'];
  const current = stages.indexOf(order.status);
  timeline.className = 'order-status-timeline';
  timeline.innerHTML = stages.map((stage, index) => `
    <li class="${index < current ? 'complete' : ''} ${index === current ? 'current' : ''}" ${index === current ? 'aria-current="step"' : ''}>
      ${esc(stage)}
    </li>
  `).join('');
}

async function trackOrderByCode(overrideCode = null) {
  const code = (overrideCode || document.getElementById('trackCodeInput')?.value || '').trim().toUpperCase();
  if (!code) return;
  if (trackingRequestInFlight) return;
  localStorage.setItem('aurelia_track_code', code);
  trackingRequestInFlight = true;

  try {
    const res = await fetch(`api/orders.php?action=track_order&order_code=${encodeURIComponent(code)}`, { cache: 'no-store' });
    const data = await res.json();
    const bannerEl = document.getElementById('liveOrderStatusBanner');
    const metaEl = document.getElementById('liveOrderMeta');

    if (!res.ok || !data.success) {
      if (bannerEl) bannerEl.textContent = data.message;
      if (metaEl) metaEl.textContent = 'Check the order code and try again.';
      const timeline = document.getElementById('orderStatusTimeline');
      if (timeline) timeline.replaceChildren();
      return;
    }

    const { order, status_banner, branch_info } = data;
    if (bannerEl && bannerEl.textContent !== status_banner) bannerEl.textContent = status_banner;
    renderOrderStatusTimeline(order);
    if (metaEl) {
      const fulfillment = order.fulfillment_type === 'pickup'
        ? `Pickup · ${order.pickup_at ? formatPickupTime(order.pickup_at) : 'ASAP'}`
        : `Delivery · ${order.delivery_city}`;
      metaEl.textContent = `Order ${order.order_code} · ${order.branch} Branch · ${fulfillment} · Last checked ${new Date().toLocaleTimeString()}`;
    }

    const gmapsBtn = document.getElementById('clickableGoogleMapBtn');
    if (gmapsBtn) {
      gmapsBtn.href = `https://www.google.com/maps/search/?api=1&query=${branch_info.lat},${branch_info.lng}`;
    }

    if (deliveryMap) {
      deliveryMap.setView([branch_info.lat, branch_info.lng], 14);
    }
  } catch (err) {
    console.error('Order tracking error:', err);
    const bannerEl = document.getElementById('liveOrderStatusBanner');
    if (bannerEl) bannerEl.textContent = 'Order status is temporarily unavailable. We will retry automatically.';
  } finally {
    trackingRequestInFlight = false;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  updateOperatingHoursSign();
  setInterval(updateOperatingHoursSign, 60000);
  initDeliveryTrackerMap();
});