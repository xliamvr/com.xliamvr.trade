/* LiamvTrade hero 3D sungguhan (Three.js lokal, dimuat malas hanya di Home).
   3 subjek prosedural — istana/kuil, penjaga Olympus, mobil/kereta Olympus —
   masing-masing berwujud di 3 tema (Olympus/Asgard/Tartarus) = 9 kombinasi.
   Hanya subjek aktif yang dibangun; ganti subjek membuang geometri lama.
   Fallback logo transparan bila WebGL/Three gagal. */
(function () {
  'use strict';
  var canvas = document.getElementById('rd-hero-canvas');
  if (!canvas || canvas.dataset.hero3d) return;
  canvas.dataset.hero3d = '1';
  var root = document.documentElement;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function tier() { return root.getAttribute('data-motion-tier') || 'normal'; }
  /* Hemat = tetap bergerak, hanya lebih ringan. Diam hanya bila Liam memilih
     tier 'off' atau sistem meminta reduced-motion. */
  function stillMode() { return reduced || tier() === 'off'; }
  function hematMode() { return tier() === 'hemat'; }
  function theme() {
    var t = root.getAttribute('data-theme');
    return (t === 'olympus' || t === 'tartarus') ? t : 'asgard';
  }
  function fallback() {
    if (!canvas.parentNode) return;
    var img = document.createElement('img');
    img.className = 'rd-hero-fallback';
    img.src = './logo-liamvtrade.png';
    img.alt = 'Logo LiamvTrade';
    canvas.parentNode.replaceChild(img, canvas);
    var pick = document.getElementById('rd-hero-picker');
    if (pick) pick.style.display = 'none';
    window.__rdHero3d = { fallback: true };
  }

  /* ---------- Muat Three.js lokal secara malas ---------- */
  function loadThree() {
    if (window.THREE) return Promise.resolve(window.THREE);
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = './js/vendor/three.min.js?v=5.5.0';
      s.async = true;
      s.onload = function () { window.THREE ? resolve(window.THREE) : reject(new Error('THREE kosong')); };
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  var PALETTES = {
    olympus: { stone: 0xf7ecd2, stoneDark: 0xcbb27e, rock: 0x9a7d4f, roof: 0x2f6fb2, accent: 0xd4a017, accent2: 0x2563eb, glow: 0xffd75e, up: 0xffb020, down: 0x2563eb, cloth: 0x1d4ed8, skin: 0xe8b48c, fog: 0xf6e3b4, hemiSky: 0xfff3d6, hemiGround: 0x8a6a30, sun: 0xffe9b0, cloud: 0xffffff, creature: 0x0b4f4a, creatureGlow: 0xffc93f, asteroid: 0x7c5a2e, silver: 0xd9dee6, glass: 0x1e3a5f, flame: 0xff9a1f, watcher: 0xffe2b0, watcherGlow: 0xffc93f },
    asgard: { stone: 0x4a3577, stoneDark: 0x2c1c4e, rock: 0x241640, roof: 0x5b21b6, accent: 0xc084fc, accent2: 0x2dd4bf, glow: 0xd8b4fe, up: 0x2dd4bf, down: 0xa855f7, cloth: 0x4c1d95, skin: 0xd9a37e, fog: 0x1b0f38, hemiSky: 0xc4b5fd, hemiGround: 0x1e1038, sun: 0xe9d5ff, cloud: 0x8b7bb8, creature: 0x5b21b6, creatureGlow: 0x2dd4bf, asteroid: 0x3b2566, silver: 0x8b7bb8, glass: 0x1e1b4b, flame: 0xc084fc, watcher: 0xcfc2ff, watcherGlow: 0x2dd4bf },
    tartarus: { stone: 0x2a2a2a, stoneDark: 0x111111, rock: 0x0a0a0a, roof: 0x050505, accent: 0xf5f5f5, accent2: 0xa3a3a3, glow: 0xffffff, up: 0xffffff, down: 0x737373, cloth: 0x0a0a0a, skin: 0xd4d4d4, fog: 0x000000, hemiSky: 0xffffff, hemiGround: 0x000000, sun: 0xffffff, cloud: 0x555555, creature: 0x050505, creatureGlow: 0x4ade80, asteroid: 0x1a1a1a, silver: 0x262626, glass: 0x000000, flame: 0x22c55e, watcher: 0xb8b8b8, watcherGlow: 0x4ade80 }
  };

  loadThree().then(init).catch(fallback);

  function init(THREE) {
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch (_) { fallback(); return; }
    if (!renderer || !renderer.getContext()) { fallback(); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, stillMode() ? 1 : hematMode() ? 1.25 : 1.75));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(38, 1.6, 0.1, 60);
    camera.position.set(0, 2.6, 11.5);
    camera.lookAt(0, 1.15, 0);

    var hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 1.05);
    var sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(5, 8, 6);
    var rim = new THREE.PointLight(0xffffff, 26, 22);
    rim.position.set(-5, 3.5, -3);
    var eyeLight = new THREE.PointLight(0xffffff, 14, 12);
    eyeLight.position.set(0, 4.4, 2.2);
    scene.add(hemi, sun, rim, eyeLight);
    scene.fog = new THREE.Fog(0x000000, 14, 30);

    /* Material per peran — diganti warnanya saat tema berubah */
    var M = {};
    function mat(role, opts) {
      var m = new THREE.MeshStandardMaterial(Object.assign({ flatShading: true, roughness: 0.72, metalness: 0.18 }, opts || {}));
      m.userData.role = role;
      (M[role] = M[role] || []).push(m);
      return m;
    }
    var stone = mat('stone'), stoneDark = mat('stoneDark'), rock = mat('rock', { roughness: 0.95, metalness: 0.02 });
    var roof = mat('roof', { roughness: 0.45, metalness: 0.45 });
    var accent = mat('accent', { roughness: 0.3, metalness: 0.75, emissiveIntensity: 0.55 });
    var accent2 = mat('accent2', { roughness: 0.35, metalness: 0.6, emissiveIntensity: 0.4 });
    var glowMat = mat('glow', { roughness: 0.2, metalness: 0.1, emissiveIntensity: 1.6 });
    var cloth = mat('cloth', { roughness: 0.9, metalness: 0 });
    var skin = mat('skin', { roughness: 0.65, metalness: 0 });
    var darkMetal = mat('stoneDark', { roughness: 0.4, metalness: 0.7 });
    var creatureMat = mat('creature', { roughness: 0.5, metalness: 0.3, emissiveIntensity: 0.18 });
    var creatureGlow = mat('creatureGlow', { roughness: 0.25, metalness: 0.1, emissiveIntensity: 1.8 });
    var asteroidMat = mat('asteroid', { roughness: 0.95, metalness: 0.05 });
    var silver = mat('silver', { roughness: 0.28, metalness: 0.85 });
    var glassMat = mat('glass', { roughness: 0.12, metalness: 0.65, emissiveIntensity: 0.25 });
    var flameMat = mat('flame', { roughness: 0.2, metalness: 0, emissiveIntensity: 2.1 });

    var world = new THREE.Group(); world.scale.setScalar(0.92); scene.add(world);
    var stage = new THREE.Group(); world.add(stage);
    var subjectRoot = new THREE.Group(); world.add(subjectRoot);
    var anim = { flags: [], crystals: [], wheels: [], guard: null, car: null, eye: null, iris: null };

    function box(w, h, d, m, x, y, z, parent) {
      var o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      o.position.set(x || 0, y || 0, z || 0); (parent || subjectRoot).add(o); return o;
    }
    function cyl(rt, rb, h, seg, m, x, y, z, parent) {
      var o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
      o.position.set(x || 0, y || 0, z || 0); (parent || subjectRoot).add(o); return o;
    }
    function cone(r, h, seg, m, x, y, z, parent) {
      var o = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), m);
      o.position.set(x || 0, y || 0, z || 0); (parent || subjectRoot).add(o); return o;
    }
    function sph(r, m, x, y, z, parent, ws, hs) {
      var o = new THREE.Mesh(new THREE.SphereGeometry(r, ws || 14, hs || 10), m);
      o.position.set(x || 0, y || 0, z || 0); (parent || subjectRoot).add(o); return o;
    }
    function glowSprite(scale, opacity) {
      var c = document.createElement('canvas'); c.width = c.height = 128;
      var g = c.getContext('2d');
      var gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(c), transparent: true, opacity: opacity,
        blending: THREE.AdditiveBlending, depthWrite: false
      }));
      sp.scale.set(scale, scale, 1);
      sp.userData.role = 'sprite';
      (M.sprite = M.sprite || []).push(sp.material);
      return sp;
    }

    /* ---------- Panggung bersama: pulau, cincin, candle, partikel, awan, mata ---------- */
    var island = new THREE.Group(); stage.add(island);
    var topDisc = cyl(2.75, 2.45, 0.42, 9, stoneDark, 0, -0.21, 0, island);
    var under = cone(2.45, 2.5, 9, rock, 0, -1.65, 0, island); under.rotation.x = Math.PI;
    var under2 = cone(1.25, 1.7, 7, rock, 0.7, -2.35, 0.3, island); under2.rotation.x = Math.PI; under2.rotation.z = 0.18;
    var trim = new THREE.Mesh(new THREE.TorusGeometry(2.72, 0.055, 8, 48), accent);
    trim.rotation.x = Math.PI / 2; trim.position.y = 0.02; island.add(trim);
    var miniRocks = [];
    for (var ri = 0; ri < 5; ri++) {
      var mr = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + (ri % 3) * 0.07), rock);
      mr.userData = { a: ri / 5 * Math.PI * 2, r: 3.25 + (ri % 2) * 0.35, s: 0.25 + ri * 0.05, ph: ri * 1.7 };
      island.add(mr); miniRocks.push(mr);
    }
    /* bayangan lembut palsu di bawah pulau */
    var shadow = glowSprite(6.4, 0.32);
    shadow.material.blending = THREE.NormalBlending;
    shadow.material.color.set(0x000000);
    shadow.userData.isShadow = true;
    shadow.position.set(0, -3.15, 0); stage.add(shadow);

    var rings = [];
    [[3.55, 0.035, 0.42], [3.95, 0.025, -0.3]].forEach(function (cfg, i) {
      var ring = new THREE.Mesh(new THREE.TorusGeometry(cfg[0], cfg[1], 8, 72), i ? accent2 : accent);
      ring.rotation.x = Math.PI / 2 + cfg[2];
      ring.position.y = 1.35;
      stage.add(ring); rings.push(ring);
    });

    /* planet kecil mengorbit di cincin (universe) */
    var planets = [];
    [[3.55, 0.30, 'accent2', 0.5], [3.95, 0.20, 'glow', -0.34], [3.55, 0.15, 'accent', 0.5]].forEach(function (cfg, i) {
      var pg = new THREE.Group();
      var pm = mat(cfg[2], { roughness: 0.45, metalness: 0.3, emissiveIntensity: 0.5 });
      var body = new THREE.Mesh(new THREE.SphereGeometry(cfg[1], 18, 13), pm); pg.add(body);
      if (i === 0) { /* cincin planet ala Saturnus */
        var pr = new THREE.Mesh(new THREE.TorusGeometry(cfg[1] * 1.75, 0.035, 8, 40), accent);
        pr.rotation.x = Math.PI / 2.4; pg.add(pr);
      }
      var ph2 = glowSprite(cfg[1] * 4.2, 0.4); pg.add(ph2);
      pg.userData = { r: cfg[0], speed: cfg[3], ph: i * 2.4, tilt: i === 1 ? -0.3 : 0.42 };
      stage.add(pg); planets.push(pg);
    });

    var candles = [];
    for (var ci = 0; ci < 9; ci++) {
      var cg = new THREE.Group();
      var up = ci % 2 === 0;
      var bodyM = mat(up ? 'up' : 'down', { roughness: 0.35, metalness: 0.35, emissiveIntensity: 0.85 });
      var hgt = 0.42 + (ci % 4) * 0.2;
      var body = new THREE.Mesh(new THREE.BoxGeometry(0.21, hgt, 0.21), bodyM); cg.add(body);
      var wick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, hgt * 1.85, 5), bodyM); cg.add(wick);
      var tip = glowSprite(0.55, 0.5); tip.position.y = hgt * 0.72; cg.add(tip);
      cg.userData = { a: ci / 9 * Math.PI * 2, r: 3.55, ph: ci * 0.9, h: hgt };
      stage.add(cg); candles.push(cg);
    }

    var pGeo = new THREE.BufferGeometry();
    var pCount = 170, pPos = new Float32Array(pCount * 3);
    for (var pi = 0; pi < pCount; pi++) {
      var pa = Math.random() * Math.PI * 2, pr = 2.6 + Math.random() * 3.4;
      pPos[pi * 3] = Math.cos(pa) * pr;
      pPos[pi * 3 + 1] = -2.4 + Math.random() * 6.4;
      pPos[pi * 3 + 2] = Math.sin(pa) * pr;
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    var pMat = new THREE.PointsMaterial({ size: 0.055, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    pMat.userData.role = 'glow'; (M.glow = M.glow || []).push(pMat);
    var particles = new THREE.Points(pGeo, pMat); stage.add(particles);

    /* ---------- Luar angkasa: bintang berkelip + nebula halus ---------- */
    function makeStars(count, rMin, rMax, size) {
      var g = new THREE.BufferGeometry();
      var pos = new Float32Array(count * 3);
      for (var i = 0; i < count; i++) {
        var th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
        var rr = rMin + Math.random() * (rMax - rMin);
        pos[i * 3] = rr * Math.sin(ph) * Math.cos(th);
        pos[i * 3 + 1] = rr * Math.cos(ph) * 0.62 + 1.4;
        pos[i * 3 + 2] = rr * Math.sin(ph) * Math.sin(th) - 3;
      }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      var m = new THREE.PointsMaterial({ size: size, transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
      m.userData.role = 'glow'; (M.glow = M.glow || []).push(m);
      var pts = new THREE.Points(g, m); scene.add(pts);
      return pts;
    }
    var starLayers = [makeStars(260, 13, 22, 0.075), makeStars(150, 10, 16, 0.12)];
    var nebulas = [];
    [[-6.5, 3.4, -9, 15, 0.30], [6.8, 0.6, -10, 17, 0.24], [0.5, 5.8, -11, 19, 0.18]].forEach(function (cfg) {
      var nb = glowSprite(cfg[3], cfg[4]);
      nb.position.set(cfg[0], cfg[1], cfg[2]);
      nb.userData.baseO = cfg[4];
      scene.add(nb); nebulas.push(nb);
    });

    var clouds = [];
    for (var cli = 0; cli < 4; cli++) {
      var cloud = new THREE.Group();
      var cm = mat('cloud', { roughness: 1, metalness: 0, transparent: true, opacity: 0.5 });
      for (var cj = 0; cj < 3; cj++) {
        var puff = sph(0.42 - cj * 0.09, cm, cj * 0.42 - 0.42, cj % 2 * 0.1, 0, cloud, 10, 8);
        puff.scale.y = 0.55;
      }
      cloud.userData = { a: cli / 4 * Math.PI * 2 + 0.6, r: 4.1, y: -1.5 + (cli % 2) * 0.55, s: 0.05 + cli * 0.012 };
      stage.add(cloud); clouds.push(cloud);
    }


    /* ---------- Makhluk terbang + asteroid di latar universe ----------
       Prosedural stilasi bercahaya (bukan fotorealistik): Jormungandr
       berenang melingkar di belakang, gagak Asgard melintas berkala,
       siluet raksasa Nordik jauh, asteroid berbagai kedalaman.
       Semua di belakang model utama, tidak menutupi subjek. */
    var bgCreatures = { serpent: [], serpentHead: null, ravens: [], giant: null, giantLimbs: [], asteroids: [], crossRocks: [] };
    var bgGroup = new THREE.Group(); scene.add(bgGroup);
    (function buildBackground() {
      var hemat = tier() === 'hemat' || tier() === 'off';
      /* Jormungandr: tubuh segmen gelombang + kepala + sirip */
      var segCount = hemat ? 16 : 26;
      for (var si = 0; si < segCount; si++) {
        var taper = 1 - Math.abs(si / (segCount - 1) - 0.18) * 0.75;
        var seg = new THREE.Mesh(new THREE.SphereGeometry(0.34 * taper, 12, 9), creatureMat);
        seg.scale.set(2.3, 0.78, 0.88);
        bgGroup.add(seg); bgCreatures.serpent.push(seg);
        if (si % 2 === 0 && si > 1 && si < segCount - 2) {
          var fin = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.62, 4), creatureGlow);
          fin.scale.z = 0.28;
          fin.userData.seg = si; bgGroup.add(fin); bgCreatures.serpent.push(fin);
        }
      }
      var head = new THREE.Group();
      var skull = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 10), creatureMat);
      skull.scale.set(1.45, 0.8, 0.9); head.add(skull);
      var snout = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.85, 8), creatureMat);
      snout.rotation.z = -Math.PI / 2; snout.position.x = 0.75; head.add(snout);
      [-0.2, 0.2].forEach(function (z) {
        var eyeB = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), creatureGlow);
        eyeB.position.set(0.32, 0.16, z); head.add(eyeB);
        var horn = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55, 5), creatureGlow);
        horn.position.set(-0.28, 0.34, z); horn.rotation.z = 0.7; head.add(horn);
      });
      var headGlow = glowSprite(2.2, 0.35); head.add(headGlow);
      bgGroup.add(head); bgCreatures.serpentHead = head;

      /* Gagak/rajawali Asgard: badan + sayap mengepak, melintas berkala */
      function buildRaven(scale, phase) {
        var r = new THREE.Group();
        var body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 9), creatureMat);
        body.scale.set(1.7, 0.75, 0.8); r.add(body);
        var hd = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), creatureMat);
        hd.position.set(0.58, 0.14, 0); r.add(hd);
        var beak = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.45, 6), creatureGlow);
        beak.rotation.z = -Math.PI / 2; beak.position.set(0.95, 0.1, 0); r.add(beak);
        [-0.09, 0.09].forEach(function (z) {
          var e = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), creatureGlow);
          e.position.set(0.68, 0.22, z); r.add(e);
        });
        var tail = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.9, 4), creatureMat);
        tail.rotation.z = Math.PI / 2; tail.scale.z = 0.25; tail.position.x = -0.85; r.add(tail);
        var wings = [];
        [-1, 1].forEach(function (side) {
          var pivot = new THREE.Group(); pivot.position.set(0, 0.16, side * 0.16); r.add(pivot);
          var wing = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.9, 4), creatureMat);
          wing.scale.set(1, 1, 0.14);
          wing.position.z = side * 0.95; wing.rotation.x = side * Math.PI / 2;
          pivot.add(wing);
          var tip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), creatureGlow);
          tip.position.z = side * 1.85; pivot.add(tip);
          wings.push({ pivot: pivot, side: side });
        });
        var rg = glowSprite(2.4, 0.28); r.add(rg);
        r.scale.setScalar(scale);
        r.userData = { wings: wings, phase: phase };
        bgGroup.add(r); bgCreatures.ravens.push(r);
        return r;
      }
      buildRaven(0.95, 0);
      if (!hemat) buildRaven(0.62, 9);

      /* Raksasa Nordik jauh: siluet besar berjalan perlahan */
      var giant = new THREE.Group();
      function gpart(geo, x, y, z) {
        var o = new THREE.Mesh(geo, creatureMat); o.position.set(x, y, z); giant.add(o); return o;
      }
      var torso = gpart(new THREE.CylinderGeometry(0.85, 1.15, 2.6, 8), 0, 2.6, 0);
      gpart(new THREE.SphereGeometry(0.62, 12, 9), 0, 4.45, 0);
      [-0.22, 0.22].forEach(function (x) {
        var ge = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), creatureGlow);
        ge.position.set(x, 4.55, 0.55); giant.add(ge);
      });
      var beard = gpart(new THREE.ConeGeometry(0.55, 1.5, 7), 0, 3.55, 0.28); beard.rotation.x = Math.PI;
      [-1, 1].forEach(function (side) {
        var armPivot = new THREE.Group(); armPivot.position.set(side * 1.05, 3.65, 0); giant.add(armPivot);
        var arm = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 2.5, 7), creatureMat);
        arm.position.y = -1.25; armPivot.add(arm);
        var legPivot = new THREE.Group(); legPivot.position.set(side * 0.5, 1.35, 0); giant.add(legPivot);
        var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.3, 1.9, 7), creatureMat);
        leg.position.y = -0.95; legPivot.add(leg);
        bgCreatures.giantLimbs.push({ arm: armPivot, leg: legPivot, side: side });
      });
      var club = gpart(new THREE.CylinderGeometry(0.16, 0.3, 2.2, 7), 1.7, 2.2, 0.2); club.rotation.z = 0.5;
      giant.scale.setScalar(1.55);
      giant.position.set(8.6, -2.6, -12.5);
      bgGroup.add(giant); bgCreatures.giant = giant;

      /* Asteroid: mengorbit berbagai kedalaman + sebagian melintas */
      var rockCount = hemat ? 7 : 14;
      for (var ai = 0; ai < rockCount; ai++) {
        var rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + (ai % 4) * 0.11, 0), asteroidMat);
        rock.scale.set(1, 0.72 + (ai % 3) * 0.22, 0.85);
        rock.userData = {
          a: ai / rockCount * Math.PI * 2 + ai * 0.37,
          r: 5.2 + (ai % 5) * 0.95,
          y: -1.6 + (ai % 6) * 1.15,
          speed: 0.018 + (ai % 4) * 0.008,
          spin: 0.25 + (ai % 5) * 0.14, ph: ai * 1.31
        };
        bgGroup.add(rock); bgCreatures.asteroids.push(rock);
      }
      for (var ci2 = 0; ci2 < (hemat ? 1 : 3); ci2++) {
        var cr = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2 + ci2 * 0.08, 0), asteroidMat);
        cr.userData = { phase: ci2 * 7.3, y: 3.6 - ci2 * 1.5, z: -5.5 - ci2 * 1.4, speed: 0.55 + ci2 * 0.16 };
        bgGroup.add(cr); bgCreatures.crossRocks.push(cr);
      }
    })();


    /* ---------- Eksistensi pengawas kosmik di latar universe ----------
       Sosok berjubah galaksi, mata ketiga emas, halo bola kosmik:
       muncul 30 detik tiap siklus 2 menit, fade halus, tangan dan
       badan bergerak perlahan, aura berkuasa di belakang subjek. */
    var WATCHER = { cycle: 120, visible: 30, fade: 5, z: -9.5, scale: 1.7, baseOpacity: 0.62, blinkEvery: 3.6, orbs: 14 };
    var watcher = { group: null, mats: [], eyes: [], thirdEye: null, arms: [], body: null, orbs: [], aura: null };
    (function buildWatcher() {
      function flatMat(role, opacity, map) {
        var m = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, map: map || null });
        if (role) { m.userData.role = role; (M[role] = M[role] || []).push(m); }
        m.userData.baseOpacity = opacity; watcher.mats.push(m); return m;
      }
      /* tekstur jubah galaksi prosedural: nebula ungu-biru + bintang + pusaran */
      function galaxyTexture() {
        var c = document.createElement('canvas'); c.width = 256; c.height = 384;
        var x = c.getContext('2d');
        var bg = x.createLinearGradient(0, 0, 0, 384);
        bg.addColorStop(0, '#160b38'); bg.addColorStop(0.55, '#24105e'); bg.addColorStop(1, '#0a0620');
        x.fillStyle = bg; x.fillRect(0, 0, 256, 384);
        var blobs = [[70,90,90,'124,58,237'],[185,150,80,'37,99,235'],[110,240,100,'168,85,247'],[200,320,70,'14,165,233'],[50,330,60,'217,70,239']];
        blobs.forEach(function (b) {
          var gr = x.createRadialGradient(b[0], b[1], 2, b[0], b[1], b[2]);
          gr.addColorStop(0, 'rgba(' + b[3] + ',.85)'); gr.addColorStop(1, 'rgba(' + b[3] + ',0)');
          x.fillStyle = gr; x.fillRect(0, 0, 256, 384);
        });
        /* pusaran galaksi di dada */
        x.save(); x.translate(128, 150);
        for (var i = 0; i < 90; i++) {
          var a = i * 0.32, r = 3 + i * 0.55;
          x.fillStyle = 'rgba(255,240,200,' + (0.9 - i / 110) + ')';
          x.beginPath(); x.arc(Math.cos(a) * r, Math.sin(a) * r * 0.55, 1.6, 0, 6.29); x.fill();
        }
        x.restore();
        var seed = 7;
        for (var s2 = 0; s2 < 260; s2++) {
          seed = (seed * 16807) % 2147483647;
          var px = seed % 256; seed = (seed * 16807) % 2147483647;
          x.fillStyle = 'rgba(255,255,255,' + (0.35 + (seed % 60) / 100) + ')';
          x.fillRect(px, seed % 384, 1.4, 1.4);
        }
        var tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
        return tex;
      }
      var cloakMat = flatMat('watcher', WATCHER.baseOpacity, galaxyTexture());
      var paleMat = flatMat('watcher', 0.55);           /* kulit pucat ikut tint tema */
      var goldMat = flatMat(null, 0.95); goldMat.color.setHex(0xffc93f);
      var whiteMat = flatMat(null, 0.95); whiteMat.color.setHex(0xffffff);
      var auraMat = flatMat('watcherGlow', 0.16);
      var g = new THREE.Group();
      g.position.set(0, 0.35, WATCHER.z); g.scale.setScalar(WATCHER.scale);
      /* aura berkuasa: lingkaran cahaya besar di belakang */
      var aura = new THREE.Mesh(new THREE.CircleGeometry(3.1, 40), auraMat);
      aura.position.set(0, 0.2, -0.08); aura.scale.y = 1.25; g.add(aura); watcher.aura = aura;
      var auraRing = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.03, 6, 64), goldMat);
      auraRing.position.set(0, 0.2, -0.06); auraRing.scale.y = 1.25; g.add(auraRing);
      /* jubah mengalir lebar */
      var cloak = new THREE.Shape();
      cloak.moveTo(-2.15, -3.3);
      cloak.quadraticCurveTo(-1.9, -0.4, -1.05, 1.15);
      cloak.quadraticCurveTo(-0.55, 1.85, 0, 1.9);
      cloak.quadraticCurveTo(0.55, 1.85, 1.05, 1.15);
      cloak.quadraticCurveTo(1.9, -0.4, 2.15, -3.3);
      cloak.quadraticCurveTo(1.2, -2.8, 0.45, -3.3);
      cloak.quadraticCurveTo(0, -2.85, -0.45, -3.3);
      cloak.quadraticCurveTo(-1.2, -2.8, -2.15, -3.3);
      var body = new THREE.Mesh(new THREE.ShapeGeometry(cloak, 24), cloakMat);
      /* UV bentuk ke tekstur galaksi */
      (function fixUV(geo) {
        geo.computeBoundingBox(); var bb = geo.boundingBox, uv = geo.attributes.uv, pos = geo.attributes.position;
        for (var i = 0; i < uv.count; i++) {
          uv.setXY(i, (pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x), (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y));
        }
      })(body.geometry);
      g.add(body); watcher.body = body;
      /* pita emas menyilang dada + liontin */
      var sash = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.3), goldMat);
      sash.position.set(0, 1.28, 0.03); sash.rotation.z = -0.5; g.add(sash);
      var pendant = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), goldMat);
      pendant.position.set(0.32, 0.55, 0.04); g.add(pendant);
      /* kepala pucat + rambut putih */
      var head = new THREE.Mesh(new THREE.CircleGeometry(0.52, 28), paleMat);
      head.position.set(0, 2.32, 0.02); head.scale.y = 1.18; g.add(head);
      var hair = new THREE.Mesh(new THREE.CircleGeometry(0.56, 28), whiteMat);
      hair.position.set(0, 2.52, 0.015); hair.scale.y = 0.72; g.add(hair);
      /* mata putih bercahaya berkedip */
      [-0.2, 0.2].forEach(function (x) {
        var eyeW = new THREE.Mesh(new THREE.CircleGeometry(0.08, 14), whiteMat);
        eyeW.position.set(x, 2.36, 0.05); eyeW.scale.set(1.6, 0.6, 1);
        g.add(eyeW); watcher.eyes.push(eyeW);
      });
      /* mata ketiga emas di dahi + sinar ke atas */
      var third = new THREE.Group(); third.position.set(0, 2.72, 0.05); g.add(third);
      var thirdShape = new THREE.Shape();
      thirdShape.moveTo(0, 0.34); thirdShape.quadraticCurveTo(0.14, 0, 0, -0.3);
      thirdShape.quadraticCurveTo(-0.14, 0, 0, 0.34);
      third.add(new THREE.Mesh(new THREE.ShapeGeometry(thirdShape, 12), goldMat));
      var beam = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 1.5), goldMat);
      beam.position.y = 0.95; third.add(beam);
      watcher.thirdEye = third;
      /* halo bola-bola kosmik mengorbit kepala */
      for (var oi = 0; oi < WATCHER.orbs; oi++) {
        var orb = new THREE.Mesh(new THREE.CircleGeometry(0.07 + (oi % 4) * 0.035, 14), oi % 3 ? goldMat : whiteMat);
        orb.userData = { angle: (oi / WATCHER.orbs) * Math.PI * 2, radius: 1.02 + (oi % 3) * 0.14, speed: 0.35 + (oi % 5) * 0.06 };
        g.add(orb); watcher.orbs.push(orb);
      }
      /* lengan berjubah + tangan terbuka berporos bahu */
      [-1, 1].forEach(function (side) {
        var pivot = new THREE.Group(); pivot.position.set(side * 0.92, 1.45, 0.02); g.add(pivot);
        var sleeve = new THREE.Shape();
        sleeve.moveTo(-0.2, 0); sleeve.lineTo(0.2, 0);
        sleeve.quadraticCurveTo(0.42, -1.6, 0.3, -2.7);
        sleeve.lineTo(-0.34, -2.7);
        sleeve.quadraticCurveTo(-0.3, -1.5, -0.2, 0);
        pivot.add(new THREE.Mesh(new THREE.ShapeGeometry(sleeve, 12), cloakMat));
        var hand = new THREE.Mesh(new THREE.CircleGeometry(0.19, 14), paleMat);
        hand.position.set(side * 0.34, -1.72, 0.01); hand.scale.set(1.25, 0.8, 1); pivot.add(hand);
        for (var f = 0; f < 4; f++) {
          var finger = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.26), paleMat);
          finger.position.set(side * (0.44 + f * 0.07), -1.86 - f * 0.02, 0.01);
          finger.rotation.z = side * (0.5 - f * 0.28); pivot.add(finger);
        }
        pivot.rotation.z = side * 0.38;
        watcher.arms.push({ pivot: pivot, side: side });
      });
      g.visible = false;
      scene.add(g); watcher.group = g;
    })();
    function poseWatcher(t) {
      var local = t % WATCHER.cycle;
      var env = 0;
      if (local < WATCHER.visible) {
        env = Math.min(1, local / WATCHER.fade, (WATCHER.visible - local) / WATCHER.fade);
        env = Math.max(0, env); env = env * env * (3 - 2 * env);
      }
      watcher.group.visible = env > 0.004;
      if (!watcher.group.visible) return;
      watcher.mats.forEach(function (m) { m.opacity = m.userData.baseOpacity * env; });
      watcher.group.position.x = Math.sin(t * 0.07) * 0.85;
      watcher.group.position.y = 0.35 + Math.sin(t * 0.35) * 0.18;
      watcher.group.rotation.z = Math.sin(t * 0.16) * 0.018;
      if (watcher.body) watcher.body.scale.x = 1 + Math.sin(t * 0.65) * 0.02;
      if (watcher.aura) { var ap = 1 + Math.sin(t * 0.9) * 0.045; watcher.aura.scale.set(ap, 1.25 * ap, 1); }
      if (watcher.thirdEye) { var tp = 1 + Math.sin(t * 2.1) * 0.16; watcher.thirdEye.scale.set(tp, tp, 1); }
      watcher.arms.forEach(function (a) {
        a.pivot.rotation.z = a.side * (0.38 + Math.sin(t * 0.42 + (a.side > 0 ? 0 : 1.9)) * 0.13);
      });
      watcher.orbs.forEach(function (o) {
        var ang = o.userData.angle + t * o.userData.speed;
        o.position.set(Math.cos(ang) * o.userData.radius, 2.62 + Math.sin(ang) * o.userData.radius * 0.42, 0.03);
      });
      var blinkPhase = (t % WATCHER.blinkEvery) / WATCHER.blinkEvery;
      var blink = blinkPhase > 0.94 ? Math.max(0.08, Math.abs(blinkPhase - 0.97) / 0.03) : 1;
      watcher.eyes.forEach(function (e) { e.scale.y = 0.6 * blink; });
    }

    /* Mata OLF melayang di atas subjek */
    var eye = new THREE.Group(); eye.position.set(0, 4.35, 0); stage.add(eye); anim.eye = eye;
    (function buildEye() {
      var shape = new THREE.Shape();
      shape.moveTo(-0.95, 0);
      shape.quadraticCurveTo(0, 0.78, 0.95, 0);
      shape.quadraticCurveTo(0, -0.78, -0.95, 0);
      var almond = new THREE.Mesh(
        new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 2, curveSegments: 24 }),
        accent);
      almond.position.z = -0.045; eye.add(almond);
      var iris = sph(0.3, glowMat, 0, 0, 0.1, eye, 18, 14); iris.scale.z = 0.55; anim.iris = iris;
      var pupil = sph(0.13, darkMetal, 0, 0, 0.24, eye, 14, 10); pupil.scale.z = 0.5;
      var halo = glowSprite(2.5, 0.55); halo.position.z = -0.15; eye.add(halo); anim.eyeHalo = halo;
      [[0, 0.72], [0, -0.72]].forEach(function (p) {
        var star = cone(0.09, 0.34, 4, accent, p[0], p[1], 0, eye);
        if (p[1] < 0) star.rotation.x = Math.PI;
      });
    })();

    /* ---------- Subjek 1: istana / kuil Olympus ---------- */
    function buildIstana() {
      var g = new THREE.Group();
      box(3.5, 0.22, 2.5, stoneDark, 0, 0.11, 0, g);
      box(3.1, 0.2, 2.2, stone, 0, 0.32, 0, g);
      box(2.7, 0.2, 1.95, stoneDark, 0, 0.52, 0, g);
      /* kolom depan + samping */
      [-1.15, -0.7, -0.25, 0.25, 0.7, 1.15].forEach(function (x) {
        cyl(0.105, 0.125, 1.55, 10, stone, x, 1.4, 0.78, g);
        box(0.3, 0.12, 0.3, accent, x, 2.22, 0.78, g);
        box(0.3, 0.12, 0.3, stoneDark, x, 0.66, 0.78, g);
      });
      [-0.78, 0.78].forEach(function (z) {
        [-1.3, 1.3].forEach(function (x) { cyl(0.105, 0.125, 1.55, 10, stone, x, 1.4, z, g); });
      });
      /* dinding belakang + pintu bercahaya */
      box(2.7, 1.6, 0.22, stone, 0, 1.42, -0.72, g);
      box(0.72, 1.25, 0.1, glowMat, 0, 1.25, -0.58, g);
      [-0.85, 0.85].forEach(function (x) { box(0.34, 0.72, 0.08, glowMat, x, 1.55, -0.59, g); });
      /* entablatur + pedimen segitiga */
      box(3.15, 0.26, 2.15, stoneDark, 0, 2.42, 0, g);
      box(3.3, 0.1, 2.3, accent, 0, 2.6, 0, g);
      var pedShape = new THREE.Shape();
      pedShape.moveTo(-1.65, 0); pedShape.lineTo(1.65, 0); pedShape.lineTo(0, 0.78); pedShape.closePath();
      var ped = new THREE.Mesh(new THREE.ExtrudeGeometry(pedShape, { depth: 1.95, bevelEnabled: false }), roof);
      ped.position.set(0, 2.65, -0.98); g.add(ped);
      var pedGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), glowMat);
      pedGem.position.set(0, 2.92, 1.02); g.add(pedGem); anim.crystals.push(pedGem);
      /* menara tengah + kristal + bendera */
      cyl(0.42, 0.52, 1.05, 8, stone, 0, 3.35, -0.25, g);
      cone(0.62, 0.85, 8, roof, 0, 4.28, -0.25, g);
      var crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), glowMat);
      crystal.position.set(0, 5.05, -0.25); crystal.scale.y = 1.7; g.add(crystal); anim.crystals.push(crystal);
      var halo = glowSprite(1.7, 0.5); halo.position.copy(crystal.position); g.add(halo);
      /* menara samping */
      [-1.55, 1.55].forEach(function (x, idx) {
        cyl(0.34, 0.44, 1.9, 8, stone, x, 1.15, 0.35, g);
        cone(0.52, 0.8, 8, roof, x, 2.5, 0.35, g);
        box(0.2, 0.4, 0.08, glowMat, x, 1.5, 0.78, g);
        cyl(0.025, 0.025, 0.62, 5, darkMetal, x, 3.15, 0.35, g);
        var flag = box(0.44, 0.24, 0.02, idx ? accent2 : accent, x + 0.24, 3.32, 0.35, g);
        flag.geometry.translate(0, 0, 0); flag.userData.ph = idx * 2.1; anim.flags.push(flag);
      });
      /* obor api di tangga */
      [-1.45, 1.45].forEach(function (x) {
        cyl(0.05, 0.09, 0.55, 6, darkMetal, x, 0.45, 1.05, g);
        var flame = cone(0.13, 0.42, 7, glowMat, x, 0.95, 1.05, g);
        flame.userData.ph = x; anim.crystals.push(flame);
        var fh = glowSprite(0.8, 0.45); fh.position.set(x, 0.95, 1.05); g.add(fh);
      });

      /* Referensi kastil isometrik: menara bertingkat beda tinggi,
         atap kerucut, bendera, jendela bercahaya berbaris, benteng. */
      function tower(x, z, h, r, flagIdx) {
        cyl(r, r * 1.18, h, 9, stone, x, h / 2, z, g);
        cyl(r * 1.22, r * 1.22, 0.16, 9, stoneDark, x, h + 0.08, z, g);
        cone(r * 1.45, r * 2.5, 9, roof, x, h + 0.16 + r * 1.25, z, g);
        for (var wi = 0; wi < 3; wi++) {
          box(0.13, 0.24, 0.05, glowMat, x, h * (0.32 + wi * 0.24), z + r * 1.02, g);
        }
        cyl(0.02, 0.02, 0.55, 5, darkMetal, x, h + 0.16 + r * 2.5 + 0.24, z, g);
        var fl = box(0.4, 0.2, 0.02, flagIdx % 2 ? accent2 : accent, x + 0.21, h + 0.16 + r * 2.5 + 0.38, z, g);
        fl.userData.ph = flagIdx * 1.7; anim.flags.push(fl);
        var tipC = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), flameMat);
        tipC.position.set(x, h + 0.16 + r * 2.5 + 0.05, z); g.add(tipC); anim.crystals.push(tipC);
      }
      tower(-2.05, -0.55, 2.5, 0.42, 0);
      tower(2.05, -0.55, 2.05, 0.38, 1);
      tower(-1.85, 0.85, 1.55, 0.32, 2);
      tower(1.85, 0.85, 1.8, 0.34, 3);
      /* dinding benteng + gerbang lengkung + jendela berbaris */
      box(4.15, 0.85, 0.24, stoneDark, 0, 0.55, 1.18, g);
      box(0.85, 0.78, 0.1, glowMat, 0, 0.5, 1.32, g);
      for (var bx = -1.8; bx <= 1.81; bx += 0.45) {
        if (Math.abs(bx) > 0.55) box(0.2, 0.3, 0.06, glowMat, bx, 0.62, 1.31, g);
        box(0.24, 0.22, 0.26, stone, bx, 1.08, 1.18, g);
      }
      /* pohon/kristal kecil di halaman */
      [[-2.45, 0.7], [2.45, 0.55], [-2.3, -1.05], [2.35, -1.0]].forEach(function (pp, i) {
        if (theme() === 'olympus') {
          cyl(0.05, 0.07, 0.35, 6, rock, pp[0], 0.18, pp[1], g);
          cone(0.3, 0.85, 7, creatureMat, pp[0], 0.75, pp[1], g);
        } else {
          var cr2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.24), flameMat);
          cr2.position.set(pp[0], 0.5, pp[1]); cr2.scale.y = 2.1; g.add(cr2); anim.crystals.push(cr2);
        }
      });
      /* api menara per tema: emas Olympus, ungu Asgard, hijau Tartarus */
      [-0.85, 0.85].forEach(function (x) {
        var fl2 = cone(0.17, 0.55, 7, flameMat, x, 3.05, -0.25, g);
        fl2.userData.ph = x * 3; anim.crystals.push(fl2);
      });
      return g;
    }

    /* ---------- Subjek 2: penjaga Olympus ---------- */
    function buildOrang() {
      var g = new THREE.Group();
      var guard = new THREE.Group(); guard.position.y = 0.55; g.add(guard); anim.guard = guard;
      /* alas batu kecil */
      cyl(1.05, 0.8, 0.3, 9, stoneDark, 0, 0.15, 0, g);
      var trim2 = new THREE.Mesh(new THREE.TorusGeometry(1.03, 0.04, 8, 40), accent);
      trim2.rotation.x = Math.PI / 2; trim2.position.y = 0.3; g.add(trim2);
      /* kaki + sepatu bersayap */
      [-0.24, 0.24].forEach(function (x, i) {
        var leg = cyl(0.14, 0.17, 0.95, 8, skin, x, 0.48, i ? 0.1 : -0.08, guard);
        leg.rotation.x = i ? -0.14 : 0.12;
        box(0.24, 0.14, 0.46, accent, x, 0.04, (i ? 0.22 : -0.02), guard);
        var wing = cone(0.09, 0.42, 4, accent2, x + (i ? 0.2 : -0.2), 0.22, i ? 0.1 : -0.1, guard);
        wing.rotation.z = i ? -1.15 : 1.15;
      });
      /* rok zirah + torso */
      cyl(0.46, 0.62, 0.5, 9, cloth, 0, 1.12, 0, guard);
      cyl(0.42, 0.34, 0.85, 9, accent, 0, 1.78, 0, guard);
      var chest = sph(0.44, accent, 0, 2.02, 0.06, guard, 14, 10); chest.scale.set(1, 0.92, 0.78);
      var gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.17), glowMat);
      gem.position.set(0, 1.95, 0.42); guard.add(gem); anim.crystals.push(gem);
      var belt = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 8, 24), roof);
      belt.rotation.x = Math.PI / 2; belt.position.y = 1.38; guard.add(belt);
      /* jubah belakang */
      var cape = cone(0.62, 1.9, 8, cloth, 0, 1.45, -0.34, guard);
      cape.scale.set(1.05, 1, 0.42); cape.rotation.x = 0.16;
      /* lengan: kanan memegang tombak, kiri perisai */
      var armR = cyl(0.115, 0.13, 0.85, 8, skin, 0.58, 1.95, 0.05, guard); armR.rotation.z = -0.5;
      sph(0.24, accent, 0.5, 2.3, 0.02, guard, 12, 9);
      var armL = cyl(0.115, 0.13, 0.8, 8, skin, -0.56, 1.9, 0.14, guard); armL.rotation.z = 0.62; armL.rotation.x = -0.35;
      sph(0.24, accent, -0.5, 2.3, 0.02, guard, 12, 9);
      /* tombak bercahaya */
      var spear = new THREE.Group(); spear.position.set(0.86, 0, 0.12); guard.add(spear);
      cyl(0.035, 0.035, 3.5, 6, darkMetal, 0, 1.75, 0, spear);
      var tip = cone(0.13, 0.55, 6, glowMat, 0, 3.75, 0, spear); anim.crystals.push(tip);
      var sh = glowSprite(1.15, 0.55); sh.position.y = 3.75; spear.add(sh);
      /* perisai bulat bermata */
      var shield = cyl(0.52, 0.52, 0.09, 24, accent, -0.82, 1.72, 0.34, guard);
      shield.rotation.x = Math.PI / 2 - 0.18; shield.rotation.z = 0.15;
      var shieldGem = sph(0.17, glowMat, -0.82, 1.74, 0.44, guard, 12, 9); shieldGem.scale.z = 0.5;
      /* kepala + helm jambul */
      sph(0.34, skin, 0, 2.72, 0, guard, 16, 12);
      var helm = sph(0.4, accent, 0, 2.84, -0.03, guard, 16, 10); helm.scale.set(1, 0.82, 1);
      box(0.1, 0.3, 0.72, cloth, 0, 3.22, -0.05, guard);
      [-0.16, 0.16].forEach(function (x) { sph(0.045, glowMat, x * 0.72, 2.74, 0.31, guard, 8, 6); });
      var halo = glowSprite(2.1, 0.4); halo.position.set(0, 2.5, -0.3); guard.add(halo);

      /* Referensi karakter fantasi: zirah berlapis, jubah besar,
         senjata beda per tema (pedang Paladin / tongkat kristal
         Asgard / sabit Necromancer Tartarus). */
      /* pelat dada + bahu berlapis */
      [-0.5, 0.5].forEach(function (x) {
        var pauldron = sph(0.3, accent, x, 2.38, 0.02, guard, 12, 9);
        pauldron.scale.set(1, 0.72, 1);
        box(0.34, 0.1, 0.34, roof, x, 2.52, 0.02, guard);
      });
      for (var pi2 = 0; pi2 < 5; pi2++) {
        var strip = box(0.16, 0.55, 0.05, pi2 % 2 ? accent : cloth, -0.36 + pi2 * 0.18, 0.92, 0.42, guard);
        strip.rotation.x = 0.18;
      }
      /* jubah besar berlapis di belakang + kerah */
      var cape2 = cone(0.85, 2.5, 9, cloth, 0, 1.35, -0.5, guard);
      cape2.scale.set(1.15, 1, 0.4); cape2.rotation.x = 0.22;
      var collar = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.1, 8, 20), cloth);
      collar.rotation.x = Math.PI / 2.3; collar.position.set(0, 2.48, -0.02); guard.add(collar);
      if (theme() === 'tartarus') {
        /* tudung Necromancer + sabit */
        var hoodG = cone(0.48, 0.85, 9, cloth, 0, 3.05, -0.04, guard);
        var scythe = new THREE.Group(); scythe.position.set(0.95, 0, 0.1); guard.add(scythe);
        cyl(0.035, 0.035, 3.6, 6, darkMetal, 0, 1.8, 0, scythe);
        var blade = cone(0.16, 1.15, 5, silver, -0.5, 3.55, 0, scythe);
        blade.rotation.z = 1.25; blade.scale.z = 0.22;
        var skullG = sph(0.17, skin, 0, 3.32, 0.12, scythe, 12, 9);
        var sg = glowSprite(1.0, 0.5); sg.position.y = 3.5; scythe.add(sg);
      } else if (theme() === 'asgard') {
        /* tongkat kristal kosmik */
        var staff = new THREE.Group(); staff.position.set(0.92, 0, 0.1); guard.add(staff);
        cyl(0.035, 0.045, 3.4, 6, darkMetal, 0, 1.7, 0, staff);
        var orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), flameMat);
        orb.position.y = 3.65; orb.scale.y = 1.7; staff.add(orb); anim.crystals.push(orb);
        var og = glowSprite(1.6, 0.6); og.position.y = 3.65; staff.add(og);
        var staffRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 32), accent);
        staffRing.position.y = 3.65; staffRing.rotation.x = Math.PI / 2.6; staff.add(staffRing);
      } else {
        /* pedang Paladin bercahaya */
        var sword = new THREE.Group(); sword.position.set(0.92, 1.15, 0.18); sword.rotation.z = -0.12; guard.add(sword);
        box(0.09, 1.9, 0.03, silver, 0, 1.15, 0, sword);
        cone(0.07, 0.34, 4, silver, 0, 2.27, 0, sword);
        box(0.55, 0.09, 0.09, accent, 0, 0.16, 0, sword);
        cyl(0.045, 0.045, 0.34, 6, cloth, 0, -0.05, 0, sword);
        var pommel = sph(0.09, flameMat, 0, -0.27, 0, sword, 10, 8);
        var swg = glowSprite(1.3, 0.45); swg.position.y = 1.3; sword.add(swg);
      }
      return g;
    }

    /* ---------- Subjek 3: mobil / kereta Olympus ---------- */
    function buildMobil() {
      var g = new THREE.Group();
      var car = new THREE.Group(); car.position.y = 0.85; g.add(car); anim.car = car;
      /* badan utama membulat (kotak + hidung miring) */
      box(3.3, 0.52, 1.5, silver, 0, 0.42, 0, car);
      var nose = box(0.95, 0.4, 1.42, silver, 1.95, 0.34, 0, car); nose.rotation.z = -0.16;
      box(3.45, 0.16, 1.58, darkMetal, 0, 0.13, 0, car);
      box(1.15, 0.3, 1.54, accent2, -1.55, 0.62, 0, car);
      /* kabin kaca */
      var cabin = box(1.65, 0.58, 1.3, glassMat, -0.25, 0.95, 0, car);
      var glass = box(1.5, 0.42, 1.34, glassMat, -0.25, 0.98, 0, car); glass.scale.set(1, 1, 1);
      var roofBar = box(1.8, 0.12, 1.42, accent, -0.25, 1.3, 0, car);
      var crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), glowMat);
      crystal.position.set(-0.25, 1.66, 0); crystal.scale.y = 1.8; car.add(crystal); anim.crystals.push(crystal);
      var halo = glowSprite(1.5, 0.5); halo.position.copy(crystal.position); car.add(halo);
      /* sayap belakang */
      [-0.55, 0.55].forEach(function (z) { box(0.14, 0.5, 0.12, darkMetal, -1.95, 0.85, z, car); });
      var wing = box(0.55, 0.09, 1.85, silver, -2.05, 1.14, 0, car); wing.rotation.z = 0.12;
      /* garis cahaya samping + lampu */
      [-0.77, 0.77].forEach(function (z) { box(2.9, 0.09, 0.04, glowMat, 0.1, 0.48, z, car); });
      [-0.48, 0.48].forEach(function (z) {
        var lamp = sph(0.14, glowMat, 2.38, 0.42, z, car, 12, 9); lamp.scale.x = 0.6;
        var lh = glowSprite(0.85, 0.55); lh.position.set(2.5, 0.42, z); car.add(lh);
        box(0.08, 0.16, 0.42, accent2, -2.16, 0.5, z, car);
      });
      /* knalpot api */
      [-0.35, 0.35].forEach(function (z) {
        cyl(0.09, 0.11, 0.34, 8, darkMetal, -2.2, 0.22, z, car).rotation.z = Math.PI / 2;
        var flame = cone(0.13, 0.55, 7, glowMat, -2.62, 0.22, z, car);
        flame.rotation.z = Math.PI / 2; flame.userData.ph = z * 4; anim.crystals.push(flame);
      });
      /* roda berputar */
      anim.wheels = [];
      [[1.35, 0.82], [1.35, -0.82], [-1.35, 0.82], [-1.35, -0.82]].forEach(function (p) {
        var wheel = new THREE.Group(); wheel.position.set(p[0], 0.08, p[1]); car.add(wheel);
        var tire = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.14, 10, 24), darkMetal); wheel.add(tire);
        var hub = cyl(0.17, 0.17, 0.16, 12, silver, 0, 0, 0, wheel); hub.rotation.x = Math.PI / 2;
        for (var sp = 0; sp < 3; sp++) {
          var spoke = box(0.62, 0.09, 0.07, accent2, 0, 0, 0, wheel);
          spoke.rotation.z = sp * Math.PI / 3;
        }
        anim.wheels.push(wheel);
      });
      /* alas cahaya di bawah mobil */
      var underGlow = glowSprite(4.6, 0.4); underGlow.position.set(0, -0.55, 0); car.add(underGlow);

      /* Referensi mobil konsep silver garis cahaya: badan melengkung
         dari bola tertekan, kanopi kaca, garis cahaya menyapu. */
      var bodyCurve = sph(1, silver, 0.1, 0.52, 0, car, 24, 16);
      bodyCurve.scale.set(2.15, 0.42, 0.82);
      var canopy = sph(1, glassMat, -0.3, 0.92, 0, car, 22, 14);
      canopy.scale.set(1.25, 0.42, 0.66);
      [-0.84, 0.84].forEach(function (z) {
        var sweep = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.045, 8, 40, Math.PI * 0.85), flameMat);
        sweep.position.set(0.15, 0.55, z);
        sweep.rotation.z = Math.PI * 0.08;
        sweep.scale.set(1.25, 0.42, 1);
        car.add(sweep);
        var intake = sph(0.3, glassMat, -1.55, 0.42, z * 0.92, car, 14, 10);
        intake.scale.set(1.2, 0.55, 0.3);
      });
      var noseLight = box(0.1, 0.09, 1.05, flameMat, 2.42, 0.48, 0, car);
      var tailLight = box(0.08, 0.09, 1.25, flameMat, -2.2, 0.62, 0, car);
      /* sirip + diffuser */
      var finCar = box(0.85, 0.34, 0.06, silver, -1.75, 1.05, 0, car); finCar.rotation.z = 0.18;
      for (var di = -2; di <= 2; di++) box(0.4, 0.22, 0.07, darkMetal, -2.15, 0.12, di * 0.28, car);
      return g;
    }

    var BUILDERS = { istana: buildIstana, orang: buildOrang, mobil: buildMobil };
    var subject = 'istana';
    try { subject = localStorage.getItem('rd-hero-subject') || 'istana'; } catch (_) {}
    if (!BUILDERS[subject]) subject = 'istana';
    var subjectGroup = null;

    function disposeGroup(g) {
      g.traverse(function (o) {
        if (o.geometry) o.geometry.dispose();
        /* material peran bersama tidak dibuang; material unik candle/sprite dibuang */
        if (o.material && o.material.userData && (o.material.userData.role === 'sprite')) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
    }
    function setSubject(name) {
      if (!BUILDERS[name]) name = 'istana';
      if (subjectGroup) { subjectRoot.remove(subjectGroup); disposeGroup(subjectGroup); }
      anim.flags = []; anim.crystals = []; anim.wheels = []; anim.guard = null; anim.car = null;
      subject = name;
      subjectGroup = BUILDERS[name]();
      subjectRoot.add(subjectGroup);
      try { localStorage.setItem('rd-hero-subject', name); } catch (_) {}
      document.querySelectorAll('#rd-hero-picker button').forEach(function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-rd-subject') === name ? 'true' : 'false');
      });
      applyPalette();
      if (stillMode()) renderOnce(0);
    }

    function applyPalette() {
      var pal = PALETTES[theme()];
      Object.keys(M).forEach(function (role) {
        M[role].forEach(function (m) {
          if (role === 'sprite') { if (!m.color) return; m.color.set(pal.glow); return; }
          var c = pal[role]; if (c === undefined) return;
          if (m.color) m.color.set(c);
          if (m.emissive) m.emissive.set(c);
        });
      });
      hemi.color.set(pal.hemiSky); hemi.groundColor.set(pal.hemiGround);
      sun.color.set(pal.sun); rim.color.set(pal.accent); eyeLight.color.set(pal.glow);
      scene.fog.color.set(pal.fog);
      shadow.material.color.set(0x000000);
      shadow.material.opacity = theme() === 'olympus' ? 0.3 : 0.45;
    }

    /* ---------- Interaksi: putar 360 + pitch + pinch zoom ----------
       Gestur horizontal = memutar model; vertikal = scroll halaman
       (diteruskan manual karena touch-action:none demi pinch);
       dua jari = pinch zoom ringan pada model, bukan halaman. */
    var yaw = 0, pitch = 0, vyaw = 0, vpitch = 0;
    var camDist = 11.5, camDistTarget = 11.5;
    var pointers = {}, mode = null, startX = 0, startY = 0, lastX = 0, lastY = 0;
    var pinchStart = 0, pinchDistStart = 0, lastInteract = 0;
    function pointerCount() { return Object.keys(pointers).length; }
    function pinchDistance() {
      var pts = Object.values(pointers);
      if (pts.length < 2) return 0;
      var dx = pts[0].x - pts[1].x, dy = pts[0].y - pts[1].y;
      return Math.sqrt(dx * dx + dy * dy);
    }
    canvas.addEventListener('pointerdown', function (e) {
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      lastInteract = performance.now();
      if (pointerCount() === 2) {
        mode = 'pinch'; pinchStart = pinchDistance(); pinchDistStart = camDistTarget;
      } else if (pointerCount() === 1) {
        mode = null; startX = lastX = e.clientX; startY = lastY = e.clientY; vyaw = 0; vpitch = 0;
      }
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId]) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      lastInteract = performance.now();
      if (mode === 'pinch' && pointerCount() >= 2) {
        var d = pinchDistance();
        if (d > 0 && pinchStart > 0) {
          camDistTarget = Math.max(8.2, Math.min(15, pinchDistStart * pinchStart / d));
        }
        if (stillMode()) { camDist = camDistTarget; renderOnce(performance.now() / 1000); }
        return;
      }
      if (pointerCount() !== 1) return;
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      if (!mode) {
        var adx = Math.abs(e.clientX - startX), ady = Math.abs(e.clientY - startY);
        if (adx < 7 && ady < 7) return;
        mode = adx >= ady * 0.85 ? 'rotate' : 'scroll';
      }
      if (mode === 'scroll') {
        window.scrollBy(0, -dy);
      } else {
        vyaw = dx * 0.011; yaw += vyaw;
        vpitch = dy * 0.006;
        pitch = Math.max(-0.55, Math.min(0.55, pitch + vpitch));
        if (stillMode()) renderOnce(performance.now() / 1000);
      }
      lastX = e.clientX; lastY = e.clientY;
    });
    function endPointer(e) {
      delete pointers[e.pointerId];
      lastInteract = performance.now();
      if (pointerCount() === 0) mode = null;
      else if (pointerCount() === 1) {
        var rest = Object.values(pointers)[0];
        mode = null; startX = lastX = rest.x; startY = lastY = rest.y;
      }
    }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('wheel', function (e) {
      if (!e.ctrlKey) return;
      e.preventDefault();
      camDistTarget = Math.max(8.2, Math.min(15, camDistTarget + e.deltaY * 0.01));
      if (stillMode()) { camDist = camDistTarget; renderOnce(performance.now() / 1000); }
    }, { passive: false });

    function resize() {
      var w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return false;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.position.z = camDist * (w < 340 ? 1.14 : 1);
      camera.updateProjectionMatrix();
      return true;
    }

    function pose(t) {
      world.position.y = Math.sin(t * 1.05) * 0.14;
      world.rotation.y = yaw + Math.sin(t * 0.32) * 0.16;
      world.rotation.x = pitch * 0.7;
      island.rotation.y = Math.sin(t * 0.18) * 0.05;
      rings[0].rotation.z = t * 0.35; rings[1].rotation.z = -t * 0.24;
      rings[0].position.y = 1.35 + Math.sin(t * 1.2) * 0.07;
      rings[1].position.y = 1.35 + Math.cos(t * 1.05) * 0.07;
      candles.forEach(function (c) {
        var a = c.userData.a + t * 0.42;
        c.position.set(Math.cos(a) * c.userData.r, 1.5 + Math.sin(a) * 0.55 + Math.sin(t * 1.6 + c.userData.ph) * 0.13, Math.sin(a) * c.userData.r * 0.72);
        var s = 1 + Math.sin(t * 2.2 + c.userData.ph) * 0.13;
        c.scale.set(1, s, 1);
        c.rotation.y = -a;
      });
      planets.forEach(function (pl) {
        var a = pl.userData.ph + t * pl.userData.speed * 0.42;
        var rr = pl.userData.r;
        pl.position.set(Math.cos(a) * rr,
          1.35 + Math.sin(a) * rr * Math.sin(pl.userData.tilt) * 0.62 + Math.sin(t * 1.1 + pl.userData.ph) * 0.05,
          Math.sin(a) * rr * Math.cos(pl.userData.tilt));
        pl.rotation.y = t * 0.8 + pl.userData.ph;
      });
      miniRocks.forEach(function (r) {
        var a = r.userData.a + t * r.userData.s * 0.35;
        r.position.set(Math.cos(a) * r.userData.r, -0.7 + Math.sin(t * 0.9 + r.userData.ph) * 0.22, Math.sin(a) * r.userData.r * 0.7);
        r.rotation.x = t * 0.4 + r.userData.ph; r.rotation.y = t * 0.3;
      });
      clouds.forEach(function (c) {
        var a = c.userData.a + t * c.userData.s;
        c.position.set(Math.cos(a) * c.userData.r, c.userData.y + Math.sin(t * 0.6 + a) * 0.1, Math.sin(a) * c.userData.r * 0.65);
      });
      particles.rotation.y = t * 0.045;
      poseWatcher(t);
      eye.position.y = 4.35 + Math.sin(t * 1.3) * 0.11;
      eye.rotation.y = Math.sin(t * 0.5) * 0.22 + yaw * 0.35;
      if (anim.iris) anim.iris.position.x = Math.sin(t * 0.7) * 0.07;
      eyeLight.intensity = 13 + Math.sin(t * 1.8) * 3.5;
      /* kilau berkala: halo mata membesar sesekali, bintang berkelip bergantian */
      var flare = Math.pow(Math.max(0, Math.sin(t * 0.85)), 6);
      if (anim.eyeHalo) {
        var hs = 2.5 + flare * 1.5 + Math.sin(t * 1.8) * 0.18;
        anim.eyeHalo.scale.set(hs, hs, 1);
        anim.eyeHalo.material.opacity = 0.5 + flare * 0.4;
      }
      starLayers[0].material.opacity = 0.62 + Math.sin(t * 1.7) * 0.3;
      starLayers[1].material.opacity = 0.95 - Math.sin(t * 1.7) * 0.3;
      starLayers[0].rotation.y = t * 0.008;
      starLayers[1].rotation.y = -t * 0.011;
      nebulas.forEach(function (nb, i) {
        nb.position.x += Math.sin(t * 0.07 + i * 2.2) * 0.0016;
        nb.position.y += Math.cos(t * 0.055 + i * 1.7) * 0.0012;
        nb.material.opacity = nb.userData.baseO * (0.82 + 0.28 * Math.sin(t * 0.4 + i * 2.1));
      });

      /* makhluk latar: ular berenang melingkar, gagak melintas, raksasa, asteroid */
      (function poseCreatures() {
        var segs = bgCreatures.serpent;
        for (var i = 0; i < segs.length; i++) {
          var idx = segs[i].userData.seg !== undefined ? segs[i].userData.seg : i;
          var a = t * 0.09 + idx * 0.072;
          var x = Math.cos(a) * 8.1;
          var z = -5.2 + Math.sin(a) * 2.4;
          var y = 3.1 + Math.sin(a * 3 - t * 1.7) * 0.38 + Math.sin(a) * 0.5;
          if (segs[i].userData.seg !== undefined) y += 0.42;
          segs[i].position.set(x, y, z);
          segs[i].rotation.z = Math.cos(a * 3 - t * 1.7) * 0.35;
          segs[i].rotation.y = -a;
        }
        if (bgCreatures.serpentHead) {
          var ha = t * 0.09 - 0.14;
          bgCreatures.serpentHead.position.set(Math.cos(ha) * 8.1,
            3.1 + Math.sin(ha * 3 - t * 1.7) * 0.38 + Math.sin(ha) * 0.5,
            -5.2 + Math.sin(ha) * 2.4);
          bgCreatures.serpentHead.rotation.y = -ha + (Math.sin(ha) > 0 ? Math.PI : 0);
          bgCreatures.serpentHead.rotation.z = Math.cos(ha * 3 - t * 1.7) * 0.3;
        }
        bgCreatures.ravens.forEach(function (r) {
          var cycle = 19, local = (t + r.userData.phase) % cycle, dur = 7.5;
          if (local > dur) { r.visible = false; return; }
          r.visible = true;
          var k = local / dur;
          r.position.set(-11.5 + k * 23, 4.9 - k * 1.1 + Math.sin(t * 1.4 + r.userData.phase) * 0.35, -6.8);
          r.rotation.z = Math.sin(t * 1.4 + r.userData.phase) * 0.08;
          var flap = Math.sin(t * 9 + r.userData.phase) * 0.62;
          r.userData.wings.forEach(function (w) { w.pivot.rotation.x = w.side * flap; });
        });
        if (bgCreatures.giant) {
          bgCreatures.giant.position.x = 8.6 + Math.sin(t * 0.045) * 1.6;
          bgCreatures.giant.position.y = -2.6 + Math.abs(Math.sin(t * 0.55)) * 0.14;
          bgCreatures.giant.rotation.y = -0.35 + Math.sin(t * 0.045) * 0.22;
          bgCreatures.giantLimbs.forEach(function (l) {
            var swing = Math.sin(t * 0.55) * 0.32 * l.side;
            l.arm.rotation.x = swing; l.leg.rotation.x = -swing;
          });
        }
        bgCreatures.asteroids.forEach(function (rock) {
          var u = rock.userData, a = u.a + t * u.speed;
          rock.position.set(Math.cos(a) * u.r, u.y + Math.sin(t * 0.5 + u.ph) * 0.22, -3.2 + Math.sin(a) * 3.4);
          rock.rotation.x = t * u.spin + u.ph;
          rock.rotation.y = t * u.spin * 0.8;
        });
        bgCreatures.crossRocks.forEach(function (rock) {
          var u = rock.userData, local = (t * u.speed + u.phase) % 26;
          rock.position.set(12 - local * 0.95, u.y - local * 0.06, u.z);
          rock.rotation.x = t * 0.9 + u.phase; rock.rotation.y = t * 0.7;
        });
      })();
      anim.flags.forEach(function (f) {
        f.rotation.y = Math.sin(t * 5.2 + f.userData.ph) * 0.38;
        f.scale.x = 1 + Math.sin(t * 6.4 + f.userData.ph) * 0.1;
      });
      anim.crystals.forEach(function (c, i) {
        c.rotation.y = t * (0.9 + i * 0.13);
        var s = 1 + Math.sin(t * 2.6 + i * 1.4) * 0.1;
        c.scale.x = c.scale.z = s;
      });
      if (anim.guard) { /* patroli melayang: geser + putar + napas */
        anim.guard.position.x = Math.sin(t * 0.55) * 0.55;
        anim.guard.position.y = 0.55 + Math.abs(Math.sin(t * 2.1)) * 0.09;
        anim.guard.rotation.y = Math.sin(t * 0.55 + Math.PI / 2) * 0.55;
      }
      if (anim.car) { /* melayang, roda berputar, miring halus */
        anim.car.position.y = 0.85 + Math.sin(t * 1.7) * 0.1;
        anim.car.rotation.z = Math.sin(t * 1.15) * 0.035;
        anim.car.rotation.y = Math.sin(t * 0.45) * 0.14;
        anim.wheels.forEach(function (w) { w.rotation.z -= 0.16; });
      }
    }
    function renderOnce(t) {
      if (!resize()) return;
      pose(stillMode() && !mode ? 1.2 : t);
      renderer.render(scene, camera);
    }

    /* ---------- Loop hemat: hanya saat Home terlihat ---------- */
    var raf = 0, running = false, last = 0, inView = true;
    function homeActive() {
      var pane = document.getElementById('tab-beranda');
      return pane && pane.classList.contains('active');
    }
    function frame(ts) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      if (document.hidden || !inView || !homeActive()) return;
      if (ts - last < (hematMode() ? 50 : 33)) return; /* normal ±30fps, hemat ±20fps tetap bergerak */
      last = ts;
      if (!mode) {
        yaw += vyaw; vyaw *= 0.95;
        pitch += vpitch; vpitch *= 0.9;
        pitch = Math.max(-0.55, Math.min(0.55, pitch));
        /* diam >4 detik: berputar sendiri sangat pelan, terasa melayang */
        if (performance.now() - lastInteract > 4000) yaw += 0.0016;
      }
      camDist += (camDistTarget - camDist) * 0.14;
      renderOnce(ts / 1000);
    }
    function startStop() {
      var should = !stillMode() && !document.hidden;
      if (should && !running) { running = true; last = 0; raf = requestAnimationFrame(frame); }
      if (!should && running) { running = false; cancelAnimationFrame(raf); }
      if (stillMode()) renderOnce(1.2);
    }
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (en) { inView = en[0].isIntersecting; }, { threshold: 0.05 }).observe(canvas);
    }
    document.addEventListener('visibilitychange', startStop);
    window.addEventListener('resize', function () { if (stillMode()) renderOnce(1.2); });
    window.addEventListener('rd-theme', function () { setSubject(subject); applyPalette(); if (stillMode()) renderOnce(1.2); });
    if (window.MutationObserver) {
      new MutationObserver(startStop).observe(root, { attributes: true, attributeFilter: ['data-motion-tier'] });
    }

    setSubject(subject);
    applyPalette();
    resize();
    renderOnce(1.2);
    startStop();
    window.__rdHero3d = {
      ok: true, setSubject: setSubject, stillMode: stillMode, hematMode: hematMode, isRunning: function () { return running; },
      getSubject: function () { return subject; },
      subjects: Object.keys(BUILDERS),
      renderOnce: renderOnce,
      _test: {
        getYaw: function () { return yaw; },
        getPitch: function () { return pitch; },
        getCamDist: function () { return camDistTarget; },
        getMode: function () { return mode; },
        watcher: !!watcher.group, watcherParams: WATCHER, poseWatcher: poseWatcher, watcherVisible: function () { return watcher.group.visible; }, stars: starLayers.length, nebulas: nebulas.length, serpentSegs: bgCreatures.serpent.length, ravens: bgCreatures.ravens.length, giant: !!bgCreatures.giant, asteroids: bgCreatures.asteroids.length + bgCreatures.crossRocks.length
      }
    };
  }
})();
