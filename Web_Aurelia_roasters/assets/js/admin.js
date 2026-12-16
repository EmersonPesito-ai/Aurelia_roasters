let adminData = null;
let csrfToken = '';
let orderStatusFilter = 'All';
let knownMaxOrderId = null;
let revChartInstance = null;
let topChartInstance = null;
let adminModalReturnFocus = null;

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

function showFormAlert(id, msg, type = 'error') {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = 'alert-box ' + type;
  el.textContent = msg;
}

function playOrderChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch (e) {}
}

async function adminLogout() {
  if (!csrfToken) await fetchAdminDashboard(false);
  if (!csrfToken) {
    showToast('Security token is not ready. Please try again.');
    return;
  }
  const res = await fetch('api/auth.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ action: 'logout', csrf_token: csrfToken }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    showToast(data.message || 'Unable to sign out. Please try again.');
    return;
  }
  window.location.href = 'index.html';
}

async function fetchAdminDashboard(isPoll = false) {
  const res = await fetch('api/admin_actions.php?action=dashboard');
  if (res.status === 403) {
    window.location.href = 'index.html';
    return;
  }
  const data = await res.json();
  if (!data.success) return;

  adminData = data;
  csrfToken = data.csrf_token || '';

  const orders = data.orders || [];
  const maxId = orders.length ? Math.max(...orders.map(o => Number(o.id))) : 0;
  if (knownMaxOrderId !== null && maxId > knownMaxOrderId) {
    playOrderChime();
    const banner = document.getElementById('liveOrderAlert');
    if (banner) {
      banner.style.display = 'block';
      banner.innerHTML = `<i class="fa-solid fa-bell"></i> New client order received (${esc(orders[0].order_code)})!`;
    }
    showToast(`New order received: ${orders[0].order_code}`);
  }
  knownMaxOrderId = maxId;

  const page = document.body.dataset.page;
  if (page === 'analytics') renderAnalyticsPage();
  if (page === 'orders') renderOrdersTable();
  if (page === 'inventory') {
    renderInventoryTable();
    renderPromoTable();
    if (!isPoll && !document.getElementById('prodRoastDate').value) {
      document.getElementById('prodRoastDate').value = new Date().toISOString().slice(0, 10);
    }
  }
  if (page === 'customers') renderCustomersTable();
  if (page === 'music') renderMusicTable();
}

/* Analytics Page */
function renderAnalyticsPage() {
  const k = adminData.kpis || {};
  document.getElementById('kpiRevenue').textContent = money(k.totalRevenue);
  document.getElementById('kpiActiveOrders').textContent = k.activeOrders ?? 0;
  document.getElementById('kpiCustomers').textContent = k.totalCustomers ?? 0;
  document.getElementById('kpiLowStock').textContent = k.lowStockCount ?? 0;
  const lowStockList = document.getElementById('lowStockList');
  if (lowStockList) {
    const products = (adminData.products || []).filter(product => Number(product.stock) <= 10);
    lowStockList.innerHTML = products.length
      ? products.map(product => `<li><strong>${esc(product.name)}</strong> — ${Number(product.stock)} bags remaining</li>`).join('')
      : '<li class="muted">All active blends have more than 10 bags in stock.</li>';
  }

  if (typeof Chart === 'undefined') return;

  const themeStyles = getComputedStyle(document.documentElement);
  const textColor = themeStyles.getPropertyValue('--text').trim();
  const mutedColor = themeStyles.getPropertyValue('--muted').trim();
  const chartGrid = themeStyles.getPropertyValue('--chart-grid').trim();
  const goldColor = themeStyles.getPropertyValue('--gold').trim();
  const daily = adminData.analytics?.dailyRevenue || [];
  const revCtx = document.getElementById('revenueChart');
  if (revCtx) {
    if (revChartInstance) revChartInstance.destroy();
    revChartInstance = new Chart(revCtx, {
      type: 'line',
      data: {
        labels: daily.map(d => d.order_date),
        datasets: [{
          label: 'Revenue (₱)',
          data: daily.map(d => Number(d.revenue)),
          borderColor: goldColor,
          backgroundColor: 'rgba(212, 163, 115, 0.18)',
          fill: true,
          tension: 0.35,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: textColor } } },
        scales: {
          x: { ticks: { color: mutedColor }, grid: { color: chartGrid } },
          y: { ticks: { color: mutedColor }, grid: { color: chartGrid } },
        },
      },
    });
  }

  const tops = adminData.analytics?.topProducts || [];
  const topCtx = document.getElementById('topBlendsChart');
  if (topCtx) {
    if (topChartInstance) topChartInstance.destroy();
    topChartInstance = new Chart(topCtx, {
      type: 'bar',
      data: {
        labels: tops.map(t => t.name),
        datasets: [{
          label: '250g Bag Equivalents Sold',
          data: tops.map(t => Number(t.units_sold)),
          backgroundColor: goldColor,
          borderRadius: 6,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: textColor } } },
        scales: {
          x: { ticks: { color: mutedColor }, grid: { display: false } },
          y: { ticks: { color: mutedColor }, grid: { color: chartGrid } },
        },
      },
    });
  }
}

