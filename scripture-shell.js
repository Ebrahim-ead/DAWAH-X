/* Shared site navigation and theme controls on the Quran/Hadith readers. */
(function () {
  'use strict';
  var root = document.documentElement, menu = document.getElementById('menu');
  var burger = document.getElementById('burger'), button = document.getElementById('theme-toggle');
  var meta = document.querySelector('meta[name="theme-color"]'), logo = document.querySelector('header.top img.word');
  function paint(light, persist) {
    root.setAttribute('data-theme', light ? 'light' : 'dark');
    if (meta) meta.setAttribute('content', light ? '#f6f5ef' : '#08151a');
    if (logo) logo.setAttribute('src', light ? 'logo-dark.webp' : 'logo.webp');
    var footerLogo = document.querySelector('footer .word');
    if (footerLogo) footerLogo.setAttribute('src', light ? 'logo-dark.webp' : 'logo.webp');
    if (button) { button.setAttribute('aria-pressed', String(light)); button.setAttribute('aria-label', light ? 'রাতের মোডে ফিরে যান' : 'দিনের আলোয় দেখুন'); }
    if (persist) try { localStorage.setItem('dawahx-theme', light ? 'light' : 'dark'); } catch (_) {}
    window.dispatchEvent(new Event('dawahx-themechange'));
  }
  window.dawahxReaderTheme = function (theme) { paint(theme === 'light', true); };
  paint(root.getAttribute('data-theme') === 'light', false);
  var year = document.getElementById('yr');
  if (year) year.textContent = new Date().getFullYear();
  if (button) button.addEventListener('click', function () { paint(root.getAttribute('data-theme') !== 'light', true); });
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  function followSystem() { try { if (!localStorage.getItem('dawahx-theme') && media) paint(media.matches, false); } catch (_) {} }
  if (media && media.addEventListener) media.addEventListener('change', followSystem);
  window.addEventListener('storage', function (e) { if (e.key === 'dawahx-theme') paint(e.newValue ? e.newValue === 'light' : !!(media && media.matches), false); });
  /* The drawer is fixed and hangs below the sticky bar, so it needs the bar's
     real height. The bar is 58–72px depending on the breakpoint; a guessed value
     put the panel a few pixels over the bar's edge on some phones. */
  var topBar = menu && (menu.closest('header.top') || document.querySelector('header.top'));
  function measureBar() {
    if (!topBar) return;
    var h = Math.round(topBar.getBoundingClientRect().height);
    if (h > 0) root.style.setProperty('--topbar-h', h + 'px');
  }
  measureBar();
  window.addEventListener('resize', measureBar, { passive: true });
  function setMenu(open) {
    if (!menu || !burger) return;
    if (open) {
      measureBar();
      /* If the bar ever slides away (the shared smart header), an open drawer
         would ride up with it; pin the bar while the menu is open. */
      if (topBar) topBar.classList.remove('is-away');
    }
    menu.classList.toggle('open', open); document.body.classList.toggle('menu-open', open);
    /* The scrolling element is <html>, so the lock goes there as well — a body
       rule alone never stopped the page from scrolling. */
    root.classList.toggle('menu-open', open);
    burger.setAttribute('aria-expanded', String(open)); burger.setAttribute('aria-label', open ? 'মেনু বন্ধ করুন' : 'মেনু খুলুন');
  }
  if (burger && menu) {
    burger.addEventListener('click', function () { setMenu(!menu.classList.contains('open')); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('pointerdown', function (e) { if (menu.classList.contains('open') && !e.target.closest('#menu,#burger')) setMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.classList.contains('open')) { setMenu(false); burger.focus(); } });
    window.addEventListener('resize', function () { if (window.innerWidth >= 1100 && menu.classList.contains('open')) setMenu(false); });
  }
  /* Eight labels on one line (the dropdown is gone). The bundled Bengali
     font is narrower than the system fallback, so the row is measured and the
     type steps down — never below 12.5px — until the last link clears the
     actions. app.js does the same on the other pages; this copy keeps the
     readers' own shell script-independent of it. */
  if (menu) {
    var fit = function () {
      menu.style.removeProperty('--menu-fit');
      if (window.innerWidth < 1100) return;
      var link = menu.querySelector('a'); if (!link) return;
      var acts = menu.parentElement && menu.parentElement.querySelector('.acts');
      var size = parseFloat(getComputedStyle(link).fontSize) || 15;
      for (var step = 0; step < 16; step += 1) {
        var tight = acts && menu.lastElementChild && menu.lastElementChild.getBoundingClientRect().right > acts.getBoundingClientRect().left - 4;
        var narrow = window.innerWidth >= 1560 && menu.scrollWidth > menu.clientWidth + 1;
        if (!tight && !narrow) break;
        size = Math.max(12.5, size - 0.5);
        menu.style.setProperty('--menu-fit', size + 'px');
        if (size === 12.5) break;
      }
    };
    fit();
    window.addEventListener('resize', fit, { passive: true });
    window.addEventListener('load', fit);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    if (typeof ResizeObserver === 'function') {
      var queued = 0;
      new ResizeObserver(function () {
        if (queued) return;
        queued = requestAnimationFrame(function () { queued = 0; fit(); });
      }).observe(menu.parentElement || menu);
    }
  }
})();
