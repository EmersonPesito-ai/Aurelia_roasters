(function () {
  const storageKey = 'aurelia_theme';
  document.documentElement.dataset.theme = localStorage.getItem(storageKey) === 'light' ? 'light' : 'dark';

  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.querySelector('[data-theme-toggle]');
    if (!toggle) return;

    const icon = toggle.querySelector('i');
    const label = toggle.querySelector('span');

    function updateToggle() {
      const isLight = document.documentElement.dataset.theme === 'light';
      const nextTheme = isLight ? 'dark' : 'light';
      icon.className = `fa-solid ${isLight ? 'fa-moon' : 'fa-sun'}`;
      label.textContent = `${nextTheme === 'light' ? 'Light' : 'Dark'} Mode`;
      toggle.setAttribute('aria-label', `Switch to ${nextTheme} mode`);
      toggle.setAttribute('aria-pressed', String(isLight));
      toggle.title = `Switch to ${nextTheme} mode`;
    }

    toggle.addEventListener('click', () => {
      const nextTheme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
      document.documentElement.dataset.theme = nextTheme;
      localStorage.setItem(storageKey, nextTheme);
      updateToggle();
      document.dispatchEvent(new Event('aurelia-theme-change'));
    });

    updateToggle();
  });
}());
