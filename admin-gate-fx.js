/* The sign-in card's motion, built the way the owner's reference login screen
   is built: a 3-D lock, orbit rings, a conic edge, a scanning line, a tiled
   card of drifting digits, glass cubes on the card, a card that leans with the
   pointer, and a particle burst the instant the password is accepted.

   Everything here is decoration. It reads no secret, stores nothing, sends no
   request, and never runs when the reader asked for reduced motion. The console
   itself (admin.js) owns the password: this file only listens for the moment it
   says the door is open. */
(function () {
  'use strict';

  var gate = document.getElementById('admin-gate');
  if (!gate) return;
  var wrap = gate.closest('.admin-gate-wrap') || gate;
  var lock = gate.querySelector('[data-ad-gate-lock]');
  var burstCanvas = gate.querySelector('[data-ad-gate-burst]');
  var showButton = gate.querySelector('[data-ad-gate-show]');
  var password = document.getElementById('admin-password');
  var rainCanvas = gate.querySelector('.ad-gate-rain');
  var motion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduce = function () { return Boolean(motion && motion.matches); };
  /* The sign-in scene is a still picture now (the owner asked for the motion to
     go). `still()` is the one switch every loop asks: with it on, the canvases
     draw a single frame and their loops exit, so an idle console costs no CPU at
     all. It is deliberately not the reduced-motion flag: a reader who never
     asked for reduced motion still gets a still door. */
  var still = function () { return true; };
  var frames = { rain: 0, burst: 0, globe: 0 };

  /* --- show / hide the password ------------------------------------------- */
  if (showButton && password) {
    showButton.addEventListener('click', function () {
      var shown = password.type === 'text';
      password.type = shown ? 'password' : 'text';
      showButton.setAttribute('aria-pressed', shown ? 'false' : 'true');
      showButton.setAttribute('aria-label', shown ? 'পাসওয়ার্ড দেখুন' : 'পাসওয়ার্ড লুকান');
      password.focus({ preventScroll: true });
    });
  }

  /* --- the card leans with the pointer ------------------------------------ */
  if (wrap && window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    var lean = function (event) {
      if (reduce()) return;
      var box = wrap.getBoundingClientRect();
      if (!box.width || !box.height) return;
      var x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) - 0.5;
      var y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)) - 0.5;
      wrap.classList.add('is-tilting');
      wrap.style.setProperty('--ad-tilt-y', (x * 7).toFixed(2) + 'deg');
      wrap.style.setProperty('--ad-tilt-x', (-y * 5).toFixed(2) + 'deg');
    };
    var settle = function () {
      wrap.classList.remove('is-tilting');
      wrap.style.setProperty('--ad-tilt-y', '0deg');
      wrap.style.setProperty('--ad-tilt-x', '0deg');
    };
    wrap.addEventListener('pointermove', lean);
    wrap.addEventListener('pointerleave', settle);
    wrap.addEventListener('pointerup', settle);
  }

  /* --- the 3-D scene follows the pointer, one layer at a time ---------------
     The lock, the rings and the shard lattice each move by a different amount,
     which is what makes the card read as depth rather than as a picture. It is
     pointer-only decoration: nothing here touches the password or the request. */
  var depth = gate.querySelector('.ad-gate-depth');
  var shards = gate.querySelector('.ad-gate-shards');
  if (depth && shards && window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    /* One frame at a time. The handler used to write six custom properties on
       every pointermove — up to 120 times a second on a 120Hz screen — and each
       write invalidated a layer that the compositor then had to re-transform.
       Now the newest pointer position waits for the next frame, and a frame
       that has not painted yet is not followed by another write. */
    var pending = null;
    var parallax = function (event) {
      pending = event;
      if (parallax.queued) return;
      parallax.queued = true;
      window.requestAnimationFrame(function () {
        parallax.queued = false;
        var e = pending;
        if (!e) return;
        parallax.write(e);
      });
    };
    parallax.write = function (event) {
      if (reduce()) return;
      var box = gate.getBoundingClientRect();
      if (!box.width || !box.height) return;
      var px = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) - 0.5;
      var py = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)) - 0.5;
      gate.classList.add('is-parallax');
      gate.style.setProperty('--ad-depth-x', (px * 26).toFixed(2) + 'px');
      gate.style.setProperty('--ad-depth-y', (py * 20).toFixed(2) + 'px');
      gate.style.setProperty('--ad-depth-rx', (-py * 12).toFixed(2) + 'deg');
      gate.style.setProperty('--ad-depth-ry', (px * 16).toFixed(2) + 'deg');
    };
    var resetParallax = function () {
      pending = null;
      gate.classList.remove('is-parallax');
      gate.style.setProperty('--ad-depth-x', '0px');
      gate.style.setProperty('--ad-depth-y', '0px');
      gate.style.setProperty('--ad-depth-rx', '0deg');
      gate.style.setProperty('--ad-depth-ry', '0deg');
    };
    gate.addEventListener('pointermove', parallax);
    gate.addEventListener('pointerleave', resetParallax);
    gate.addEventListener('pointerup', resetParallax);
    // A failed attempt shakes the card; the scene answers with a short recoil.
    var recoil = function () {
      if (reduce()) return;
      gate.classList.remove('is-recoil');
      void gate.offsetWidth;
      gate.classList.add('is-recoil');
      window.setTimeout(function () { gate.classList.remove('is-recoil'); }, 900);
    };
    document.addEventListener('dawahx:locked', recoil);
  }

  /* --- the vault, the lattice and the stars lean too ----------------------- */
  /* The room already turns on its own; this only makes the pointer shift it a
     little more than the rings, so the eye reads near, middle and far. It is
     pointer-only and it never runs under reduced motion. */
  var vault = gate.querySelector('.ad-gate-vault');
  var nodes = gate.querySelector('.ad-gate-nodes');
  var stars = gate.querySelector('.ad-gate-stars');
  if (vault && gate.classList && window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    var deepPending = null;
    var deep = function (event) {
      deepPending = event;
      if (deep.queued) return;
      deep.queued = true;
      window.requestAnimationFrame(function () {
        deep.queued = false;
        deep.write(deepPending);
      });
    };
    deep.write = function (event) {
      if (!event || reduce()) return;
      var box = gate.getBoundingClientRect();
      if (!box.width || !box.height) return;
      var px = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) - 0.5;
      var py = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)) - 0.5;
      // the room is the furthest layer: it moves least
      vault.style.setProperty('--ad-vault-x', (px * 10).toFixed(2) + 'px');
      vault.style.setProperty('--ad-vault-y', (py * 8).toFixed(2) + 'px');
      if (nodes) {
        nodes.style.setProperty('--ad-vault-x', (px * -18).toFixed(2) + 'px');
        nodes.style.setProperty('--ad-vault-y', (py * -14).toFixed(2) + 'px');
      }
      if (stars) {
        stars.style.setProperty('--ad-vault-x', (px * 30).toFixed(2) + 'px');
        stars.style.setProperty('--ad-vault-y', (py * 24).toFixed(2) + 'px');
      }
    };
    var deepReset = function () {
      deepPending = null;
      for (var el of [vault, nodes, stars]) {
        if (!el) continue;
        el.style.setProperty('--ad-vault-x', '0px');
        el.style.setProperty('--ad-vault-y', '0px');
      }
    };
    gate.addEventListener('pointermove', deep);
    gate.addEventListener('pointerleave', deepReset);
    gate.addEventListener('pointerup', deepReset);
  }

  /* --- the orrery leans with the pointer too -------------------------------- */
  /* The orbits turn on their own; this only shifts the whole instrument, so the
     near moons and the far ones separate as the hand moves. Decoration only. */
  var orrery = gate.querySelector('.ad-gate-orrery');
  var monoliths = gate.querySelector('.ad-gate-monoliths');
  var shell = gate.querySelector('.ad-gate-shell');
  if (orrery && window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    var insPending = null;
    var instrument = function (event) {
      insPending = event;
      if (instrument.queued) return;
      instrument.queued = true;
      window.requestAnimationFrame(function () {
        instrument.queued = false;
        instrument.write(insPending);
      });
    };
    instrument.write = function (event) {
      if (!event || reduce()) return;
      var box = gate.getBoundingClientRect();
      if (!box.width || !box.height) return;
      var px = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) - 0.5;
      var py = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)) - 0.5;
      orrery.style.setProperty('--ad-ory-x', (px * 16).toFixed(2) + 'px');
      orrery.style.setProperty('--ad-ory-y', (py * 12).toFixed(2) + 'px');
      orrery.style.setProperty('--ad-ory-tilt', (px * 10).toFixed(2) + 'deg');
      if (monoliths) {
        monoliths.style.setProperty('--ad-ory-x', (px * -24).toFixed(2) + 'px');
        monoliths.style.setProperty('--ad-ory-y', (py * -18).toFixed(2) + 'px');
      }
      if (shell) {
        shell.style.setProperty('--ad-ory-x', (px * 8).toFixed(2) + 'px');
        shell.style.setProperty('--ad-ory-y', (py * 6).toFixed(2) + 'px');
      }
    };
    var instrumentReset = function () {
      insPending = null;
      for (var el of [orrery, monoliths, shell]) {
        if (!el) continue;
        el.style.setProperty('--ad-ory-x', '0px');
        el.style.setProperty('--ad-ory-y', '0px');
      }
      orrery.style.setProperty('--ad-ory-tilt', '0deg');
    };
    gate.addEventListener('pointermove', instrument);
    gate.addEventListener('pointerleave', instrumentReset);
    gate.addEventListener('pointerup', instrumentReset);
  }

  /* --- the dotted globe on the left of the screen -------------------------- */
  var globeCanvas = document.querySelector('[data-ad-gate-globe]');
  var globe = globeCanvas && globeCanvas.getContext ? globeCanvas.getContext('2d') : null;
  if (globe) {
    var POINTS = 720;
    var points = [];
    var sizeGlobe = function () {
      var ratio = Math.min(2, window.devicePixelRatio || 1);
      var side = Math.max(1, Math.round(globeCanvas.clientWidth || 240));
      globeCanvas.width = Math.round(side * ratio);
      globeCanvas.height = Math.round(side * ratio);
      globe.setTransform(ratio, 0, 0, ratio, 0, 0);
      return side;
    };
    var side = sizeGlobe();
    for (var p = 0; p < POINTS; p += 1) {
      var y = 1 - 2 * (p + 0.5) / POINTS;
      var r = Math.sqrt(Math.max(0, 1 - y * y));
      var t = p * 2.399963;
      points.push([Math.cos(t) * r, y, Math.sin(t) * r]);
    }
    var spin = 0;
    var drawGlobe = function () {
      var mid = side / 2;
      var radius = side * 0.38;
      globe.clearRect(0, 0, side, side);
      var wash = globe.createRadialGradient(mid, mid, radius * 0.12, mid, mid, radius);
      wash.addColorStop(0, 'rgba(34,211,166,.26)');
      wash.addColorStop(1, 'rgba(34,211,166,.02)');
      globe.fillStyle = wash;
      globe.beginPath(); globe.arc(mid, mid, radius, 0, Math.PI * 2); globe.fill();
      globe.strokeStyle = 'rgba(246,196,83,.34)'; globe.lineWidth = 1.4;
      globe.beginPath(); globe.arc(mid, mid, radius, 0, Math.PI * 2); globe.stroke();
      var cos = Math.cos(spin);
      var sin = Math.sin(spin);
      for (var i = 0; i < points.length; i += 1) {
        var point = points[i];
        var px = point[0] * cos + point[2] * sin;
        var pz = -point[0] * sin + point[2] * cos;
        var depth = (pz + 1) / 2;
        globe.fillStyle = depth > 0.5
          ? 'rgba(255,213,106,' + (0.12 + depth * 0.8).toFixed(2) + ')'
          : 'rgba(34,211,166,' + (0.1 + depth * 0.75).toFixed(2) + ')';
        var dot = 0.9 + depth * 1.5;
        globe.fillRect(mid + px * radius, mid + point[1] * radius, dot, dot);
      }
      // the tilted orbit the reference draws across the globe
      globe.strokeStyle = 'rgba(246,196,83,.65)'; globe.lineWidth = 1.6;
      globe.beginPath(); globe.ellipse(mid, mid + side * 0.04, radius * 1.16, radius * 0.28, -0.18, 0, Math.PI * 2); globe.stroke();
      spin += 0.006;
      /* A hidden globe (the signed-out page no longer draws one) has no box and
         nothing to show: stop the loop instead of painting 60 frames a second
         into an element the layout gives no size. */
      frames.globe = globeCanvas.clientWidth ? window.requestAnimationFrame(drawGlobe) : 0;
    };
    var globeTick = function () {
      if (frames.globe) { window.cancelAnimationFrame(frames.globe); frames.globe = 0; }
      if (reduce() || still() || document.hidden) { drawGlobeStill(); return; }
      drawGlobe();
    };
    var drawGlobeStill = function () {
      // one still frame, so the globe is present under reduced motion too
      var mid = side / 2;
      var radius = side * 0.38;
      globe.clearRect(0, 0, side, side);
      globe.strokeStyle = 'rgba(246,196,83,.34)'; globe.lineWidth = 1.4;
      globe.beginPath(); globe.arc(mid, mid, radius, 0, Math.PI * 2); globe.stroke();
      for (var i = 0; i < points.length; i += 1) {
        var point = points[i];
        var depth = (point[2] + 1) / 2;
        globe.fillStyle = 'rgba(34,211,166,' + (0.12 + depth * 0.6).toFixed(2) + ')';
        globe.fillRect(mid + point[0] * radius, mid + point[1] * radius, 1.2, 1.2);
      }
    };
    globeTick();
    /* The globe is only drawn on a wide screen. When the window grows back past
       that breakpoint the canvas has a box again, so it is measured and the
       loop restarted instead of staying blank. */
    window.addEventListener('resize', function () {
      side = sizeGlobe();
      if (reduce()) drawGlobeStill();
      else if (!frames.globe && globeCanvas.clientWidth) globeTick();
    }, { passive: true });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && !frames.globe && globeCanvas.clientWidth) globeTick();
    });
    if (motion && motion.addEventListener) motion.addEventListener('change', globeTick);
  }

  /* --- dust rising through the scene --------------------------------------- */
  var dust = document.querySelectorAll('.ad-gate-dust i');
  for (var d = 0; d < dust.length; d += 1) {
    var grain = dust[d];
    var size = 1 + Math.random() * 3;
    grain.style.left = (Math.random() * 100).toFixed(2) + '%';
    grain.style.width = size.toFixed(1) + 'px';
    grain.style.height = size.toFixed(1) + 'px';
    grain.style.opacity = (0.25 + size / 6).toFixed(2);
    grain.style.filter = size > 3 ? 'blur(1.4px)' : 'none';
    grain.style.animationDuration = (9 + Math.random() * 13).toFixed(1) + 's';
    grain.style.animationDelay = '-' + (Math.random() * 20).toFixed(1) + 's';
    grain.style.setProperty('--dx', ((Math.random() - 0.5) * 150).toFixed(0) + 'px');
  }

  /* --- the card of drifting digits ---------------------------------------- */
  var rain = rainCanvas && rainCanvas.getContext ? rainCanvas.getContext('2d') : null;
  if (rain) {
    var step = 15;
    var columns = [];
    var sizeRain = function () {
      // The card can be mid-animation, so its layout size is the only stable
      // measure: a bounding box goes to zero at the edge of a transform.
      var ratio = Math.min(2, window.devicePixelRatio || 1);
      rainCanvas.width = Math.max(1, Math.round(gate.clientWidth * ratio));
      rainCanvas.height = Math.max(1, Math.round(gate.clientHeight * ratio));
      rain.setTransform(ratio, 0, 0, ratio, 0, 0);
      var count = Math.ceil(gate.clientWidth / (step * 1.6));
      columns = [];
      for (var i = 0; i < count; i += 1) columns.push(Math.random() * -40);
    };
    var drawRain = function () {
      var width = rainCanvas.width / (Math.min(2, window.devicePixelRatio || 1));
      var height = rainCanvas.height / (Math.min(2, window.devicePixelRatio || 1));
      rain.clearRect(0, 0, width, height);
      rain.font = '13px ui-monospace,SFMono-Regular,Menlo,monospace';
      for (var i = 0; i < columns.length; i += 1) {
        var y = columns[i] * step;
        if (y > -step && y < height + step) {
          rain.fillStyle = Math.random() > 0.9 ? 'rgba(255,224,154,.65)' : 'rgba(34,211,166,.32)';
          rain.fillText(Math.random() > 0.5 ? '১' : '০', i * step * 1.6 + 6, y);
        }
        if (y > height) columns[i] = Math.random() * -30;
        columns[i] += 0.45;
      }
    };
    var rainTick = function () {
      if (reduce() || document.hidden) { frames.rain = 0; return; }
      drawRain();
      frames.rain = window.setTimeout(function () { frames.rain = 0; rainTick(); }, 90);
    };
    sizeRain();
    /* One frame of digital rain, drawn once, and the timer loop never starts. */
    if (still()) drawRain();
    else if (!reduce()) rainTick();
    if (motion && motion.addEventListener) {
      motion.addEventListener('change', function () {
        if (reduce() && frames.rain) { window.clearTimeout(frames.rain); frames.rain = 0; }
        else if (!reduce() && !frames.rain && !still()) rainTick();
      });
    }
    window.addEventListener('resize', function () { sizeRain(); if (reduce()) drawRain(); }, { passive: true });
    if (reduce()) drawRain();
  }

  /* --- the particle burst when the door opens ------------------------------ */
  var burst = function () {
    if (!burstCanvas || reduce() || !burstCanvas.getContext) return;
    var context = burstCanvas.getContext('2d');
    if (!context) return;
    var ratio = Math.min(2, window.devicePixelRatio || 1);
    var width = gate.clientWidth;
    var height = gate.clientHeight;
    burstCanvas.width = Math.max(1, Math.round(width * ratio));
    burstCanvas.height = Math.max(1, Math.round(height * ratio));
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    var centreX = width / 2;
    var centreY = 70;
    var colours = ['#f5b81c', '#ffd56a', '#22d3a6', '#ffe9a8'];
    var pieces = [];
    // 150 pieces on a sphere, each with real depth — the reference's burst.
    for (var i = 0; i < 150; i += 1) {
      var azimuth = Math.random() * Math.PI * 2;
      var polar = Math.acos(2 * Math.random() - 1);
      var speed = 1.8 + Math.random() * 5.2;
      pieces.push({
        x: 0, y: 0, z: 0,
        vx: Math.sin(polar) * Math.cos(azimuth) * speed,
        vy: Math.sin(polar) * Math.sin(azimuth) * speed,
        vz: Math.cos(polar) * speed,
        life: 1,
        colour: colours[i % colours.length],
        radius: 1 + Math.random() * 1.8,
      });
    }
    var shock = 0;
    var tick = function () {
      context.clearRect(0, 0, width, height);
      var alive = 0;
      // the shockwave: one ring that outgrows the card and thins out
      if (shock < 1) {
        shock += 0.028;
        var ringRadius = 26 + shock * Math.max(width, height) * 0.75;
        context.globalAlpha = Math.max(0, 0.55 * (1 - shock));
        context.strokeStyle = '#ffe9a8';
        context.lineWidth = Math.max(1, 5 * (1 - shock));
        context.beginPath();
        context.arc(centreX, centreY, ringRadius, 0, Math.PI * 2);
        context.stroke();
        context.globalAlpha = 1;
        alive += 1;
      }
      for (var i = 0; i < pieces.length; i += 1) {
        var piece = pieces[i];
        if (piece.life <= 0) continue;
        piece.x += piece.vx;
        piece.y += piece.vy;
        piece.z += piece.vz;
        piece.vy += 0.1;
        piece.vx *= 0.985;
        piece.vz *= 0.985;
        piece.life -= 0.011;
        if (piece.life <= 0) continue;
        alive += 1;
        // nearer pieces are bigger, so the burst reads as a sphere, not a disc
        var scale = 600 / Math.max(120, 600 - piece.z);
        context.globalAlpha = Math.max(0, piece.life);
        context.fillStyle = piece.colour;
        context.shadowColor = piece.colour;
        context.shadowBlur = 8;
        context.beginPath();
        context.arc(centreX + piece.x * scale, centreY + piece.y * scale, piece.radius * scale, 0, Math.PI * 2);
        context.fill();
        context.shadowBlur = 0;
      }
      context.globalAlpha = 1;
      if (alive) frames.burst = window.requestAnimationFrame(tick);
      else { frames.burst = 0; context.clearRect(0, 0, width, height); }
    };
    if (frames.burst) window.cancelAnimationFrame(frames.burst);
    frames.burst = window.requestAnimationFrame(tick);
  };

  /* --- the door opening --------------------------------------------------- */
  var closing = 0;
  var openDoor = function () {
    // Give the burst something to be drawn on before the desk is dismissed.
    if (!reduce()) {
      document.body.setAttribute('data-ad-gate-closing', '');
      window.clearTimeout(closing);
      closing = window.setTimeout(function () {
        document.body.removeAttribute('data-ad-gate-closing');
        if (frames.burst) { window.cancelAnimationFrame(frames.burst); frames.burst = 0; }
      }, 1500);
    }
    if (!lock) return;
    lock.classList.add('is-open');
    gate.classList.add('is-granted');
    if (!reduce()) {
      // Re-run the pulse and the sweep on every grant, not just the first.
      gate.classList.remove('is-granted');
      void gate.offsetWidth;
      gate.classList.add('is-granted');
    }
    burst();
  };
  var closeDoor = function () {
    if (lock) lock.classList.remove('is-open');
    gate.classList.remove('is-granted');
    gate.classList.remove('is-recoil');
    var clearContext = burstCanvas && burstCanvas.getContext ? burstCanvas.getContext('2d') : null;
    if (clearContext) clearContext.clearRect(0, 0, burstCanvas.width, burstCanvas.height);
  };

  document.addEventListener('dawahx:unlocked', openDoor);
  document.addEventListener('dawahx:locked', closeDoor);
  if (password) password.addEventListener('input', function () {
    if (!document.documentElement.hasAttribute('data-admin-auth') ||
      document.documentElement.getAttribute('data-admin-auth') !== 'in') closeDoor();
  });
  // A resumed tab can already be signed in before this file runs.
  if (document.documentElement.getAttribute('data-admin-auth') === 'in') openDoor();
})();
