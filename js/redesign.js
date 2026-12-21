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
    bg.innerHTML = '<div class="rd-nebula"></div><div class="rd-nebula n2"></div>' +
      '<div class="rd-orb o1"></div><div class="rd-orb o2"></div><div class="rd-orb o3"></div>' +
      '<canvas id="rd-bg-canvas"></canvas>';
    document.body.insertBefore(bg, document.body.firstChild);
    var canvas = bg.querySelector('canvas'), ctx = null;
    try { ctx = canvas.getContext('2d'); } catch (_) {}
    var stars = [], parts = [], W = 0, H = 0, raf = 0, last = 0, meteor = null, nextMeteor = 6000;
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = canvas.width = Math.round(Math.min(window.innerWidth, 900) * dpr);
      H = canvas.height = Math.round(Math.min(window.innerHeight, 1200) * dpr);
      canvas.dataset.dpr = dpr;
      var hemat = motionHemat();
      var nStar = hemat ? 70 : 150, nPart = hemat ? 16 : 38;
      stars = []; parts = [];
      for (var i = 0; i < nStar; i++) stars.push({
        x: Math.random() * W, y: Math.random() * H,
        r: (0.5 + Math.random() * 1.5) * dpr, depth: 0.25 + Math.random() * 0.75,
        tw: 0.6 + Math.random() * 1.8, p: Math.random() * 6.28, spark: Math.random() < 0.07
      });
      for (var j = 0; j < nPart; j++) parts.push({
        x: Math.random() * W, y: Math.random() * H, r: (0.9 + Math.random() * 2.1) * dpr,
        s: (0.14 + Math.random() * 0.3) * dpr, sway: 14 + Math.random() * 26,
        p: Math.random() * 6.28, depth: 0.5 + Math.random() * 0.9
      });
    }
    function colors() {
      var t = currentTheme();
      return t === 'olympus' ? '160,110,10' : t === 'tartarus' ? '255,255,255' : '216,180,254';
    }
    function starColor() {
      var t = currentTheme();
      return t === 'olympus' ? '120,85,10' : t === 'tartarus' ? '255,255,255' : '237,233,255';
    }
    function draw(ts) {
      if (!ctx) return;
      var dpr = parseFloat(canvas.dataset.dpr || 1);
      ctx.clearRect(0, 0, W, H);
      var sc = starColor(), pc = colors();
      /* bintang berkelip, parallax per kedalaman */
      stars.forEach(function (st) {
        var tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(ts / (700 / st.tw) + st.p));
        var x = st.x + bgState.px * 26 * st.depth * dpr;
        var y = st.y + bgState.py * 18 * st.depth * dpr - (bgState.scroll * 0.05 * st.depth) % (H + 8);
        if (y < -6) y += H + 12;
        ctx.globalAlpha = (currentTheme() === 'olympus' ? 0.4 : 0.85) * tw;
        ctx.fillStyle = 'rgb(' + sc + ')';
        ctx.beginPath(); ctx.arc(x, y, st.r * (0.8 + tw * 0.45), 0, 6.29); ctx.fill();
        if (st.spark && tw > 0.82) { /* kilau bintang salib sesekali */
          var L = 7 * dpr * tw;
          ctx.globalAlpha *= 0.8; ctx.strokeStyle = 'rgb(' + sc + ')'; ctx.lineWidth = dpr;
          ctx.beginPath();
          ctx.moveTo(x - L, y); ctx.lineTo(x + L, y);
          ctx.moveTo(x, y - L); ctx.lineTo(x, y + L);
          ctx.stroke();
        }
      });
      /* partikel cahaya naik + goyang, jelas terlihat bergerak */
      parts.forEach(function (p) {
        var x = p.x + Math.sin(ts / 2100 + p.p) * p.sway * dpr + bgState.px * 34 * p.depth * dpr;
        var y = p.y + bgState.py * 24 * p.depth * dpr;
        var a = 0.3 + 0.5 * (0.5 + 0.5 * Math.sin(ts / 1300 + p.p));
        ctx.globalAlpha = a;
        ctx.fillStyle = 'rgb(' + pc + ')';
        ctx.beginPath(); ctx.arc(x, y, p.r, 0, 6.29); ctx.fill();
        ctx.globalAlpha = a * 0.28;
        ctx.beginPath(); ctx.arc(x, y, p.r * 3.1, 0, 6.29); ctx.fill();
      });
      /* galaksi spiral halus: dua lengan berputar sangat pelan di pojok atas */
      (function () {
        var gx = W * 0.8 + bgState.px * 14 * dpr, gy = H * 0.16 + bgState.py * 10 * dpr;
        var baseR = Math.min(W, H) * 0.34, rot = ts / 90000;
        ctx.save();
        ctx.translate(gx, gy); ctx.rotate(-0.42); ctx.scale(1, 0.42);
        for (var arm = 0; arm < 2; arm++) {
          for (var gi = 0; gi < 46; gi++) {
            var f = gi / 46, ang = rot + arm * Math.PI + f * 3.6;
            var rr = baseR * (0.08 + f * 0.92);
            var spread = (Math.sin(gi * 12.9898) * 43758.5453) % 1;
            var gx2 = Math.cos(ang) * rr, gy2 = Math.sin(ang) * rr + spread * baseR * 0.05;
            ctx.globalAlpha = (currentTheme() === 'olympus' ? 0.16 : 0.34) * (1 - f * 0.75);
            ctx.fillStyle = 'rgb(' + pc + ')';
            ctx.beginPath(); ctx.arc(gx2, gy2, (1.6 - f) * dpr + 0.4, 0, 6.29); ctx.fill();
          }
        }
        var core = ctx.createRadialGradient(0, 0, 0, 0, 0, baseR * 0.3);
        core.addColorStop(0, 'rgba(' + pc + ',.5)'); core.addColorStop(1, 'rgba(' + pc + ',0)');
        ctx.globalAlpha = 1; ctx.fillStyle = core;
        ctx.beginPath(); ctx.arc(0, 0, baseR * 0.3, 0, 6.29); ctx.fill();
        ctx.restore();
      })();
      /* meteor sesekali: kilau berkala, tetap tenang */
      if (!motionOff() && !motionHemat()) {
        if (!meteor && ts > nextMeteor) {
          meteor = { x: W * (0.25 + Math.random() * 0.6), y: H * 0.08, vx: -(3.4 + Math.random() * 2) * dpr, vy: (2.1 + Math.random()) * dpr, life: 1 };
          nextMeteor = ts + 9000 + Math.random() * 9000;
        }
        if (meteor) {
          meteor.x += meteor.vx * 2.2; meteor.y += meteor.vy * 2.2; meteor.life -= 0.028;
          if (meteor.life <= 0) meteor = null;
          else {
            var tx = meteor.x - meteor.vx * 16, ty = meteor.y - meteor.vy * 16;
            var grad = ctx.createLinearGradient(meteor.x, meteor.y, tx, ty);
            grad.addColorStop(0, 'rgba(' + sc + ',' + (0.85 * meteor.life) + ')');
            grad.addColorStop(1, 'rgba(' + sc + ',0)');
            ctx.globalAlpha = 1; ctx.strokeStyle = grad; ctx.lineWidth = 1.8 * dpr; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(meteor.x, meteor.y); ctx.lineTo(tx, ty); ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;
    }
    function frame(ts) {
      raf = requestAnimationFrame(frame);
      if (document.hidden || motionOff() || root.getAttribute('data-active-tab') === 'chart') return;
      if (ts - last < 33) return; last = ts;
      bgState.px += (bgState.tx - bgState.px) * .055;
      bgState.py += (bgState.ty - bgState.py) * .055;
      /* orb + nebula: melayang sendiri (terlihat) + parallax sentuh/scroll */
      var drift = motionHemat() ? 0.35 : 1;
      bg.querySelectorAll('.rd-orb').forEach(function (o, i) {
        var f = (i + 1) * 13;
        var dx = Math.sin(ts / (5200 + i * 1700) + i * 2.1) * 26 * drift;
        var dy = Math.cos(ts / (6400 + i * 1400) + i * 1.3) * 20 * drift;
        o.style.transform = 'translate(' + (bgState.px * f + dx) + 'px,' +
          (bgState.py * f + dy - bgState.scroll * .06 * (i + 1)) + 'px)';
      });
      parts.forEach(function (p) {
        p.y -= p.s * drift; p.x += Math.sin(ts / 2600 + p.p) * .12;
        if (p.y < -8) { p.y = H + 8; p.x = Math.random() * W; }
      });
      draw(ts);
    }
    resize(); window.addEventListener('resize', function () { resize(); if (motionOff()) draw(1200); });
    window.addEventListener('scroll', function () { bgState.scroll = window.scrollY || 0; }, { passive: true });
    window.addEventListener('pointermove', function (e) {
      bgState.tx = (e.clientX / window.innerWidth - .5) * 2;
      bgState.ty = (e.clientY / window.innerHeight - .5) * 2;
    }, { passive: true });
    /* sentuh juga menggerakkan parallax (pointermove saja tidak cukup di HP) */
    window.addEventListener('touchmove', function (e) {
      var t = e.touches && e.touches[0]; if (!t) return;
      bgState.tx = (t.clientX / window.innerWidth - .5) * 2;
      bgState.ty = (t.clientY / window.innerHeight - .5) * 2;
    }, { passive: true });
    if (motionOff()) draw(1200); else raf = requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', function () { last = 0; });
    window.addEventListener('rd-theme', function () { if (motionOff()) draw(1200); });
    window.__rdBg = { stars: function () { return stars.length; }, parts: function () { return parts.length; }, draw: draw };
  }

  /* ---------- Hero 3D sungguhan (Three.js lokal, dimuat malas di Home) ---------- */
  var SUBJECTS = [
    { id: 'istana', label: 'Istana Olympus', short: 'Istana', svg: '<path d="M4 21V10l3-2V5h3v2h4V5h3v3l3 2v11z"/><path d="M10 21v-5a2 2 0 0 1 4 0v5"/>' },
    { id: 'orang', label: 'Penjaga Olympus', short: 'Penjaga', svg: '<circle cx="12" cy="5" r="2.6"/><path d="M12 8v6M7 21l3-6M17 21l-3-6M6 11l6-1 6 1"/>' },
    { id: 'mobil', label: 'Mobil Olympus', short: 'Mobil', svg: '<path d="M4 16l2-6a2 2 0 0 1 2-1h8a2 2 0 0 1 2 1l2 6"/><path d="M3 16h18v3h-2M3 19h2"/><circle cx="7.5" cy="19" r="1.8"/><circle cx="16.5" cy="19" r="1.8"/>' }
  ];
  function buildHero() {
    var beranda = $('tab-beranda');
    if (!beranda || $('rd-hero')) return;
    var saved = 'istana';
    try { saved = localStorage.getItem('rd-hero-subject') || 'istana'; } catch (_) {}
    var hero = document.createElement('div'); hero.id = 'rd-hero';
    hero.innerHTML = '<canvas id="rd-hero-canvas" aria-label="Model 3D Olympus Forge, geser untuk memutar"></canvas>' +
      '<div id="rd-hero-picker" role="group" aria-label="Pilih karakter hero">' +
      SUBJECTS.map(function (su) {
        return '<button type="button" data-rd-subject="' + su.id + '" aria-label="' + su.label + '" title="' + su.label + '"' +
          ' aria-pressed="' + (su.id === saved ? 'true' : 'false') + '">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + su.svg + '</svg>' +
          '<span>' + su.short + '</span></button>';
      }).join('') + '</div>' +
      '<div id="rd-still-badge" class="rd-still-badge" hidden>Animasi diam (tier off/reduced-motion) — ubah di Profil</div>' +
      '<div class="rd-hero-cap"><div><div class="rd-hero-title">LIAMVTRADE</div><div class="rd-hero-sub">OLYMPUS FORGE \u00b7 xliamvr</div></div>' +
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
    /* pemilih subjek: tersimpan, hero3d membangun ulang subjek aktif saja */
    hero.querySelectorAll('#rd-hero-picker button').forEach(function (b) {
      b.addEventListener('click', function () {
        var name = b.getAttribute('data-rd-subject');
        try { localStorage.setItem('rd-hero-subject', name); } catch (_) {}
        hero.querySelectorAll('#rd-hero-picker button').forEach(function (x) {
          x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
        });
        if (window.__rdHero3d && window.__rdHero3d.setSubject) window.__rdHero3d.setSubject(name);
      });
    });
    /* muat hero3d (dan Three.js di dalamnya) hanya saat Home benar-benar terlihat */
    var loaded = false;
    function loadHero3d() {
      if (loaded) return; loaded = true;
      var sc = document.createElement('script');
      sc.src = './js/hero3d.js?v=6.5.0'; sc.async = true;
      sc.onerror = function () {
        var c = $('rd-hero-canvas');
        if (c) c.outerHTML = '<img class="rd-hero-fallback" src="./logo-liamvtrade.png" alt="Logo LiamvTrade" />';
        var pick = $('rd-hero-picker'); if (pick) pick.style.display = 'none';
      };
      document.head.appendChild(sc);
    }
    if (window.IntersectionObserver) {
      var io = new IntersectionObserver(function (en) {
        if (en[0].isIntersecting) { loadHero3d(); io.disconnect(); }
      }, { threshold: 0.05 });
      io.observe(hero);
    } else loadHero3d();
  }
  function refreshSummary() {
    if (!$('rd-summary')) return;
    var set = function (id, v) { var e = $(id); if (e && v) e.textContent = v; };
    set('rd-sum-xau', txt('pair-btn-price-XAUUSD')); set('rd-sum-xau-sub', 'EURUSD ' + (txt('pair-btn-price-EURUSD') || '--') + ' · US100 ' + (txt('pair-btn-price-US100') || '--'));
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
      /* Posisi cincin diinterpolasi dari offset pegas yang sama yang
         memutarnya; tanpa transisi CSS yang melawan animasi per-frame,
         jadi cincin tidak tertinggal nyangkut di antara tab. */
      var frac = Math.max(0, Math.min(NAV.length - 1, wheel.offset / 72));
      var i0 = Math.floor(frac), i1 = Math.min(NAV.length - 1, i0 + 1), t = frac - i0;
      var x = NAV_X[i0] + (NAV_X[i1] - NAV_X[i0]) * t;
      var y = -Math.round(10 * Math.cos(x / 124 * Math.PI / 2));
      ring.style.transform = 'translate(' + x + 'px,' + y + 'px) rotate(' + (wheel.offset * 4) + 'deg)';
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
    root.setAttribute('data-active-tab', tab);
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
      /* Umpan balik visual langsung: cincin mengikuti jari saat digeser */
      el.classList.add('rd-dragging');
      wheel.offset = Math.max(0, Math.min((NAV.length - 1) * 72, startOffset + dx / 56 * 72));
      layoutWheel();
    });
    var end = function () {
      if (!wheel.dragging) return; wheel.dragging = false;
      el.classList.remove('rd-dragging');
      if (wheel.moved > 8) {
        var cur = Math.max(0, NAV.findIndex(function (n) { return n.tab === wheel.active; }));
        var best = Math.max(0, Math.min(NAV.length - 1, cur + Math.round((wheel.dragDx || 0) / 56)));
        if (window.switchMainTab) window.switchMainTab(NAV[best].tab);
        setTimeout(function () { wheel.moved = 0; }, 60);
      } else {
        wheel.target = Math.max(0, NAV.findIndex(function (n) { return n.tab === wheel.active; })) * 72;
        springWheel();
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
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>' +
      '<span>' + (label || 'Penjelasan').replace(/^Lihat /, '').replace(/</g, '&lt;') + '</span>';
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
    '.news-impact-btn', '.news-currency-btn', '.log-pair-btn', '.recap-period-btn',
    '.log-status-btn', '.log-subtab-btn'];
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


  /* ---------- Penyederhanaan menyeluruh: ikon + kartu lipat ----------
     Permukaan utama = ikon + angka/status penting. Penjelasan & pengaturan
     sekunder muncul setelah ikon/kepala kartu diketuk. Fitur tidak ada yang
     hilang; label kritis trading (entry/SL/TP/harga/CTA utama) tetap teks. */
  /* Hanya aksi baku yang ikonnya jelas yang diberi ikon, dan label teksnya
     TETAP terlihat (ikon + label kecil). Semua tombol lain tidak disentuh:
     pair, timeframe, kartu MTF, navigasi, pilihan, status, dan tombol
     berstruktur (berisi div/id) tetap teks persis seperti aslinya.
     Tidak ada lagi kaca pembesar generik / i dilingkari tanpa konteks. */
  var CLEAR_ACTIONS = [
    [/^(copy|salin)\b/i, 'copy'],
    [/^(export|unduh)\b/i, 'download'],
    [/^reset\b/i, 'refresh'],
    [/^(sinkronkan|sync)\b/i, 'refresh'],
    [/^simpan\b/i, 'save'],
    [/^backup\b/i, 'folder'],
    [/^hapus\b/i, 'x'],
    [/^tutup\b/i, 'x'],
    [/^cari\b/i, 'search'],
    [/^tes\b/i, 'flask'],
    [/^cek kesehatan\b/i, 'health'],
    [/^(ganti secret|buat kode)\b/i, 'key'],
    [/^kirim\b/i, 'send'],
    [/^hitung lot\b/i, 'scale'],
    [/^jalankan backtest\b/i, 'bolt'],
    [/^aktifkan alert\b/i, 'bell']
  ];
  function clearActionIcon(text) {
    var t = (text || '').replace(/\s+/g, ' ').trim();
    if (!t || t.length > 44) return null;
    for (var i = 0; i < CLEAR_ACTIONS.length; i++) {
      if (CLEAR_ACTIONS[i][0].test(t)) return CLEAR_ACTIONS[i][1];
    }
    return null;
  }
  function iconSvg(name) {
    return window.olfIcon ? window.olfIcon(name) :
      '<svg class="olf-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/></svg>';
  }
  var NEVER_ICONIFY_ONCLICK = /focusChartTimeframe|selectChartTf|selectSignal|changeChartPair|setNews|setLog|setRecap|switchLog|switchMainTab|toggle|openModal|openGuide|openCalibration|setLiam|drawSignal|scanChart|generateTechnical|forceRescan|openMapping/;
  function iconifyButtons() {
    document.querySelectorAll('.tab-pane button, header button').forEach(function (b) {
      if (b.dataset.rdIconified) return;
      if (b.closest('#rd-wheel,#rd-hero-picker,#rd-theme-picker,.olf-chip-track,.rd-chip,#rd-summary,' +
          '#liam-chart-toolbar,[data-chart-panel],.olf-select-trigger,.rd-card-toggle,.rd-info-btn,.rd-toggle')) return;
      /* Tombol berstruktur / berisi data penting: teksnya jangan disentuh */
      if (b.querySelector('div,[id]')) return;
      if (b.hasAttribute('data-pair') || b.hasAttribute('data-news-pair') ||
          b.hasAttribute('data-log-pair') || b.hasAttribute('data-chart-tool') ||
          b.hasAttribute('data-chart-ind') || b.hasAttribute('data-chart-type')) return;
      var onclick = b.getAttribute('onclick') || '';
      if (NEVER_ICONIFY_ONCLICK.test(onclick)) return;
      var text = (b.textContent || '').replace(/\s+/g, ' ').trim();
      /* Pair, timeframe, angka, status ON/OFF: selalu teks */
      if (/^(XAUUSD|US100|EURUSD|BTCUSDT|M\d+|H\d+|D1|W1|MN1|1Y|ALL|USD|EUR|GBP|JPY)\b/.test(text)) return;
      if (/\b(ON|OFF|AKTIF|Belum scan|LIVE|DELAYED)\b/.test(text)) return;
      var icon = clearActionIcon(text);
      if (!icon) return; /* bukan aksi baku: biarkan teks apa adanya */
      b.dataset.rdIconified = '1';
      if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', text);
      if (!b.title) b.title = text;
      if (!b.querySelector('svg')) {
        b.classList.add('rd-icon-label');
        b.insertAdjacentHTML('afterbegin', iconSvg(icon));
      }
    });
  }
  /* Saklar ON/OFF dinamis -> ikon + titik status (observer melawan render ulang app) */
  var TOGGLES = {
    'btn-signal-alert-toggle': 'bell', 'btn-news-shield': 'shield',
    'btn-news-lock-warning': 'bell', 'btn-monday-filter': 'calendar',
    'btn-morning-filter': 'sunrise', 'btn-news-sniper-toggle': 'target',
    'liam-chart-magnet-btn': 'compass', 'liam-chart-theme-btn': 'moon',
    'liam-chart-alert-btn': 'bell'
  };
  var TOGGLE_LABELS = {
    'btn-signal-alert-toggle': 'Alert', 'btn-news-shield': 'News Shield',
    'btn-news-lock-warning': 'Lock Warn', 'btn-monday-filter': 'Senin',
    'btn-morning-filter': 'Filter Pagi', 'btn-news-sniper-toggle': 'News Sniper',
    'liam-chart-magnet-btn': 'Magnet', 'liam-chart-theme-btn': 'Tema Chart',
    'liam-chart-alert-btn': 'Alert Garis'
  };
  function renderToggle(b, icon) {
    var text = (b.textContent || '').replace(/\s+/g, ' ').trim();
    if (b.dataset.rdRendering) return;
    var on = /:\s*ON|Nyala|Terang/.test(text);
    var name = text.replace(/[:].*$/, '').replace(/[●○]/g, '').trim() || b.getAttribute('aria-label') || 'Saklar';
    b.dataset.rdRendering = '1';
    b.classList.add('rd-icon-only', 'rd-toggle');
    b.setAttribute('aria-label', name + ': ' + (on ? 'ON' : 'OFF'));
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.title = name + ': ' + (on ? 'ON' : 'OFF');
    var count = (text.match(/\((\d+)/) || [])[1];
    var shortLabel = TOGGLE_LABELS[b.id] || name;
    b.innerHTML = iconSvg(icon) +
      '<span class="rd-toggle-label">' + shortLabel.replace(/</g, '&lt;') + '</span>' +
      '<span class="olf-dot ' + (on ? 'on' : 'off') + '"></span>' +
      '<span class="rd-toggle-state">' + (on ? 'ON' : 'OFF') + '</span>' +
      (count ? '<span class="rd-badge">' + count + '</span>' : '');
    delete b.dataset.rdRendering;
  }
  function iconifyToggles() {
    Object.keys(TOGGLES).forEach(function (id) {
      var b = $(id); if (!b || b.dataset.rdToggle) return;
      b.dataset.rdToggle = '1'; b.dataset.rdIconified = '1';
      renderToggle(b, TOGGLES[id]);
      if (window.MutationObserver) {
        new MutationObserver(function () {
          if (b.dataset.rdRendering) return;
          if (b.querySelector('.olf-dot') && !/:\s*(ON|OFF)|Nyala|Mati|Mode/.test(b.textContent)) return;
          renderToggle(b, TOGGLES[id]);
        }).observe(b, { childList: true, characterData: true, subtree: true });
      }
    });
  }
  /* [ ] / [x] chart -> kotak centang kaca */
  function polishChartChecks() {
    document.querySelectorAll('[data-ind-check],[data-type-check]').forEach(function (el) {
      el.classList.add('rd-check');
      var sync = function () { el.classList.toggle('on', /x/.test(el.textContent)); el.textContent = ''; };
      sync();
      if (window.MutationObserver) new MutationObserver(sync).observe(el, { childList: true, characterData: true, subtree: true });
    });
  }
  /* Kartu sekunder bisa dilipat: kepala = ikon + judul + chevron */
  var COLLAPSE_DEFAULT = /statistik|checklist|deteksi kondisi|peta struktur|validasi out|modul khusus|tema terminal|bot sinyal otomatis|kendali penuh|notifikasi layar|spread broker|twelve data|integrasi bot/i;
  var KEEP_OPEN = /liamvtrade chart|kalender ekonomi|manajemen saldo|kalkulator/i;
  function slug(t) { return t.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40); }
  function collapsibleCards() {
    document.querySelectorAll('.tab-pane .glass-card').forEach(function (card) {
      if (card.dataset.rdCard || card.tagName === 'DETAILS') return;
      /* Kartu dengan tombol Buka/Tutup sendiri tidak dilipat dobel:
         Sinyal Worker, Riwayat Sinyal, kartu sinyal utama. */
      if (card.id === 'worker-active-signals' || card.id === 'signal-history-menu' ||
          card.id === 'main-sniper-card') return;
      if (card.querySelector('[onclick*="toggleWorkerSignalsCard"],' +
          '[onclick*="toggleSignalHistoryCard"]')) return;
      var head = card.querySelector('h2,h3') ||
        card.querySelector('.text-xs.font-extrabold,.text-sm.font-extrabold');
      var title = head ? (head.textContent || '').trim() : '';
      if (!title || KEEP_OPEN.test(title)) return;
      /* Kepala harus anak langsung kartu; tanpa itu kartu terlipat jadi
         pill kosong misterius (semua anak tersembunyi). */
      var headChild = head;
      while (headChild && headChild.parentNode !== card) headChild = headChild.parentNode;
      if (!headChild) return;
      card.dataset.rdCard = '1';
      var key = 'rd-card-' + slug(title);
      var saved = null;
      try { saved = localStorage.getItem(key); } catch (_) {}
      var open = KEEP_OPEN.test(title) ? true
        : (saved !== null ? saved === '1' : !COLLAPSE_DEFAULT.test(title));
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'rd-card-toggle';
      btn.setAttribute('aria-label', (open ? 'Tutup ' : 'Buka ') + title);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>';
      btn.classList.add('rd-card-toggle-labeled');
      btn.innerHTML = '<span>' + (open ? 'Tutup' : 'Buka') + '</span>' + btn.innerHTML;
      card.classList.add('rd-card');
      card.classList.toggle('rd-collapsed', !open);
      /* tandai anak kepala agar tetap terlihat saat dilipat */
      headChild.classList.add('rd-card-head');
      card.appendChild(btn);
      if (headChild) {
        headChild.style.cursor = 'pointer';
        headChild.title = 'Ketuk untuk buka/tutup kartu';
        headChild.addEventListener('click', function (e) {
          if (e.target.closest('button,a,input,select,textarea,label')) return;
          btn.click();
        });
      }
      btn.addEventListener('click', function () {
        var nowOpen = card.classList.toggle('rd-collapsed') === false;
        btn.setAttribute('aria-expanded', nowOpen ? 'true' : 'false');
        btn.setAttribute('aria-label', (nowOpen ? 'Tutup ' : 'Buka ') + title);
        var lab = btn.querySelector('span'); if (lab) lab.textContent = nowOpen ? 'Tutup' : 'Buka';
        try { localStorage.setItem(key, nowOpen ? '1' : '0'); } catch (_) {}
        chipTracks.forEach(moveIndicator);
      });
    });
  }
  /* Paragraf penjelasan panjang di semua tab -> di balik ikon info */
  function discloseAll() {
    document.querySelectorAll('.tab-pane p').forEach(function (p) {
      var t = (p.textContent || '').trim();
      /* Analisa news tidak disembunyikan: itu isi utama tab News */
      if (p.closest('#tab-news')) return;
      if (t.length > 90 && !p.closest('#rd-hero,.olf-dialog')) disclose(p, 'Lihat penjelasan');
    });
  }
  function simplifyUI() {
    iconifyToggles();
    iconifyButtons();
    polishChartChecks();
    collapsibleCards();
    discloseAll();
    /* konten dinamis (jurnal/news) yang muncul belakangan ikut dirapikan berkala ringan */
    setInterval(function () { iconifyButtons(); discloseAll(); }, 4000);
  }


  /* ---------- Eksistensi xliamvr (gambar asli Liam) ----------
     Besar menutupi latar di belakang konten, semua tab termasuk Chart.
     Muncul 30 detik tiap siklus 2 menit, fade halus, bergerak:
     napas/goyang, zoom perlahan, parallax, glow mata ketiga, kedip cahaya. */
  var EXISTENCE = { cycle: 120, visible: 30, fade: 5, blinkEvery: 3.6 };
  function existenceEnvelope(tSec) {
    var local = ((tSec % EXISTENCE.cycle) + EXISTENCE.cycle) % EXISTENCE.cycle;
    if (local >= EXISTENCE.visible) return 0;
    var env = Math.min(1, local / EXISTENCE.fade, (EXISTENCE.visible - local) / EXISTENCE.fade);
    env = Math.max(0, env);
    return env * env * (3 - 2 * env);
  }
  var existenceEnabled = true;
  try { existenceEnabled = localStorage.getItem('liamvtrade_existence') !== '0'; } catch (_) {}
  var existenceTimer = null, existenceElapsed = 0, existenceStartedAt = 0, existenceTickFn = null;
  function existenceRunning() { return existenceTimer !== null; }
  function stopExistenceInterval() {
    if (existenceTimer !== null) { clearInterval(existenceTimer); existenceTimer = null; }
    if (existenceStartedAt) { existenceElapsed += (performance.now() - existenceStartedAt) / 1000; existenceStartedAt = 0; }
  }
  function startExistenceInterval() {
    if (!existenceEnabled || document.hidden || existenceTimer !== null || !existenceTickFn) return;
    existenceStartedAt = performance.now();
    existenceTickFn();
    existenceTimer = setInterval(existenceTickFn, 120);
  }
  function setExistenceEnabled(on) {
    existenceEnabled = !!on;
    try { localStorage.setItem('liamvtrade_existence', existenceEnabled ? '1' : '0'); } catch (_) {}
    root.setAttribute('data-existence', existenceEnabled ? 'on' : 'off');
    var chk = $('chk-existence'); if (chk) chk.checked = existenceEnabled;
    var wrap = $('rd-existence');
    if (!existenceEnabled) { stopExistenceInterval(); if (wrap) { wrap.style.opacity = '0'; wrap.style.visibility = 'hidden'; } }
    else startExistenceInterval();
  }
  window.setExistenceEnabled = setExistenceEnabled;
  function buildExistence() {
    root.setAttribute('data-existence', existenceEnabled ? 'on' : 'off');
    var chk0 = $('chk-existence'); if (chk0) chk0.checked = existenceEnabled;
    if ($('rd-existence')) return;
    var wrap = document.createElement('div');
    wrap.id = 'rd-existence'; wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML =
      '<img class="rd-ex-img rd-ex-full" src="./assets/eksistensi-xliamvr.jpg" alt="" decoding="async">' +
      '<img class="rd-ex-img rd-ex-close" src="./assets/eksistensi-xliamvr-closeup.jpg" alt="" decoding="async">' +
      '<div class="rd-ex-glow"></div><div class="rd-ex-blink"></div><div class="rd-ex-scrim"></div>';
    document.body.insertBefore(wrap, document.body.firstChild);
    var full = wrap.querySelector('.rd-ex-full'), close = wrap.querySelector('.rd-ex-close');
    var glow = wrap.querySelector('.rd-ex-glow'), blink = wrap.querySelector('.rd-ex-blink');
    function tick() {
      if (!existenceEnabled || document.hidden) return;
      var t = existenceElapsed + (existenceStartedAt ? (performance.now() - existenceStartedAt) / 1000 : 0);
      var env = existenceEnvelope(t);
      wrap.style.opacity = env.toFixed(3);
      wrap.style.visibility = env > 0.004 ? 'visible' : 'hidden';
      if (env <= 0.004) return;
      var local = t % EXISTENCE.cycle;
      if (motionOff()) { /* off/reduced: diam, tanpa gerak/glow berdenyut */
        full.style.transform = 'scale(1.08)'; close.style.opacity = '0';
        glow.style.opacity = '0.35'; blink.style.opacity = '0';
        return;
      }
      var hemat = motionHemat();
      var amp = hemat ? 0.4 : 1;
      var zoom = 1.07 + (local / EXISTENCE.visible) * 0.09 + Math.sin(t * 0.5) * 0.008 * amp;
      var swayX = Math.sin(t * 0.22) * 1.4 * amp + bgState.px * 1.2;
      var swayY = Math.sin(t * 0.34) * 0.9 * amp + bgState.py * 0.8 - Math.min(1.5, bgState.scroll * 0.002);
      var rot = Math.sin(t * 0.16) * 0.35 * amp;
      full.style.transform = 'translate(' + swayX.toFixed(2) + '%,' + swayY.toFixed(2) + '%) scale(' + zoom.toFixed(4) + ') rotate(' + rot.toFixed(3) + 'deg)';
      /* close-up menyusul di tengah kemunculan, rasa mendekat */
      var closeEnv = Math.max(0, Math.min(1, (local - 12) / 6, (EXISTENCE.visible - local) / 5));
      close.style.opacity = (closeEnv * 0.55).toFixed(3);
      close.style.transform = 'translate(' + (swayX * 0.6).toFixed(2) + '%,' + (swayY * 0.6 - 2).toFixed(2) + '%) scale(' + (1.12 + Math.sin(t * 0.4) * 0.01 * amp).toFixed(4) + ')';
      glow.style.opacity = (0.55 + Math.sin(t * 2.1) * 0.3).toFixed(3);
      var bp = (t % EXISTENCE.blinkEvery) / EXISTENCE.blinkEvery;
      blink.style.opacity = bp > 0.94 ? (0.5 * (1 - Math.abs(bp - 0.97) / 0.03)).toFixed(3) : '0';
    }
    existenceTickFn = tick;
    /* Interval berhenti saat tab tersembunyi, lanjut lagi saat terlihat
       (siklus ikut pause, tidak melompat). */
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stopExistenceInterval(); else startExistenceInterval();
    });
    startExistenceInterval();
  }

  function init() {
    buildThemePicker();
    applyTheme(currentTheme(), false);
    buildBackground();
    buildExistence();
    buildHero();
    buildWheel();
    buildDisclosure();
    buildControls();
    simplifyUI();
    refreshSummary();
    setInterval(refreshSummary, 2000);
    var stillBadge = function () {
      var b = $('rd-still-badge'); if (!b) return;
      b.hidden = !(reduced || root.getAttribute('data-motion-tier') === 'off');
    };
    stillBadge();
    if (window.MutationObserver) new MutationObserver(stillBadge)
      .observe(root, { attributes: true, attributeFilter: ['data-motion-tier'] });
    var activePane0 = document.querySelector('.tab-pane.active');
    root.setAttribute('data-active-tab', activePane0 ? activePane0.id.replace('tab-', '') : 'beranda');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.LiamRedesign = { existence: { params: EXISTENCE, envelopeAt: existenceEnvelope, setEnabled: setExistenceEnabled, isEnabled: function () { return existenceEnabled; }, isRunning: existenceRunning }, applyTheme: applyTheme, currentTheme: currentTheme, setActiveTab: setActiveTab, wheel: wheel, THEMES: THEMES, chipTracks: chipTracks, syncTrack: syncTrack, clearActionIcon: clearActionIcon, iconifyButtons: iconifyButtons };
})();
