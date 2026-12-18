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
  function stillMode() { return reduced || tier() === 'off' || tier() === 'hemat'; }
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
      s.src = './js/vendor/three.min.js?v=5.1.0';
      s.async = true;
      s.onload = function () { window.THREE ? resolve(window.THREE) : reject(new Error('THREE kosong')); };
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  var PALETTES = {
    olympus: { stone: 0xf3e5c3, stoneDark: 0xcbb27e, rock: 0x9a7d4f, roof: 0xd4a017, accent: 0xffc93f, accent2: 0x8b5cf6, glow: 0xffd75e, up: 0xffb020, down: 0x9b6dd6, cloth: 0xb91c1c, skin: 0xe8b48c, fog: 0xf6e3b4, hemiSky: 0xfff3d6, hemiGround: 0x8a6a30, sun: 0xffe9b0, cloud: 0xffffff },
    asgard: { stone: 0x4a3577, stoneDark: 0x2c1c4e, rock: 0x241640, roof: 0x7c3aed, accent: 0xc084fc, accent2: 0xf59e0b, glow: 0xa855f7, up: 0xf59e0b, down: 0xa855f7, cloth: 0x6d28d9, skin: 0xd9a37e, fog: 0x1b0f38, hemiSky: 0xc4b5fd, hemiGround: 0x1e1038, sun: 0xe9d5ff, cloud: 0x8b7bb8 },
    tartarus: { stone: 0x2a2a2a, stoneDark: 0x111111, rock: 0x0a0a0a, roof: 0x1c1c1c, accent: 0xffffff, accent2: 0xd4d4d4, glow: 0xffffff, up: 0xffffff, down: 0x737373, cloth: 0x262626, skin: 0xbdbdbd, fog: 0x000000, hemiSky: 0xffffff, hemiGround: 0x000000, sun: 0xffffff, cloud: 0x555555 }
  };

  loadThree().then(init).catch(fallback);

  function init(THREE) {
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch (_) { fallback(); return; }
    if (!renderer || !renderer.getContext()) { fallback(); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, stillMode() ? 1 : 1.75));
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
      var halo = glowSprite(2.5, 0.55); halo.position.z = -0.15; eye.add(halo);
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
      return g;
    }

    /* ---------- Subjek 3: mobil / kereta Olympus ---------- */
    function buildMobil() {
      var g = new THREE.Group();
      var car = new THREE.Group(); car.position.y = 0.85; g.add(car); anim.car = car;
      /* badan utama membulat (kotak + hidung miring) */
      box(3.3, 0.52, 1.5, accent, 0, 0.42, 0, car);
      var nose = box(0.95, 0.4, 1.42, accent, 1.95, 0.34, 0, car); nose.rotation.z = -0.16;
      box(3.45, 0.16, 1.58, darkMetal, 0, 0.13, 0, car);
      box(1.15, 0.3, 1.54, accent2, -1.55, 0.62, 0, car);
      /* kabin kaca */
      var cabin = box(1.65, 0.58, 1.3, stoneDark, -0.25, 0.95, 0, car);
      var glass = box(1.5, 0.42, 1.34, glowMat, -0.25, 0.98, 0, car); glass.scale.set(1, 1, 1);
      var roofBar = box(1.8, 0.12, 1.42, accent, -0.25, 1.3, 0, car);
      var crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), glowMat);
      crystal.position.set(-0.25, 1.66, 0); crystal.scale.y = 1.8; car.add(crystal); anim.crystals.push(crystal);
      var halo = glowSprite(1.5, 0.5); halo.position.copy(crystal.position); car.add(halo);
      /* sayap belakang */
      [-0.55, 0.55].forEach(function (z) { box(0.14, 0.5, 0.12, darkMetal, -1.95, 0.85, z, car); });
      var wing = box(0.55, 0.09, 1.85, roof, -2.05, 1.14, 0, car); wing.rotation.z = 0.12;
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
        var hub = cyl(0.17, 0.17, 0.16, 12, accent, 0, 0, 0, wheel); hub.rotation.x = Math.PI / 2;
        for (var sp = 0; sp < 3; sp++) {
          var spoke = box(0.62, 0.09, 0.07, accent2, 0, 0, 0, wheel);
          spoke.rotation.z = sp * Math.PI / 3;
        }
        anim.wheels.push(wheel);
      });
      /* alas cahaya di bawah mobil */
      var underGlow = glowSprite(4.6, 0.4); underGlow.position.set(0, -0.55, 0); car.add(underGlow);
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

    /* ---------- Interaksi: geser memutar + inersia, kembali halus ---------- */
    var yaw = 0, pitch = 0, vyaw = 0, dragging = false, lastX = 0, lastY = 0;
    canvas.addEventListener('pointerdown', function (e) {
      dragging = true; lastX = e.clientX; lastY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      vyaw = (e.clientX - lastX) * 0.009; yaw += vyaw;
      pitch = Math.max(-0.45, Math.min(0.45, pitch + (e.clientY - lastY) * 0.005));
      lastX = e.clientX; lastY = e.clientY;
      if (stillMode()) renderOnce(performance.now() / 1000);
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) {
      canvas.addEventListener(ev, function () { dragging = false; });
    });

    function resize() {
      var w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return false;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.position.z = w < 340 ? 13.2 : 11.5;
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
      eye.position.y = 4.35 + Math.sin(t * 1.3) * 0.11;
      eye.rotation.y = Math.sin(t * 0.5) * 0.22 + yaw * 0.35;
      if (anim.iris) anim.iris.position.x = Math.sin(t * 0.7) * 0.07;
      eyeLight.intensity = 13 + Math.sin(t * 1.8) * 3.5;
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
      pose(stillMode() && !dragging ? 1.2 : t);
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
      if (ts - last < 33) return; /* ±30fps cukup, hemat baterai */
      last = ts;
      if (!dragging) { yaw += vyaw; vyaw *= 0.94; pitch *= 0.985; if (Math.abs(yaw) > 0.001 && Math.abs(vyaw) < 0.0006) yaw *= 0.995; }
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
    window.addEventListener('rd-theme', function () { applyPalette(); if (stillMode()) renderOnce(1.2); });
    if (window.MutationObserver) {
      new MutationObserver(startStop).observe(root, { attributes: true, attributeFilter: ['data-motion-tier'] });
    }

    setSubject(subject);
    applyPalette();
    resize();
    renderOnce(1.2);
    startStop();
    window.__rdHero3d = {
      ok: true, setSubject: setSubject,
      getSubject: function () { return subject; },
      subjects: Object.keys(BUILDERS),
      renderOnce: renderOnce
    };
  }
})();