/* Live Orders Page */
function setOrderStatusFilter(status, btn) {
  orderStatusFilter = status;
  document.querySelectorAll('#orderStatusTabs .pill').forEach(p => p.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderOrdersTable();
}

function renderOrdersTable() {
  const tbody = document.getElementById('ordersTableBody');
  if (!tbody || !adminData) return;
  const q = (document.getElementById('orderSearchInput')?.value || '').toLowerCase().trim();

  const rows = (adminData.orders || []).filter(o => {
    if (orderStatusFilter !== 'All' && o.status !== orderStatusFilter) return false;
    if (!q) return true;
    return (
      o.order_code.toLowerCase().includes(q) ||
      o.full_name.toLowerCase().includes(q) ||
      o.delivery_address.toLowerCase().includes(q)
    );
  });

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="muted">No orders match this filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(o => {
    const statuses = [
      'Pending',
      'Brewing & Roasting',
      ...(o.fulfillment_type === 'pickup' ? ['Ready for Pickup'] : ['Out for Delivery']),
      'Completed',
      'Cancelled',
    ];
    return `
    <tr>
      <td><strong>${esc(o.order_code)}</strong><br><small class="muted">${esc(o.created_at)}</small></td>
      <td>
        <strong>${esc(o.full_name)}</strong><br>
        <small class="muted">${esc(o.customer_phone)} · ${o.fulfillment_type === 'pickup'
          ? `Pickup at ${esc(o.branch)} Branch${o.pickup_at ? ` · ${esc(o.pickup_at)}` : ' · ASAP'}`
          : `Delivery · ${esc(o.delivery_address)}`}</small>
      </td>
      <td>
        ${(o.items || []).map(i => `<div>${i.quantity}× ${esc(i.name)} <small class="muted">(${esc(i.bag_weight)}, ${esc(i.grind_size)})</small></div>`).join('')}
      </td>
      <td>
        ${esc(o.payment_method)}
        ${o.payment_reference ? `<br><small class="muted">Ref: ${esc(o.payment_reference)}</small>` : ''}
        ${o.payment_proof ? `<br><a href="${esc(o.payment_proof)}" target="_blank" style="color:var(--gold); font-size:0.78rem;">View Proof</a>` : ''}
      </td>
      <td><strong>${money(o.total_amount)}</strong></td>
      <td>
        <select onchange="updateOrderStatus(${o.id}, this.value)" style="min-width:155px;" ${o.status === 'Completed' ? 'disabled' : ''}>
          ${statuses.map(st => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`).join('')}
        </select>
      </td>
      <td>
        <button type="button" class="btn btn-outline btn-sm" onclick="openPackingTicket(${o.id})"><i class="fa-solid fa-print"></i> Ticket</button>
      </td>
    </tr>
  `;
  }).join('');
}

async function updateOrderStatus(orderId, status) {
  const res = await fetch('api/admin_actions.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ action: 'update_order_status', order_id: orderId, status }),
  });
  const data = await res.json();
  showToast(data.message);
  await fetchAdminDashboard(true);
}

function openPackingTicket(orderId) {
  const o = (adminData.orders || []).find(x => Number(x.id) === Number(orderId));
  if (!o) return;
  document.getElementById('packingTicketBody').innerHTML = `
    <div style="text-align:center;">
      <h3 class="serif">AURELIA ROASTERS — BARISTA TICKET</h3>
      <p style="font-size:0.78rem; color:#5e5248;">Roast, Grind &amp; Dispatch Slip</p>
    </div>
    <hr>
    <p><strong>Order:</strong> ${esc(o.order_code)} (${esc(o.status)})</p>
    <p><strong>Recipient:</strong> ${esc(o.full_name)} · ${esc(o.customer_phone)}</p>
    <p><strong>${o.fulfillment_type === 'pickup' ? 'Pickup' : 'Delivery'}:</strong> ${o.fulfillment_type === 'pickup'
      ? `${esc(o.branch)} Branch${o.pickup_at ? ` · ${esc(o.pickup_at)}` : ' · ASAP'}`
      : esc(o.delivery_address)}</p>
    <p><strong>Payment:</strong> ${esc(o.payment_method)} — <strong>${money(o.total_amount)}</strong></p>
    <hr>
    ${(o.items || []).map(i => `<p style="margin-bottom:0.35rem;">[ ] <strong>${i.quantity}× ${esc(i.name)}</strong> — ${esc(i.bag_weight)} / <u>${esc(i.grind_size)}</u></p>`).join('')}
  `;
  openAdminModal('packingTicketModal');
}

/* Coffee Blends CRUD & Promos Page */
function renderInventoryTable() {
  const tbody = document.getElementById('inventoryTableBody');
  if (!tbody || !adminData) return;

  const lowList = (adminData.products || []).filter(p => Number(p.stock) <= 10);
  const banner = document.getElementById('lowStockBanner');
  if (banner) {
    if (lowList.length) {
      banner.style.display = 'block';
      banner.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Low Stock Alert: ${lowList.map(p => `${esc(p.name)} (${p.stock} bags)`).join(', ')}`;
    } else {
      banner.style.display = 'none';
    }
  }

  const q = (document.getElementById('invSearchInput')?.value || '').toLowerCase().trim();
  const rows = (adminData.products || []).filter(p => {
    if (!q) return true;
    return (
      (p.blend_code || '').toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q) ||
      p.origin_region.toLowerCase().includes(q)
    );
  });

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="muted">No coffee blends found.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(p => `
    <tr>
      <td><strong>${esc(p.blend_code || '—')}</strong></td>
      <td>
        <div class="blend-cell">
          <img src="${esc(p.image_url)}" alt="${esc(p.name)}">
          <div>
            <strong>${esc(p.name)}</strong>
            <small class="muted" style="display:block;">${esc(p.origin_region)} · ${esc(p.process_method)}</small>
          </div>
        </div>
      </td>
      <td>${esc(p.category)}<br><small class="muted">${esc(p.roast_level)}</small></td>
      <td>${esc(p.roast_date || '—')}</td>
      <td><strong>${money(p.price)}</strong></td>
      <td><span class="stock-badge ${Number(p.stock) <= 10 ? 'low' : ''}">${p.stock} bags</span></td>
      <td>
        <div class="action-btns">
          <button type="button" class="btn btn-outline btn-sm" onclick="viewBlendDetails(${p.id})"><i class="fa-regular fa-eye"></i> View</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="editBlend(${p.id})"><i class="fa-solid fa-pen"></i> Edit</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="promptRestock(${p.id}, '${esc(p.name)}')">+ Batch</button>
          <button type="button" class="btn btn-danger-outline btn-sm" onclick="deleteBlend(${p.id}, '${esc(p.name)}')"><i class="fa-solid fa-trash"></i> Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function viewBlendDetails(pid) {
  const p = (adminData.products || []).find(x => Number(x.id) === Number(pid));
  if (!p) return;
  document.getElementById('detailModalTitle').textContent = `${p.name} (${p.blend_code})`;
  document.getElementById('blendDetailBody').innerHTML = `
    <img src="${esc(p.image_url)}" alt="${esc(p.name)}" style="width:100%; height:200px; object-fit:cover; border-radius:10px; margin-bottom:0.9rem;">
    <p><strong>Blend Code:</strong> ${esc(p.blend_code)}</p>
    <p><strong>Category &amp; Roast:</strong> ${esc(p.category)} · ${esc(p.roast_level)}</p>
    <p><strong>Roast Date:</strong> ${esc(p.roast_date)}</p>
    <p><strong>Origin &amp; Elevation:</strong> ${esc(p.origin_region)} (${esc(p.altitude)})</p>
    <p><strong>Process Method:</strong> ${esc(p.process_method)}</p>
    <p><strong>Allergen &amp; Cross-Contact Information:</strong> ${esc(p.allergen_info || 'Not specified; contact the roastery to confirm.')}</p>
    <p><strong>Sensory Profile:</strong> Acidity ${p.acidity}/5 · Body ${p.body}/5 · Sweetness ${p.sweetness}/5</p>
    <p><strong>Price &amp; Stock:</strong> ${money(p.price)} per 250g · ${p.stock} bags available</p>
    <p style="margin-top:0.6rem; color:var(--muted);"><strong>Tasting Notes:</strong> ${esc(p.notes)}</p>
  `;
  openAdminModal('blendDetailModal');
}

function editBlend(pid) {
  const p = (adminData.products || []).find(x => Number(x.id) === Number(pid));
  if (!p) return;
  document.getElementById('blendFormTitle').textContent = `Editing: ${p.name}`;
  document.getElementById('cancelEditBtn').style.display = 'inline-flex';
  document.getElementById('prodId').value = p.id;
  document.getElementById('prodCode').value = p.blend_code || '';
  document.getElementById('prodName').value = p.name;
  document.getElementById('prodCategory').value = p.category;
  document.getElementById('prodRoast').value = p.roast_level;
  document.getElementById('prodRoastDate').value = p.roast_date || new Date().toISOString().slice(0, 10);
  document.getElementById('prodOrigin').value = p.origin_region;
  document.getElementById('prodAltitude').value = p.altitude;
  document.getElementById('prodProcess').value = p.process_method;
  document.getElementById('prodPrice').value = p.price;
  document.getElementById('prodStock').value = p.stock;
  document.getElementById('prodAcidity').value = p.acidity;
  document.getElementById('prodBody').value = p.body;
  document.getElementById('prodSweetness').value = p.sweetness;
  document.getElementById('prodImageUrl').value = p.image_url;
  document.getElementById('prodNotes').value = p.notes;
  document.getElementById('prodAllergen').value = p.allergen_info || 'Not specified; contact the roastery to confirm.';
  document.getElementById('blendFormPanel').scrollIntoView({ behavior: 'smooth' });
}

function resetBlendForm() {
  document.getElementById('blendForm').reset();
  document.getElementById('prodId').value = '0';
  document.getElementById('prodRoastDate').value = new Date().toISOString().slice(0, 10);
  document.getElementById('blendFormTitle').textContent = 'Add New Coffee Blend';
  document.getElementById('cancelEditBtn').style.display = 'none';
  const alertEl = document.getElementById('blendFormAlert');
  if (alertEl) alertEl.className = 'alert-box';
}

async function saveBlend(e) {
  e.preventDefault();
  const fd = new FormData();
  fd.append('action', 'save_product');
  fd.append('csrf_token', csrfToken);
  fd.append('product_id', document.getElementById('prodId').value);
  fd.append('blend_code', document.getElementById('prodCode').value.trim());
  fd.append('name', document.getElementById('prodName').value.trim());
  fd.append('category', document.getElementById('prodCategory').value);
  fd.append('roast_level', document.getElementById('prodRoast').value);
  fd.append('roast_date', document.getElementById('prodRoastDate').value);
  fd.append('origin_region', document.getElementById('prodOrigin').value.trim());
  fd.append('altitude', document.getElementById('prodAltitude').value.trim());
  fd.append('process_method', document.getElementById('prodProcess').value.trim());
  fd.append('price', document.getElementById('prodPrice').value);
  fd.append('stock', document.getElementById('prodStock').value);
  fd.append('acidity', document.getElementById('prodAcidity').value);
  fd.append('body', document.getElementById('prodBody').value);
  fd.append('sweetness', document.getElementById('prodSweetness').value);
  fd.append('image_url', document.getElementById('prodImageUrl').value.trim());
  fd.append('notes', document.getElementById('prodNotes').value.trim());
  fd.append('allergen_info', document.getElementById('prodAllergen').value.trim());

  const fileInput = document.getElementById('prodImageFile');
  if (fileInput && fileInput.files[0]) {
    fd.append('image_file', fileInput.files[0]);
  }

  const res = await fetch('api/admin_actions.php', { method: 'POST', body: fd });
  const data = await res.json();
  if (!data.success) {
    showFormAlert('blendFormAlert', data.message, 'error');
    return;
  }
  resetBlendForm();
  showFormAlert('blendFormAlert', data.message, 'success');
  showToast(data.message);
  await fetchAdminDashboard(true);
}

async function promptRestock(pid, name) {
  const val = prompt(`How many fresh 250g bags of "${name}" would you like to add?`, '15');
  if (!val) return;
  const qty = parseInt(val, 10);
  if (isNaN(qty) || qty <= 0) return showToast('Enter a valid positive bag quantity.');

  const res = await fetch('api/admin_actions.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ action: 'restock_product', product_id: pid, add_qty: qty }),
  });
  const data = await res.json();
  showToast(data.message);
  await fetchAdminDashboard(true);
}

async function deleteBlend(pid, name) {
  if (!confirm(`Are you sure you want to delete "${name}" from active inventory?`)) return;
  const res = await fetch('api/admin_actions.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ action: 'delete_product', product_id: pid }),
  });
  const data = await res.json();
  showToast(data.message);
  await fetchAdminDashboard(true);
}

/* Promo Codes */
function renderPromoTable() {
  const tbody = document.getElementById('promoTableBody');
  if (!tbody || !adminData) return;
  const promos = adminData.promos || [];
  tbody.innerHTML = promos.map(pr => {
    const desc = pr.discount_type === 'percent'
      ? `${pr.discount_value}% Off`
      : (pr.discount_type === 'fixed' ? `${money(pr.discount_value)} Off` : 'Free Shipping');
    return `
      <tr>
        <td><strong>${esc(pr.code)}</strong></td>
        <td>${desc}</td>
        <td>${money(pr.min_order)}</td>
        <td>${pr.used_count} / ${Number(pr.max_uses) > 0 ? pr.max_uses : '∞'}</td>
        <td>${esc(pr.expires_at || 'No Expiry')}</td>
        <td><span class="stock-badge ${Number(pr.is_active) ? '' : 'low'}">${Number(pr.is_active) ? 'Active' : 'Paused'}</span></td>
        <td>
          <div class="action-btns">
            <button type="button" class="btn btn-outline btn-sm" onclick="togglePromo(${pr.id})">${Number(pr.is_active) ? 'Pause' : 'Enable'}</button>
            <button type="button" class="btn btn-danger-outline btn-sm" onclick="deletePromo(${pr.id}, '${esc(pr.code)}')">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

async function savePromo(e) {
  e.preventDefault();
  const res = await fetch('api/admin_actions.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({
      action: 'save_promo',
      code: document.getElementById('promoCode').value.trim(),
      discount_type: document.getElementById('promoType').value,
      discount_value: document.getElementById('promoVal').value,
      min_order: document.getElementById('promoMin').value,
      max_uses: document.getElementById('promoMaxUses').value,
      expires_at: document.getElementById('promoExpiry').value,
    }),
  });
  const data = await res.json();
  showToast(data.message);
  if (data.success) {
    e.target.reset();
    await fetchAdminDashboard(true);
  }
}

