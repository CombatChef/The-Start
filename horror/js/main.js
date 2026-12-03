// The fight's screen: one 320 x 400 canvas, drawn a pixel at a time and scaled up unsmoothed.
// The kitchen at night, with static on it; the hand in the bottom right, in a fight; and the HUD along the
// bottom: VITALS (the heartbeat), FIGHT / RUN / REASON, the face, and what's happening.
(() => {
  'use strict';

  const W = 320;
  const H = 400;
  const canvas = document.getElementById('screen');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // ---- colours: all warm --------------------------------------------------------------------
  const C = {
    ink: '#0a0504', // outlines, text shadow
    band: '#0d0604', // the HUD's strip
    fill: '#1b0d08',
    fill2: '#22110a',
    rim: '#4e2716',
    lit: '#8a4a28', // the bevel's lit edge
    shade: '#2e160c', // and its shaded one
    rivet: '#b5703f',
    text: '#e9c193',
    dim: '#8c5a38',
    hi: '#ffb45a',
    pick: '#3c1c0f', // the row you're on
    pickTop: '#6a3519',
    screen: '#0b0504',
    grid: '#2a120a',
    trace: '#ff6a3a',
    trace2: '#c4452a',
    trace3: '#6e2618',
    head: '#ffd9a0',
    heart: '#d8402a',
    heartHi: '#ff7a4a',
    hp: '#d0582c',
    hpLow: '#e2452b',
    hpOff: '#2a120c',
  };

  // ---- layout ----------------------------------------------------------------------------
  const PY = 345; // the panels' top
  const PH = 52;
  const RAIL = 340; // the HUD strip's top edge
  const VITALS = { x: 3, y: PY, w: 74, h: PH };
  const OPTIONS = { x: 80, y: PY, w: 54, h: PH };
  const FACE = { x: 137, y: PY, w: 46, h: PH };
  const MESSAGE = { x: 186, y: PY, w: 131, h: PH };
  // FIGHT's menu: the weapons laid out, as their photos, two by two
  const TILE = { w: 60, h: 64 }; // the picture, then up to two lines of name
  const MENU = { x: 3, w: 131, h: 4 + TILE.h * 2 + 3 + 4, shut: PY + 4 };
  MENU.open = RAIL - 12 - MENU.h - 1; // clear of the strip's dither
  const ECG = { x: VITALS.x + 4, y: PY + 4, w: 66, h: 24 };

  const ACTIONS = ['FIGHT', 'RUN', 'REASON'];
  const ITEMS = [
    { name: 'KITCHEN KNIFE', pic: 'item_knife', hold: 'hold_knife', took: 'You take the KITCHEN KNIFE.', hit: 'You slash at the dark.' },
    { name: 'PEN', pic: 'item_pen', hold: 'hold_pen', took: 'You take the PEN.', hit: 'You stab with the PEN.' },
    { name: 'FIST', pic: 'item_fist', hold: null, took: 'You make a fist.', hit: 'You swing your FIST.' },
    { name: 'SHEEPY', pic: 'item_sheep', hold: 'hold_sheep', took: 'You pick up SHEEPY.', hit: 'You hold SHEEPY up to the dark.', gentle: true }, // waved, not swung: no impact
  ];

  // ---- state -----------------------------------------------------------------------------
  const state = {
    mode: 'main', // main | fight | busy
    action: 0,
    item: 0,
    face: 'neutral', // neutral | hit | low
    hp: 100,
    bpm: 72,
    menuY: MENU.shut,
    held: null, // the weapon in the hand (its index), once taken
    dark: 0, // the lights going out, between turns
    shake: 0,
    flash: 0,
    hurt: 0, // the red when you're hit
    flicker: 0,
    nextFlicker: 3,
  };
  window.FIGHT_STATE = state; // for later: the hits, the heartbeat, low health

  // ---- pictures --------------------------------------------------------------------------
  const pics = {};
  function loadPics() {
    const names = Object.keys(window.IMAGES || {});
    return Promise.all(names.map((n) => new Promise((ok) => {
      const im = new Image();
      im.onload = () => ok();
      im.onerror = () => ok();
      im.src = window.IMAGES[n];
      pics[n] = im;
    })));
  }

  // Each picture of the hand: the point that reaches or strikes (between the fingertips; the
  // knuckles; the grip), and where its top left sits at rest, in the bottom right.
  const HAND = {
    fist: { ax: 40, ay: 12, x: 226, y: 260 },
    open: { ax: 50, ay: 8, x: 212, y: 254 },
    hold_knife: { ax: 30, ay: 100, x: 246, y: 205 },
    hold_pen: { ax: 40, ay: 62, x: 204, y: 196 },
    hold_sheep: { ax: 50, ay: 50, x: 200, y: 210 },
  };
  const rest = (sprite) => ({ x: HAND[sprite].x + HAND[sprite].ax, y: HAND[sprite].y + HAND[sprite].ay });
  // It's only there in a fight: it comes up when FIGHT is picked, and goes after the turn.
  const HIDDEN = 180; // how far down it is when it's gone
  const hand = { sprite: 'fist', ...rest('fist'), rot: 0, scale: 1, shown: false, lift: HIDDEN };
  function holdHand(sprite) { Object.assign(hand, { sprite, ...rest(sprite), rot: 0, scale: 1 }); }

  // ---- crisp text ------------------------------------------------------------------------
  // Text is drawn once to its own canvas and every pixel made fully on or off: no smoothing.
  const FONT = '8px Silkscreen';
  const textCache = new Map();
  function glyphs(str, color) {
    const key = str + '|' + color;
    let c = textCache.get(key);
    if (c) return c;
    const m = document.createElement('canvas').getContext('2d');
    m.font = FONT;
    const w = Math.max(1, Math.ceil(m.measureText(str).width) + 1);
    c = document.createElement('canvas');
    c.width = w;
    c.height = 10;
    const g = c.getContext('2d');
    g.font = FONT;
    g.fillStyle = color;
    g.textBaseline = 'alphabetic';
    g.fillText(str, 0, 7);
    const d = g.getImageData(0, 0, w, 10);
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] >= 110 ? 255 : 0;
    g.putImageData(d, 0, 0);
    textCache.set(key, c);
    return c;
  }
  function textWidth(str) {
    return glyphs(str, C.text).width - 1;
  }
  function text(str, x, y, color = C.text, shadow = true) {
    if (shadow) ctx.drawImage(glyphs(str, C.ink), Math.round(x) + 1, Math.round(y) + 1);
    ctx.drawImage(glyphs(str, color), Math.round(x), Math.round(y));
  }
  function wrap(str, width) {
    const lines = [];
    let line = '';
    for (const word of str.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (line && textWidth(next) > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  }

  // ---- seeded randomness (so the grime on the panels is the same every time) -------------
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // ---- panels ----------------------------------------------------------------------------
  // Rusted, bevelled, riveted, with notched corners and a dithered fill; drawn once.
  function makePanel(w, h, seed) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    const px = (x, y, col, pw = 1, ph = 1) => {
      g.fillStyle = col;
      g.fillRect(x, y, pw, ph);
    };
    px(0, 0, C.ink, w, h);
    // the dithered fill
    for (let y = 3; y < h - 3; y++) {
      for (let x = 3; x < w - 3; x++) px(x, y, (x + y) % 2 ? C.fill : C.fill2);
    }
    // bevel: lit above and to the left, shaded below and to the right; a rim inside it
    px(1, 1, C.lit, w - 2, 1);
    px(1, 1, C.lit, 1, h - 2);
    px(1, h - 2, C.shade, w - 2, 1);
    px(w - 2, 1, C.shade, 1, h - 2);
    px(2, 2, C.rim, w - 4, 1);
    px(2, 2, C.rim, 1, h - 4);
    px(2, h - 3, C.ink, w - 4, 1);
    px(w - 3, 2, C.ink, 1, h - 4);
    // notched corners
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) g.clearRect(x, y, 1, 1);
    px(1, 1, C.rim);
    px(w - 2, 1, C.rim);
    px(1, h - 2, C.ink);
    px(w - 2, h - 2, C.ink);
    // rust and grime
    const r = rng(seed);
    for (let i = 0; i < (w * h) / 40; i++) {
      const x = 3 + Math.floor(r() * (w - 6));
      const y = 3 + Math.floor(r() * (h - 6));
      px(x, y, r() < 0.7 ? '#140906' : '#3a1b0e');
    }
    for (let i = 0; i < w / 14; i++) {
      // a streak of rust running down from the top edge
      const x = 3 + Math.floor(r() * (w - 6));
      const len = 2 + Math.floor(r() * 5);
      px(x, 3, '#4a2112', 1, len);
      px(x, 3 + len, '#2e140b');
    }
    // rivets
    for (const [x, y] of [[3, 3], [w - 5, 3], [3, h - 5], [w - 5, h - 5]]) {
      px(x, y, C.rivet);
      px(x + 1, y, '#7a4424');
      px(x, y + 1, '#7a4424');
      px(x + 1, y + 1, C.ink);
    }
    return c;
  }

  function makeTab(label) {
    const w = textWidth(label) + 9;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = 10;
    const g = c.getContext('2d');
    g.fillStyle = C.ink;
    g.fillRect(0, 0, w, 10);
    g.clearRect(0, 0, 1, 1);
    g.clearRect(w - 1, 0, 1, 1);
    g.fillStyle = C.lit;
    g.fillRect(1, 1, w - 2, 1);
    g.fillStyle = '#5a2c16';
    g.fillRect(1, 2, w - 2, 8);
    g.fillStyle = C.shade;
    g.fillRect(w - 2, 2, 1, 8);
    g.drawImage(glyphs(label, C.ink), 5, 3);
    g.drawImage(glyphs(label, C.hi), 4, 2);
    return c;
  }

  // The strip the HUD sits on: dithered out of the room, a riveted rail, then dark.
  function makeStrip() {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H - RAIL + 12;
    const g = c.getContext('2d');
    const top = 12; // dither rows above the rail
    for (let y = 0; y < top; y++) {
      const density = (y + 1) / (top + 1);
      for (let x = 0; x < W; x++) {
        const bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]][y % 4][x % 4] / 16;
        if (bayer < density) {
          g.fillStyle = C.band;
          g.fillRect(x, y, 1, 1);
        }
      }
    }
    g.fillStyle = C.band;
    g.fillRect(0, top, W, c.height - top);
    g.fillStyle = C.ink;
    g.fillRect(0, top, W, 1);
    g.fillStyle = C.lit;
    g.fillRect(0, top + 1, W, 1);
    g.fillStyle = C.rim;
    g.fillRect(0, top + 2, W, 1);
    g.fillStyle = C.ink;
    g.fillRect(0, top + 3, W, 1);
    for (let x = 6; x < W; x += 22) {
      g.fillStyle = C.rivet;
      g.fillRect(x, top + 1, 1, 1);
      g.fillStyle = C.ink;
      g.fillRect(x + 1, top + 2, 1, 1);
    }
    return c;
  }

  const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
  function drawHeart(x, y, big) {
    HEART.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch !== '#') return;
      ctx.fillStyle = big ? C.heartHi : C.heart;
      ctx.fillRect(x + i, y + j, 1, 1);
    }));
    if (big) {
      // the beat: a ring of light around it
      ctx.fillStyle = 'rgba(255,122,74,0.35)';
      ctx.fillRect(x - 1, y + 1, 1, 2);
      ctx.fillRect(x + 7, y + 1, 1, 2);
      ctx.fillRect(x + 1, y - 1, 2, 1);
      ctx.fillRect(x + 4, y - 1, 2, 1);
    }
  }

  // ---- static ----------------------------------------------------------------------------
  const STATIC = [];
  function makeStatic() {
    for (let f = 0; f < 6; f++) {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d');
      const d = g.createImageData(W, H);
      const r = rng(101 + f * 7919);
      for (let i = 0; i < W * H; i++) {
        if (r() > 0.4) continue;
        const v = 40 + r() * 215;
        d.data[i * 4] = v;
        d.data[i * 4 + 1] = v * 0.78;
        d.data[i * 4 + 2] = v * 0.58;
        d.data[i * 4 + 3] = 255;
      }
      g.putImageData(d, 0, 0);
      STATIC.push(c);
    }
  }

  // ---- the heartbeat (a sweep, like a hospital monitor) ----------------------------------
  const ecg = { ys: new Array(ECG.w - 2).fill(0), head: 0, phase: 0, beat: 0 };
  const SWEEP = 34; // pixels a second
  function wave(p) {
    if (p >= 0.08 && p < 0.16) return 1.6 * Math.sin((Math.PI * (p - 0.08)) / 0.08);
    if (p >= 0.26 && p < 0.28) return -1.5;
    if (p >= 0.28 && p < 0.32) return 9 * (1 - Math.abs(p - 0.3) / 0.02);
    if (p >= 0.32 && p < 0.35) return -3;
    if (p >= 0.48 && p < 0.62) return 3 * Math.sin((Math.PI * (p - 0.48)) / 0.14);
    return 0;
  }
  function stepEcg(dt) {
    const n = ecg.ys.length;
    const from = ecg.head;
    ecg.head += SWEEP * dt;
    for (let i = Math.floor(from) + 1; i <= Math.floor(ecg.head); i++) {
      const before = ecg.phase;
      ecg.phase += state.bpm / 60 / SWEEP;
      if (before < 0.3 && ecg.phase >= 0.3) ecg.beat = 0.14;
      if (ecg.phase >= 1) ecg.phase -= 1;
      ecg.ys[i % n] = wave(ecg.phase);
    }
    ecg.head %= n;
    ecg.beat = Math.max(0, ecg.beat - dt);
  }
  function drawEcg() {
    const { x, y, w, h } = ECG;
    ctx.fillStyle = C.ink;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = C.shade;
    ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillStyle = C.screen;
    ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillStyle = C.grid;
    for (let gy = y + 3; gy < y + h - 1; gy += 5) for (let gx = x + 3; gx < x + w - 1; gx += 5) ctx.fillRect(gx, gy, 1, 1);
    const n = ecg.ys.length;
    const mid = y + Math.round(h * 0.62);
    const head = Math.floor(ecg.head);
    let prev = null;
    for (let i = 0; i < n; i++) {
      const behind = (head - i + n) % n;
      if (behind > n - 5) { prev = null; continue; } // the gap ahead of the sweep
      const yy = mid - Math.round(ecg.ys[i]);
      ctx.fillStyle = behind < 10 ? C.trace : behind < 40 ? C.trace2 : C.trace3;
      if (prev === null || i === 0) ctx.fillRect(x + 1 + i, yy, 1, 1);
      else ctx.fillRect(x + 1 + i, Math.min(prev, yy), 1, Math.abs(prev - yy) + 1);
      prev = yy;
    }
    const hy = mid - Math.round(ecg.ys[head % n]);
    ctx.fillStyle = C.head;
    ctx.fillRect(x + 1 + head, hy, 1, 1);
    ctx.fillStyle = 'rgba(255,217,160,0.4)';
    ctx.fillRect(x + head, hy - 1, 3, 3);
  }

  // ---- tweens ----------------------------------------------------------------------------
  const tweens = [];
  const ease = {
    out: (t) => 1 - (1 - t) * (1 - t),
    in: (t) => t * t,
    inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)),
  };
  function tween(obj, to, ms, fn = ease.out) {
    return new Promise((done) => {
      const from = {};
      for (const k in to) from[k] = obj[k];
      tweens.push({ obj, from, to, ms, t: 0, fn, done });
    });
  }
  function wait(ms) {
    return tween({ v: 0 }, { v: 1 }, ms, (t) => t);
  }
  function stepTweens(dt) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i];
      tw.t = Math.min(tw.ms, tw.t + dt * 1000);
      const k = tw.fn(tw.ms ? tw.t / tw.ms : 1);
      for (const key in tw.to) tw.obj[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * k;
      if (tw.t >= tw.ms) {
        tweens.splice(i, 1);
        tw.done();
      }
    }
  }

  // ---- what's happening (typed out) ------------------------------------------------------
  const msg = { lines: [], shown: 0, total: 0, done: null };
  function say(str) {
    msg.lines = wrap(str, MESSAGE.w - 12);
    msg.total = msg.lines.reduce((a, l) => a + l.length, 0);
    msg.shown = 0;
    return new Promise((ok) => (msg.done = ok));
  }
  function stepMessage(dt) {
    if (msg.shown < msg.total) {
      msg.shown = Math.min(msg.total, msg.shown + dt * 42);
      if (msg.shown >= msg.total && msg.done) {
        const d = msg.done;
        msg.done = null;
        d();
      }
    }
  }
  function drawMessage() {
    let left = Math.floor(msg.shown);
    msg.lines.slice(0, 4).forEach((line, i) => {
      if (left <= 0) return;
      text(line.slice(0, left), MESSAGE.x + 6, MESSAGE.y + 6 + i * 10, C.text);
      left -= line.length;
    });
    if (msg.shown >= msg.total && state.mode !== 'busy' && Math.floor(now * 2) % 2) {
      ctx.fillStyle = C.dim; // a blinking caret: waiting on you
      ctx.fillRect(MESSAGE.x + MESSAGE.w - 9, MESSAGE.y + PH - 9, 3, 3);
    }
  }

  // ---- the creature ---------------------------------------------------------------------
  // None yet. When it's in, STEPS is where it is, step by step as it comes closer; each step:
  //   { pic: 'creature_stand0', feet: { x, y }, aim: { x, y }, says: 'It's closer.' }
  // `feet`: where its feet are (the middle of them), or `top`: where its top left is; `door`: an
  // x it's cut off left of (it's behind something); `aim`: where a lunge goes; `says`: what the
  // message box says when it gets there.
  const STEPS = [];
  const AIM = { x: 180, y: 190 }; // with nothing there: the back door
  const creature = { step: 0, out: 1, twitch: 0, hit: 0, nextHide: 6 };
  state.creature = creature;

  function stepCreature(dt) {
    if (!STEPS.length) return;
    creature.hit = Math.max(0, creature.hit - dt);
    creature.twitch = Math.max(0, creature.twitch - dt);
    if (Math.random() < dt * 0.35) creature.twitch = 0.07;
    if (creature.step === 0 && state.mode !== 'busy') {
      // now and then it slips back behind the door, and leans out again
      creature.nextHide -= dt;
      if (creature.nextHide <= 0) {
        creature.nextHide = 7 + Math.random() * 6;
        tween(creature, { out: 0 }, 450, ease.in).then(() => wait(1200 + Math.random() * 1500))
          .then(() => tween(creature, { out: 1 }, 1100, ease.inOut));
      }
    }
  }

  // a shadow on the floor, in dithered pixels
  function floorShadow(cx, cy, rx, ry) {
    const B = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
    ctx.fillStyle = '#050201';
    for (let y = -ry; y <= ry; y++) {
      for (let x = -rx; x <= rx; x++) {
        const d = (x / rx) ** 2 + (y / ry) ** 2;
        if (d > 1) continue;
        const px = Math.round(cx + x);
        const py = Math.round(cy + y);
        if ((1 - d) * 0.85 > (B[py & 3][px & 3] + 0.5) / 16) ctx.fillRect(px, py, 1, 1);
      }
    }
  }

  function drawCreature(dx, dy) {
    const st = STEPS[creature.step];
    if (!st) return;
    const im = pics[st.pic];
    if (!im || !im.width) return;
    const jit = creature.hit > 0 ? Math.round((Math.random() * 2 - 1) * 2) : creature.twitch > 0 ? 1 : 0;
    const breathe = Math.round(Math.sin(now * 1.3) * 1);
    let x;
    let y;
    if (st.feet) {
      x = st.feet.x - Math.round(im.width / 2);
      y = st.feet.y - im.height;
      floorShadow(st.feet.x + dx, st.feet.y - 1 + dy, Math.round(im.width * 0.42), Math.max(2, Math.round(im.height / 60)));
    } else {
      x = st.top.x;
      y = st.top.y;
    }
    if (st.door) x -= Math.round((1 - creature.out) * (im.width - 6)); // behind the door
    ctx.save();
    if (st.door) {
      ctx.beginPath();
      ctx.rect(st.door + dx, 0, W, RAIL);
      ctx.clip();
    }
    ctx.drawImage(im, x + dx + jit, y + dy + (st.feet ? 0 : breathe));
    ctx.restore();
  }

  // After your turn: the lights go out, and when they come back it's closer.
  async function creatureTurn(stay) {
    if (!STEPS.length) return;
    if (stay || creature.step >= STEPS.length - 1) {
      if (!stay) await say('It\'s watching you.');
      return;
    }
    await tween(state, { dark: 0.94 }, 140, ease.in);
    await wait(380);
    creature.step++;
    creature.out = 1;
    shake(1);
    await tween(state, { dark: 0 }, 420, ease.out);
    await say(STEPS[creature.step].says);
  }

  // ---- the turn --------------------------------------------------------------------------
  function shake(px) { state.shake = Math.max(state.shake, px); }
  function flash(v) { state.flash = Math.max(state.flash, v); }
  const SHRUGS = ['It doesn\'t flinch.', 'It tilts its head at you.', 'It makes no sound at all.'];
  const shrug = () => (STEPS.length ? SHRUGS[Math.floor(Math.random() * SHRUGS.length)] : 'Nothing is there. Yet.');

  async function useItem(i) {
    const item = ITEMS[i];
    state.mode = 'busy';
    if (!item.hold) {
      // the open hand clenches
      tween(state, { menuY: MENU.shut }, 220, ease.in);
      await wait(120);
      holdHand('fist');
      shake(1);
      await say(item.took);
      await wait(250);
    } else {
      // it reaches for the weapon, takes it, and comes back holding it
      // the moment the open hand lands on it, the picture is in its grip: taken from the menu
      const t = tile(i);
      await tween(hand, { x: t.x + t.w / 2 + 6, y: t.y + 14, rot: -0.35 }, 340, ease.out);
      state.held = i; // gone from the menu
      Object.assign(hand, { sprite: item.hold, x: t.x + t.w / 2, y: t.y + t.h / 2, rot: -0.2 });
      shake(1);
      await wait(180);
      tween(state, { menuY: MENU.shut }, 260, ease.in);
      await tween(hand, { ...rest(item.hold), rot: 0 }, 300, ease.inOut);
      await say(item.took);
      await wait(250);
    }
    // the attack: a lunge at it (or, for SHEEPY, a slow reach out into the dark)
    const home = rest(hand.sprite);
    const aim = STEPS.length ? STEPS[creature.step].aim : AIM;
    const k = hand.sprite === 'fist' ? 0.8 : item.gentle ? 0.3 : 0.4;
    const far = { x: home.x + (aim.x - home.x) * k, y: home.y + (aim.y - home.y) * k, rot: -0.16, scale: hand.sprite === 'fist' ? 1.35 : item.gentle ? 1.12 : 1.2 };
    if (item.gentle) {
      say(item.hit);
      await tween(hand, far, 520, ease.inOut);
      await wait(650);
      await tween(hand, { ...home, rot: 0, scale: 1 }, 480, ease.inOut);
    } else {
      await tween(hand, far, 150, ease.in);
      shake(4);
      flash(0.35);
      creature.hit = 0.25;
      say(item.hit);
      await wait(120);
      await tween(hand, { ...home, rot: 0, scale: 1 }, 320, ease.inOut);
    }
    await waitForMessage();
    await wait(300);
    await lowerHand(); // and puts the weapon down
    await say(shrug());
    await wait(500);
    await creatureTurn();
    await getHit();
    state.mode = 'main';
  }

  // ---- being hit -------------------------------------------------------------------------
  // For now every turn ends with a hit, to try out the faces: the hit face the moment it lands,
  // then back to the neutral face, or the low-health one once HP is low.
  const LOW_HP = 30;
  const HIT_DAMAGE = 15;
  const restFace = () => (state.hp <= LOW_HP ? 'low' : 'neutral');
  async function getHit() {
    await wait(350);
    state.face = 'hit';
    shake(5);
    state.hurt = 0.45;
    const hp = Math.max(0, state.hp - HIT_DAMAGE);
    tween(state, { hp }, 380, ease.out);
    await say(`Something strikes you from the dark. -${HIT_DAMAGE} HP`);
    await wait(500);
    if (hp > 0) {
      state.face = restFace();
      return;
    }
    // down: the lights go, and you come to with your health back (for testing)
    await tween(state, { dark: 1 }, 500, ease.in);
    await wait(900);
    state.hp = 100;
    state.face = restFace();
    await tween(state, { dark: 0 }, 700, ease.out);
    await say('You wake up on the kitchen floor.');
    await wait(300);
  }

  function waitForMessage() {
    return msg.shown >= msg.total ? Promise.resolve() : new Promise((ok) => {
      const prev = msg.done;
      msg.done = () => { if (prev) prev(); ok(); };
    });
  }

  async function act(i) {
    const what = ACTIONS[i];
    if (what === 'FIGHT') {
      // the fist comes up, and opens, and the weapons are laid out
      state.mode = 'fight';
      state.held = null;
      holdHand('fist');
      Object.assign(hand, { shown: true, lift: HIDDEN });
      tween(state, { menuY: MENU.open }, 240, ease.out);
      tween(hand, { lift: 0 }, 220, ease.out).then(() => { if (state.mode === 'fight') holdHand('open'); });
      return;
    }
    state.mode = 'busy';
    if (what === 'RUN') {
      shake(1);
      await say('Your legs won\'t move.');
      await wait(400);
      await creatureTurn();
    } else {
      // talking to it holds it where it is, for a turn
      await say(STEPS.length ? 'You talk to it, slowly. It stops, and listens.' : 'You call out into the dark. Nothing answers.');
      await wait(400);
      await creatureTurn(true);
    }
    await getHit();
    await wait(200);
    state.mode = 'main';
  }

  function back() {
    if (state.mode !== 'fight') return;
    state.mode = 'main';
    holdHand('fist');
    tween(state, { menuY: MENU.shut }, 200, ease.in);
    lowerHand();
  }

  // the hand drops back down out of sight
  async function lowerHand() {
    await tween(hand, { lift: HIDDEN }, 220, ease.in);
    if (state.mode !== 'fight') {
      hand.shown = false;
      state.held = null;
    }
  }

  function tile(i) {
    return { x: MENU.x + 4 + (i % 2) * (TILE.w + 3), y: Math.round(state.menuY) + 4 + Math.floor(i / 2) * (TILE.h + 3), w: TILE.w, h: TILE.h };
  }

  // ---- input -----------------------------------------------------------------------------
  function move(d, across = false) {
    if (state.mode === 'main' && !across) state.action = (state.action + d + ACTIONS.length) % ACTIONS.length;
    else if (state.mode === 'fight') state.item = across ? (state.item ^ 1) : (state.item + d * 2 + ITEMS.length) % ITEMS.length;
  }
  function confirm() {
    if (msg.shown < msg.total) { msg.shown = msg.total; if (msg.done) { const d = msg.done; msg.done = null; d(); } return; }
    if (state.mode === 'main') act(state.action);
    else if (state.mode === 'fight') useItem(state.item);
  }

  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'w'].includes(k)) move(-1);
    else if (['arrowdown', 's'].includes(k)) move(1);
    else if (['arrowleft', 'a', 'arrowright', 'd'].includes(k)) move(0, true);
    else if (['z', 'enter', ' '].includes(k)) confirm();
    else if (['x', 'escape', 'backspace'].includes(k)) back();
    else if (k === '1') state.face = 'neutral';
    else if (k === '2') state.face = 'hit';
    else if (k === '3') state.face = 'low';
    else if (k === '4') creature.step = Math.max(0, Math.min(STEPS.length - 1, creature.step + 1));
    else if (k === '5') creature.step = Math.max(0, creature.step - 1);
    else return;
    e.preventDefault();
  });

  function stagePoint(e) {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height };
  }
  function inside(p, b) { return p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h; }
  function optionRow(i) { return { x: OPTIONS.x + 2, y: OPTIONS.y + 4 + i * 14, w: OPTIONS.w - 4, h: 13 }; }
  function backTab() { return { x: MENU.x + MENU.w - tabs.back.width - 4, y: Math.round(state.menuY) - 9, w: tabs.back.width, h: 10 }; }

  canvas.addEventListener('pointermove', (e) => {
    const p = stagePoint(e);
    let over = false;
    if (state.mode === 'main') ACTIONS.forEach((_, i) => { if (inside(p, optionRow(i))) { state.action = i; over = true; } });
    if (state.mode === 'fight') {
      ITEMS.forEach((_, i) => { if (inside(p, tile(i))) { state.item = i; over = true; } });
      if (inside(p, backTab())) over = true;
    }
    canvas.style.cursor = over ? 'pointer' : 'default';
  });
  canvas.addEventListener('pointerdown', (e) => {
    const p = stagePoint(e);
    if (msg.shown < msg.total) { confirm(); return; }
    if (state.mode === 'main') {
      ACTIONS.forEach((_, i) => { if (inside(p, optionRow(i))) { state.action = i; act(i); } });
    } else if (state.mode === 'fight') {
      if (inside(p, backTab())) return back();
      const hit = ITEMS.findIndex((_, i) => inside(p, tile(i)));
      if (hit >= 0) { state.item = hit; useItem(hit); } else if (!inside(p, { x: MENU.x, y: state.menuY, w: MENU.w, h: MENU.h })) back();
    }
  });

  // ---- fit the screen --------------------------------------------------------------------
  function fit() {
    const s = Math.min(innerWidth / W, innerHeight / H);
    const whole = Math.floor(s);
    const k = whole >= 1 && whole >= s * 0.8 ? whole : s; // whole pixels when it costs little
    canvas.style.width = `${Math.floor(W * k)}px`;
    canvas.style.height = `${Math.floor(H * k)}px`;
  }
  addEventListener('resize', fit);

  // ---- drawing ---------------------------------------------------------------------------
  let panels, tabs, strip;
  let now = 0;

  function drawHand(dx, dy) {
    if (!hand.shown) return;
    const im = pics[hand.sprite.startsWith('hold') ? hand.sprite : 'hand_' + hand.sprite];
    if (!im || !im.width) return;
    const a = HAND[hand.sprite];
    const bob = state.mode === 'busy' ? 0 : Math.round(Math.sin(now * 1.7) * 1.5);
    ctx.save();
    ctx.translate(Math.round(hand.x) + dx, Math.round(hand.y + hand.lift) + bob + dy);
    ctx.rotate(hand.rot);
    ctx.scale(hand.scale, hand.scale);
    ctx.drawImage(im, -a.ax, -a.ay);
    ctx.restore();
  }

  function drawMenu() {
    const y = Math.round(state.menuY);
    if (y >= MENU.shut) return;
    ctx.drawImage(tabs.back, backTab().x, y - 9);
    ctx.drawImage(panels.menu, MENU.x, y);
    ITEMS.forEach((item, i) => {
      const t = tile(i);
      const on = i === state.item;
      // a sunken square, lit when it's the one you're on
      ctx.fillStyle = on ? C.hi : C.ink;
      ctx.fillRect(t.x, t.y, t.w, t.h);
      ctx.fillStyle = on ? '#3e2113' : '#2a160c';
      ctx.fillRect(t.x + 1, t.y + 1, t.w - 2, t.h - 2);
      ctx.fillStyle = C.ink;
      ctx.fillRect(t.x + 1, t.y + 1, t.w - 2, 1);
      ctx.fillRect(t.x + 1, t.y + 1, 1, t.h - 2);
      ctx.fillStyle = on ? '#5a2f19' : C.shade;
      for (let y = t.y + 3; y < t.y + 44; y += 2) for (let x = t.x + 3 + (y % 4 === 1 ? 1 : 0); x < t.x + t.w - 2; x += 4) ctx.fillRect(x, y, 1, 1);
      const pic = pics[item.pic];
      if (pic && pic.width && state.held !== i) {
        ctx.drawImage(pic, Math.round(t.x + (t.w - pic.width) / 2), Math.round(t.y + 3 + (42 - pic.height) / 2));
      }
      // the name, on two lines if it won't fit on one, centred under the picture
      const lines = textWidth(item.name) <= t.w - 4 ? [item.name] : wrap(item.name, t.w - 4);
      const top = t.y + 46 + Math.round((t.h - 47 - lines.length * 9) / 2);
      lines.forEach((line, n) => text(line, t.x + Math.round((t.w - textWidth(line)) / 2), top + n * 9, on ? C.hi : C.dim));
    });
  }

  function drawHud() {
    ctx.drawImage(strip, 0, RAIL - 12);
    ctx.drawImage(tabs.vitals, VITALS.x + 4, VITALS.y - 9);
    ctx.drawImage(panels.vitals, VITALS.x, VITALS.y);
    ctx.drawImage(panels.options, OPTIONS.x, OPTIONS.y);
    ctx.drawImage(panels.face, FACE.x, FACE.y);
    ctx.drawImage(panels.message, MESSAGE.x, MESSAGE.y);

    // VITALS
    drawEcg();
    const rowY = VITALS.y + 31;
    drawHeart(VITALS.x + 5, rowY, ecg.beat > 0);
    text(String(Math.round(state.bpm)).padStart(3, '0'), VITALS.x + 15, rowY, C.hi);
    text('BPM', VITALS.x + 34, rowY, C.dim);
    text('HP', VITALS.x + 5, VITALS.y + 41, C.dim);
    const segs = 10;
    const on = Math.ceil((state.hp / 100) * segs);
    for (let i = 0; i < segs; i++) {
      const sx = VITALS.x + 19 + i * 5;
      ctx.fillStyle = C.ink;
      ctx.fillRect(sx, VITALS.y + 41, 5, 7);
      ctx.fillStyle = i < on ? (state.hp <= 30 ? C.hpLow : C.hp) : C.hpOff;
      ctx.fillRect(sx + 1, VITALS.y + 42, 3, 5);
      if (i < on) {
        ctx.fillStyle = '#f08a50';
        ctx.fillRect(sx + 1, VITALS.y + 42, 3, 1);
      }
    }

    // FIGHT / RUN / REASON
    ACTIONS.forEach((a, i) => {
      const r = optionRow(i);
      const sel = i === state.action && state.mode !== 'busy';
      if (sel && state.mode === 'main') {
        ctx.fillStyle = C.pick;
        ctx.fillRect(r.x + 1, r.y, r.w - 2, r.h - 1);
        ctx.fillStyle = C.pickTop;
        ctx.fillRect(r.x + 1, r.y, r.w - 2, 1);
        // the cursor: a little arrow, nudging
        const ax = r.x + 3 + (Math.floor(now * 3) % 2);
        ctx.fillStyle = C.hi;
        for (let j = 0; j < 4; j++) ctx.fillRect(ax + j, r.y + 3 + j, 1, 7 - j * 2);
      }
      const col = state.mode === 'fight' && i === 0 ? C.hi : sel && state.mode === 'main' ? C.hi : C.dim;
      text(a, r.x + 9, r.y + 3, col);
    });

    // the face
    const face = pics['face_' + state.face];
    if (face && face.width) ctx.drawImage(face, FACE.x + 3, FACE.y + 3);

    drawMessage();
  }

  function frame(t) {
    const dt = Math.min(0.05, (t - (frame.last || t)) / 1000);
    frame.last = t;
    now = t / 1000;
    stepTweens(dt);
    stepCreature(dt);
    stepEcg(dt);
    stepMessage(dt);
    state.shake = Math.max(0, state.shake - dt * 18);
    state.flash = Math.max(0, state.flash - dt * 2.2);
    state.hurt = Math.max(0, state.hurt - dt * 1.6);

    // the lights, now and then, dip
    state.nextFlicker -= dt;
    if (state.nextFlicker <= 0) {
      state.flicker = 0.08 + Math.random() * 0.12;
      state.nextFlicker = 4 + Math.random() * 7;
    }
    state.flicker = Math.max(0, state.flicker - dt);

    const s = Math.round(state.shake);
    const dx = s ? Math.round((Math.random() * 2 - 1) * s) : 0;
    const dy = s ? Math.round((Math.random() * 2 - 1) * s) : 0;

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (pics.bg && pics.bg.width) ctx.drawImage(pics.bg, dx, dy);
    drawCreature(dx, dy);
    if (state.flicker > 0) {
      ctx.fillStyle = `rgba(0,0,0,${state.flicker > 0.06 ? 0.45 : 0.25})`;
      ctx.fillRect(0, 0, W, RAIL);
    }
    // static: heavier on the room, a touch on everything
    ctx.globalAlpha = 0.07;
    ctx.drawImage(STATIC[Math.floor(now * 24) % STATIC.length], 0, 0);
    ctx.globalAlpha = 1;
    const band = Math.floor((now * 26) % (H + 40)) - 20;
    ctx.fillStyle = 'rgba(255,190,130,0.05)';
    ctx.fillRect(0, band, W, 3);
    if (Math.random() < 0.03) {
      // a tear: one row of the picture slips sideways
      const ty = Math.floor(Math.random() * RAIL);
      ctx.drawImage(canvas, 0, ty, W, 2, 2 + Math.floor(Math.random() * 4), ty, W, 2);
    }

    if (state.dark > 0) {
      ctx.fillStyle = `rgba(3,1,0,${state.dark.toFixed(2)})`;
      ctx.fillRect(0, 0, W, RAIL);
    }
    drawMenu();
    drawHand(dx, dy);
    drawHud();

    ctx.globalAlpha = 0.035;
    ctx.drawImage(STATIC[(Math.floor(now * 24) + 3) % STATIC.length], 0, 0);
    ctx.globalAlpha = 1;
    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255,176,112,${Math.min(0.5, state.flash).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (state.hurt > 0) {
      ctx.fillStyle = `rgba(120,14,6,${Math.min(0.45, state.hurt).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
    }
    requestAnimationFrame(frame);
  }

  async function start() {
    fit();
    try {
      await Promise.race([document.fonts.load(FONT), wait0(1500)]);
    } catch (_) { /* the fallback font is still drawn crisp */ }
    await loadPics();
    panels = {
      vitals: makePanel(VITALS.w, VITALS.h, 11),
      options: makePanel(OPTIONS.w, OPTIONS.h, 23),
      face: makePanel(FACE.w, FACE.h, 37),
      message: makePanel(MESSAGE.w, MESSAGE.h, 41),
      menu: makePanel(MENU.w, MENU.h, 53),
    };
    tabs = { vitals: makeTab('VITALS'), back: makeTab('BACK') };
    strip = makeStrip();
    makeStatic();
    say('The kitchen is dark. Something is breathing in it.');
    requestAnimationFrame(frame);
  }
  function wait0(ms) { return new Promise((ok) => setTimeout(ok, ms)); }

  start();
})();
