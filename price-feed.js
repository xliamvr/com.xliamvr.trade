/**
 * price-feed.js — Modul Harga Live (US100, BTCUSDT, EURUSD, XAUUSD)
 * Prioritas TwelveData (jika API Key diisi) + Fallback Sumber Terverifikasi
 * Timestamp Real-Time Akurat + Kalibrasi Offset Aman
 */
(function (global) {
  'use strict';

  const CACHE_KEY = 'liamvtrade_last_live_prices_v2';
  const MAX_REAL_AGE_MS = 5 * 60 * 1000;

  const BASELINE_PRICES = Object.freeze({
    XAUUSD: 3555.00,
    US100: 21500.00,
    BTCUSDT: 95000.00,
    EURUSD: 1.08500
  });

  async function fetchWithTimeout(url, ms = 4500) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
      clearTimeout(timer);
      return res;
    } catch (e) {
      clearTimeout(timer);
      throw e;
    }
  }

  function loadCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;

      const now = Date.now();
      const ts = Number(parsed.fetchedAtMs || 0);
      const isTsSane = ts > 1700000000000 && ts <= now + 60000 && (now - ts) < 7 * 86400000;

      return {
        ...parsed,
        fetchedAtMs: isTsSane ? ts : 0
      };
    } catch (_) {
      return null;
    }
  }

  function saveCache(obj) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(obj));
    } catch (_) {}
  }

  function pickValidPrice(val, minVal, maxVal = Infinity) {
    const num = Number(val);
    return Number.isFinite(num) && num > minVal && num < maxVal ? num : null;
  }

  function incrementTdQuota(amount = 3, kind = 'price') {
    try {
      const bridge = global.__LIAM_TERMINAL_BRIDGE__;
      if (bridge && typeof bridge.getState === 'function') {
        const st = bridge.getState();
        // Kuota TwelveData reset harian (UTC) — penghitung lokal ikut reset.
        const todayUtc = new Date().toISOString().slice(0, 10);
        if (st.tdQuotaDate !== todayUtc) {
          st.tdQuotaDate = todayUtc;
          st.tdQuotaUsed = 0;
          st.tdQuotaByKind = {};
        }
        st.tdQuotaByKind = st.tdQuotaByKind || {};
        st.tdQuotaByKind[kind] = (Number(st.tdQuotaByKind[kind]) || 0) + amount;
        st.tdQuotaUsed = Math.min(800, (Number(st.tdQuotaUsed) || 0) + amount);
      }
    } catch (_) {}
  }

  // Kolaborasi multi-sumber: tick utama dari sumber gratis tanpa key
  // (Binance/CoinGecko, GoldPrice/Gold-API, Frankfurter/OpenER, Yahoo).
  // TwelveData hanya KONFIRMASI terjadwal tiap 10 menit (3 kredit/fetch,
  // US100 tidak ikut karena Yahoo ^NDX gratis): 18 kredit/jam.
  // Sebelumnya 1x/55 dtk = ±261 kredit/jam; sekarang hemat ±91%.
  let lastTdFetchMs = 0;
  let lastTdPrices = null;

  function getPairDecimals(pair) {
    return String(pair || '').toUpperCase() === 'EURUSD' ? 5 : 2;
  }

  function formatPairPrice(pair, price) {
    const num = Number(price);
    if (!Number.isFinite(num)) return '--';
    const dec = getPairDecimals(pair);
    return num.toLocaleString('en-US', {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec
    });
  }

  async function fetchAccuratePrices(tdApiKey, onProgress) {
    const cached = loadCache() || {};
    const nowMs = Date.now();
    let anyFreshSuccess = false;
    let detectedSource = '';
    const activeSources = [];

    const result = {
      XAUUSD: pickValidPrice(cached.XAUUSD, 500, 20000) ?? BASELINE_PRICES.XAUUSD,
      US100: pickValidPrice(cached.US100, 5000, 100000) ?? BASELINE_PRICES.US100,
      BTCUSDT: pickValidPrice(cached.BTCUSDT, 1000, 1000000) ?? BASELINE_PRICES.BTCUSDT,
      EURUSD: pickValidPrice(cached.EURUSD, 0.5, 2.5) ?? BASELINE_PRICES.EURUSD,
      source: cached.source || 'Baseline',
      fetchedAtMs: cached.fetchedAtMs || 0,
      liveUpdated: false,
      isFresh: false,
      pairUpdatedAtMs: {
        XAUUSD: 0, US100: 0, BTCUSDT: 0, EURUSD: 0
      },
      pairFresh: {
        XAUUSD: false, US100: false, BTCUSDT: false, EURUSD: false
      },
      // Kejujuran LIVE: waktu quote sumber, bukan waktu fetch kita.
      pairQuoteTsMs: { XAUUSD: 0, US100: 0, BTCUSDT: 0, EURUSD: 0 },
      pairDelayMs: { XAUUSD: null, US100: null, BTCUSDT: null, EURUSD: null },
      pairSource: { XAUUSD: '', US100: '', BTCUSDT: '', EURUSD: '' },
      pairQuoteKind: { XAUUSD: 'NONE', US100: 'NONE', BTCUSDT: 'NONE', EURUSD: 'NONE' }
    };
    // kind: LIVE (quote intraday <=2 mnt), DELAYED (quote lama/tanpa
    // timestamp pasti), REFERENCE (kurs referensi harian Frankfurter/
    // OpenER — tidak pernah LIVE), NONE.
    const markQuote = (pair, source, quoteTsMs, forcedKind) => {
      const now = Date.now();
      const qts = Number(quoteTsMs) > 0 ? Number(quoteTsMs) : 0;
      result.pairUpdatedAtMs[pair] = now;
      result.pairQuoteTsMs[pair] = qts;
      result.pairDelayMs[pair] = qts > 0 ? Math.max(0, now - qts) : null;
      result.pairSource[pair] = source || '';
      let kind = forcedKind || '';
      if (!kind) kind = qts > 0 && (now - qts) <= 120000 ? 'LIVE' : 'DELAYED';
      result.pairQuoteKind[pair] = kind;
      result.pairFresh[pair] = kind !== 'REFERENCE' && qts > 0 && (now - qts) <= MAX_REAL_AGE_MS;
      return kind;
    };
    const markFresh = (pair, source, quoteTsMs, forcedKind) =>
      markQuote(pair, source, quoteTsMs, forcedKind);
    // Progresif: laporkan tiap pair begitu sumber tercepat menjawab,
    // aplikasi tidak menunggu sumber terlambat (Promise.all) untuk tampil.
    const emitProgress = (pair, sourceLabel) => {
      if (typeof onProgress !== 'function') return;
      try {
        onProgress({ pair, price: result[pair],
          fetchedAtMs: result.pairUpdatedAtMs[pair] || Date.now(),
          quoteTsMs: result.pairQuoteTsMs[pair] || 0,
          delayMs: result.pairDelayMs[pair],
          quoteKind: result.pairQuoteKind[pair] || 'NONE',
          source: sourceLabel || result.pairSource[pair] || detectedSource || 'Live' });
      } catch (_) {}
    };
    // Balapan sumber per pair: yang pertama memberi harga valid menang.
    const raceFirst = (fns) => new Promise((resolve) => {
      let pending = fns.length;
      if (!pending) { resolve(null); return; }
      let done = false;
      fns.forEach((fn) => {
        Promise.resolve().then(fn).then((v) => {
          if (!done && v) { done = true; resolve(v); }
          else if (--pending === 0 && !done) resolve(null);
        }).catch(() => { if (--pending === 0 && !done) resolve(null); });
      });
    });

    // P1: semua sumber diambil PARALEL (dulu berurutan, bisa >30 dtk).
    await Promise.all([
      (async () => {
    // 1. TwelveData (dithrottle 55 dtk)
    if (tdApiKey && String(tdApiKey).trim().length > 8 && Date.now() - lastTdFetchMs < 600000 && lastTdPrices) {
      for (const pair of Object.keys(lastTdPrices)) {
        result[pair] = lastTdPrices[pair];
        markQuote(pair, 'TwelveData', lastTdFetchMs, 'DELAYED');
        result.pairFresh[pair] = Date.now() - lastTdFetchMs < 660000;
        if (result.pairFresh[pair]) { anyFreshSuccess = true; emitProgress(pair, 'TwelveData'); }
      }
      if (anyFreshSuccess) { detectedSource = 'TwelveData'; activeSources.push('TwelveData'); }
    } else if (tdApiKey && String(tdApiKey).trim().length > 8) {
      lastTdFetchMs = Date.now();
      try {
        const key = encodeURIComponent(String(tdApiKey).trim());
        incrementTdQuota(3, 'price'); // percobaan request tetap memakai kredit
        const res = await fetchWithTimeout(
          `https://api.twelvedata.com/price?symbol=XAU/USD,BTC/USD,EUR/USD&apikey=${key}`,
          4500
        );
        if (res.ok) {
          const d = await res.json();
          if (d && !d.code && d.status !== 'error') {
            const pxXau = pickValidPrice(d['XAU/USD']?.price, 500, 20000);
            const pxBtc = pickValidPrice(d['BTC/USD']?.price, 1000, 1000000);
            const pxEur = pickValidPrice(d['EUR/USD']?.price, 0.5, 2.5);

            // Endpoint /price TD tidak memberi timestamp quote: DELAYED
            // (delay tidak diketahui), bukan LIVE.
            if (pxXau) { markQuote('XAUUSD','TwelveData',Date.now(),'DELAYED'); result.XAUUSD = Number(pxXau.toFixed(2)); emitProgress('XAUUSD','TwelveData'); anyFreshSuccess = true; }
            if (pxBtc) { markQuote('BTCUSDT','TwelveData',Date.now(),'DELAYED'); result.BTCUSDT = Number(pxBtc.toFixed(2)); emitProgress('BTCUSDT','TwelveData'); anyFreshSuccess = true; }
            if (pxEur) { markQuote('EURUSD','TwelveData',Date.now(),'DELAYED'); result.EURUSD = Number(pxEur.toFixed(5)); emitProgress('EURUSD','TwelveData');  anyFreshSuccess = true; }
            if (anyFreshSuccess) {
              detectedSource = 'TwelveData';
              activeSources.push('TwelveData');
              lastTdPrices = {
                XAUUSD: result.XAUUSD,
                BTCUSDT: result.BTCUSDT, EURUSD: result.EURUSD
              };
            }
          }
        }
      } catch (_) {}
    }
      })(),
      (async () => {
    // 2. BTCUSDT (Binance -> CoinGecko)
    let btcUpdated = false;
    const btcRace = raceFirst([
      async () => { const r = await fetchWithTimeout('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_last_updated_at=true', 4000);
        if (!r.ok) return null; const j = await r.json();
        const px = pickValidPrice(j?.bitcoin?.usd, 1000, 1000000);
        return px ? { px, quoteTsMs: Number(j?.bitcoin?.last_updated_at || 0) * 1000 } : null; }
    ]).then((hit) => { if (hit && !btcUpdated) { markQuote('BTCUSDT','CoinGecko',hit.quoteTsMs); result.BTCUSDT = Number(hit.px.toFixed(2)); emitProgress('BTCUSDT','CoinGecko'); btcUpdated = true; anyFreshSuccess = true; activeSources.push('CoinGecko'); } }).catch(() => {});
    try {
      const r = await fetchWithTimeout('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT', 3500);
      if (r.ok) {
        const j = await r.json();
        const px = pickValidPrice(j?.price, 1000, 1000000);
        if (px) {
          markQuote('BTCUSDT','Binance',Date.now(),'DELAYED'); result.BTCUSDT = Number(px.toFixed(2)); emitProgress('BTCUSDT','Binance');
          btcUpdated = true;
          anyFreshSuccess = true;
          if (!detectedSource) detectedSource = 'Binance';
          activeSources.push('Binance');
        }
      }
    } catch (_) {}

    if (!btcUpdated) {
      await btcRace;
    }
    if (false) {
      try {
        const r = await fetchWithTimeout('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_last_updated_at=true', 4000);
        if (r.ok) {
          const j = await r.json();
          const px = pickValidPrice(j?.bitcoin?.usd, 1000, 1000000);
          if (px) {
            markQuote('BTCUSDT','CoinGecko',0,'DELAYED'); result.BTCUSDT = Number(px.toFixed(2)); emitProgress('BTCUSDT','CoinGecko');
            btcUpdated = true;
            anyFreshSuccess = true;
            if (!detectedSource) detectedSource = 'CoinGecko';
            activeSources.push('CoinGecko');
          }
        }
      } catch (_) {}
    }
      })(),
      (async () => {
    // 3. XAUUSD (GoldPrice -> Gold-API -> Yahoo GC=F)
    const goldSources = [
      {
        label: 'GoldPrice',
        fn: async () => {
          const r = await fetchWithTimeout('https://data-asg.goldprice.org/dbAsset/XAU', 3500);
          if (!r.ok) return null;
          const j = await r.json();
          const px = pickValidPrice(j?.items?.[0]?.xauPrice, 500, 20000);
          const qts = Number(j?.ts || j?.items?.[0]?.ts || 0);
          return px ? { px, quoteTsMs: qts > 1e12 ? qts : qts * 1000 } : null;
        }
      },
      {
        label: 'Gold-API',
        fn: async () => {
          const r = await fetchWithTimeout('https://api.gold-api.com/price/XAU', 3500);
          if (!r.ok) return null;
          const j = await r.json();
          const px = pickValidPrice(j?.price, 500, 20000);
          const qts = Date.parse(j?.updatedAt || j?.timestamp || '');
          return px ? { px, quoteTsMs: Number.isFinite(qts) ? qts : 0 } : null;
        }
      },
      {
        label: 'Yahoo GC=F',
        fn: async () => {
          const u = encodeURIComponent('https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=1m&range=1d');
          const r = await fetchWithTimeout(`https://api.allorigins.win/raw?url=${u}`, 4500);
          if (!r.ok) return null;
          const meta = (await r.json())?.chart?.result?.[0]?.meta;
          const px = pickValidPrice(meta?.regularMarketPrice, 500, 20000);
          return px ? { px, quoteTsMs: Number(meta?.regularMarketTime || 0) * 1000 } : null;
        }
      }
    ];
    const goldHit = await raceFirst(goldSources.map((item) => async () => {
      const hit = await item.fn();
      return hit && hit.px ? { px: hit.px, quoteTsMs: hit.quoteTsMs || 0, label: item.label } : null;
    }));
    if (goldHit) {
      markQuote('XAUUSD', goldHit.label, goldHit.quoteTsMs, goldHit.quoteTsMs ? '' : 'DELAYED'); result.XAUUSD = Number(goldHit.px.toFixed(2));
      emitProgress('XAUUSD', goldHit.label);
      anyFreshSuccess = true;
      if (!detectedSource) detectedSource = goldHit.label;
      activeSources.push(goldHit.label);
    }
      })(),
      (async () => {
    // 4. EURUSD (Frankfurter -> Open ER-API)
    let eurUpdated = false;
    const eurRace = raceFirst([
      async () => { const r = await fetchWithTimeout('https://open.er-api.com/v6/latest/EUR', 3500);
        if (!r.ok) return null; const j = await r.json();
        const px = pickValidPrice(j?.rates?.USD, 0.5, 2.5);
        return px ? { px, quoteTsMs: Number(j?.time_last_update_unix || 0) * 1000 } : null; }
    ]).then((hit) => { if (hit && !eurUpdated) { markQuote('EURUSD','OpenER (referensi)',hit.quoteTsMs,'REFERENCE'); result.EURUSD = Number(hit.px.toFixed(5)); emitProgress('EURUSD','OpenER (referensi)'); eurUpdated = true; activeSources.push('OpenER referensi'); } }).catch(() => {});
    try {
      const r = await fetchWithTimeout('https://api.frankfurter.app/latest?from=EUR&to=USD', 3500);
      if (r.ok) {
        const j = await r.json();
        const px = pickValidPrice(j?.rates?.USD, 0.5, 2.5);
        if (px) {
          const qts = Date.parse((j?.date || '') + 'T00:00:00Z');
          markQuote('EURUSD','Frankfurter (referensi)',Number.isFinite(qts) ? qts : 0,'REFERENCE');
          result.EURUSD = Number(px.toFixed(5)); emitProgress('EURUSD','Frankfurter (referensi)');
          eurUpdated = true;
          if (!detectedSource) detectedSource = 'Frankfurter referensi';
          activeSources.push('Frankfurter referensi');
        }
      }
    } catch (_) {}

    if (!eurUpdated) {
      await eurRace;
    }
    if (false) {
      try {
        const r = await fetchWithTimeout('https://open.er-api.com/v6/latest/EUR', 3500);
        if (r.ok) {
          const j = await r.json();
          const px = pickValidPrice(j?.rates?.USD, 0.5, 2.5);
          if (px) {
            markQuote('EURUSD','OpenER (referensi)',0,'REFERENCE'); result.EURUSD = Number(px.toFixed(5)); emitProgress('EURUSD','OpenER (referensi)');
            eurUpdated = true;
            anyFreshSuccess = true;
            if (!detectedSource) detectedSource = 'OpenER';
            activeSources.push('OpenER');
          }
        }
      } catch (_) {}
    }
      })(),
      (async () => {
    // 5. US100 (Yahoo NQ=F -> ^NDX -> Stooq)
    const ndxSources = [
      {
        label: 'Yahoo NQ=F',
        fn: async () => {
          const u = encodeURIComponent('https://query1.finance.yahoo.com/v8/finance/chart/NQ=F?interval=1m&range=1d');
          const r = await fetchWithTimeout(`https://api.allorigins.win/raw?url=${u}`, 4500);
          if (!r.ok) return null;
          const meta = (await r.json())?.chart?.result?.[0]?.meta;
          const px = pickValidPrice(meta?.regularMarketPrice, 5000, 100000);
          return px ? { px, quoteTsMs: Number(meta?.regularMarketTime || 0) * 1000 } : null;
        }
      },
      {
        label: 'Yahoo ^NDX',
        fn: async () => {
          const u = encodeURIComponent('https://query1.finance.yahoo.com/v8/finance/chart/%5ENDX?interval=1m&range=1d');
          const r = await fetchWithTimeout(`https://api.allorigins.win/raw?url=${u}`, 4500);
          if (!r.ok) return null;
          const meta = (await r.json())?.chart?.result?.[0]?.meta;
          const px = pickValidPrice(meta?.regularMarketPrice, 5000, 100000);
          return px ? { px, quoteTsMs: Number(meta?.regularMarketTime || 0) * 1000 } : null;
        }
      },
      {
        label: 'Stooq NQ.F',
        fn: async () => {
          const u = encodeURIComponent('https://stooq.com/q/l/?s=nq.f&f=sd2t2ohlcv&h&e=csv');
          const r = await fetchWithTimeout(`https://api.allorigins.win/raw?url=${u}`, 4500);
          if (!r.ok) return null;
          const lines = (await r.text()).trim().split('\n');
          if (lines.length <= 1) return null;
          const cols = lines[1].split(',');
          const px = pickValidPrice(cols[6], 5000, 100000);
          const qts = Date.parse((cols[1] || '') + 'T' + (cols[2] || '') + 'Z');
          return px ? { px, quoteTsMs: Number.isFinite(qts) ? qts : 0 } : null;
        }
      }
    ];
    const ndxHit = await raceFirst(ndxSources.map((item) => async () => {
      const hit = await item.fn();
      return hit && hit.px ? { px: hit.px, quoteTsMs: hit.quoteTsMs || 0, label: item.label } : null;
    }));
    if (ndxHit) {
      markQuote('US100', ndxHit.label, ndxHit.quoteTsMs, ndxHit.quoteTsMs ? '' : 'DELAYED'); result.US100 = Number(ndxHit.px.toFixed(2));
      emitProgress('US100', ndxHit.label);
      anyFreshSuccess = true;
      if (!detectedSource) detectedSource = ndxHit.label;
      activeSources.push(ndxHit.label);
    }
      })(),
    ]);

    const anyQuoteSuccess = Object.values(result.pairQuoteKind).some((k) => k && k !== 'NONE');
    if (anyQuoteSuccess) {
      result.fetchedAtMs = Date.now();
      result.liveUpdated = anyFreshSuccess;
      // Segar menyeluruh hanya bila SEMUA pair baru terupdate; status per
      // pair ada di pairFresh/pairUpdatedAtMs.
      result.isFresh = Object.values(result.pairFresh).every(Boolean);
      const uniqueSources = Array.from(new Set(activeSources));
      result.source = uniqueSources.length > 0
        ? uniqueSources.slice(0, 2).join(' + ')
        : (detectedSource || 'Sumber harga');
      saveCache(result);
    } else {
      result.liveUpdated = false;
      result.isFresh = result.fetchedAtMs > 0 && (nowMs - result.fetchedAtMs) <= MAX_REAL_AGE_MS;
      if (cached && cached.fetchedAtMs > 0) {
        result.source = `${cached.source || 'Cache'} (Offline Fallback)`;
      } else {
        result.fetchedAtMs = 0;
        result.source = 'Baseline (Offline)';
      }
    }

    return result;
  }

  global.LiamPriceFeed = {
    BASELINE_PRICES,
    fetchAccuratePrices,
    loadCache,
    incrementTdQuota,
    getPairDecimals,
    formatPairPrice
  };
})(window);
