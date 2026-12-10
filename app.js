/* Four-turn timer: the phone's orientation picks the timer. */
(function () {
  'use strict';

  var STORE = 'fourturn.v2';
  var DEFAULTS = [45, 15, 35, 10];
  var MIN_LIMIT = 1, MAX_LIMIT = 120;

  var FACES = [
    { key: 'up', label: 'Notch up' },
    { key: 'right', label: 'Notch right' },
    { key: 'down', label: 'Notch down' },
    { key: 'left', label: 'Notch left' }
  ];
  var FACE_CLASS = ['front', 'right', 'back', 'left'];

  var CATS = [
    { key: 'study', label: 'Study' },
    { key: 'work', label: 'Work' },
    { key: 'rest', label: 'Rest' }
  ];
  var CAT_DEFAULT = ['study', 'rest', 'study', 'rest'];
  function catKey(i) {
    var c = state.timers[i].category;
    for (var k = 0; k < CATS.length; k++) if (CATS[k].key === c) return c;
    return CAT_DEFAULT[i];
  }
  function catOf(i) {
    var key = catKey(i);
    for (var k = 0; k < CATS.length; k++) if (CATS[k].key === key) return CATS[k];
    return CATS[0];
  }

  var $ = function (id) { return document.getElementById(id); };
  var now = function () { return Date.now(); };

  /* ------------------------------------------------------------------ *
   * 7-segment digits
   * ------------------------------------------------------------------ */
  var SEGMAP = {
    '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
    '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg'
  };
  var DW = 54, DH = 100, DM = 6, DT = 10, GAP = 9, CW = 20;
  var SEG = {
    a: [DM + DT / 2, DM, DW - DM - DT / 2, DM],
    g: [DM + DT / 2, DH / 2, DW - DM - DT / 2, DH / 2],
    d: [DM + DT / 2, DH - DM, DW - DM - DT / 2, DH - DM],
    f: [DM, DM + DT / 2, DM, DH / 2 - DT / 2],
    b: [DW - DM, DM + DT / 2, DW - DM, DH / 2 - DT / 2],
    e: [DM, DH / 2 + DT / 2, DM, DH - DM - DT / 2],
    c: [DW - DM, DH / 2 + DT / 2, DW - DM, DH - DM - DT / 2]
  };
  var NS = 'http://www.w3.org/2000/svg';

  function segEl(name) {
    var s = SEG[name];
    var l = document.createElementNS(NS, 'line');
    l.setAttribute('x1', s[0]); l.setAttribute('y1', s[1]);
    l.setAttribute('x2', s[2]); l.setAttribute('y2', s[3]);
    l.setAttribute('class', 'seg');
    return l;
  }

  function digitsSvg(text, cls) {
    var svg = document.createElementNS(NS, 'svg');
    var x = 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === ':') {
        [30, 62].forEach(function (y) {
          var r = document.createElementNS(NS, 'rect');
          r.setAttribute('x', x + 5); r.setAttribute('y', y);
          r.setAttribute('width', 10); r.setAttribute('height', 11);
          r.setAttribute('rx', 2); r.setAttribute('fill', '#fff');
          r.setAttribute('class', 'colon');
          svg.appendChild(r);
        });
        x += CW + GAP;
      } else {
        var g = document.createElementNS(NS, 'g');
        g.setAttribute('transform', 'translate(' + x + ',0)');
        var on = SEGMAP[ch] || '';
        Object.keys(SEG).forEach(function (name) {
          var e = segEl(name);
          e.setAttribute('class', 'seg ' + (on.indexOf(name) >= 0 ? 'on' : 'off'));
          g.appendChild(e);
        });
        svg.appendChild(g);
        x += DW + GAP;
      }
    }
    svg.setAttribute('viewBox', '0 0 ' + Math.max(1, x - GAP) + ' ' + DH);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    if (cls) svg.setAttribute('class', cls);
    svg.dataset.text = text;
    return svg;
  }

  function setDigits(host, text) {
    if (host.dataset.text === text) return;
    var fresh = digitsSvg(text, host.getAttribute('class'));
    var kids = Array.prototype.slice.call(fresh.childNodes);
    while (host.firstChild) host.removeChild(host.firstChild);
    for (var i = 0; i < kids.length; i++) host.appendChild(kids[i]);
    host.dataset.text = text;
    host.setAttribute('viewBox', fresh.getAttribute('viewBox'));
  }

  /* ------------------------------------------------------------------ *
   * Ring: 24 segments, coloured by how much time is left
   * ------------------------------------------------------------------ */
  var R = 84, SEGS = 24, CIRC = 2 * Math.PI * R;
  var ARC = (CIRC / SEGS) * 0.70;

  function ringSvg() {
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 200 200');
    svg.setAttribute('class', 'face__ring');
    for (var i = 0; i < SEGS; i++) {
      var c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', 100); c.setAttribute('cy', 100); c.setAttribute('r', R);
      c.setAttribute('stroke-width', 13);
      c.setAttribute('stroke-dasharray', ARC.toFixed(2) + ' ' + (CIRC).toFixed(2));
      c.setAttribute('transform', 'rotate(' + (i * (360 / SEGS) - 90) + ' 100 100)');
      c.setAttribute('stroke', 'rgba(255,255,255,.09)');
      svg.appendChild(c);
    }
    return svg;
  }

  function paintRing(faceEl, frac, active) {
    var svg = faceEl.querySelector('.face__ring');
    if (!svg) return;
    var kids = svg.childNodes;
    for (var i = 0; i < kids.length; i++) {
      var c = kids[i];
      if (!active) { c.setAttribute('data-on', '0'); c.setAttribute('stroke', 'rgba(255,255,255,.10)'); continue; }
      var consumed = (i + 0.5) / SEGS <= (1 - frac);
      // full ring reads as a colour wheel; as time runs out the hues slide to red
      var hue = ((i * (360 / SEGS)) * frac + 360) % 360;
      c.setAttribute('data-on', consumed ? '0' : '1');
      c.setAttribute('stroke', consumed
        ? 'hsla(' + hue.toFixed(0) + ',40%,28%,.5)'
        : 'hsl(' + hue.toFixed(0) + ',92%,58%)');
    }
  }

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */
  var state = {
    phase: 'landing',       // landing | setup | countdown | run
    face: 0,
    mirror: false,
    savedSession: false,
    timers: FACES.map(function (f, i) {
      return {
        category: CAT_DEFAULT[i], minutes: DEFAULTS[i],
        durationMs: DEFAULTS[i] * 60000,
        remainingMs: DEFAULTS[i] * 60000,
        runningSince: null,
        userPaused: false
      };
    }),
    history: {},         // 'YYYY-MM-DD' -> { study: ms, work: ms, rest: ms }
    settings: {
      theme: 'dark',        // dark | light
      lang: 'en',           // en | ar
      changeSound: true,    // knock when moving between sessions
      tickSound: false,     // a tick every second while a timer runs
      cubeLook: 'classic'   // classic = depleting ring around the digits, plain = bare black face
    },
    lastTickSec: null
  };

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        phase: state.phase === 'countdown' ? 'run' : state.phase,
        face: state.face,
        mirror: state.mirror,
        session: !!state.savedSession,
        timers: state.timers.map(function (t) {
          return {
            category: t.category, minutes: t.minutes,
            remainingMs: remainingOf(t), runningSince: t.runningSince, userPaused: !!t.userPaused
          };
        }),
        history: state.history,
        settings: state.settings
      }));
    } catch (e) { /* private mode */ }
  }

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(STORE); } catch (e) { return; }
    if (!raw) return;
    var d;
    try { d = JSON.parse(raw); } catch (e) { return; }
    if (!d || !d.timers || d.timers.length !== 4) return;
    state.mirror = !!d.mirror;
    d.timers.forEach(function (t, i) {
      var tm = state.timers[i];
      tm.category = CATS.some(function (c) { return c.key === t.category; }) ? t.category : CAT_DEFAULT[i];
      tm.minutes = clamp(parseInt(t.minutes, 10) || DEFAULTS[i], MIN_LIMIT, MAX_LIMIT);
      tm.durationMs = tm.minutes * 60000;
      var rem = typeof t.remainingMs === 'number' ? t.remainingMs : tm.durationMs;
      tm.remainingMs = clamp(rem, 0, tm.durationMs);
      tm.runningSince = typeof t.runningSince === 'number' ? t.runningSince : null;
      tm.userPaused = !!t.userPaused;
    });
    if (d.settings && typeof d.settings === 'object') {
      var st = state.settings, ds = d.settings;
      if (ds.theme === 'light' || ds.theme === 'dark') st.theme = ds.theme;
      if (ds.lang === 'ar' || ds.lang === 'en') st.lang = ds.lang;
      if (typeof ds.changeSound === 'boolean') st.changeSound = ds.changeSound;
      if (typeof ds.tickSound === 'boolean') st.tickSound = ds.tickSound;
      if (SHAPES.some(function (sh) { return sh.id === ds.cubeLook; })) st.cubeLook = ds.cubeLook;
    }
    if (d.history && typeof d.history === 'object') {
      Object.keys(d.history).forEach(function (k) {
        if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(k)) return;
        var day = d.history[k] || {}, clean = {};
        CATS.forEach(function (c) {
          var v = day[c.key];
          clean[c.key] = typeof v === 'number' && v > 0 ? v : 0;
        });
        state.history[isoKey(parseKey(k))] = clean;
      });
    } else if (d.tally && d.tally.ms && d.tally.date) {
      // older saves kept a single day
      var old = {};
      CATS.forEach(function (c) {
        var v = d.tally.ms[c.key];
        old[c.key] = typeof v === 'number' && v > 0 ? v : 0;
      });
      state.history[isoKey(parseKey(d.tally.date))] = old;
    }
    state.face = clamp(parseInt(d.face, 10) || 0, 0, 3);
    state.savedSession = !!d.session;
    state.phase = 'landing';
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function remainingOf(t) {
    var r = t.remainingMs - (t.runningSince ? now() - t.runningSince : 0);
    return r > 0 ? r : 0;
  }

  function fmt(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(s / 60), ss = s % 60;
    return (m < 10 ? '0' + m : '' + m) + ':' + (ss < 10 ? '0' + ss : '' + ss);
  }

  function titleOf(i) { return catOf(i).label; }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function isoKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseKey(k) {
    var p = String(k).split('-');
    return new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
  }
  function todayKey() { return isoKey(new Date()); }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function startOfWeek(d) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addDays(x, -((x.getDay() + 1) % 7)); }  // Saturday

  function creditTally(key, ms) {
    if (!(ms > 0)) return;
    var k = todayKey();
    var day = state.history[k] || (state.history[k] = {});
    CATS.forEach(function (c) { if (typeof day[c.key] !== 'number') day[c.key] = 0; });
    day[key] = (day[key] || 0) + ms;
  }

  function sumRange(fromDate, toDate) {
    var out = {};
    CATS.forEach(function (c) { out[c.key] = 0; });
    var d = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
    var end = new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
    var guard = 0;
    while (d <= end && guard++ < 2000) {
      var day = state.history[isoKey(d)];
      if (day) CATS.forEach(function (c) { out[c.key] += (day[c.key] || 0); });
      d = addDays(d, 1);
    }
    return out;
  }

  function fmtDur(ms) {
    var mins = Math.floor((ms || 0) / 60000);
    if (mins < 60) return mins + ' min';
    var h = Math.floor(mins / 60), m = mins % 60;
    return h + ' h' + (m ? ' ' + m + ' min' : '');
  }

  /* ------------------------------------------------------------------ *
   * Faces
   * ------------------------------------------------------------------ */
  var MENU_LABEL = ['Start New', 'Continue', 'Dashboard', 'Settings'];

  function buildFace(i) {
    var face = document.createElement('div');
    face.className = 'face face--' + FACE_CLASS[i];
    face.dataset.face = String(i);

    var inner = document.createElement('div');
    inner.className = 'face__inner';
    // the ring lives inside the plate so it paints above the face background
    inner.appendChild(ringSvg());

    var title = document.createElement('div');
    title.className = 'face__title';
    inner.appendChild(title);

    var dig = digitsSvg('25:00', 'face__digits');
    inner.appendChild(dig);

    var meta = document.createElement('div');
    meta.className = 'face__meta';
    var dots = document.createElement('span');
    dots.className = 'dots';
    for (var d = 0; d < 4; d++) {
      var b = document.createElement('i');
      if (d === i) b.className = 'on';
      dots.appendChild(b);
    }
    meta.appendChild(dots);
    var num = document.createElement('span');
    num.textContent = (i + 1) + '/4';
    meta.appendChild(num);
    inner.appendChild(meta);

    var menu = document.createElement('div');
    menu.className = 'face__menu';
    var mlabel = document.createElement('span');
    mlabel.className = 'face__menu-label';
    mlabel.textContent = MENU_LABEL[i];
    menu.appendChild(mlabel);
    var mhint = document.createElement('span');
    mhint.className = 'face__menu-hint';
    mhint.textContent = 'Tap to open';
    menu.appendChild(mhint);
    inner.appendChild(menu);

    face.appendChild(inner);
    return face;
  }

  function buildBrandFace(kind) {
    var face = document.createElement('div');
    face.className = 'face face--' + kind + ' face--brand';
    var s = document.createElement('span');
    s.textContent = '4';
    face.appendChild(s);
    return face;
  }

  /* Top face: a pixel/LED wordmark, the same lit-dot style as the timer
     digits. Small line "MADE BY" over the name. */
  var PIXFONT = {
    'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    'D': ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    'F': ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    'Y': ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
  };

  function pixelText(str, cls) {
    var cols = 5, gap = 1, rows = 7;
    var w = str.length * (cols + gap) - gap;
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + rows);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    if (cls) svg.setAttribute('class', cls);
    for (var i = 0; i < str.length; i++) {
      var g = PIXFONT[str[i]] || PIXFONT[' '];
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          if (g[r][c] !== '1') continue;
          var dot = document.createElementNS(NS, 'rect');
          dot.setAttribute('x', (i * (cols + gap) + c + 0.06).toFixed(2));
          dot.setAttribute('y', (r + 0.06).toFixed(2));
          dot.setAttribute('width', '0.88');
          dot.setAttribute('height', '0.88');
          dot.setAttribute('rx', '0.16');
          dot.setAttribute('class', 'px-dot');
          svg.appendChild(dot);
        }
      }
    }
    return svg;
  }

  function buildTopFace() {
    var face = document.createElement('div');
    face.className = 'face face--top face--led';
    var wrap = document.createElement('div');
    wrap.className = 'top-led';
    wrap.appendChild(pixelText('MADE BY', 'top-led__line top-led__line--small'));
    wrap.appendChild(pixelText('AHMED MOUSTAFA', 'top-led__line'));
    face.appendChild(wrap);
    return face;
  }

  function buildCube(host) {
    host.innerHTML = '';
    for (var i = 0; i < 4; i++) host.appendChild(buildFace(i));
    host.appendChild(buildTopFace());
    host.appendChild(buildBrandFace('bottom'));
  }

  function paintTop(host) {
    // the top face carries the fixed wordmark, nothing to repaint
  }

  function faceEl(host, i) {
    return host.querySelector('.face[data-face="' + i + '"]');
  }

  function paintFace(host, i, active) {
    var el = faceEl(host, i);
    if (!el) return;
    var t = state.timers[i];
    var rem = remainingOf(t);
    el.querySelector('.face__title').textContent = titleOf(i);
    setDigits(el.querySelector('.face__digits'), fmt(rem));
    el.classList.toggle('face--idle', !active);
    el.classList.toggle('face--done', rem <= 0);
    el.classList.toggle('face--paused', !!t.userPaused && rem > 0);
    paintRing(el, t.durationMs ? rem / t.durationMs : 0, active);
    var dots = el.querySelectorAll('.dots i');
    for (var d = 0; d < dots.length; d++) dots[d].className = d === i ? 'on' : '';
  }

  function paintAll() {
    for (var i = 0; i < 4; i++) {
      paintFace(landingCube, i, false);
      paintFace(runCube, i, i === state.face && state.phase === 'run');
    }
    paintTop(landingCube);
    paintTop(runCube);
  }

  /* ------------------------------------------------------------------ *
   * Timer control
   * ------------------------------------------------------------------ */
  var sessionActive = false;
  var picker = { index: 0 };

  function pauseTimer(i) {
    var t = state.timers[i];
    if (!t.runningSince) return;
    var elapsed = now() - t.runningSince;
    if (elapsed > t.remainingMs) elapsed = t.remainingMs;
    t.remainingMs = Math.max(0, t.remainingMs - elapsed);
    t.runningSince = null;
    creditTally(t.category, elapsed);
  }

  function resumeTimer(i) {
    var t = state.timers[i];
    if (!sessionActive) return;
    if (t.userPaused) return;                 // a manual stop survives turning away and back
    if (t.remainingMs > 0 && !t.runningSince) t.runningSince = now();
  }

  function togglePause(i) {
    var t = state.timers[i];
    var rem = remainingOf(t);
    if (rem <= 0) { toast(titleOf(i) + ' is done, double tap to reset'); return; }
    if (t.runningSince) {
      t.remainingMs = rem;
      t.runningSince = null;
      t.userPaused = true;
      releaseAwake();
      toast('Paused ' + titleOf(i));
    } else {
      t.userPaused = false;
      t.runningSince = now();
      keepAwake();
      toast('Resumed ' + titleOf(i));
    }
    buzz(20);
    paintFace(runCube, i, i === state.face && state.phase === 'run');
    save();
  }

  function pauseAll() { state.timers.forEach(function (t, i) { pauseTimer(i); }); }

  function resetTimer(i) {
    var t = state.timers[i];
    t.remainingMs = t.durationMs;
    t.runningSince = null;
    t.userPaused = false;
    if (sessionActive && i === state.face) { t.runningSince = now(); keepAwake(); }
    paintFace(runCube, i, i === state.face);
    paintFace(landingCube, i, false);
    var el = faceEl(runCube, i);
    if (el) {
      el.classList.remove('face--flash');
      void el.offsetWidth;
      el.classList.add('face--flash');
      setTimeout(function () { el.classList.remove('face--flash'); }, 520);
    }
    buzz(25);
    toast('Reset ' + titleOf(i));
    save();
  }

  function switchFace(next, opts) {
    next = ((next % 4) + 4) % 4;
    if (next === state.face) return;
    if (sessionActive) flipSound();
    pauseTimer(state.face);
    state.face = next;
    resumeTimer(next);
    setCubeRotation();
    paintAll();
    save();
  }

  function setCubeRotation() {
    runCube.style.transform = 'rotateX(-11deg) rotateY(' + (-90 * state.face) + 'deg)';
  }

  var orient = {
    manual: false,
    angle: null, angleMovedAt: 0, angleMoved: false,
    alpha: null, alphaAt: 0, alphaAbsAt: 0, alphaMovedAt: 0, alphaStart: null,
    heading: null, headingAt: 0, headingMovedAt: 0, headingStart: null,
    beta: 0, gamma: 0, tilt: 0, gravAt: 0,
    yaw: 0, lastMotionAt: 0, yawMovedAt: 0,
    lastSwitchAt: 0,
    pending: null, pendingAt: 0,
    runStartedAt: 0,
    signal: 'none'
  };

  var DEG = Math.PI / 180;

  function wrap180(d) { return ((d + 540) % 360) - 180; }
  function wrap360(d) { return ((d % 360) + 360) % 360; }

  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function readAngle() {
    var so = window.screen && screen.orientation;
    if (so && typeof so.angle === 'number') return wrap360(so.angle);
    if (typeof window.orientation === 'number') return wrap360(window.orientation);
    return null;
  }

  function quadrantFromAngle(a) {
    a = wrap360(a);
    if (a < 45 || a >= 315) return 0;
    if (a < 135) return isIOS() ? 1 : 3;   // iOS reports 90 for a clockwise turn, Chrome Android 270
    if (a < 225) return 2;
    return isIOS() ? 3 : 1;
  }

  // cw: degrees turned clockwise, 0 = notch up
  function qFromCw(cw) {
    if (cw === null) return null;
    var m = Math.abs(cw);
    if (m < 45) return 0;
    if (m < 135) return cw > 0 ? 1 : 3;
    if (m < 225) return 2;
    return cw > 0 ? 3 : 1;
  }

  function compassCw() {
    if (orient.heading !== null && orient.headingStart !== null) return wrap180(orient.heading - orient.headingStart);
    if (orient.alpha !== null && orient.alphaStart !== null) return -wrap180(orient.alpha - orient.alphaStart);
    return null;
  }

  /* Gravity: when the phone is tilted (not dead flat) the downhill edge is the
     one nearest him, so the in-plane gravity vector reads the face with no
     compass and no gyro. Below 18 degrees of tilt there is no usable signal. */
  function gravityQuadrant() {
    if (orient.gravAt === 0) return null;
    if (orient.tilt < 18 || orient.tilt > 80) return null;
    var gx = Math.sin(orient.gamma * DEG);
    var gy = -Math.sin(orient.beta * DEG) * Math.cos(orient.gamma * DEG);
    if (Math.abs(gx) < 1e-6 && Math.abs(gy) < 1e-6) return null;
    if (Math.abs(gx) > Math.abs(gy)) return gx > 0 ? 1 : 3;
    return gy > 0 ? 2 : 0;
  }

  // gyro yaw snapped to a face, with a dead band so it does not sit on a boundary
  function faceFromYaw(yaw) {
    var f = Math.round(wrap360(yaw) / 90) % 4;
    if (f === state.face) return f;
    if (Math.abs(wrap180(yaw - state.face * 90)) < 65) return state.face;
    return f;
  }

  function currentQuadrant() {
    var t = now();
    var a = readAngle();
    if (a !== null) {
      if (orient.angle === null) orient.angle = a;
      else if (a !== orient.angle) {
        orient.angle = a; orient.angleMovedAt = t; orient.angleMoved = true;
        orient.yaw = wrap360(quadrantFromAngle(a) * 90);
      }
    }

    var angleLive = orient.angleMoved && (t - orient.angleMovedAt < 6000);
    var gravQ = gravityQuadrant();
    if (gravQ !== null) orient.yaw = wrap360(gravQ * 90);   // gravity re-zeroes the gyro
    var compassLive = compassCw() !== null &&
      (t - Math.max(orient.headingMovedAt, orient.alphaMovedAt) < 2500);
    var gyroLive = orient.lastMotionAt > 0 && (t - orient.lastMotionAt < 2000);

    if (angleLive) { orient.signal = 'angle'; return { q: quadrantFromAngle(orient.angle), src: 'angle' }; }
    if (gravQ !== null) { orient.signal = 'gravity'; return { q: gravQ, src: 'gravity' }; }
    if (compassLive) {
      orient.signal = (orient.heading !== null && orient.headingStart !== null) ? 'heading' : 'alpha';
      return { q: qFromCw(compassCw()), src: orient.signal };
    }
    if (gyroLive) { orient.signal = 'gyro'; return { q: faceFromYaw(orient.yaw), src: 'gyro' }; }
    return null;
  }

  function onOrientationSignal() {
    if (state.phase !== 'run' || orient.manual) return;
    var r = currentQuadrant();
    if (!r) return;
    var q = state.mirror ? ({ 0: 0, 1: 3, 2: 2, 3: 1 })[r.q] : r.q;
    var t = now();
    if (t - orient.lastSwitchAt < 350) return;
    if (orient.pending !== q) { orient.pending = q; orient.pendingAt = t; return; }
    if (t - orient.pendingAt < 300) return;      // hold still before switching
    if (q !== state.face) { orient.lastSwitchAt = t; switchFace(q); }
  }

  function onDeviceOrientation(e) {
    var t = now();
    var h = e.webkitCompassHeading;
    if (typeof h === 'number' && !isNaN(h) && h >= 0) {
      h = wrap360(h);
      if (orient.headingStart === null) orient.headingStart = h;
      if (orient.heading !== null && Math.abs(wrap180(h - orient.heading)) > 3) orient.headingMovedAt = t;
      orient.heading = h; orient.headingAt = t;
    }
    if (typeof e.beta === 'number' && typeof e.gamma === 'number' && !isNaN(e.beta) && !isNaN(e.gamma)) {
      orient.beta = e.beta; orient.gamma = e.gamma;
      var c = Math.cos(e.beta * DEG) * Math.cos(e.gamma * DEG);
      orient.tilt = Math.acos(Math.max(-1, Math.min(1, c))) / DEG;
      orient.gravAt = t;
    }
    if (typeof e.alpha === 'number' && !isNaN(e.alpha)) {
      var absolute = (e.type === 'deviceorientationabsolute');
      if (absolute) orient.alphaAbsAt = t;
      // Android fires both kinds; mixing them breaks the delta, so one wins
      if (absolute || t - orient.alphaAbsAt > 2000) {
        var a = wrap360(e.alpha);
        if (orient.alphaStart === null) orient.alphaStart = a;
        if (orient.alpha !== null && Math.abs(wrap180(a - orient.alpha)) > 3) orient.alphaMovedAt = t;
        orient.alpha = a; orient.alphaAt = t;
      }
    }
    onOrientationSignal();
  }

  /* Gyro: while the phone lies flat the screen angle never changes and there may
     be no compass at all. The rotation rate about the phone's own z axis is the
     turn on the desk, so integrate it (clockwise positive) and snap to 90s. */
  function onDeviceMotion(e) {
    var t = now();
    var r = e.rotationRate;
    if (r && typeof r.alpha === 'number' && !isNaN(r.alpha)) {
      var dt = orient.lastMotionAt ? (t - orient.lastMotionAt) / 1000 : 0;
      orient.lastMotionAt = t;
      if (dt > 0 && dt < 0.25) {
        var rate = r.alpha;
        if (Math.abs(rate) < 1.8) rate = 0;            // dead zone: no drift while still
        if (rate !== 0) {
          orient.yaw = wrap360(orient.yaw - rate * dt);
          if (Math.abs(rate) > 3) orient.yawMovedAt = t;
        }
      }
    }
    onOrientationSignal();
  }

  function attachOrientation() {
    window.addEventListener('deviceorientation', onDeviceOrientation, true);
    window.addEventListener('deviceorientationabsolute', onDeviceOrientation, true);
    window.addEventListener('devicemotion', onDeviceMotion, true);
    window.addEventListener('orientationchange', onOrientationSignal);
    if (window.screen && screen.orientation && screen.orientation.addEventListener) {
      screen.orientation.addEventListener('change', onOrientationSignal);
    }
    window.addEventListener('resize', onOrientationSignal);
  }

  function resetOrientation() {
    orient.runStartedAt = now();
    orient.angleMoved = false;
    orient.angleMovedAt = 0;
    orient.alphaMovedAt = 0;
    orient.headingMovedAt = 0;
    orient.yawMovedAt = 0;
    orient.lastMotionAt = 0;
    orient.yaw = wrap360(state.face * 90);
    orient.pending = null;
    orient.signal = 'none';
  }

  function showManual() {
    var hint = $('hint');
    if (hint) hint.textContent = 'Swipe to change the timer';
  }

  function orientationWatchdog() {
    if (state.phase !== 'run' || orient.manual) return;
    if (!orient.runStartedAt || now() - orient.runStartedAt < 9000) return;
    var moved = orient.angleMovedAt > orient.runStartedAt ||
      orient.alphaMovedAt > orient.runStartedAt ||
      orient.headingMovedAt > orient.runStartedAt ||
      orient.yawMovedAt > orient.runStartedAt;
    if (moved) return;
    orient.manual = true;      // rotation is not usable here; swipe is the way
    perm.orientation = 'dead';
    refreshPermUI();
  }

  function requestMotionPermission() {
    var chain = Promise.resolve(true);
    var D = window.DeviceOrientationEvent;
    var M = window.DeviceMotionEvent;
    var answers = [];
    function ask(Cls) {
      if (!Cls || typeof Cls.requestPermission !== 'function') return;
      chain = chain.then(function () {
        return Cls.requestPermission().then(function (r) { answers.push(r); }, function () { answers.push('denied'); });
      });
    }
    ask(D); ask(M);
    return chain.then(function () {
      var ok = answers.length ? answers.every(function (r) { return r !== 'denied'; }) : true;
      orient.granted = ok;
      perm.motion = ok ? 'granted' : 'denied';
      refreshPermUI();
      return ok;
    }).catch(function () {
      orient.granted = false; perm.motion = 'denied'; refreshPermUI(); return false;
    });
  }
  /* ------------------------------------------------------------------ *
   * Chrome: wake lock, buzz, sound, toast
   * ------------------------------------------------------------------ */
  var wakeLock = null;
  function keepAwake() {
    if (!navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') { perm.wake = 'unsupported'; refreshPermUI(); return; }
    if (wakeLock && !wakeLock.released) return;      // already held
    if (document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (l) {
      wakeLock = l; perm.wake = 'granted'; refreshPermUI();
    }).catch(function () { perm.wake = 'denied'; refreshPermUI(); });
  }
  function releaseAwake() {
    if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; }
  }

  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  var actx = null;
  function audio() {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      return actx;
    } catch (e) { return null; }
  }

  // short dry knock: filtered noise burst over a low thump, like a cube set down on wood
  function flipSound() {
    if (!state.settings.changeSound) return;
    var ctx = audio();
    if (!ctx) return;
    try {
      var t = ctx.currentTime;
      var len = Math.floor(ctx.sampleRate * 0.085);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 7);
      }
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 1350; bp.Q.value = 1.2;
      var g = ctx.createGain();
      g.gain.value = 0.20;
      src.connect(bp); bp.connect(g); g.connect(ctx.destination);
      src.start(t);

      var o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(180, t);
      o.frequency.exponentialRampToValueAtTime(88, t + 0.09);
      og.gain.setValueAtTime(0.16, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      o.connect(og); og.connect(ctx.destination);
      o.start(t); o.stop(t + 0.15);
    } catch (e) {}
  }

  function ding(t0, freq, gain) {
    var ctx = actx;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.19);
    o.connect(g); g.connect(ctx.destination);
    o.start(t0); o.stop(t0 + 0.22);
  }

  // the two-ding chime: one short double ding when a timer hits zero
  function doneChime() {
    var ctx = audio();
    if (!ctx) return;
    try {
      var t = ctx.currentTime + 0.01;
      ding(t, 1050, 0.20);
      ding(t + 0.17, 890, 0.17);
    } catch (e) {}
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    requestAnimationFrame(function () { el.classList.add('show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.hidden = true; }, 220);
    }, 1500);
  }

  /* ------------------------------------------------------------------ *
   * Permissions control
   * ------------------------------------------------------------------ */
  var perm = { motion: 'unknown', wake: 'unknown', orientation: 'unknown' };

  function platform() {
    if (isIOS()) return 'ios';
    if (/Android/i.test(navigator.userAgent)) return 'android';
    return 'other';
  }

  function motionPromptable() {
    return !!(window.DeviceOrientationEvent &&
      typeof window.DeviceOrientationEvent.requestPermission === 'function');
  }

  var PATHS = {
    iosMotion: 'In Safari: tap the <b>aA button</b> next to the address, then <b>Website Settings</b>, then <b>Motion &amp; Orientation</b>, then <b>Allow</b>.<br>If that option is missing: <b>Settings, Safari, Advanced, Website Data</b>, clear this site and open it again.',
    androidMotion: 'In Chrome: tap the <b>settings icon</b> next to the address, then <b>Permissions</b>, then <b>Motion sensors</b>, then <b>Allow</b>.<br>Or from <b>three dots, Settings, Site settings, Motion sensors</b>.',
    otherMotion: 'In your browser settings for this site, allow access to motion sensors.',
    iosWake: 'Safari usually keeps the screen awake on its own. If it sleeps: keep the app in front of you, and if it still does, clear this site data from <b>Settings, Safari, Advanced, Website Data</b> and open it again.',
    androidWake: 'Chrome usually keeps the screen awake. If it sleeps: turn off <b>battery saver</b> in the phone settings and keep the app open in front of you.',
    wakeUnsupported: 'This browser does not support keeping the screen awake, so the screen may sleep on its own. The timer keeps counting correctly when you come back.'
  };

  function permItem(name, state, stateText, body) {
    var li = document.createElement('li');
    li.className = 'perm-item';
    var top = document.createElement('div');
    top.className = 'perm-item__top';
    var n = document.createElement('span');
    n.className = 'perm-item__name';
    n.textContent = name;
    var s = document.createElement('span');
    s.className = 'perm-item__state ' + state;
    s.textContent = stateText;
    top.appendChild(n); top.appendChild(s);
    li.appendChild(top);
    if (body) {
      var b = document.createElement('p');
      b.className = 'perm-item__body';
      b.innerHTML = body;
      li.appendChild(b);
    }
    return li;
  }

  function renderPermSheet() {
    var list = $('perm-list');
    if (!list) return;
    list.innerHTML = '';
    var p = platform();

    if (perm.motion === 'granted') {
      list.appendChild(permItem('Motion and orientation', 'ok', 'Allowed', 'The phone changes the timer normally.'));
    } else if (perm.motion === 'denied') {
      list.appendChild(permItem('Motion and orientation', 'bad', 'Refused',
        (p === 'ios' ? PATHS.iosMotion : p === 'android' ? PATHS.androidMotion : PATHS.otherMotion) +
        '<br>Turning usually still works from the screen angle, and swiping on the cube changes the timer.'));
    } else {
      list.appendChild(permItem('Motion and orientation', 'mid', 'Not asked yet',
        'Tap "Try again" and you will be asked again.'));
    }

    if (perm.orientation === 'dead') {
      list.appendChild(permItem('Rotation', 'bad', 'Not working',
        'No rotation signal is reaching the page. Swipe on the cube instead, or close and reopen the page and allow motion.'));
    } else if (orient.signal !== 'none') {
      var sigName = orient.signal === 'angle' ? 'the screen angle'
        : orient.signal === 'heading' ? 'the compass'
        : orient.signal === 'alpha' ? 'the rotation sensor'
        : orient.signal === 'gravity' ? 'tilt (gravity)'
        : 'the gyroscope';
      list.appendChild(permItem('Rotation', 'ok', 'Working', 'Reading from ' + sigName + '.'));
    } else {
      list.appendChild(permItem('Rotation', 'mid', 'Waiting', 'No signal yet. Try turning the phone.'));
    }

    if (perm.wake === 'granted') {
      list.appendChild(permItem('Screen stays awake', 'ok', 'Working', 'The screen will not sleep while the timer runs.'));
    } else if (perm.wake === 'denied') {
      list.appendChild(permItem('Screen stays awake', 'bad', 'Not working',
        p === 'ios' ? PATHS.iosWake : p === 'android' ? PATHS.androidWake : PATHS.wakeUnsupported));
    } else {
      list.appendChild(permItem('Screen stays awake', 'mid', 'Not supported', PATHS.wakeUnsupported));
    }
  }

  function openPermSheet() {
    renderPermSheet();
    $('perm-sheet').classList.remove('hidden');
  }

  function closePermSheet() {
    var el = $('perm-sheet');
    if (el) el.classList.add('hidden');
  }

  function refreshPermUI() {
    var btn = $('perm-btn');
    if (!btn) return;
    var needs = perm.motion === 'denied' || perm.wake === 'denied' || perm.orientation === 'dead';
    btn.hidden = !needs;
    if (!needs) closePermSheet();
    else if (!$('perm-sheet').classList.contains('hidden')) renderPermSheet();
  }

  /* ------------------------------------------------------------------ *
   * Tick
   * ------------------------------------------------------------------ */
  function tick() {
    if (state.phase !== 'run' || !sessionActive) return;
    var t = state.timers[state.face];
    var rem = remainingOf(t);
    var sec = Math.ceil(rem / 1000);
    if (sec !== state.lastTickSec) {
      state.lastTickSec = sec;
      if (rem > 0) tickClick();
    }
    var el = faceEl(runCube, state.face);
    if (el) {
      setDigits(el.querySelector('.face__digits'), fmt(rem));
      paintRing(el, t.durationMs ? rem / t.durationMs : 0, true);
      el.classList.toggle('face--done', rem <= 0);
    }
    if (rem <= 0 && t.runningSince) {
      creditTally(t.category, t.remainingMs);
      t.remainingMs = 0; t.runningSince = null;
      paintFace(runCube, state.face, true);
      doneChime(); buzz([40, 120, 40]);
      releaseAwake();
      toast(titleOf(state.face) + ' is done');
      save();
    }
  }

  /* ------------------------------------------------------------------ *
   * Setup screen
   * ------------------------------------------------------------------ */
  function glyph(notch) {
    var rot = { up: 0, right: 90, down: 180, left: 270 }[notch] || 0;
    return '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">' +
      '<g transform="rotate(' + rot + ' 12 12)">' +
      '<rect x="7" y="3" width="10" height="18" rx="3" fill="none" stroke="#8b8b93" stroke-width="1.6"/>' +
      '<rect x="10" y="3.8" width="4" height="1.6" rx=".8" fill="#f6f6f8"/>' +
      '</g></svg>';
  }

  function buildSetup() {
    var list = $('setup-list');
    list.innerHTML = '';
    state.timers.forEach(function (t, i) {
      var li = document.createElement('li');
      li.className = 'row';
      li.innerHTML =
        '<span class="row__glyph">' + glyph(FACES[i].key) + '</span>' +
        '<span class="row__head"><span class="row__num">' + (i + 1) + '</span>' +
        '<span class="row__label">' + FACES[i].label + '</span></span>' +
        '<button class="row__cat" type="button" data-i="' + i + '">' + catOf(i).label + '</button>' +
        '<div class="row__dur">' +
        '<button class="step" type="button" data-d="5"><span dir="ltr">+5</span></button>' +
        '<button class="step" type="button" data-d="1"><span dir="ltr">+</span></button>' +
        '<span class="dur-val"><b>' + t.minutes + '</b><span>min</span></span>' +
        '<button class="step" type="button" data-d="-1"><span dir="ltr">−</span></button>' +
        '<button class="step" type="button" data-d="-5"><span dir="ltr">−5</span></button>' +
        '</div>';
      li.querySelector('.row__cat').addEventListener('click', function () { openCatPicker(i); });
      li.querySelectorAll('.step').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var next = clamp(t.minutes + parseInt(btn.dataset.d, 10), MIN_LIMIT, MAX_LIMIT);
          if (next === t.minutes) return;
          t.minutes = next;
          t.durationMs = next * 60000;
          t.remainingMs = t.durationMs;
          t.runningSince = null;
          li.querySelector('.dur-val b').textContent = next;
          paintAll();
          save();
        });
      });
      list.appendChild(li);
    });
  }

  function escapeAttr(s) {
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  /* ------------------------------------------------------------------ *
   * Screens
   * ------------------------------------------------------------------ */
  var landingCube = $('landing-cube');
  var landingExit = false;   // true while the landing cube plays its exit animation
  var runCube = $('run-cube');

  function show(id) {
    ['screen-landing', 'screen-setup', 'screen-run', 'screen-finished', 'screen-dashboard', 'screen-settings'].forEach(function (s) {
      $(s).classList.toggle('hidden', s !== id);
    });
  }

  function goFinished() {
    state.phase = 'finished';
    sessionActive = false;
    pauseAll();
    releaseAwake();
    show('screen-finished');
    paintAll();
    save();
  }

  /* ------------------------------------------------------------------ *
   * Home cube menu: each of the four faces is a menu entry. Rotate the
   * cube to a face and tap it.
   * ------------------------------------------------------------------ */
  function updateMenuFaces() {
    var faces = landingCube.querySelectorAll('.face[data-face]');
    for (var i = 0; i < faces.length; i++) {
      var idx = parseInt(faces[i].dataset.face, 10);
      var off = idx === 1 && !state.savedSession;   // Continue with nothing to resume
      faces[i].classList.toggle('face--menu-off', off);
    }
  }

  function openMenuFace(i) {
    if (i === 0) { startNewFlow(); return; }
    if (i === 1) {
      if (state.savedSession) { buzz(8); continueSession(); }
      else toast('Nothing to continue yet, start a new session first');
      return;
    }
    if (i === 2) { buzz(8); goDashboard(); return; }
    if (i === 3) { buzz(8); goSettings(); return; }
  }

  function startNewFlow() {
    audio();
    requestMotionPermission().then(function (ok) {
      orient.granted = ok;
      var note = $('perm-note');
      if (!ok) {
        orient.manual = true;
        note.hidden = false;
        note.textContent = 'The browser refused motion access, so you change the timer by swiping on the cube. You can allow it later in the site settings in Safari or Chrome.';
        showManual(true);
      }
      playLandingExit(goSetup);
    });
  }

  function goLanding() {
    state.phase = 'landing';
    sessionActive = false;
    pauseAll();
    releaseAwake();
    show('screen-landing');
    paintAll();
    showContinue(state.savedSession);
    updateMenuFaces();
    save();
  }

  /* ------------------------------------------------------------------ *
   * Landing exit: the cube snaps square to the first face, then grows
   * toward the camera while the landing copy fades, then setup appears.
   * Transform and opacity only, and skipped entirely for reduced motion.
   * ------------------------------------------------------------------ */
  var SNAP_MS = 200, ZOOM_MS = 330;

  function playLandingExit(done) {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var screen = $('screen-landing');
    if (reduce || !landingCube || !screen) { done(); return; }
    landingExit = true;
    landingCube.classList.remove('cube--drag');
    landingCube.classList.add('cube--snap');
    landingCube.style.transform = 'rotateX(-11deg) rotateY(0deg) scale(1)';
    setTimeout(function () {
      landingCube.classList.remove('cube--snap');
      landingCube.classList.add('cube--zoom');
      landingCube.style.transform = 'rotateX(-11deg) rotateY(0deg) scale(2.6)';
      screen.classList.add('landing-out');
      setTimeout(function () {
        landingCube.classList.remove('cube--zoom');
        landingCube.style.transform = '';
        screen.classList.remove('landing-out');
        landingExit = false;
        done();
      }, ZOOM_MS);
    }, SNAP_MS);
  }

  function goSetup() {
    state.phase = 'setup';
    sessionActive = false;
    pauseAll();
    releaseAwake();
    buildSetup();
    enterFlow();
    $('btn-mirror').textContent = state.mirror
      ? 'Swipe and rotation are reversed. Tap to go back to normal'
      : 'Swipe or rotation feels reversed? Tap here';
    show('screen-setup');
    paintAll();
    save();
  }

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var dash = null;

  function dashInit() {
    var t = new Date();
    dash = {
      day: new Date(t.getFullYear(), t.getMonth(), t.getDate()),
      weekStart: startOfWeek(t),
      monthY: t.getFullYear(),
      monthM: t.getMonth(),
      from: new Date(t.getFullYear(), t.getMonth(), t.getDate()),
      to: new Date(t.getFullYear(), t.getMonth(), t.getDate())
    };
  }

  function fillRows(id, sums) {
    var list = $(id);
    if (!list) return;
    list.innerHTML = '';
    CATS.forEach(function (c) {
      var li = document.createElement('li');
      li.className = 'dash-row';
      li.innerHTML = '<span class="dash-row__name">' + c.label + '</span>' +
        '<span class="dash-row__val">' + fmtDur(sums[c.key] || 0) + '</span>';
      list.appendChild(li);
    });
  }

  function openHelp() { $('help-sheet').classList.remove('hidden'); }

  /* ------------------------------------------------------------------ *
   * Settings
   * ------------------------------------------------------------------ */
  var I18N = {
    en: {
      settings: 'Settings', settingsSub: 'Everything the cube does, in one place',
      theme: 'Theme', light: 'Light mode', dark: 'Dark mode',
      language: 'Language', sound: 'Sound',
      changeSound: 'Session change sound', tickSound: 'Ticking every second',
      cubeLook: 'Cube look', classic: 'Classic', plain: 'Plain',
      menuStart: 'Start New', menuContinue: 'Continue', menuDashboard: 'Dashboard', menuSettings: 'Settings',
      tapToOpen: 'Tap to open', setupTitle: 'Four timers',
      setupSub: 'Pick a type and a length for each one', back: 'Back', start: 'Start',
      finished: 'Pomodoro finished'
    },
    ar: {
      settings: 'الإعدادات', settingsSub: 'كل حاجة الكيوب بيعملها في مكان واحد',
      theme: 'الشكل', light: 'فاتح', dark: 'غامق',
      language: 'اللغة', sound: 'الصوت',
      changeSound: 'صوت الانتقال بين الجلسات', tickSound: 'تكّة كل ثانية',
      cubeLook: 'شكل الكيوب', classic: 'الكلاسيكي', plain: 'البسيط',
      menuStart: 'ابدأ جديد', menuContinue: 'كمّل', menuDashboard: 'الإحصائيات', menuSettings: 'الإعدادات',
      tapToOpen: 'دوس للفتح', setupTitle: 'أربع تايمرات',
      setupSub: 'اختار النوع والمدة لكل واحد', back: 'رجوع', start: 'ابدأ',
      finished: 'خلصت البومودورو'
    }
  };

  function t(key) {
    var lang = state.settings.lang === 'ar' ? 'ar' : 'en';
    return (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key;
  }

  function applyLang() {
    var lang = state.settings.lang === 'ar' ? 'ar' : 'en';
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    var nodes = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      var k = nodes[i].getAttribute('data-i18n');
      if (I18N[lang][k]) nodes[i].textContent = I18N[lang][k];
    }
    var labels = [t('menuStart'), t('menuContinue'), t('menuDashboard'), t('menuSettings')];
    var faces = landingCube.querySelectorAll('.face[data-face]');
    for (var j = 0; j < faces.length; j++) {
      var idx = parseInt(faces[j].dataset.face, 10);
      var lab = faces[j].querySelector('.face__menu-label');
      var hint = faces[j].querySelector('.face__menu-hint');
      if (lab) lab.textContent = labels[idx];
      if (hint) hint.textContent = t('tapToOpen');
    }
  }

  var SHAPES = [
    { id: 'classic', en: 'Classic', ar: 'كلاسيكي' },
    { id: 'plain', en: 'Plain black', ar: 'أسود بسيط' },
    { id: 'medic', en: 'Medical', ar: 'طبي' },
    { id: 'geo', en: 'Blueprint', ar: 'هندسي' },
    { id: 'dental', en: 'Enamel', ar: 'أسنان' },
    { id: 'neon', en: 'Neon wire', ar: 'نيون' },
    { id: 'paper', en: 'Paper print', ar: 'ورقي' }
  ];

  function shapeLabel(sh) {
    return state.settings.lang === 'ar' ? sh.ar : sh.en;
  }

  function buildPreview(shapeId) {
    var stage = document.createElement('div');
    stage.className = 'shape-opt__stage';
    var pv = document.createElement('div');
    pv.className = 'pv';
    pv.setAttribute('data-shape', shapeId);
    var cube = document.createElement('div');
    cube.className = 'cube cube--preview';
    // three faces are all a 3/4 view shows: front, right, top
    for (var i = 0; i < 4; i++) cube.appendChild(buildFace(i));
    cube.appendChild(buildTopFace());
    cube.appendChild(buildBrandFace('bottom'));
    setDigits(cube.querySelector('.face--front .face__digits'), '45:00');
    paintRing(cube.querySelector('.face--front'), 0.62, true);
    pv.appendChild(cube);
    stage.appendChild(pv);
    return stage;
  }

  function renderShapeGrid() {
    var host = $('shape-grid');
    if (!host) return;
    host.innerHTML = '';
    SHAPES.forEach(function (sh) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'shape-opt' + (state.settings.cubeLook === sh.id ? ' on' : '');
      b.dataset.v = sh.id;
      b.appendChild(buildPreview(sh.id));
      var nm = document.createElement('span');
      nm.className = 'shape-opt__name';
      nm.textContent = shapeLabel(sh);
      b.appendChild(nm);
      host.appendChild(b);
    });
  }

  function applySettings() {
    var st = state.settings;
    document.body.classList.toggle('theme-light', st.theme === 'light');
    document.body.setAttribute('data-shape', st.cubeLook);
    applyLang();
    renderShapeGrid();
    var segs = [['set-theme', st.theme], ['set-lang', st.lang]];
    segs.forEach(function (pair) {
      var host = $(pair[0]);
      if (!host) return;
      var btns = host.querySelectorAll('button');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('on', btns[i].dataset.v === pair[1]);
      }
    });
    setSwitch('set-snd-change', st.changeSound);
    setSwitch('set-snd-tick', st.tickSound);
  }

  function setSwitch(id, on) {
    var b = $(id);
    if (!b) return;
    b.classList.toggle('on', !!on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  }

  function goSettings() {
    state.phase = 'settings';
    pauseAll();
    releaseAwake();
    show('screen-settings');
    applySettings();
    save();
  }

  function tickClick() {
    if (!state.settings.tickSound) return;
    var ctx = audio();
    if (!ctx) return;
    try {
      var t0 = ctx.currentTime + 0.005;
      var osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1180, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.055, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.035);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t0); osc.stop(t0 + 0.05);
    } catch (e) {}
  }

  function goDashboard() {
    state.phase = 'dashboard';
    sessionActive = false;
    pauseAll();
    releaseAwake();
    if (!dash) dashInit();
    renderDashboard();
    show('screen-dashboard');
    save();
  }

  function renderDashboard() {
    if (!dash) dashInit();
    var t = new Date();
    var today = new Date(t.getFullYear(), t.getMonth(), t.getDate());

    // day
    var d = dash.day;
    $('day-title').textContent = d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
    fillRows('day-rows', sumRange(d, d));
    $('day-next').hidden = isoKey(d) === isoKey(today);

    // week (Saturday to Friday)
    var ws = dash.weekStart, we = addDays(ws, 6);
    $('week-title').textContent = ws.getDate() + ' - ' + we.getDate();
    fillRows('week-rows', sumRange(ws, we));
    $('week-next').hidden = isoKey(ws) === isoKey(startOfWeek(today));

    // month
    var ms = new Date(dash.monthY, dash.monthM, 1);
    var me = new Date(dash.monthY, dash.monthM + 1, 0);
    $('month-title').textContent = MONTHS[dash.monthM];
    fillRows('month-rows', sumRange(ms, me));
    $('month-next').hidden = (dash.monthY === today.getFullYear() && dash.monthM === today.getMonth());

    // custom range
    var from = dash.from, to = dash.to;
    if (from > to) { var tmp = from; from = to; to = tmp; }
    if (to > today) to = today;
    $('range-from').value = isoKey(from);
    $('range-to').value = isoKey(to);
    $('range-from').max = isoKey(today);
    $('range-to').max = isoKey(today);
    $('range-from-btn').textContent = from.getDate() + ' ' + MONTHS[from.getMonth()] + ' ' + from.getFullYear();
    $('range-to-btn').textContent = to.getDate() + ' ' + MONTHS[to.getMonth()] + ' ' + to.getFullYear();
    $('range-title').textContent = from.getDate() + ' ' + MONTHS[from.getMonth()] + ' - ' + to.getDate() + ' ' + MONTHS[to.getMonth()];
    fillRows('range-rows', sumRange(from, to));
  }

  function openCatPicker(i) {
    picker.index = i;
    var sheet = $('cat-sheet');
    var opts = sheet.querySelectorAll('.cat-opt');
    for (var k = 0; k < opts.length; k++) {
      opts[k].classList.toggle('is-on', opts[k].dataset.cat === catKey(i));
    }
    sheet.classList.remove('hidden');
  }

  function closeCatPicker() {
    var sheet = $('cat-sheet');
    if (sheet) sheet.classList.add('hidden');
  }

  function enterFlow() {
    try { history.pushState({ ft: 'flow' }, ''); } catch (e) {}
  }

  function showContinue(on) {
    var b = $('btn-continue');
    if (b) b.hidden = !on;
  }

  function continueSession() {
    state.phase = 'run';
    sessionActive = true;
    state.savedSession = true;
    showContinue(false);
    state.timers.forEach(function (t, i) {
      if (i !== state.face) t.runningSince = null;
    });
    var cur = state.timers[state.face];
    if (!cur.userPaused && !cur.runningSince && cur.remainingMs > 0) cur.runningSince = now();
    setCubeRotation();
    show('screen-run');
    paintAll();
    keepAwake();
    resetOrientation();
    save();
  }

  function startSession() {
    state.timers.forEach(function (t) {
      t.durationMs = t.minutes * 60000;
      t.remainingMs = t.durationMs;
      t.runningSince = null;
      t.userPaused = false;
    });
    state.face = 0;
    state.savedSession = true;      // there is now a session to come back to
    showContinue(false);
    state.phase = 'countdown';
    enterFlow();
    sessionActive = false;
    resetOrientation();
    showManual(orient.manual);
    show('screen-run');
    setCubeRotation();
    paintAll();
    keepAwake();
    countdown();
  }

  function countdown() {
    var ov = $('countdown');
    var host = $('cd-digits');
    var n = 3;
    ov.classList.remove('hidden');
    function step() {
      host.innerHTML = '';
      var svg = digitsSvg(String(n), 'cd-pop');
      host.appendChild(svg);
      buzz(18);
      n--;
      if (n >= 1) {
        setTimeout(step, 780);
      } else {
        setTimeout(function () {
          ov.classList.add('hidden');
          host.innerHTML = '';
          state.phase = 'run';
          sessionActive = true;
          state.timers[state.face].runningSince = now();
          paintAll();
          save();
        }, 780);
      }
    }
    step();
  }

  /* ------------------------------------------------------------------ *
   * Wiring
   * ------------------------------------------------------------------ */
  function bind() {
    $('btn-start').addEventListener('click', startNewFlow);

    document.addEventListener('pointerdown', function () { audio(); }, { passive: true });
    $('btn-back-landing').addEventListener('click', goLanding);
    $('btn-restart').addEventListener('click', function () { buzz(12); startSession(); });
    $('btn-main-menu').addEventListener('click', function () { buzz(8); goLanding(); });
    $('btn-continue').addEventListener('click', function () { buzz(8); continueSession(); });
    $('btn-dashboard').addEventListener('click', function () { buzz(8); goDashboard(); });
    $('btn-dash-back').addEventListener('click', goLanding);
    function todayMid() { var t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); }
    $('day-prev').addEventListener('click', function () { dash.day = addDays(dash.day, -1); renderDashboard(); });
    $('day-next').addEventListener('click', function () {
      var nx = addDays(dash.day, 1);
      if (nx <= todayMid()) dash.day = nx;
      renderDashboard();
    });
    $('week-prev').addEventListener('click', function () { dash.weekStart = addDays(dash.weekStart, -7); renderDashboard(); });
    $('week-next').addEventListener('click', function () {
      var nx = addDays(dash.weekStart, 7);
      if (nx <= startOfWeek(todayMid())) dash.weekStart = nx;
      renderDashboard();
    });
    $('month-prev').addEventListener('click', function () {
      dash.monthM--; if (dash.monthM < 0) { dash.monthM = 11; dash.monthY--; }
      renderDashboard();
    });
    $('month-next').addEventListener('click', function () {
      var t = todayMid(), y = dash.monthY, m = dash.monthM + 1;
      if (m > 11) { m = 0; y++; }
      if (y < t.getFullYear() || (y === t.getFullYear() && m <= t.getMonth())) { dash.monthY = y; dash.monthM = m; }
      renderDashboard();
    });
    $('range-from-btn').addEventListener('click', function () { var el = $('range-from'); if (el.showPicker) { try { el.showPicker(); return; } catch (e) {} } el.focus(); el.click(); });
    $('range-to-btn').addEventListener('click', function () { var el = $('range-to'); if (el.showPicker) { try { el.showPicker(); return; } catch (e) {} } el.focus(); el.click(); });
    $('range-from').addEventListener('change', function () {
      var v = this.value; if (!v) return;
      dash.from = parseKey(v);
      if (dash.from > dash.to) dash.to = dash.from;
      renderDashboard();
    });
    $('range-to').addEventListener('change', function () {
      var v = this.value; if (!v) return;
      var t = todayMid(), to = parseKey(v);
      if (to > t) to = t;
      dash.to = to;
      if (dash.from > dash.to) dash.from = dash.to;
      renderDashboard();
    });
    function bindSeg(id, key) {
      var host = $(id);
      if (!host) return;
      host.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button[data-v]') : null;
        if (!b) return;
        state.settings[key] = b.dataset.v;
        buzz(8);
        applySettings();
        save();
      });
    }
    bindSeg('set-theme', 'theme');
    bindSeg('set-lang', 'lang');
    var grid = $('shape-grid');
    if (grid) grid.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-v]') : null;
      if (!b) return;
      state.settings.cubeLook = b.dataset.v;
      buzz(8);
      applySettings();
      save();
    });
    $('set-snd-change').addEventListener('click', function () {
      state.settings.changeSound = !state.settings.changeSound;
      if (state.settings.changeSound) flipSound();
      applySettings(); save();
    });
    $('set-snd-tick').addEventListener('click', function () {
      state.settings.tickSound = !state.settings.tickSound;
      if (state.settings.tickSound) tickClick();
      applySettings(); save();
    });
    $('btn-settings-back').addEventListener('click', goLanding);

    $('btn-help-home').addEventListener('click', openHelp);
    $('btn-help-run').addEventListener('click', openHelp);
    $('help-close').addEventListener('click', function () { $('help-sheet').classList.add('hidden'); });
    $('help-sheet').addEventListener('click', function (e) { if (e.target === $('help-sheet')) $('help-sheet').classList.add('hidden'); });
    $('cat-sheet').addEventListener('click', function (e) {
      if (e.target === $('cat-sheet')) closeCatPicker();
    });
    $('cat-cancel').addEventListener('click', closeCatPicker);
    Array.prototype.forEach.call(document.querySelectorAll('.cat-opt'), function (opt) {
      opt.addEventListener('click', function () {
        var i = picker.index;
        state.timers[i].category = opt.dataset.cat;
        var btn = document.querySelector('.row__cat[data-i="' + i + '"]');
        if (btn) btn.textContent = catOf(i).label;
        closeCatPicker();
        buzz(10);
        paintAll();
        save();
      });
    });

    $('btn-mirror').addEventListener('click', function () {
      state.mirror = !state.mirror;
      var b = $('btn-mirror');
      b.textContent = state.mirror
        ? 'Swipe and rotation are reversed. Tap to go back to normal'
        : 'Swipe or rotation feels reversed? Tap here';
      buzz(15);
      toast(state.mirror ? 'Swipe and rotation reversed' : 'Swipe and rotation back to normal');
      save();
    });
    $('btn-run').addEventListener('click', function () {
      if (actx && actx.state === 'suspended') actx.resume();
      requestMotionPermission().then(function (ok) {
        if (!ok) { orient.manual = true; showManual(true); }
        else if (orient.manual && perm.motion === 'granted') { orient.manual = false; showManual(false); }
        startSession();
      });
    });

    // back always lands on home, never on the setup screen
    $('btn-exit').addEventListener('click', function () {
      if (state.phase === 'landing') return;
      buzz(10);
      goLanding();
    });

    var permBtn = $('perm-btn');
    if (permBtn) permBtn.addEventListener('click', openPermSheet);
    var helpPerms = $('help-perms');
    if (helpPerms) helpPerms.addEventListener('click', function (e) {
      e.stopPropagation();
      $('help-sheet').classList.add('hidden');
      setTimeout(openPermSheet, 0);
    });
    $('perm-close').addEventListener('click', closePermSheet);
    $('perm-retry').addEventListener('click', function () {
      keepAwake();
      requestMotionPermission().then(function (ok) {
        if (!ok) toast('The browser will not ask again, follow the steps');
        if (ok && orient.manual) { orient.manual = false; showManual(false); resetOrientation(); }
        renderPermSheet();
        refreshPermUI();
      });
    });

    // swipe left/right changes timer (primary), a still tap counts toward the triple tap reset
    var taps = [];
    var tapTimer = null;
    // one tap: pause or resume. two taps: reset the current timer to its full length.
    function commitTaps() {
      tapTimer = null;
      var n = taps.length;
      taps = [];
      if (n >= 2) { resetTimer(state.face); return; }   // double tap: reset this timer
      togglePause(state.face);                          // single tap: pause / resume
    }

    var swipe = { active: false, x: 0, y: 0, dx: 0, dy: 0, t: 0, moved: false, id: null, lockUntil: 0, onCube: false };

    function previewDrag(dx) {
      var lean = Math.max(-30, Math.min(30, dx * 0.32));
      runCube.classList.add('cube--drag');
      runCube.style.transform = 'rotateX(-11deg) rotateY(' + (-90 * state.face + lean) + 'deg)';
    }

    function endDrag() {
      runCube.classList.remove('cube--drag');
      setCubeRotation();
    }

    function finishSwipe(dx, dy, dt, canceled) {
      var horizontal = Math.abs(dx) >= 34 && Math.abs(dx) > Math.abs(dy) * 1.1 && dt < 1200;
      if (horizontal) {
        var dir = dx > 0 ? -1 : 1;          // right-to-left = next, left-to-right = previous
        if (state.mirror) dir = -dir;
        if (dir > 0 && state.face === 3) {  // past the fourth timer: finish, never wrap
          goFinished();
          swipe.lockUntil = now() + 520;
          buzz(12);
          taps = [];
          return true;
        }
        switchFace(state.face + dir);       // exactly one timer per gesture
        swipe.lockUntil = now() + 520;      // ignore anything until the turn has finished
        buzz(12);
        taps = [];
        return true;
      }
      return false;
    }

    var stage = document.querySelector('.stage--run');

    stage.addEventListener('pointerdown', function (e) {
      if (state.phase !== 'run') return;
      if (e.isPrimary === false) { swipe.active = false; endDrag(); return; }   // ignore extra fingers
      if (now() < swipe.lockUntil) { swipe.active = false; return; }           // one gesture, one turn
      if (e.pointerType === 'touch' && e.pointerId != null) swipe.id = e.pointerId;
      swipe.active = true;
      swipe.x = e.clientX; swipe.y = e.clientY;
      swipe.dx = 0; swipe.dy = 0;
      swipe.t = now(); swipe.moved = false;
      // taps count only when the finger went down on the cube itself
      swipe.onCube = !!runCube && (e.target === runCube || runCube.contains(e.target));
    });

    stage.addEventListener('pointermove', function (e) {
      if (!swipe.active) return;
      if (swipe.id != null && e.pointerId != null && e.pointerId !== swipe.id) return;
      swipe.dx = e.clientX - swipe.x;
      swipe.dy = e.clientY - swipe.y;
      if (Math.abs(swipe.dx) > 8 && Math.abs(swipe.dx) >= Math.abs(swipe.dy)) {
        swipe.moved = true;
        previewDrag(swipe.dx);
      }
    });

    function release(e, canceled) {
      if (!swipe.active) return;
      swipe.active = false;
      if (e && e.clientX != null) {
        swipe.dx = e.clientX - swipe.x;
        swipe.dy = e.clientY - swipe.y;
      }
      var dt = now() - swipe.t;
      var did = finishSwipe(swipe.dx, swipe.dy, dt, canceled);
      endDrag();
      if (did) return;
      if (swipe.moved) return;              // a drag that was not a clean swipe does nothing
      if (!swipe.onCube) { taps = []; return; }   // empty space: taps do nothing at all
      taps.push(now());
      buzz(6);
      if (tapTimer) clearTimeout(tapTimer);
      tapTimer = setTimeout(commitTaps, 350);
    }

    stage.addEventListener('pointerup', function (e) { release(e, false); });
    // Android can claim a pan and cancel the pointer: treat a long-enough drag as a swipe instead of losing it
    stage.addEventListener('pointercancel', function (e) { release(e, true); });

    var hideState = { wasRunning: false };
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        if (state.phase === 'run' || state.phase === 'countdown') {
          hideState.wasRunning = !!state.timers[state.face].runningSince;
          pauseAll();
          releaseAwake();
          save();
        }
        return;
      }
      if (state.phase === 'run') {
        if (hideState.wasRunning) {
          resumeTimer(state.face);
          keepAwake();
        }
        tick();
      }
    });

    window.addEventListener('pagehide', save);

    // Android system back during the flow returns home instead of leaving the page
    window.addEventListener('popstate', function () {
      if (state.phase !== 'landing') goLanding();
    });
  }

  /* ------------------------------------------------------------------ *
   * Boot
   * ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------ *
   * Free finger rotation of the home cube
   *   drag any direction to turn it, a flick keeps it turning and settles.
   *   One transform per frame, nothing but rotateX/rotateY, and the slow
   *   idle spin comes back when nobody touches it.
   * ------------------------------------------------------------------ */
  function setupFreeRotate() {
    var stage = document.querySelector('.stage--landing');
    if (!stage || !landingCube) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var ax = -24, ay = -20, vx = 0, vy = 0;
    var dragging = false, lastX = 0, lastY = 0, lastT = 0, idleAt = 0;
    var downX = 0, downY = 0, moved = 0;

    landingCube.classList.remove('cube--spin');

    function apply() {
      landingCube.style.transform = 'rotateX(' + ax.toFixed(2) + 'deg) rotateY(' + ay.toFixed(2) + 'deg)';
    }

    function frame(now) {
      if (landingExit) { requestAnimationFrame(frame); return; }
      if (!dragging) {
        if (vy || vx) {
          ay += vy; ax += vx;
          vy *= 0.94; vx *= 0.92;
          if (Math.abs(vy) < 0.05) vy = 0;
          if (Math.abs(vx) < 0.05) vx = 0;
          if (ax < -55) { ax = -55; vx = 0; }
          if (ax > 28) { ax = 28; vx = 0; }
          apply();
        } else if (!reduce && now > idleAt && !landingCube.classList.contains('cube--menu')) {
          ay += 0.06;
          apply();
        }
      }
      requestAnimationFrame(frame);
    }

    stage.addEventListener('pointerdown', function (e) {
      if (e.isPrimary === false) return;
      dragging = true; vy = 0; vx = 0;
      lastX = e.clientX; lastY = e.clientY; lastT = performance.now();
      downX = e.clientX; downY = e.clientY; moved = 0;
      landingCube.classList.add('cube--drag');
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    }, { passive: true });

    stage.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var now = performance.now();
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      var dt = Math.max(8, now - lastT);
      ay += dx * 0.42;
      ax -= dy * 0.42;
      if (ax < -55) ax = -55;
      if (ax > 28) ax = 28;
      vy = Math.max(-9, Math.min(9, (dx * 0.42) / dt * 16));
      vx = Math.max(-6, Math.min(6, (-dy * 0.42) / dt * 16));
      lastX = e.clientX; lastY = e.clientY; lastT = now;
      moved = Math.max(moved, Math.sqrt((e.clientX - downX) * (e.clientX - downX) + (e.clientY - downY) * (e.clientY - downY)));
      apply();
    }, { passive: true });

    function frontFaceIndex() {
      return ((Math.round(-ay / 90) % 4) + 4) % 4;
    }

    function snapToNearestFace() {
      var idx = Math.round(-ay / 90);
      var target = -90 * idx;
      var turns = Math.round((ay - target) / 360);
      ay = target + turns * 360;
      ax = -11;
      vy = 0; vx = 0;
      landingCube.classList.add('cube--snap');
      apply();
      setTimeout(function () { landingCube.classList.remove('cube--snap'); }, 260);
    }

    function end(e) {
      if (!dragging) return;
      dragging = false;
      landingCube.classList.remove('cube--drag');
      idleAt = performance.now() + 1800;
      if (performance.now() - lastT > 90) { vy = 0; vx = 0; }
      if (moved >= 12) snapToNearestFace();
      // a still finger on a face opens that face's entry
      if (moved < 12 && e && e.clientX != null && !landingExit) {
        // the cube box itself projects to a line at right angles, so use the stage square it sits in
        var box = stage.getBoundingClientRect();
        var ccx = box.left + box.width / 2, ccy = box.top + box.height / 2;
        var half = Math.min(box.width, box.height) * 0.5;
        var inside = Math.abs(e.clientX - ccx) <= half && Math.abs(e.clientY - ccy) <= half;
        if (inside) openMenuFace(frontFaceIndex());
      }
    }
    stage.addEventListener('pointerup', end, { passive: true });
    stage.addEventListener('pointercancel', end, { passive: true });

    apply();
    requestAnimationFrame(frame);
  }

  function boot() {
    var bootStart = Date.now();
    buildCube(landingCube);
    landingCube.classList.add('cube--menu');
    buildCube(runCube);
    setupFreeRotate();
    load();
    paintAll();
    bind();
    attachOrientation();
    setInterval(tick, 200);
    setInterval(onOrientationSignal, 160);
    setInterval(orientationWatchdog, 1000);
    setInterval(save, 5000);
    if (!motionPromptable()) {
      perm.motion = readAngle() !== null ? 'granted' : 'unknown';
    }
    refreshPermUI();

    applySettings();
    goLanding();
    if (state.savedSession) showContinue(true);

    // dismiss the splash once the first screen has painted
    var sp = document.getElementById('splash');
    if (sp) {
      var wait = Math.max(0, 260 - (Date.now() - bootStart));
      setTimeout(function () {
        sp.classList.add('gone');
        setTimeout(function () { if (sp.parentNode) sp.remove(); }, 380);
      }, wait);
    }
  }

  boot();
})();
