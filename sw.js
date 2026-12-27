/*!
 * Liamvtrade — Service Worker & Offline Cache Controller v3.1
 * Copyright (c) 2026 Ilham Maulana Nur Al Rasyid (@xliamvr)
 * Package ID: com.xliamvr.trade — All Rights Reserved.
 */

const CACHE_NAME = 'liamvtrade-cache-v6.10.1';
const ASSET_VERSION = '6.10.1';
const v = (path) => path + '?v=' + ASSET_VERSION;
/* URL precache sama persis dengan yang dimuat index.html (?v=...),
   agar tidak ada campuran versi di cache. */
const CORE_ASSETS = [
  './',
  './index.html',
  v('./style.css'),
  v('./css/redesign.css'),
  v('./js/redesign.js'),
  v('./js/olf-dialog.js'),
  v('./js/hero3d.js'),
  v('./js/vendor/three.min.js'),
  v('./candles.js'),
  v('./candles-adapter.js'),
  v('./npattern.js'),
  v('./methods.js'),
  v('./npattern-bridge.js'),
  v('./news.js'),
  v('./price-feed.js'),
  v('./chart.js'),
  v('./analytics.js'),
  v('./app.js'),
  v('./calibration-fix.js'),
  v('./ui-picker.js'),
  v('./cloud-sync.js'),
  v('./manifest.json'),
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './favicon-32.png',
  './logo-liamvtrade.png',
  './logo-keluarga-xliamvr.png',
  './assets/eksistensi-xliamvr.jpg',
  './assets/eksistensi-xliamvr-closeup.jpg'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    // Toleran satu 404: addAll atomik gagal total bila satu aset hilang.
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(CORE_ASSETS.map((asset) => cache.add(asset)))
    ).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME) {
              return caches.delete(key);
            }
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  if (
    url.hostname.includes('twelvedata.com') ||
    url.hostname.includes('cryptocompare.com') ||
    url.hostname.includes('coingecko.com') ||
    url.hostname.includes('binance.com') ||
    url.hostname.includes('binance.vision') ||
    url.hostname.includes('workers.dev') ||
    url.hostname.includes('coinbase.com') ||
    url.hostname.includes('yahoo.com') ||
    url.hostname.includes('frankfurter.app') ||
    url.hostname.includes('goldprice.org') ||
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('telegram.org')
  ) {
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
          }
          return networkRes;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match(req, { ignoreSearch: true })))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => cached || fetch(req))
  );
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) {
    data = { title: 'LiamvTrade', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'LiamvTrade Sinyal';
  const signalKey = data.signalKey || data.key ||
    (data.data && (data.data.signalKey || data.data.key)) || '';
  const targetUrl = data.url || (data.data && data.data.url) ||
    (signalKey
      ? './index.html?signalKey=' + encodeURIComponent(signalKey)
      : './index.html');
  const options = {
    body: data.body || '',
    tag: data.tag || (signalKey ? 'signal-' + signalKey : 'liamvtrade-signal'),
    renotify: true,
    icon: data.icon || './icon-192.png',
    badge: './icon-192.png',
    vibrate: [200, 100, 200],
    data: {
      url: targetUrl,
      key: signalKey,
      signalKey,
      pair: data.pair || (data.data && data.data.pair) || '',
      timeframe: data.timeframe || (data.data && data.data.timeframe) || '',
      stage: data.stage || (data.data && data.data.stage) || ''
    }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const signalKey = data.signalKey || data.key || '';
  const targetUrl = new URL(data.url ||
    (signalKey
      ? './index.html?signalKey=' + encodeURIComponent(signalKey)
      : './index.html'), self.location.href).toString();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          if ('navigate' in client) {
            try { await client.navigate(targetUrl); } catch (_) {}
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

// Subscription bisa dirotasi/dicabut browser: daftar ulang dan kirim ke
// worker, kalau tidak push berhenti diam-diam (Telegram tetap masuk).
self.addEventListener('pushsubscriptionchange', (event) => {
  const key = 'BEQAWa6L8N2A0HkpelRPdXxwqwStW9TD3577Brlzfzw3Pn13dXckyzr3smJbO56w3LILLqYUtIbptyfQDc0VBFw';
  const pad = '='.repeat((4 - (key.length % 4)) % 4);
  const raw = atob((key + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const appKey = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) appKey[i] = raw.charCodeAt(i);
  event.waitUntil(
    self.registration.pushManager
      .subscribe({ userVisibleOnly: true, applicationServerKey: appKey })
      .then((sub) => fetch('https://liamvtrade-scanner.ilhammaulananuralrasyid.workers.dev/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: sub.toJSON() })
      }))
      .catch(() => {})
  );
});
