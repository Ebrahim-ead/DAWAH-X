/* A small three-dimensional scene behind the password gate, drawn on a plain
 * canvas with no library and no network. It is decorative: the password field
 * works with it removed, and it stops itself for reduced motion, in a hidden
 * tab, or on a device too narrow to spare the frames.
 *
 * What it draws: a slowly turning wireframe globe (the site) surrounded by a
 * ring of orbiting nodes (the articles), seen through a perspective camera. The
 * pointer tilts the whole scene slightly, so moving toward the password field
 * feels like stepping into the page.
 */
(() => {
  'use strict';
  const canvas = document.getElementById('admin-gate-3d');
  if (!canvas || !canvas.getContext) return;
  const gateWrap = canvas.parentElement;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;

  const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduceMotion = !!(motionQuery && motionQuery.matches);

  const GOLD = [245, 184, 28];
  const TEAL = [40, 203, 177];
  const NODES = 14;
  const LAT = 7;      // latitude rings
  const LON = 12;     // longitude lines

  let width = 0, height = 0, dpr = 1;
  let raf = 0, running = false, t = 0;
  let tiltX = 0, tiltY = 0, targetX = 0, targetY = 0;

  function resize() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.round(box.width);
    height = Math.round(box.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // A tiny perspective projection: rotate, then divide by depth.
  function project(x, y, z, scale) {
    const cy = Math.cos(tiltY), sy = Math.sin(tiltY);
    const cx = Math.cos(tiltX), sx = Math.sin(tiltX);
    const x1 = x * cy - z * sy;
    const z1 = x * sy + z * cy;
    const y1 = y * cx - z1 * sx;
    const z2 = y * sx + z1 * cx;
    const depth = 3.2 + z2;
    const k = (scale * 3.2) / Math.max(depth, 0.35);
    return {
      x: width / 2 + x1 * k,
      y: height / 2 + y1 * k,
      depth: z2,
      scale: k,
    };
  }

  function rgba(colour, alpha) {
    return 'rgba(' + colour[0] + ',' + colour[1] + ',' + colour[2] + ',' + alpha.toFixed(3) + ')';
  }

  function draw(now) {
    const dt = Math.min(32, now - (draw.last || now));
    draw.last = now;
    t += dt * 0.00035;

    const radius = Math.min(width, height) * 0.19;
    const zoom = Math.min(width, height) * 0.33;
    // ease the pointer tilt towards its target
    tiltX += (targetX - tiltX) * 0.06;
    tiltY += (targetY - tiltY) * 0.06;

    ctx.clearRect(0, 0, width, height);

    // --- the globe: latitude rings plus meridian lines, back to front ---
    const spins = t * 1.6;
    const segments = 48;
    for (let i = 1; i < LAT; i++) {
      const phi = (i / LAT) * Math.PI;
      const r = radius * Math.sin(phi);
      const y = radius * Math.cos(phi);
      let prev = null;
      for (let s = 0; s <= segments; s++) {
        const a = (s / segments) * Math.PI * 2 + spins;
        const p = project(Math.cos(a) * r, y, Math.sin(a) * r, zoom);
        if (prev) {
          const light = (p.depth + 1) / 2;               // front brighter than back
          ctx.strokeStyle = rgba(i % 2 ? TEAL : GOLD, 0.06 + light * 0.32);
          ctx.lineWidth = 0.8 + light * 0.6;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
        prev = p;
      }
    }
    for (let m = 0; m < LON; m++) {
      const a = (m / LON) * Math.PI * 2;
      let prev = null;
      for (let s = 0; s <= segments; s++) {
        const phi = (s / segments) * Math.PI;
        const x = Math.sin(phi) * Math.cos(a + spins) * radius;
        const z = Math.sin(phi) * Math.sin(a + spins) * radius;
        const y = Math.cos(phi) * radius;
        const p = project(x, y, z, zoom);
        if (prev) {
          const light = (p.depth + 1) / 2;
          ctx.strokeStyle = rgba(GOLD, 0.05 + light * 0.16);
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
        prev = p;
      }
    }

    // --- orbiting nodes, sorted so the near ones are drawn last ---
    const points = [];
    for (let n = 0; n < NODES; n++) {
      const a = (n / NODES) * Math.PI * 2 + t * 2.4;
      const ring = radius * (1.45 + (n % 3) * 0.17);
      const y = Math.sin(a * 1.7 + n) * radius * 0.42;
      const p = project(Math.cos(a) * ring, y, Math.sin(a) * ring, zoom);
      points.push({ p, near: n % 4 === 0 });
    }
    points.sort((a, b) => a.p.depth - b.p.depth);
    for (const { p, near } of points) {
      const light = (p.depth + 2.2) / 4.4;
      const size = Math.max(0.7, p.scale * (near ? 0.028 : 0.017));
      const colour = near ? GOLD : TEAL;
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, size * 5);
      glow.addColorStop(0, rgba(colour, 0.5 + light * 0.45));
      glow.addColorStop(1, rgba(colour, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, size * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(colour, 0.55 + light * 0.45);
      ctx.beginPath();
      ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
      ctx.fill();
    }

    // --- a soft core, so the globe reads as a lit object ---
    const core = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, radius * 1.5);
    core.addColorStop(0, rgba(GOLD, 0.1));
    core.addColorStop(0.55, rgba(TEAL, 0.05));
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, radius * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function frame(now) {
    if (!running) return;
    // Paint first, then ask for the next frame: a throttled or paused
    // requestAnimationFrame must never leave the canvas blank.
    draw(now);
    if (running) raf = requestAnimationFrame(frame);
  }

  function start() {
    if (running || reduceMotion) return;
    if (width === 0) return;
    running = true;
    draw.last = 0;
    draw(performance.now());
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  // A single still frame, for reduced motion and for the no-WebGL case.
  function paintOnce() {
    running = true;
    draw.last = 0;
    draw(performance.now());
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function paint() {
    if (reduceMotion) {
      stop();
      paintOnce();
      return;
    }
    start();
  }

  function onPointer(event) {
    if (!gateWrap) return;
    const box = gateWrap.getBoundingClientRect();
    const x = (event.clientX - box.left) / Math.max(box.width, 1) - 0.5;
    const y = (event.clientY - box.top) / Math.max(box.height, 1) - 0.5;
    targetY = Math.max(-0.5, Math.min(0.5, x * 0.7));
    targetX = Math.max(-0.5, Math.min(0.5, y * 0.55));
  }

  function resetPointer() {
    targetX = 0;
    targetY = 0;
  }

  resize();
  paint();

  if ('ResizeObserver' in window) {
    new ResizeObserver(() => { resize(); if (reduceMotion) paintOnce(); }).observe(canvas);
  } else {
    window.addEventListener('resize', () => { resize(); if (reduceMotion) paintOnce(); });
  }

  gateWrap?.addEventListener('pointermove', onPointer, { passive: true });
  gateWrap?.addEventListener('pointerleave', resetPointer, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else paint();
  });

  const onMotionChange = () => {
    reduceMotion = !!(motionQuery && motionQuery.matches);
    paint();
  };
  if (motionQuery) {
    if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotionChange);
    else if (motionQuery.addListener) motionQuery.addListener(onMotionChange);
  }

  // A gate that is already unlocked needs no backdrop.
  const gate = document.getElementById('admin-gate');
  gate?.addEventListener('submit', () => {
    const panel = document.getElementById('admin-panel');
    window.setTimeout(() => {
      if (panel && !panel.hidden) canvas.style.opacity = '0.22';
    }, 700);
  });
})();
