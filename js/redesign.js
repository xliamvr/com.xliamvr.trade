/* LiamvTrade redesign layer: tema 3 mode, hero 3D prosedural, background hidup,
   navigasi roda kompas, progressive disclosure. Tidak mengubah engine/data. */
(function () {
  'use strict';
  var THEMES = ['olympus', 'asgard', 'tartarus'];
  var LEGACY = { 'zenith-light': 'olympus', 'obsidian-violet': 'asgard', 'sakura-koi': 'asgard', 'gold-noir': 'asgard', 'classic': 'asgard' };
  var root = document.documentElement;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function motionOff() { var t = root.getAttribute('data-motion-tier'); return reduced || t === 'off'; }
  function motionHemat() { return root.getAttribute('data-motion-tier') === 'hemat'; }
  function $(id) { return document.getElementById(id); }
  function txt(id) { var e = $(id); return e ? (e.textContent || '').trim() : ''; }

  /* ---------- Tema ---------- */
  function normalizeTheme(v) { return THEMES.indexOf(v) >= 0 ? v : (LEGACY[v] || 'asgard'); }
  function currentTheme() { return normalizeTheme(root.getAttribute('data-theme')); }
  function applyTheme(name, save) {
    name = normalizeTheme(name);
    root.setAttribute('data-theme', name);
    if (name === 'olympus') root.classList.remove('dark'); else root.classList.add('dark');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', name === 'olympus' ? '#f6f1e3' : name === 'tartarus' ? '#000000' : '#0d0718');
    if (save !== false) { try { localStorage.setItem('liamvtrade_ui_theme', name); localStorage.setItem('liamvtrade_theme_mode', name === 'olympus' ? 'light' : 'dark'); } catch (_) {} }
    document.querySelectorAll('#rd-theme-picker button').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-rd-theme') === name ? 'true' : 'false');
    });
    var sel = $('sel-ui-theme'); if (sel && sel.value !== name) sel.value = name;
    window.dispatchEvent(new CustomEvent('rd-theme', { detail: name }));
    return name;
  }
  var ICONS = {
    olympus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/></svg>',
    asgard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 9-7 9-7-9z"/><path d="M12 3v18M5 12h14"/></svg>',
    tartarus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13.5A8.5 8.5 0 1 1 10.5 4a7 7 0 0 0 9.5 9.5z"/></svg>'
  };
  function buildThemePicker() {
    var old = $('btn-theme-toggle');
    if (!old || $('rd-theme-picker')) return;
    var wrap = document.createElement('div');
    wrap.id = 'rd-theme-picker'; wrap.setAttribute('role', 'group'); wrap.setAttribute('aria-label', 'Mode tema');
    THEMES.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button'; b.setAttribute('data-rd-theme', t);
      b.setAttribute('aria-label', 'Tema ' + t.charAt(0).toUpperCase() + t.slice(1));
      b.title = t.charAt(0).toUpperCase() + t.slice(1);
      b.innerHTML = ICONS[t];
      b.addEventListener('click', function () { applyTheme(t); });
      wrap.appendChild(b);
    });
    old.style.display = 'none';
    old.parentNode.insertBefore(wrap, old);
    var sel = $('sel-ui-theme');
    if (sel) sel.innerHTML = '<option value="olympus">Olympus (terang emas-putih)</option><option value="asgard">Asgard (ungu)</option><option value="tartarus">Tartarus (hitam-putih)</option>';
  }
  // toggleThemeMode lama -> siklus 3 mode
  var origToggle = window.toggleThemeMode;
  window.toggleThemeMode = function () {
    var i = THEMES.indexOf(currentTheme());
    applyTheme(THEMES[(i + 1) % THEMES.length]);
  };
  var origApply = window.applyTerminalTheme;
  window.applyTerminalTheme = function (v) { applyTheme(v); };

  /* ---------- Background hidup ---------- */
  var bgState = { px: 0, py: 0, tx: 0, ty: 0, scroll: 0 };
  function buildBackground() {
    if ($('rd-bg')) return;
    var bg = document.createElement('div'); bg.id = 'rd-bg'; bg.setAttribute('aria-hidden', 'true');
    bg.innerHTML = '<div class="rd-orb o1"></div><div class="rd-orb o2"></div><div class="rd-orb o3"></div><canvas id="rd-bg-canvas"></canvas>';
    document.body.insertBefore(bg, document.body.firstChild);
    var canvas = bg.querySelector('canvas'), ctx = null;
    try { ctx = canvas.getContext('2d'); } catch (_) {}
    var parts = [], W = 0, H = 0, raf = 0, last = 0;
    function resize() {
      W = canvas.width = Math.min(window.innerWidth, 900);
      H = canvas.height = Math.min(window.innerHeight, 1200);
      var n = motionHemat() ? 18 : 42;
      parts = [];
      for (var i = 0; i < n; i++) parts.push({ x: Math.random() * W, y: Math.random() * H, r: .6 + Math.random() * 1.7, s: .04 + Math.random() * .12, p: Math.random() * 6.28 });
    }
    function colors() {
      var t = currentTheme();
      return t === 'olympus' ? '180,130,20' : t === 'tartarus' ? '255,255,255' : '192,132,252';
    }
    function frame(ts) {
      raf = requestAnimationFrame(frame);
      if (document.hidden || motionOff()) return;
      if (ts - last < 50) return; last = ts;
      bgState.px += (bgState.tx - bgState.px) * .04;
      bgState.py += (bgState.ty - bgState.py) * .04;
      var orbs = bg.querySelectorAll('.rd-orb');
      orbs.forEach(function (o, i) {
        var f = (i + 1) * 7;
        o.style.transform = 'translate(' + (bgState.px * f) + 'px,' + (bgState.py * f - bgState.scroll * .03 * (i + 1)) + 'px)';
      });
      if (!ctx) return;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(' + colors() + ',.55)';
      parts.forEach(function (p) {
        p.y -= p.s; p.x += Math.sin(ts / 2400 + p.p) * .08;
        if (p.y < -4) { p.y = H + 4; p.x = Math.random() * W; }
        var a = .25 + .35 * (0.5 + 0.5 * Math.sin(ts / 1600 + p.p));
        ctx.globalAlpha = a;
        ctx.beginPath(); ctx.arc(p.x + bgState.px * 12, p.y + bgState.py * 12, p.r, 0, 6.29); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
    resize(); window.addEventListener('resize', resize);
    window.addEventListener('scroll', function () { bgState.scroll = window.scrollY || 0; }, { passive: true });
    window.addEventListener('pointermove', function (e) {
      bgState.tx = (e.clientX / window.innerWidth - .5) * 2;
      bgState.ty = (e.clientY / window.innerHeight - .5) * 2;
    }, { passive: true });
    if (!motionOff()) raf = requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', function () { last = 0; });
  }

  /* ---------- Hero 3D prosedural (canvas, tanpa library berat) ---------- */
  var PALETTES = {
    olympus: { main: '#ffd75e', glow: 'rgba(255,190,40,', up: '#ffcf3f', down: '#b07fe8', ring: 'rgba(255,215,94,.8)' },
    asgard: { main: '#c084fc', glow: 'rgba(168,85,247,', up: '#f59e0b', down: '#a855f7', ring: 'rgba(192,132,252,.55)' },
    tartarus: { main: '#ffffff', glow: 'rgba(255,255,255,', up: '#ffffff', down: '#737373', ring: 'rgba(255,255,255,.5)' }
  };
  function buildHero() {
    var beranda = $('tab-beranda');
    if (!beranda || $('rd-hero')) return;
    var hero = document.createElement('div'); hero.id = 'rd-hero';
    hero.innerHTML = '<canvas id="rd-hero-canvas" aria-label="Mata Olympus Forge berputar, geser untuk memutar"></canvas>' +
      '<div class="rd-hero-cap"><div><div class="rd-hero-title">LIAMVTRADE</div><div class="rd-hero-sub">OLYMPUS FORGE · xliamvr</div></div>' +
      '<div class="rd-hero-sub" id="rd-hero-session"></div></div>';
    beranda.insertBefore(hero, beranda.firstChild);
    var summary = document.createElement('div');
    summary.className = 'rd-summary'; summary.id = 'rd-summary';
    summary.innerHTML =
      chip('signals', 'Sinyal', 'rd-sum-signal', 'rd-sum-signal-sub') +
      chip('news', 'News terdekat', 'rd-sum-news', 'rd-sum-news-sub') +
      chip('chart', 'XAUUSD', 'rd-sum-xau', 'rd-sum-xau-sub') +
      chip('chart', 'BTCUSDT', 'rd-sum-btc', 'rd-sum-btc-sub');
    function chip(tab, k, v, s) {
      return '<button type="button" class="rd-chip" data-rd-goto="' + tab + '"><div class="k">' + k + '</div><div class="v" id="' + v + '">--</div><div class="s" id="' + s + '"></div></button>';
    }
    beranda.insertBefore(summary, hero.nextSibling);
    summary.querySelectorAll('[data-rd-goto]').forEach(function (b) {
      b.addEventListener('click', function () { if (window.switchMainTab) window.switchMainTab(b.getAttribute('data-rd-goto')); });
    });
    var canvas = $('rd-hero-canvas'), ctx = null;
    try { ctx = canvas.getContext('2d'); } catch (_) {}
    if (!ctx) { // fallback logo transparan
      canvas.outerHTML = '<img class="rd-hero-fallback" src="./logo-liamvtrade.png" alt="Logo LiamvTrade" />';
      return;
    }
    var yaw = 0, pitch = 0, vyaw = 0, dragging = false, lastX = 0, lastY = 0, raf = 0, last = 0;
    canvas.addEventListener('pointerdown', function (e) { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      vyaw = (e.clientX - lastX) * .008; yaw += vyaw;
      pitch = Math.max(-.6, Math.min(.6, pitch + (e.clientY - lastY) * .005));
      lastX = e.clientX; lastY = e.clientY;
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) { canvas.addEventListener(ev, function () { dragging = false; }); });
    function draw(ts) {
      raf = requestAnimationFrame(draw);
      if (document.hidden) return;
      var pane = $('tab-beranda');
      if (!pane || !pane.classList.contains('active')) return;
      if (ts - last < 33) return; last = ts;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== w * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      var pal = PALETTES[currentTheme()];
      var t = motionOff() ? 0 : ts / 1000;
      if (!dragging && !motionOff()) { yaw += .0035 + vyaw; vyaw *= .94; pitch *= .995; }
      var cx = w / 2, cy = h / 2 - 8 + Math.sin(t * 1.1) * 5;
      var R = Math.min(w, h) * .30;
      // glow berdenyut
      var pulse = .30 + .10 * Math.sin(t * 1.6);
      var g = ctx.createRadialGradient(cx, cy, 4, cx, cy, R * 2.1);
      g.addColorStop(0, pal.glow + pulse + ')'); g.addColorStop(1, pal.glow + '0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // cincin orbit 3D (elips miring, berputar)
      for (var ring = 0; ring < 2; ring++) {
        ctx.beginPath();
        var rr = R * (1.45 + ring * .28), tilt = .38 + ring * .14;
        for (var a = 0; a <= 64; a++) {
          var th = a / 64 * Math.PI * 2 + yaw * (ring ? -.6 : 1);
          var x = cx + Math.cos(th) * rr, y = cy + Math.sin(th) * rr * tilt + Math.sin(yaw) * 6;
          if (a === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = pal.ring; ctx.lineWidth = 1.4; ctx.stroke();
      }
      // candle mengorbit naik
      for (var i = 0; i < 9; i++) {
        var th2 = yaw * 1.4 + i / 9 * Math.PI * 2;
        var depth = (Math.sin(th2) + 1) / 2;
        var ox = cx + Math.cos(th2) * R * 1.62;
        var oy = cy + Math.sin(th2) * R * .58 - i * 2.2 + Math.sin(t * 1.4 + i) * 3;
        var ch = (16 + (i % 4) * 9) * (.6 + depth * .65), cw = 7 + depth * 6;
        ctx.globalAlpha = .35 + depth * .65;
        ctx.strokeStyle = i % 2 ? pal.down : pal.up; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(ox, oy - ch * .75); ctx.lineTo(ox, oy + ch * .75); ctx.stroke();
        var cg = ctx.createLinearGradient(ox, oy - ch / 2, ox, oy + ch / 2);
        cg.addColorStop(0, i % 2 ? pal.down : pal.up); cg.addColorStop(1, pal.glow + '.25)');
        ctx.fillStyle = cg; ctx.shadowColor = i % 2 ? pal.down : pal.up; ctx.shadowBlur = 10 * depth;
        ctx.fillRect(ox - cw / 2, oy - ch / 2, cw, ch); ctx.shadowBlur = 0;
      }
      ctx.globalAlpha = 1;
      // bayangan melayang di bawah mata (kedalaman)
      ctx.beginPath();
      ctx.ellipse(cx, cy + R * 1.28, R * 1.25, R * .20, 0, 0, 6.29);
      ctx.fillStyle = 'rgba(0,0,0,.30)'; ctx.fill();
      // mata OLF: almond + iris mengikuti yaw/pitch
      var ew = R * 1.55, eh = R * .82;
      // lapisan ekstrusi belakang (offset mengikuti yaw = terasa tebal/3D)
      for (var lay = 3; lay >= 1; lay--) {
        var lox = -Math.sin(yaw) * lay * 5, loy = lay * 3.2;
        ctx.beginPath();
        ctx.moveTo(cx - ew + lox, cy + loy);
        ctx.quadraticCurveTo(cx + lox, cy - eh * 1.5 + loy, cx + ew + lox, cy + loy);
        ctx.quadraticCurveTo(cx + lox, cy + eh * 1.5 + loy, cx - ew + lox, cy + loy);
        ctx.closePath();
        ctx.strokeStyle = pal.glow + (0.16 + lay * 0.08) + ')'; ctx.lineWidth = 2.4; ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(cx - ew, cy);
      ctx.quadraticCurveTo(cx, cy - eh * 1.5, cx + ew, cy);
      ctx.quadraticCurveTo(cx, cy + eh * 1.5, cx - ew, cy);
      ctx.closePath();
      var eg = ctx.createLinearGradient(cx, cy - eh, cx, cy + eh);
      eg.addColorStop(0, pal.glow + '.42)'); eg.addColorStop(.5, pal.glow + '.14)'); eg.addColorStop(1, pal.glow + '.34)');
      ctx.fillStyle = eg; ctx.fill();
      ctx.strokeStyle = pal.main; ctx.lineWidth = 3.4;
      ctx.shadowColor = pal.glow + '.9)'; ctx.shadowBlur = 22;
      ctx.stroke(); ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(cx - ew * .86, cy);
      ctx.quadraticCurveTo(cx, cy - eh * 1.18, cx + ew * .86, cy);
      ctx.quadraticCurveTo(cx, cy + eh * 1.18, cx - ew * .86, cy);
      ctx.closePath(); ctx.strokeStyle = pal.ring; ctx.lineWidth = 1.4; ctx.stroke();
      var ix = cx + Math.sin(yaw) * R * .34, iy = cy + pitch * R * .5;
      var ig = ctx.createRadialGradient(ix, iy, 2, ix, iy, R * .52);
      ig.addColorStop(0, pal.glow + '.95)'); ig.addColorStop(.55, pal.glow + '.45)'); ig.addColorStop(1, pal.glow + '0)');
      ctx.fillStyle = ig;
      ctx.beginPath(); ctx.arc(ix, iy, R * .52, 0, 6.29); ctx.fill();
      [0.42, 0.34, 0.26].forEach(function (rr, ri) {
        ctx.strokeStyle = ri === 1 ? pal.main : pal.ring; ctx.lineWidth = ri === 1 ? 2.6 : 1.4;
        ctx.beginPath(); ctx.arc(ix, iy, R * rr, 0, 6.29); ctx.stroke();
      });
      for (var sp = 0; sp < 12; sp++) {
        var sa = sp / 12 * Math.PI * 2 + yaw * .6;
        ctx.strokeStyle = pal.ring; ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(ix + Math.cos(sa) * R * .13, iy + Math.sin(sa) * R * .13);
        ctx.lineTo(ix + Math.cos(sa) * R * .32, iy + Math.sin(sa) * R * .32);
        ctx.stroke();
      }
      ctx.fillStyle = pal.main; ctx.shadowColor = pal.glow + '.9)'; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(ix, iy, R * .11, 0, 6.29); ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.beginPath(); ctx.arc(ix - R * .05, iy - R * .06, R * .035, 0, 6.29); ctx.fill();
      // segmen cincin DEPAN (melintas di depan mata = parallax 3D)
      ctx.beginPath();
      for (var fa = 0; fa <= 40; fa++) {
        var fth = fa / 40 * Math.PI + yaw;
        var fx = cx + Math.cos(fth) * R * 1.45, fy = cy + Math.sin(fth) * R * 1.45 * .38 + Math.sin(yaw) * 6;
        if (fa === 0) ctx.moveTo(fx, fy); else ctx.lineTo(fx, fy);
      }
      ctx.strokeStyle = pal.main; ctx.lineWidth = 2.2;
      ctx.shadowColor = pal.glow + '.8)'; ctx.shadowBlur = 10; ctx.stroke(); ctx.shadowBlur = 0;
      // bintang atas-bawah logo
      [[cx, cy - eh * 1.85], [cx, cy + eh * 1.85]].forEach(function (p) {
        ctx.beginPath();
        ctx.moveTo(p[0], p[1] - 10); ctx.quadraticCurveTo(p[0], p[1], p[0] + 10, p[1]);
        ctx.quadraticCurveTo(p[0], p[1], p[0], p[1] + 10); ctx.quadraticCurveTo(p[0], p[1], p[0] - 10, p[1]);
        ctx.quadraticCurveTo(p[0], p[1], p[0], p[1] - 10);
        ctx.fillStyle = pal.main; ctx.fill();
      });
    }
    raf = requestAnimationFrame(draw);
    window.__rdHero = { getYaw: function () { return yaw; } };
  }
  function refreshSummary() {
    if (!$('rd-summary')) return;
    var set = function (id, v) { var e = $(id); if (e && v) e.textContent = v; };
    set('rd-sum-xau', txt('pair-btn-price-XAUUSD')); set('rd-sum-xau-sub', 'EUR ' + (txt('pair-btn-price-EURUSD') || '--') + ' · US100 ' + (txt('pair-btn-price-US100') || '--'));
    set('rd-sum-btc', txt('pair-btn-price-BTCUSDT')); set('rd-sum-btc-sub', txt('header-feed-status-badge'));
    (function () {
      var raw = txt('sig-score-label'), m = raw.match(/([0-9]+(?:\.[0-9]+)?)\s*\/\s*10/);
      var st = (raw.match(/\(([A-Z_]+)\)/) || [])[1];
      set('rd-sum-signal', m ? m[1] + ' / 10' : '--');
      set('rd-sum-signal-sub', st ? st.replace(/_/g, ' ') : (txt('sig-method-label') || ''));
    })();
    set('rd-sum-news', txt('news-stage-countdown') || '--'); set('rd-sum-news-sub', txt('news-stage-badge'));
    set('rd-hero-session', txt('session-badge'));
  }

  /* ---------- Navigasi roda kompas ---------- */
  var NAV = [
    { tab: 'beranda', label: 'Home', svg: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>' },
    { tab: 'news', label: 'News', svg: '<path d="M5 4h11l3 3v13H5zM9 9h6M9 13h6M9 17h4"/>' },
    { tab: 'signals', label: 'Sinyal', svg: '<path d="M3 12h4l3-7 4 14 3-7h4"/>' },
    { tab: 'chart', label: 'Chart', svg: '<path d="M7 16V9M12 16V5M17 16v-5M4 20h16"/>' },
    { tab: 'profil', label: 'Profil', svg: '<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>' }
  ];
  var wheel = { offset: 0, target: 0, vel: 0, active: 'beranda', dragging: false, moved: 0 };
  function angleFor(i) { return (i - 2) * 27; }
  var NAV_X = [-124, -62, 0, 62, 124]; /* posisi ikon TETAP, tidak berpindah */
  function layoutWheel() {
    document.querySelectorAll('#rd-wheel .rd-item').forEach(function (el, i) {
      var active = NAV[i].tab === wheel.active;
      var y = -Math.round(10 * Math.cos(NAV_X[i] / 124 * Math.PI / 2)); /* busur dangkal tetap */
      el.style.transform = 'translate(' + NAV_X[i] + 'px,' + y + 'px) scale(' + (active ? 1.12 : .94) + ')';
      el.style.opacity = active ? '1' : '.82';
      el.classList.toggle('active', active);
      el.setAttribute('aria-current', active ? 'page' : 'false');
    });
    /* cincin di belakang yang bergerak/berputar mengikuti pilihan aktif */
    var ring = document.querySelector('#rd-wheel .rd-ring');
    if (ring) {
      var idx = Math.max(0, NAV.findIndex(function (n) { return n.tab === wheel.active; }));
      var y = -Math.round(10 * Math.cos(NAV_X[idx] / 124 * Math.PI / 2));
      ring.style.transform = 'translate(' + NAV_X[idx] + 'px,' + y + 'px) rotate(' + (wheel.offset * 4) + 'deg)';
    }
  }
  function springWheel() {
    if (motionOff()) { wheel.offset = wheel.target; layoutWheel(); return; }
    var step = function () {
      var diff = wheel.target - wheel.offset;
      wheel.vel = wheel.vel * .78 + diff * .14;
      wheel.offset += wheel.vel;
      layoutWheel();
      if (Math.abs(diff) > .05 || Math.abs(wheel.vel) > .05) requestAnimationFrame(step);
      else { wheel.offset = wheel.target; layoutWheel(); }
    };
    requestAnimationFrame(step);
  }
  function setActiveTab(tab, rotate) {
    var i = NAV.findIndex(function (n) { return n.tab === tab; });
    if (i < 0) return;
    wheel.active = tab;
    if (rotate !== false) { wheel.target = i * 72; springWheel(); } else { wheel.offset = wheel.target = i * 72; layoutWheel(); }
  }
  function buildWheel() {
    var nav = document.querySelector('nav');
    if (!nav || $('rd-wheel')) return;
    nav.classList.add('rd-wheel-nav');
    nav.setAttribute('aria-label', 'Navigasi utama');
    var old = nav.innerHTML;
    nav.innerHTML = '<div id="rd-wheel" role="navigation" aria-label="Roda navigasi">' +
      '<div class="rd-arc" aria-hidden="true"></div><div class="rd-ring" aria-hidden="true"></div>' +
      NAV.map(function (n) {
        return '<button type="button" class="rd-item" data-rd-nav="' + n.tab + '" aria-label="' + n.label + '">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + n.svg + '</svg>' +
          '<span>' + n.label + '</span></button>';
      }).join('') +
      '<div class="rd-orb" aria-hidden="true"><img src="./logo-liamvtrade.png" alt="" /></div></div>' +
      '<div id="rd-nav-legacy" style="display:none">' + old + '</div>';
    var el = $('rd-wheel'), startX = 0, startOffset = 0;
    el.querySelectorAll('.rd-item').forEach(function (b) {
      b.addEventListener('click', function () {
        if (wheel.moved > 8) return;
        if (window.switchMainTab) window.switchMainTab(b.getAttribute('data-rd-nav'));
      });
    });
    el.addEventListener('pointerdown', function (e) { wheel.dragging = true; wheel.moved = 0; startX = e.clientX; startOffset = wheel.offset; });
    el.addEventListener('pointermove', function (e) {
      if (!wheel.dragging) return;
      var dx = e.clientX - startX;
      wheel.moved = Math.max(wheel.moved, Math.abs(dx));
      wheel.dragDx = dx;
    });
    var end = function () {
      if (!wheel.dragging) return; wheel.dragging = false;
      if (wheel.moved > 8) {
        var cur = Math.max(0, NAV.findIndex(function (n) { return n.tab === wheel.active; }));
        var best = Math.max(0, Math.min(NAV.length - 1, cur + Math.round((wheel.dragDx || 0) / 56)));
        if (window.switchMainTab) window.switchMainTab(NAV[best].tab);
        setTimeout(function () { wheel.moved = 0; }, 60);
      }
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    // sinkron bila tab diganti dari tempat lain
    var origSwitch = window.switchMainTab;
    if (origSwitch && !origSwitch.__rd) {
      var wrapped = function (tab) { var r = origSwitch.apply(this, arguments); setActiveTab(tab); return r; };
      wrapped.__rd = true; window.switchMainTab = wrapped;
    }
    var activePane = document.querySelector('.tab-pane.active');
    setActiveTab(activePane ? activePane.id.replace('tab-', '') : 'beranda', false);
    wheel.offset = wheel.target = Math.max(0, NAV.findIndex(function (n) { return n.tab === wheel.active; })) * 72;
    layoutWheel();
  }

  /* ---------- Progressive disclosure ---------- */
  function disclose(el, label) {
    if (!el || el.dataset.rdDisclosed) return;
    el.dataset.rdDisclosed = '1';
    el.classList.add('rd-disclosed');
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'rd-info-btn';
    btn.setAttribute('aria-label', label || 'Lihat detail'); btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';
    btn.addEventListener('click', function () {
      var open = el.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    el.parentNode.insertBefore(btn, el);
  }
  function buildDisclosure() {
    disclose($('session-desc'), 'Detail sesi');
    disclose($('intel-regime-advice'), 'Detail kondisi pasar');
    disclose($('us100-index-note'), 'Catatan selisih US100');
    var sig = $('sig-score-breakdown'); // sudah tersembunyi bawaan; biarkan
    document.querySelectorAll('#tab-beranda .glass-card > p.text-\\[11px\\], #tab-beranda .glass-card > p.text-xs').forEach(function (p) {
      if ((p.textContent || '').length > 90) disclose(p, 'Lihat penjelasan');
    });
  }


  /* ---------- Kontrol kustom: chip geser + saklar ---------- */
  var CHIP_GROUPS = ['.pair-select-btn', '.tf-select-btn', '.news-pair-btn', '.news-period-btn',
    '.news-impact-btn', '.news-currency-btn', '.log-pair-btn', '.recap-period-btn'];
  var ACTIVE_RE = /bg-blue-600|bg-cyan-500|bg-sky-500|bg-amber-500/;
  var chipTracks = [];
  function chipActive(btn) { return ACTIVE_RE.test(btn.className || ''); }
  function moveIndicator(track) {
    var ind = track.querySelector(':scope > .olf-chip-ind');
    var btn = track.querySelector(':scope > button.olf-active');
    if (!ind) return;
    if (!btn || !btn.offsetWidth) { ind.style.opacity = '0'; return; }
    ind.style.opacity = '1';
    ind.style.width = btn.offsetWidth + 'px';
    ind.style.height = btn.offsetHeight + 'px';
    ind.style.transform = 'translate(' + btn.offsetLeft + 'px,' + btn.offsetTop + 'px)';
  }
  function syncTrack(track) {
    var btns = track.querySelectorAll(':scope > button');
    var any = false;
    btns.forEach(function (b) { if (chipActive(b)) any = true; });
    btns.forEach(function (b) {
      var on = any ? chipActive(b) : b.classList.contains('olf-active');
      if (b.classList.contains('olf-active') !== on) b.classList.toggle('olf-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    moveIndicator(track);
  }
  function buildControls() {
    ['chk-cold-intro', 'chk-dev-fps-overlay', 'cloudEnabledToggle', 'chk-news-push-very-high', 'chk-data-saver']
      .forEach(function (id) { var e = $(id); if (e) e.classList.add('olf-switch'); });
    CHIP_GROUPS.forEach(function (sel) {
      var first = document.querySelector(sel);
      if (!first || !first.parentNode) return;
      var track = first.parentNode;
      if (track.classList.contains('olf-chip-track')) return;
      track.classList.add('olf-chip-track');
      var ind = document.createElement('span');
      ind.className = 'olf-chip-ind'; ind.setAttribute('aria-hidden', 'true');
      track.insertBefore(ind, track.firstChild);
      chipTracks.push(track);
      track.querySelectorAll(':scope > button').forEach(function (b) {
        b.addEventListener('click', function () {
          track.querySelectorAll(':scope > button').forEach(function (x) { x.classList.toggle('olf-active', x === b); });
          moveIndicator(track);
          setTimeout(function () { syncTrack(track); }, 60);
        });
      });
      if (window.MutationObserver) {
        new MutationObserver(function () { syncTrack(track); })
          .observe(track, { attributes: true, attributeFilter: ['class'], subtree: true });
      }
      syncTrack(track);
    });
    window.addEventListener('resize', function () { chipTracks.forEach(moveIndicator); });
    setInterval(function () { chipTracks.forEach(moveIndicator); }, 1200);
  }

  function init() {
    buildThemePicker();
    applyTheme(currentTheme(), false);
    buildBackground();
    buildHero();
    buildWheel();
    buildDisclosure();
    buildControls();
    refreshSummary();
    setInterval(refreshSummary, 2000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.LiamRedesign = { applyTheme: applyTheme, currentTheme: currentTheme, setActiveTab: setActiveTab, wheel: wheel, THEMES: THEMES, chipTracks: chipTracks, syncTrack: syncTrack };
})();
