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
  var frames = { rain: 0, burst: 0 };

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
    if (!reduce()) rainTick();
    if (motion && motion.addEventListener) {
      motion.addEventListener('change', function () {
        if (reduce() && frames.rain) { window.clearTimeout(frames.rain); frames.rain = 0; }
        else if (!reduce() && !frames.rain) rainTick();
      });
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && frames.rain) { window.clearTimeout(frames.rain); frames.rain = 0; }
      if (!document.hidden && !frames.rain && !reduce()) rainTick();
    });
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
    for (var i = 0; i < 90; i += 1) {
      var angle = Math.random() * Math.PI * 2;
      var speed = 1.6 + Math.random() * 4.4;
      pieces.push({
        x: 0, y: 0,
        vx: Math.cos(angle) * speed * 1.6,
        vy: Math.sin(angle) * speed,
        life: 1,
        colour: colours[i % colours.length],
        radius: 1 + Math.random() * 2,
      });
    }
    var tick = function () {
      context.clearRect(0, 0, width, height);
      var alive = 0;
      for (var i = 0; i < pieces.length; i += 1) {
        var piece = pieces[i];
        if (piece.life <= 0) continue;
        piece.x += piece.vx;
        piece.y += piece.vy;
        piece.vy += 0.09;
        piece.vx *= 0.985;
        piece.life -= 0.014;
        if (piece.life <= 0) continue;
        alive += 1;
        context.globalAlpha = Math.max(0, piece.life);
        context.fillStyle = piece.colour;
        context.beginPath();
        context.arc(centreX + piece.x, centreY + piece.y, piece.radius, 0, Math.PI * 2);
        context.fill();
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
