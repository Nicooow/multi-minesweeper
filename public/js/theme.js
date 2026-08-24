(() => {
  'use strict';

  const META = document.querySelector('meta[name="theme-color"]');
  const COLORS = { dark: '#0b1020', light: '#f2f5fa' };

  function current() {
    return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  }

  function refresh() {
    const light = current() === 'light';
    // L'icône propose la destination : soleil en sombre, lune en clair.
    document.querySelectorAll('[data-theme-toggle]').forEach((b) => {
      b.textContent = light ? '🌙' : '☀️';
    });
    if (META) META.content = COLORS[current()];
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme-toggle]');
    if (!b) return;
    const next = current() === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('dm-theme', next); } catch {}
    refresh();
  });

  refresh();
})();
