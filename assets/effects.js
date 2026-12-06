// Duff Gatherings — motion: drifting confetti, celebration bursts, midnight fireworks, day-of mode.
// Event pages opt in with data attributes on <body>:
//   data-start="2026-12-31T19:00:00"   party start (local time)
//   data-countdown="2027-01-01T00:00:00" midnight / main moment
//   data-confetti="#E8C872,#F5DE9E,#FFFFFF,#C9A24B"  confetti colors
// Add ?preview=dayof or ?preview=midnight to the URL to try those modes early.
(function () {
  const body = document.body;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const colors = (body.dataset.confetti || '#E8C872,#F5DE9E,#FFFFFF,#C9A24B').split(',');
  const preview = new URLSearchParams(location.search).get('preview');
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function makeCanvas(parent, fixed) {
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = (fixed ? 'position:fixed;inset:0;z-index:20;' : 'position:absolute;inset:0;z-index:0;') +
      'width:100%;height:100%;pointer-events:none;';
    parent.prepend(c);
    const ctx = c.getContext('2d');
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = c.getBoundingClientRect();
      c.width = Math.max(1, r.width * dpr); c.height = Math.max(1, r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit(); addEventListener('resize', fit);
    return { c, ctx, w: () => c.getBoundingClientRect().width, h: () => c.getBoundingClientRect().height };
  }

  function piece(w, h, burst) {
    return {
      x: burst ? burst.x : rand(0, w), y: burst ? burst.y : rand(-h, h),
      vx: burst ? rand(-7, 7) : rand(-0.3, 0.3), vy: burst ? rand(-14, -4) : rand(0.4, 1.1),
      size: rand(4, 9), rot: rand(0, Math.PI * 2), vr: rand(-0.08, 0.08),
      tilt: rand(0, Math.PI * 2), vt: rand(0.03, 0.09),
      shape: Math.random() < 0.7 ? 'rect' : 'dot', color: pick(colors), life: 1
    };
  }
  function drawPiece(ctx, p) {
    ctx.save(); ctx.globalAlpha = p.life * 0.9; ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    if (p.shape === 'rect') ctx.fillRect(-p.size / 2, -p.size / 4 * Math.abs(Math.cos(p.tilt)) - 1, p.size, p.size / 2 * Math.abs(Math.cos(p.tilt)) + 2);
    else { ctx.beginPath(); ctx.arc(0, 0, p.size / 3, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }

  // ---------- 1. gentle confetti behind the hero ----------
  function heroConfetti() {
    const hero = document.querySelector('.hero');
    if (!hero || reduced) return;
    const cv = makeCanvas(hero, false);
    let pieces = [], visible = true, raf = 0;
    const count = () => Math.round(Math.min(70, cv.w() / 18));
    const seed = () => { pieces = Array.from({ length: count() }, () => piece(cv.w(), cv.h())); };
    seed(); addEventListener('resize', seed);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) loop(); }).observe(hero);
    function loop() {
      raf = 0;
      if (!visible || document.hidden) return;
      const w = cv.w(), h = cv.h();
      cv.ctx.clearRect(0, 0, w, h);
      for (const p of pieces) {
        p.x += p.vx + Math.sin(p.tilt) * 0.4; p.y += p.vy; p.rot += p.vr; p.tilt += p.vt;
        if (p.y > h + 10) { p.y = -10; p.x = rand(0, w); }
        drawPiece(cv.ctx, p);
      }
      raf = requestAnimationFrame(loop);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !raf) loop(); });
    loop();
  }

  // ---------- 2. celebration burst (called after a "yes" RSVP) ----------
  let burstCv = null;
  function burst() {
    if (reduced) return;
    if (!burstCv) burstCv = makeCanvas(document.body, true);
    const cv = burstCv, w = cv.w(), h = cv.h();
    let pieces = [];
    for (const x of [w * 0.2, w * 0.5, w * 0.8]) for (let i = 0; i < 60; i++) pieces.push(piece(w, h, { x, y: h * 0.55 }));
    const start = performance.now();
    (function loop(t) {
      cv.ctx.clearRect(0, 0, w, h);
      const age = (t - start) / 1000;
      for (const p of pieces) {
        p.vy += 0.32; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.tilt += p.vt;
        p.life = Math.max(0, 1 - Math.max(0, age - 2) / 1.5);
        drawPiece(cv.ctx, p);
      }
      if (age < 3.6) requestAnimationFrame(loop); else cv.ctx.clearRect(0, 0, w, h);
    })(start);
  }

  // ---------- 3. midnight fireworks ----------
  let fireworksOn = false;
  function fireworks(seconds) {
    if (fireworksOn) return; fireworksOn = true;
    const banner = document.getElementById('countdown-done');
    if (banner) banner.classList.remove('hidden');
    if (reduced) return;
    const cv = makeCanvas(document.body, true);
    cv.c.style.zIndex = '15';
    const sparks = [], rockets = [], end = performance.now() + seconds * 1000;
    function launch() {
      const w = cv.w(), h = cv.h();
      rockets.push({ x: rand(w * 0.15, w * 0.85), y: h, vy: rand(-11, -8), target: rand(h * 0.12, h * 0.45), color: pick(colors.concat(['#9DB4FF', '#E9B8C8'])) });
    }
    function explode(r) {
      const n = 70;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, s = rand(2, 5.5);
        sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, color: r.color });
      }
    }
    let last = 0;
    (function loop(t) {
      const w = cv.w(), h = cv.h();
      cv.ctx.clearRect(0, 0, w, h);
      if (t < end && t - last > rand(350, 750)) { launch(); last = t; }
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i]; r.y += r.vy; r.vy *= 0.99;
        cv.ctx.strokeStyle = r.color; cv.ctx.lineWidth = 2; cv.ctx.beginPath(); cv.ctx.moveTo(r.x, r.y); cv.ctx.lineTo(r.x, r.y + 18); cv.ctx.stroke();
        if (r.y <= r.target) { explode(r); rockets.splice(i, 1); }
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]; s.vy += 0.06; s.vx *= 0.985; s.vy *= 0.985; s.x += s.vx; s.y += s.vy; s.life -= 0.012;
        if (s.life <= 0) { sparks.splice(i, 1); continue; }
        cv.ctx.globalAlpha = s.life; cv.ctx.strokeStyle = s.color; cv.ctx.lineWidth = 2; cv.ctx.lineCap = 'round';
        cv.ctx.beginPath(); cv.ctx.moveTo(s.x - s.vx * 4, s.y - s.vy * 4); cv.ctx.lineTo(s.x, s.y); cv.ctx.stroke(); cv.ctx.globalAlpha = 1;
      }
      if (t < end || sparks.length || rockets.length) requestAnimationFrame(loop);
      else { cv.c.remove(); fireworksOn = false; }
    })(performance.now());
  }

  // ---------- 4. day-of mode ----------
  function dayOf() {
    const start = new Date(body.dataset.start), midnight = new Date(body.dataset.countdown);
    if (isNaN(start) || isNaN(midnight)) return;
    const now = new Date();
    const fake = preview === 'dayof' ? new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12) :
      preview === 'midnight' ? new Date(midnight.getTime() + 1000) : null;
    const t = fake || now;
    const sameDay = t.getFullYear() === start.getFullYear() && t.getMonth() === start.getMonth() && t.getDate() === start.getDate();
    const eyebrow = document.querySelector('.hero .eyebrow');
    const time = start.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (t >= midnight && t - midnight < 12 * 3600e3) {
      if (eyebrow) eyebrow.textContent = 'Happy New Year from Joe & Lauren';
      body.classList.add('is-after');
      fireworks(preview === 'midnight' ? 20 : 45);
    } else if (sameDay && t < start) {
      if (eyebrow) eyebrow.textContent = 'Tonight! Doors open at ' + time;
      body.classList.add('is-dayof');
    } else if (sameDay && t >= start) {
      if (eyebrow) eyebrow.textContent = 'The party is on — come on over!';
      body.classList.add('is-dayof');
    }
    // trigger fireworks live at the stroke of midnight
    const msToMidnight = midnight - now;
    if (msToMidnight > 0 && msToMidnight < 24 * 3600e3) setTimeout(() => {
      if (eyebrow) eyebrow.textContent = 'Happy New Year from Joe & Lauren';
      fireworks(60);
    }, msToMidnight);
  }

  window.DG_FX = { burst, fireworks, previewNow: () => preview };
  document.addEventListener('DOMContentLoaded', () => { heroConfetti(); dayOf(); });
})();
