/*
 * The house cameras. Each camera sweeps its room on its own, side to side, holding a moment at
 * each end (they all keep sweeping, watched or not); the feed fills the screen, in a night grey
 * with grain, scan lines, a slow rolling band and now and then a tear; the faded arrows (or the
 * arrow keys) switch cameras, through a burst of static.
 *
 * For the game: window.CAMS.go(i) / next() / prev(), CAMS.current() (the camera's id), and
 * CAMS.onSwitch = (id) => {} to hear about it.
 */
(function () {
  const FEEDS = window.CAM_FEEDS || [];
  const $ = (s) => document.querySelector(s);
  const N = FEEDS.length;
  const C = { i: 0, on: false, onSwitch: null };
  window.CAMS = C;

  const imgs = FEEDS.map((f) => {
    const im = new Image();
    im.src = f.src;
    return im;
  });

  // ------------------------------------------------------------------ the sweep
  // p: where it's pointing (0 the left end, 1 the right); moving from `from` to `to` over `dur`
  // seconds, or holding at an end for `hold`
  const SPEED = 55; // pixels a second, of the 1080-high feed
  const sweeps = FEEDS.map(() => ({ p: Math.random(), from: 0, to: 0, t: 0, dur: 0, hold: Math.random() * 2 }));
  const ease = (x) => 0.5 - Math.cos(Math.PI * x) / 2;
  function sweep(k, dt) {
    const s = sweeps[k];
    if (s.hold > 0) {
      s.hold -= dt;
      if (s.hold <= 0) {
        s.from = s.p;
        s.to = s.p < 0.5 ? 1 : 0;
        s.t = 0;
        s.dur = Math.max(4, (Math.abs(s.to - s.from) * (FEEDS[k].w - 1920)) / SPEED);
        if (k === C.i) S.servo(true);
      }
      return;
    }
    s.t += dt;
    const q = Math.min(1, s.t / s.dur);
    s.p = s.from + (s.to - s.from) * ease(q);
    if (q >= 1) {
      s.hold = 2.2 + Math.random() * 1.6;
      if (k === C.i) S.servo(false);
    }
  }

  // ------------------------------------------------------------------ drawing
  const cv = $('#feed');
  const x = cv.getContext('2d');
  const st = $('#static');
  const sx = st.getContext('2d');
  let cw = 0;
  let ch = 0;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    cw = cv.width = Math.round(innerWidth * dpr);
    ch = cv.height = Math.round(innerHeight * dpr);
    st.width = 320;
    st.height = 180;
  }
  addEventListener('resize', resize);
  resize();

  // grain: a few tiles of noise, low-res, laid over the picture
  const grain = [];
  for (let k = 0; k < 5; k++) {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 270;
    const g = c.getContext('2d');
    const d = g.createImageData(c.width, c.height);
    for (let j = 0; j < d.data.length; j += 4) {
      const v = Math.random() * 255;
      d.data[j] = d.data[j + 1] = d.data[j + 2] = v;
      d.data[j + 3] = 255;
    }
    g.putImageData(d, 0, 0);
    grain.push(c);
  }
  function noise(ctx, w, h) {
    const d = ctx.createImageData(w, h);
    for (let j = 0; j < d.data.length; j += 4) {
      const v = Math.random() < 0.5 ? Math.random() * 90 : 120 + Math.random() * 135;
      d.data[j] = d.data[j + 1] = d.data[j + 2] = v;
      d.data[j + 3] = 255;
    }
    ctx.putImageData(d, 0, 0);
  }

  let T = 0;
  let staticFor = 0; // seconds of static left (switching)
  const STATIC = 0.4;
  let tearAt = 4 + Math.random() * 6;
  let tear = 0;
  function draw() {
    const f = FEEDS[C.i];
    const im = imgs[C.i];
    x.fillStyle = '#000';
    x.fillRect(0, 0, cw, ch);
    if (f && im.complete && im.naturalWidth) {
      // cover the screen, with room left over to sweep across
      const s = Math.max(ch / f.h, (cw * 1.1) / f.w);
      const dw = f.w * s;
      const dh = f.h * s;
      const ox = -(dw - cw) * sweeps[C.i].p;
      const oy = (ch - dh) / 2;
      x.imageSmoothingEnabled = true;
      x.drawImage(im, ox, oy, dw, dh);
    }
    // the picture breathing a little, as cheap cameras do
    x.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.05})`;
    x.fillRect(0, 0, cw, ch);
    // a slow band rolling down
    const by = ((T * 70) % (ch + 400)) - 200;
    const band = x.createLinearGradient(0, by - 140, 0, by + 140);
    band.addColorStop(0, 'rgba(255,255,255,0)');
    band.addColorStop(0.5, 'rgba(220,235,225,0.035)');
    band.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = band;
    x.fillRect(0, by - 140, cw, 280);
    // grain
    x.save();
    x.globalCompositeOperation = 'overlay';
    x.globalAlpha = 0.16;
    x.imageSmoothingEnabled = false;
    x.drawImage(grain[Math.floor(Math.random() * grain.length)], 0, 0, cw, ch);
    x.restore();
    // now and then, a tear: a strip of the picture slips sideways for a moment
    if (tear > 0) {
      const n = 3;
      for (let k = 0; k < n; k++) {
        const y = Math.floor(Math.random() * ch);
        const hgt = Math.floor(ch * (0.01 + Math.random() * 0.04));
        x.drawImage(cv, 0, y, cw, hgt, (Math.random() - 0.5) * cw * 0.04, y, cw, hgt);
      }
    }
    // switching: static, fading out
    if (staticFor > 0) {
      noise(sx, st.width, st.height);
      st.style.opacity = Math.min(1, (staticFor / STATIC) * 1.6).toFixed(3);
    } else if (st.style.opacity !== '0') st.style.opacity = '0';
  }

  // ------------------------------------------------------------------ the HUD
  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const today = new Date();
  $('#date').textContent = `${MONTHS[today.getMonth()]} ${String(today.getDate()).padStart(2, '0')} ${today.getFullYear()}`;
  const strip = $('#strip');
  strip.innerHTML = FEEDS.map(() => '<i></i>').join('');
  const camNum = (k) => `CAM ${String(k + 1).padStart(2, '0')}`;
  function labels() {
    const f = FEEDS[C.i];
    if (!f) return;
    $('#cam-num').textContent = camNum(C.i);
    $('#cam-name').textContent = f.name;
    $('#prev-name').textContent = FEEDS[(C.i - 1 + N) % N].name;
    $('#next-name').textContent = FEEDS[(C.i + 1) % N].name;
    [...strip.children].forEach((el, k) => el.classList.toggle('on', k === C.i));
  }
  let shownSec = -1;
  let clock0 = 0; // (the night starts at 12:00 AM when the cameras come on)
  function hud(now) {
    const secs = Math.floor((now - clock0) / 1000);
    if (secs !== shownSec) {
      shownSec = secs;
      const h = Math.floor(secs / 3600) % 12;
      const m = Math.floor(secs / 60) % 60;
      const s = secs % 60;
      $('#clock').textContent = `${String(h === 0 ? 12 : h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')} AM`;
    }
    $('#pan-mark').style.left = `${(sweeps[C.i] ? sweeps[C.i].p : 0) * 100}%`;
  }
  // the signal dips, now and then
  function signal() {
    const el = document.querySelector('.signal');
    el.classList.add('weak');
    $('#signal-text').textContent = 'WEAK';
    setTimeout(() => {
      el.classList.remove('weak');
      $('#signal-text').textContent = 'LIVE';
    }, 700 + Math.random() * 900);
    setTimeout(signal, 9000 + Math.random() * 14000);
  }

  // ------------------------------------------------------------------ switching
  C.go = function (k) {
    if (!N) return;
    const was = C.i;
    C.i = ((k % N) + N) % N;
    staticFor = STATIC;
    labels();
    S.switch();
    S.servo(sweeps[C.i].hold <= 0);
    if (C.onSwitch && was !== C.i) C.onSwitch(FEEDS[C.i].id);
  };
  C.next = () => C.go(C.i + 1);
  C.prev = () => C.go(C.i - 1);
  C.current = () => FEEDS[C.i] && FEEDS[C.i].id;
  function press(id) {
    const el = $(id);
    el.classList.add('pressed');
    setTimeout(() => el.classList.remove('pressed'), 160);
  }
  $('#prev').addEventListener('click', () => {
    C.prev();
    press('#prev');
  });
  $('#next').addEventListener('click', () => {
    C.next();
    press('#next');
  });
  addEventListener('keydown', (e) => {
    if (!C.on) {
      if (e.key === 'Enter' || e.key === ' ') start();
      return;
    }
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') {
      C.prev();
      press('#prev');
    } else if (k === 'arrowright' || k === 'd') {
      C.next();
      press('#next');
    } else if (/^[1-9]$/.test(k) && +k <= N) C.go(+k - 1);
    else if (k === 'f') full();
    else if (k === 'm') sound();
    else return;
    e.preventDefault();
  });

  // ------------------------------------------------------------------ full screen, sound
  function full() {
    const d = document;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else {
      const el = d.documentElement;
      const go = el.requestFullscreen || el.webkitRequestFullscreen;
      if (go) Promise.resolve(go.call(el)).catch(() => {});
    }
  }
  const fsLabel = () => ($('#btn-full').textContent = document.fullscreenElement || document.webkitFullscreenElement ? 'EXIT FULL SCREEN' : 'FULL SCREEN');
  document.addEventListener('fullscreenchange', fsLabel);
  document.addEventListener('webkitfullscreenchange', fsLabel);
  $('#btn-full').addEventListener('click', full);
  function sound() {
    S.on = !S.on;
    $('#btn-sound').innerHTML = `SOUND <b>${S.on ? 'ON' : 'OFF'}</b>`;
    S.level();
  }
  $('#btn-sound').addEventListener('click', sound);

  // the sound of it: a hum under everything, a click and a hiss of static to switch, the motor
  // when the camera turns
  const S = { ctx: null, on: true };
  S.init = function () {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || S.ctx) return;
    const a = (S.ctx = new AC());
    S.out = a.createGain();
    S.out.connect(a.destination);
    S.level();
    const n = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const d = n.getChannelData(0);
    for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
    S.noise = n;
    // the hum: mains, and a hiss
    const hum = a.createGain();
    hum.gain.value = 0.022;
    hum.connect(S.out);
    for (const [hz, v] of [[60, 0.6], [120, 0.35], [180, 0.12]]) {
      const o = a.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz;
      const g = a.createGain();
      g.gain.value = v;
      const lp = a.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 380;
      o.connect(lp).connect(g).connect(hum);
      o.start();
    }
    const hiss = a.createBufferSource();
    hiss.buffer = n;
    hiss.loop = true;
    const hp = a.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3000;
    const hg = a.createGain();
    hg.gain.value = 0.18;
    hiss.connect(hp).connect(hg).connect(hum);
    hiss.start();
    // the motor
    const m = a.createOscillator();
    m.type = 'triangle';
    m.frequency.value = 140;
    const mf = a.createBiquadFilter();
    mf.type = 'bandpass';
    mf.frequency.value = 700;
    mf.Q.value = 2;
    S.motor = a.createGain();
    S.motor.gain.value = 0;
    m.connect(mf).connect(S.motor).connect(S.out);
    m.start();
    S.motorOsc = m;
  };
  S.level = function () {
    if (S.ctx) S.out.gain.setTargetAtTime(S.on ? 1 : 0, S.ctx.currentTime, 0.05);
  };
  S.switch = function () {
    const a = S.ctx;
    if (!a) return;
    const t = a.currentTime;
    const click = a.createOscillator();
    click.type = 'square';
    click.frequency.value = 1400;
    const cg = a.createGain();
    cg.gain.setValueAtTime(0.06, t);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    click.connect(cg).connect(S.out);
    click.start(t);
    click.stop(t + 0.04);
    const s = a.createBufferSource();
    s.buffer = S.noise;
    const bp = a.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600;
    bp.Q.value = 0.6;
    const g = a.createGain();
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + STATIC);
    s.connect(bp).connect(g).connect(S.out);
    s.start(t, Math.random());
    s.stop(t + STATIC + 0.05);
  };
  S.servo = function (on) {
    const a = S.ctx;
    if (!a) return;
    const t = a.currentTime;
    S.motor.gain.cancelScheduledValues(t);
    S.motor.gain.setTargetAtTime(on ? 0.035 : 0, t, on ? 0.15 : 0.08);
    S.motorOsc.frequency.setTargetAtTime(on ? 150 : 120, t, 0.3);
  };

  // (the buttons, and the pointer, keep out of the way till the mouse moves)
  let idleT = 0;
  function awake() {
    $('#cams').classList.remove('idle');
    clearTimeout(idleT);
    idleT = setTimeout(() => C.on && $('#cams').classList.add('idle'), 2500);
  }
  addEventListener('pointermove', awake);
  addEventListener('pointerdown', awake);

  // ------------------------------------------------------------------ on
  function start() {
    if (C.on) return;
    C.on = true;
    $('#start').hidden = true;
    S.init();
    clock0 = performance.now();
    awake();
    C.go(0);
    setTimeout(signal, 6000);
  }
  $('#start-btn').addEventListener('click', start);
  C.start = start;

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (C.on) {
      T += dt;
      for (let k = 0; k < N; k++) sweep(k, dt);
      staticFor = Math.max(0, staticFor - dt);
      tearAt -= dt;
      if (tearAt <= 0) {
        tear = 0.12 + Math.random() * 0.1;
        tearAt = 6 + Math.random() * 10;
      }
      tear = Math.max(0, tear - dt);
      draw();
      hud(now);
    }
    requestAnimationFrame(frame);
  }
  labels();
  requestAnimationFrame(frame);
})();
