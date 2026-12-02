/* A quiet, wide horizon behind the bottom of the sign-in card — drawn on a
 * plain 2D canvas, with no library and no network.
 *
 * Why this shape: an earlier version drew a rotating wireframe globe, which
 * read as clutter behind a small form. This draws what the rest of the site
 * already suggests — two soft layered ridges under a faint gold light — so the
 * card sits on a horizon instead of in front of a diagram.
 *
 * The scene is decorative. The password field works with this file removed. It
 * paints one still frame for `prefers-reduced-motion`, stops in a hidden tab,
 * and never runs on a very narrow screen where the frames are not worth it.
 */
(() => {
  'use strict';
  const canvas = document.getElementById('admin-gate-3d');
  if (!canvas || !canvas.getContext) return;
  // The horizon is decoration. A browser that refuses a 2D context (or a page
  // rendered without one) must simply show the card without it, never log an
  // uncaught error.
  let ctx = null;
  try {
    ctx = canvas.getContext('2d', { alpha: true });
  } catch (_) {
    return;
  }
  if (!ctx) return;

  const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduceMotion = !!(motionQuery && motionQuery.matches);

  const GOLD = [245, 184, 28];
  const TEAL = [47, 211, 182];

  let width = 0, height = 0, dpr = 1;
  let raf = 0, running = false, t = 0, last = 0;

  function resize() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.round(box.width);
    height = Math.round(box.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')';

  // One soft ridge: a very shallow sine, filled down to the bottom edge, with a
  // glowing line along its crest. `phase` drifts slowly, so the ridge breathes
  // rather than spins.
  function ridge(baseY, amplitude, phase, colour, alpha, line) {
    const step = Math.max(6, Math.round(width / 48));
    ctx.beginPath();
    ctx.moveTo(-step, height);
    for (let x = -step; x <= width + step; x += step) {
      const y = baseY + Math.sin(x / (width * 0.22) + phase) * amplitude;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width + step, height);
    ctx.closePath();
    ctx.fillStyle = rgba(colour, alpha);
    ctx.fill();

    if (!line) return;
    ctx.beginPath();
    for (let x = -step; x <= width + step; x += step) {
      const y = baseY + Math.sin(x / (width * 0.22) + phase) * amplitude;
      if (x === -step) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = rgba(colour, line);
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }

  function draw(now) {
    if (!width || !height) return;
    if (last) t += Math.min(40, now - last) * 0.00022;
    last = now;

    ctx.clearRect(0, 0, width, height);

    // A faint gold light low and right of centre, like a lamp behind the card.
    const glow = ctx.createRadialGradient(width * 0.72, height * 0.62, 0, width * 0.72, height * 0.62, Math.max(width, height) * 0.6);
    glow.addColorStop(0, rgba(GOLD, 0.16));
    glow.addColorStop(0.55, rgba(GOLD, 0.05));
    glow.addColorStop(1, rgba(GOLD, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // Far ridge (teal, quiet), then the near ridge (gold, brighter crest).
    ridge(height * 0.72, height * 0.09, t * 0.6 + 1.2, TEAL, 0.09, 0.34);
    ridge(height * 0.86, height * 0.07, t * 0.45, GOLD, 0.11, 0.5);
  }

  function frame(now) {
    draw(now);
    if (running) raf = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    if (!resize()) return;
    running = true;
    last = 0;
    // Paint once before waiting for the first frame: a throttled or paused
    // rAF must never leave an empty strip behind the card.
    draw(16);
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  // Reduced motion: exactly one still frame and no loop.
  if (reduceMotion) {
    if (resize()) draw(16);
    return;
  }

  // The scene is worth no frames on a very narrow screen, where the card fills
  // the width and the ridges are barely visible.
  if (window.innerWidth && window.innerWidth < 360) {
    if (resize()) draw(16);
    return;
  }

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => { if (!running) { if (resize()) draw(16); } else resize(); }).observe(canvas);
  } else if (window.addEventListener) {
    window.addEventListener('resize', () => { if (!running) { if (resize()) draw(16); } else resize(); });
  }

  if (document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop(); else start();
    });
  }

  start();
})();