async function togglePromo(promoId) {
  const res = await fetch('api/admin_actions.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ action: 'toggle_promo', promo_id: promoId }),
  });
  const data = await res.json();
  showToast(data.message);
  await fetchAdminDashboard(true);
}

async function deletePromo(promoId, code) {
  if (!confirm(`Delete promo code "${code}" permanently?`)) return;
  const res = await fetch('api/admin_actions.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ action: 'delete_promo', promo_id: promoId }),
  });
  const data = await res.json();
  showToast(data.message);
  await fetchAdminDashboard(true);
}

/* Customers Page */
function renderCustomersTable() {
  const tbody = document.getElementById('customersTableBody');
  if (!tbody || !adminData) return;
  const q = (document.getElementById('custSearchInput')?.value || '').toLowerCase().trim();
  const rows = (adminData.customers || []).filter(c => {
    if (!q) return true;
    return (
      c.full_name.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      (c.saved_address || '').toLowerCase().includes(q)
    );
  });

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="muted">No matching client accounts.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(c => `
    <tr>
      <td><strong>${esc(c.full_name)}</strong></td>
      <td>${esc(c.email)}<br><small class="muted">${esc(c.phone || 'No phone')}</small></td>
      <td>${esc(c.saved_address || 'Not saved yet')}</td>
      <td>${c.order_count}</td>
      <td><strong>${money(c.total_spent)}</strong></td>
      <td><small class="muted">${esc(c.created_at)}</small></td>
    </tr>
  `).join('');
}

