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

  function incrementTdQuota(amount = 4) {
    try {
      const bridge = global.__LIAM_TERMINAL_BRIDGE__;
      if (bridge && typeof bridge.getState === 'function') {
        const st = bridge.getState();
        // Kuota TwelveData reset harian (UTC) — penghitung lokal ikut reset.
        const todayUtc = new Date().toISOString().slice(0, 10);
        if (st.tdQuotaDate !== todayUtc) {
          st.tdQuotaDate = todayUtc;
          st.tdQuotaUsed = 0;
        }
        st.tdQuotaUsed = Math.min(800, (Number(st.tdQuotaUsed) || 0) + amount);
      }
    } catch (_) {}
  }

  // Throttle TwelveData: paket gratis 8 kredit/menit. Harga 4 simbol =
  // 4 kredit, jadi maks 1x per 55 detik; di antaranya pakai hasil terakhir
  // + sumber fallback lain yang gratis.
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

  async function fetchAccuratePrices(tdApiKey) {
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
      }
    };
    const markFresh = (pair) => {
      result.pairUpdatedAtMs[pair] = Date.now();
      result.pairFresh[pair] = true;
    };

    // P1: semua sumber diambil PARALEL (dulu berurutan, bisa >30 dtk).
    await Promise.all([
      (async () => {
    // 1. TwelveData (dithrottle 55 dtk)
    if (tdApiKey && String(tdApiKey).trim().length > 8 && Date.now() - lastTdFetchMs < 55000 && lastTdPrices) {
      for (const pair of Object.keys(lastTdPrices)) {
        result[pair] = lastTdPrices[pair];
        result.pairUpdatedAtMs[pair] = lastTdFetchMs;
        result.pairFresh[pair] = Date.now() - lastTdFetchMs < 75000;
        if (result.pairFresh[pair]) anyFreshSuccess = true;
      }
      if (anyFreshSuccess) { detectedSource = 'TwelveData'; activeSources.push('TwelveData'); }
    } else if (tdApiKey && String(tdApiKey).trim().length > 8) {
      lastTdFetchMs = Date.now();
      try {
        const key = encodeURIComponent(String(tdApiKey).trim());
        const res = await fetchWithTimeout(
          `https://api.twelvedata.com/price?symbol=XAU/USD,NDX,BTC/USD,EUR/USD&apikey=${key}`,
          4500
        );
        if (res.ok) {
          const d = await res.json();
          if (d && !d.code && d.status !== 'error') {
            incrementTdQuota(4);
            const pxXau = pickValidPrice(d['XAU/USD']?.price, 500, 20000);
            const pxUs = pickValidPrice(d['NDX']?.price, 5000, 100000);
            const pxBtc = pickValidPrice(d['BTC/USD']?.price, 1000, 1000000);
            const pxEur = pickValidPrice(d['EUR/USD']?.price, 0.5, 2.5);

            if (pxXau) { markFresh('XAUUSD'); result.XAUUSD = Number(pxXau.toFixed(2)); anyFreshSuccess = true; }
            if (pxUs)  { markFresh('US100'); result.US100 = Number(pxUs.toFixed(2));   anyFreshSuccess = true; }
            if (pxBtc) { markFresh('BTCUSDT'); result.BTCUSDT = Number(pxBtc.toFixed(2)); anyFreshSuccess = true; }
            if (pxEur) { markFresh('EURUSD'); result.EURUSD = Number(pxEur.toFixed(5));  anyFreshSuccess = true; }
            if (anyFreshSuccess) {
              detectedSource = 'TwelveData';
              activeSources.push('TwelveData');
              lastTdPrices = {
                XAUUSD: result.XAUUSD, US100: result.US100,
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
    try {
      const r = await fetchWithTimeout('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT', 3500);
      if (r.ok) {
        const j = await r.json();
        const px = pickValidPrice(j?.price, 1000, 1000000);
        if (px) {
          markFresh('BTCUSDT'); result.BTCUSDT = Number(px.toFixed(2));
          btcUpdated = true;
          anyFreshSuccess = true;
          if (!detectedSource) detectedSource = 'Binance';
          activeSources.push('Binance');
        }
      }
    } catch (_) {}

    if (!btcUpdated) {
      try {
        const r = await fetchWithTimeout('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd', 4000);
        if (r.ok) {
          const j = await r.json();
          const px = pickValidPrice(j?.bitcoin?.usd, 1000, 1000000);
          if (px) {
            markFresh('BTCUSDT'); result.BTCUSDT = Number(px.toFixed(2));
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
          return pickValidPrice((await r.json())?.items?.[0]?.xauPrice, 500, 20000);
        }
      },
      {
        label: 'Gold-API',
        fn: async () => {
          const r = await fetchWithTimeout('https://api.gold-api.com/price/XAU', 3500);
          if (!r.ok) return null;
          return pickValidPrice((await r.json())?.price, 500, 20000);
        }
      },
      {
        label: 'Yahoo GC=F',
        fn: async () => {
          const u = encodeURIComponent('https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=1m&range=1d');
          const r = await fetchWithTimeout(`https://api.allorigins.win/raw?url=${u}`, 4500);
          if (!r.ok) return null;
          return pickValidPrice((await r.json())?.chart?.result?.[0]?.meta?.regularMarketPrice, 500, 20000);
        }
      }
    ];
    for (const item of goldSources) {
      try {
        const px = await item.fn();
        if (px) {
          markFresh('XAUUSD'); result.XAUUSD = Number(px.toFixed(2));
          anyFreshSuccess = true;
          if (!detectedSource) detectedSource = item.label;
          activeSources.push(item.label);
          break;
        }
      } catch (_) {}
    }
      })(),
      (async () => {
    // 4. EURUSD (Frankfurter -> Open ER-API)
    let eurUpdated = false;
    try {
      const r = await fetchWithTimeout('https://api.frankfurter.app/latest?from=EUR&to=USD', 3500);
      if (r.ok) {
        const j = await r.json();
        const px = pickValidPrice(j?.rates?.USD, 0.5, 2.5);
        if (px) {
          markFresh('EURUSD'); result.EURUSD = Number(px.toFixed(5));
          eurUpdated = true;
          anyFreshSuccess = true;
          if (!detectedSource) detectedSource = 'Frankfurter';
          activeSources.push('Frankfurter');
        }
      }
    } catch (_) {}

    if (!eurUpdated) {
      try {
        const r = await fetchWithTimeout('https://open.er-api.com/v6/latest/EUR', 3500);
        if (r.ok) {
          const j = await r.json();
          const px = pickValidPrice(j?.rates?.USD, 0.5, 2.5);
          if (px) {
            markFresh('EURUSD'); result.EURUSD = Number(px.toFixed(5));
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
          return pickValidPrice((await r.json())?.chart?.result?.[0]?.meta?.regularMarketPrice, 5000, 100000);
        }
      },
      {
        label: 'Yahoo ^NDX',
        fn: async () => {
          const u = encodeURIComponent('https://query1.finance.yahoo.com/v8/finance/chart/%5ENDX?interval=1m&range=1d');
          const r = await fetchWithTimeout(`https://api.allorigins.win/raw?url=${u}`, 4500);
          if (!r.ok) return null;
          return pickValidPrice((await r.json())?.chart?.result?.[0]?.meta?.regularMarketPrice, 5000, 100000);
        }
      },
      {
        label: 'Stooq NQ.F',
        fn: async () => {
          const u = encodeURIComponent('https://stooq.com/q/l/?s=nq.f&f=sd2t2ohlcv&h&e=csv');
          const r = await fetchWithTimeout(`https://api.allorigins.win/raw?url=${u}`, 4500);
          if (!r.ok) return null;
          const lines = (await r.text()).trim().split('\n');
          return lines.length > 1 ? pickValidPrice(lines[1].split(',')[6], 5000, 100000) : null;
        }
      }
    ];
    for (const item of ndxSources) {
      try {
        const px = await item.fn();
        if (px) {
          markFresh('US100'); result.US100 = Number(px.toFixed(2));
          anyFreshSuccess = true;
          if (!detectedSource) detectedSource = item.label;
          activeSources.push(item.label);
          break;
        }
      } catch (_) {}
    }
      })(),
    ]);

    if (anyFreshSuccess) {
      result.fetchedAtMs = Date.now();
      result.liveUpdated = true;
      // Segar menyeluruh hanya bila SEMUA pair baru terupdate; status per
      // pair ada di pairFresh/pairUpdatedAtMs.
      result.isFresh = Object.values(result.pairFresh).every(Boolean);
      const uniqueSources = Array.from(new Set(activeSources));
      result.source = uniqueSources.length > 0
        ? `${uniqueSources.slice(0, 2).join(' + ')} Live`
        : `${detectedSource || 'Live'} Live`;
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
    getPairDecimals,
    formatPairPrice
  };
})(window);
