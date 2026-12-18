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

  /* ---------- Hero 3D sungguhan (Three.js lokal, dimuat malas di Home) ---------- */
  var SUBJECTS = [
    { id: 'istana', label: 'Istana Olympus', svg: '<path d="M4 21V10l3-2V5h3v2h4V5h3v3l3 2v11z"/><path d="M10 21v-5a2 2 0 0 1 4 0v5"/>' },
    { id: 'orang', label: 'Penjaga Olympus', svg: '<circle cx="12" cy="5" r="2.6"/><path d="M12 8v6M7 21l3-6M17 21l-3-6M6 11l6-1 6 1"/>' },
    { id: 'mobil', label: 'Mobil Olympus', svg: '<path d="M4 16l2-6a2 2 0 0 1 2-1h8a2 2 0 0 1 2 1l2 6"/><path d="M3 16h18v3h-2M3 19h2"/><circle cx="7.5" cy="19" r="1.8"/><circle cx="16.5" cy="19" r="1.8"/>' }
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
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + su.svg + '</svg></button>';
      }).join('') + '</div>' +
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
      sc.src = './js/hero3d.js?v=5.1.0'; sc.async = true;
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
