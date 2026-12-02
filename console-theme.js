/* Day/night for the owner's two console pages.
 *
 * The site already has one switch: effects.js writes the reader's choice into
 * localStorage under `dawahx-theme`, and every page's head reads it before the
 * first paint. The console follows the same key, so a choice made on the site
 * holds in the panel and the other way round — no second preference, no second
 * source of truth.
 *
 * This file touches nothing but the theme: no secret, no session, no network.
 * The console scripts stay free of web storage, which is one of the promises the
 * regression tests hold them to.
 */
(() => {
  'use strict';
  const KEY = 'dawahx-theme';
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');

  function paint(light) {
    root?.setAttribute('data-theme', light ? 'light' : 'dark');
    if (meta) meta.setAttribute('content', light ? '#f6f5ef' : '#08151a');
    for (const button of document.querySelectorAll('[data-admin-theme]')) {
      button.setAttribute('aria-pressed', light ? 'true' : 'false');
      button.setAttribute('aria-label', light ? 'রাতের মোডে ফিরে যান' : 'দিনের আলোয় দেখুন');
    }
  }

  paint(root?.getAttribute('data-theme') === 'light');

  for (const button of document.querySelectorAll('[data-admin-theme]')) {
    button.addEventListener('click', () => {
      const next = root?.getAttribute('data-theme') !== 'light';
      paint(next);
      try { localStorage.setItem(KEY, next ? 'light' : 'dark'); } catch (_) { /* private mode */ }
    });
  }
})();