/* Music Manager Page */
function renderMusicTable() {
  const tbody = document.getElementById('musicTableBody');
  if (!tbody || !adminData) return;
  const tracks = adminData.music_tracks || [];
  if (!tracks.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="muted">No audio files uploaded yet. Upload an MP3/WAV/OGG track above.</td></tr>`;
    return;
  }
  tbody.innerHTML = tracks.map(t => `
    <tr>
      <td><strong>${esc(t.title)}</strong></td>
      <td><small class="muted">${esc(t.filename)}</small></td>
      <td>${t.size_mb} MB</td>
      <td><audio controls src="${esc(t.src)}" style="height:32px;"></audio></td>
      <td><button type="button" class="btn btn-danger-outline btn-sm" onclick="deleteMusicTrack('${esc(t.filename)}')">Delete</button></td>
    </tr>
  `).join('');
}

async function uploadMusicTracks(e) {
  e.preventDefault();
  const input = document.getElementById('musicFilesInput');
  if (!input.files.length) return;
  const fd = new FormData();
  fd.append('action', 'upload_music');
  fd.append('csrf_token', csrfToken);
  for (const f of input.files) {
    fd.append('audio_files[]', f);
  }
  const res = await fetch('api/admin_actions.php', { method: 'POST', body: fd });
  const data = await res.json();
  showToast(data.message);
  input.value = '';
  await fetchAdminDashboard(true);
}

async function deleteMusicTrack(filename) {
  if (!confirm(`Remove "${filename}" from the storefront lounge playlist?`)) return;
  const res = await fetch('api/admin_actions.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify({ action: 'delete_music', filename }),
  });
  const data = await res.json();
  showToast(data.message);
  await fetchAdminDashboard(true);
}

function openAdminModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  adminModalReturnFocus = document.activeElement;
  document.getElementById('adminBackdrop')?.classList.add('open');
  modal.classList.add('open');
  requestAnimationFrame(() => {
    const focusable = modal.querySelector('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]');
    (focusable || modal).focus();
  });
}

function closeAdminModals() {
  document.getElementById('adminBackdrop')?.classList.remove('open');
  document.querySelectorAll('.modal').forEach(m => m.classList.remove('open'));
  if (adminModalReturnFocus && adminModalReturnFocus.isConnected) adminModalReturnFocus.focus();
  adminModalReturnFocus = null;
}

document.addEventListener('DOMContentLoaded', async () => {
  document.addEventListener('aurelia-theme-change', () => {
    if (document.body.dataset.page === 'analytics' && adminData) renderAnalyticsPage();
  });

  document.addEventListener('keydown', event => {
    const dialog = document.querySelector('.modal.open');
    if (!dialog) return;
    if (event.key === 'Escape') {
      closeAdminModals();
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
  await fetchAdminDashboard(false);
  setInterval(() => fetchAdminDashboard(true), 15000);
});
