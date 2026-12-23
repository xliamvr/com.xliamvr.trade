/**
 * Liamvtrade Quant Terminal — candles.js (v3.2.0)
 * Fetcher OHLC Candle Nyata (Binance Klines & TwelveData Time Series)
 * dengan Cache per Pair/Timeframe, Deduplikasi Request, dan Fallback Cache Lokal.
 */
(function (global) {
  'use strict';

  // v2: cache v1 tercemar timestamp karangan (bug parsing datetime) -> abaikan.
  // v3: kunci cache dipisah per instrumen. Cache v2 lama bisa berisi
  // futures GC=F / indeks ^NDX di bawah nama pair spot, jadi diabaikan.
  const CACHE_PREFIX = 'liamvtrade_ohlc_v3_';
  const LEGACY_CACHE_PREFIX = 'liamvtrade_ohlc_v2_';
  // TTL hemat kuota TwelveData: candle baru hanya terbentuk tiap batas TF,
  // jadi cache lebih lama tidak mengurangi kejujuran data.
  const ALL_TIMEFRAMES = ['M1', 'M3', 'M5', 'M10', 'M15', 'M30', 'H1', 'H2',
    'H4', 'H12', 'D1', 'W1', 'MN1', '1Y'];
  // TTL hemat kuota: hanya TF yang dipilih yang diambil; TF besar cache lama.
  const DEFAULT_TTL_MS = {
    M1: 60 * 1000, M3: 90 * 1000, M5: 2 * 60 * 1000, M10: 3 * 60 * 1000,
    M15: 5 * 60 * 1000, M30: 10 * 60 * 1000, H1: 15 * 60 * 1000,
    H2: 30 * 60 * 1000, H4: 60 * 60 * 1000, H12: 2 * 60 * 60 * 1000,
    D1: 2 * 3600 * 1000, W1: 6 * 3600 * 1000,
    MN1: 12 * 3600 * 1000, '1Y': 24 * 3600 * 1000
  };
  const TF_MS = {
    M1: 60000, M3: 180000, M5: 300000, M10: 600000, M15: 900000,
    M30: 1800000, H1: 3600000, H2: 7200000, H4: 14400000,
    H12: 43200000, D1: 86400000, W1: 604800000, MN1: 2592000000,
    '1Y': 31536000000
  };
  // Binance mendukung hampir semua; M10 & 1Y diagregasi jujur dari TF kecil.
  const TF_TO_BINANCE = {
    M1: '1m', M3: '3m', M5: '5m', M15: '15m', M30: '30m',
    H1: '1h', H2: '2h', H4: '4h', H12: '12h', D1: '1d', W1: '1w',
    MN1: '1M'
  };
  // TwelveData: 1/5/15/30min, 1h/2h/4h, 1day/1week/1month.
  // M3/M10/H12/1Y tidak ada langsung -> agregasi dari candle lebih kecil.
  const TF_TO_TWELVEDATA = {
    M1: '1min', M5: '5min', M15: '15min', M30: '30min',
    H1: '1h', H2: '2h', H4: '4h', D1: '1day', W1: '1week',
    MN1: '1month'
  };
  const TF_AGGREGATE = {
    binance: { M10: { base: 'M5', factor: 2 }, '1Y': { base: 'MN1', factor: 12 } },
    twelvedata: {
      M3: { base: 'M1', factor: 3 }, M10: { base: 'M5', factor: 2 },
      H12: { base: 'H4', factor: 3 }, '1Y': { base: 'MN1', factor: 12 }
    }
  };
  function timeframeSupport(pair, tf) {
    const p = normalizePair(pair);
    const t = normalizeTimeframe(tf);
    const src = p === 'BTCUSDT' ? 'binance' : (p === 'US100' ? 'yahoo' : 'twelvedata');
    const direct = src === 'binance' ? TF_TO_BINANCE[t] : TF_TO_TWELVEDATA[t];
    if (direct) return { mode: 'direct', source: src, interval: direct };
    const agg = TF_AGGREGATE[src][t];
    if (agg) return { mode: 'aggregate', source: src, base: agg.base, factor: agg.factor };
    return { mode: 'unavailable', source: src };
  }
  // Agregasi OHLCV ke bucket sejajar epoch UTC (1Y per tahun kalender UTC).
  function aggregateCandles(candles, targetTf) {
    const tf = normalizeTimeframe(targetTf);
    const bucketMs = TF_MS[tf];
    const buckets = new Map();
    normalizeCandles(candles).forEach((c) => {
      let key;
      if (tf === '1Y') {
        key = Date.UTC(new Date(c.ts).getUTCFullYear(), 0, 1);
      } else if (tf === 'MN1') {
        const d = new Date(c.ts);
        key = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
      } else {
        key = Math.floor(c.ts / bucketMs) * bucketMs;
      }
      const cur = buckets.get(key);
      if (!cur) {
        buckets.set(key, {
          ts: key, timestampMs: key, open: c.open, high: c.high,
          low: c.low, close: c.close, volume: c.volume || 0
        });
      } else {
        cur.high = Math.max(cur.high, c.high);
        cur.low = Math.min(cur.low, c.low);
        cur.close = c.close;
        cur.volume += c.volume || 0;
      }
    });
    return [...buckets.values()].sort((a, b) => a.ts - b.ts);
  }

  const memoryCache = new Map();
  const inFlightRequests = new Map();

  function normalizePair(pair) {
    const clean = String(pair || 'XAUUSD').trim().toUpperCase();
    if (clean === 'BTC' || clean === 'BTCUSD' || clean === 'BTCUSDT') return 'BTCUSDT';
    if (clean === 'NDX' || clean === 'NASDAQ' || clean === 'NAS100' || clean === 'US100') return 'US100';
    if (clean === 'GOLD' || clean === 'XAU' || clean === 'XAUUSD') return 'XAUUSD';
    if (clean === 'EUR' || clean === 'EURUSD') return 'EURUSD';
    return clean;
  }

  // Identitas instrumen per sumber: nama pair saja tidak cukup, karena
  // GC=F (futures) dan ^NDX (indeks) bukan spot/CFD dengan nama sama.
  function instrumentForSource(pair, source) {
    const p = normalizePair(pair);
    const src = String(source || '').replace(/-agg-.*$/, '');
    if (src === 'yahoo-gcf-futures') return { instrumentId: 'GC=F', instrumentLabel: 'GC=F · futures emas (bukan spot XAUUSD)', instrumentKind: 'futures', isSpot: false };
    if (src === 'yahoo-ndx-index') return { instrumentId: '^NDX', instrumentLabel: '^NDX · indeks Nasdaq (bukan CFD US100)', instrumentKind: 'index', isSpot: false };
    if (src === 'yahoo-eurusd-spot') return { instrumentId: 'EURUSD=X', instrumentLabel: 'EURUSD spot (Yahoo)', instrumentKind: 'spot', isSpot: true };
    if (src === 'coinbase-btcusd-spot') return { instrumentId: 'BTC-USD', instrumentLabel: 'BTC-USD spot (Coinbase)', instrumentKind: 'spot', isSpot: true };
    if (src === 'binance') return { instrumentId: 'BTCUSDT', instrumentLabel: 'BTCUSDT spot (Binance)', instrumentKind: 'spot', isSpot: true };
    if (src === 'twelvedata') {
      if (p === 'US100') return { instrumentId: 'NDX', instrumentLabel: 'NDX · indeks Nasdaq (TwelveData, bukan CFD US100)', instrumentKind: 'index', isSpot: false };
      return { instrumentId: p, instrumentLabel: p + ' spot (TwelveData)', instrumentKind: 'spot', isSpot: true };
    }
    if (p === 'US100') return { instrumentId: '^NDX', instrumentLabel: '^NDX · indeks Nasdaq (bukan CFD US100)', instrumentKind: 'index', isSpot: false };
    return { instrumentId: p, instrumentLabel: p + ' spot', instrumentKind: 'spot', isSpot: true };
  }
  function instrumentScopeOf(options) {
    const o = options || {};
    if (o.instrumentScope === 'chart' || o.allowNonSpot) return 'chart';
    return 'spot';
  }
  function cacheScopeForPair(pair, options) {
    const p = normalizePair(pair);
    // US100 kanonisnya indeks ^NDX dan BTC spot: satu ruang cache.
    if (p === 'US100') return 'index-ndx';
    if (p === 'BTCUSDT') return 'spot';
    return instrumentScopeOf(options);
  }
  // Penghitung kuota TwelveData menyeluruh sisi aplikasi (harga + candle).
  // Worker memakai key yang sama tetapi tidak terlihat dari sini, jadi
  // angka ini dilabeli "tercatat lokal", bukan total pasti.
  function incrementTdQuota(amount, kind) {
    try {
      const bridge = global.__LIAM_TERMINAL_BRIDGE__;
      if (!bridge || typeof bridge.getState !== 'function') return;
      const st = bridge.getState();
      const todayUtc = new Date().toISOString().slice(0, 10);
      if (st.tdQuotaDate !== todayUtc) {
        st.tdQuotaDate = todayUtc; st.tdQuotaUsed = 0; st.tdQuotaByKind = {};
      }
      st.tdQuotaByKind = st.tdQuotaByKind || {};
      const k = kind || 'candle';
      st.tdQuotaByKind[k] = (Number(st.tdQuotaByKind[k]) || 0) + amount;
      st.tdQuotaUsed = Math.min(800, (Number(st.tdQuotaUsed) || 0) + amount);
    } catch (_) {}
  }
  // Estimasi kredit/jam bila aplikasi terbuka terus: konfirmasi harga
  // 3 simbol/10 mnt = 18; engine spot XAUUSD+EURUSD M15/H1/H4 dengan TTL
  // 5/15/60 mnt = 2*(12+4+1)=34; chart gratis normal 0. Worker terpisah
  // ±10,5/jam. Total gabungan ±62,5/jam (800 kredit ±12,8 jam pasar).
  const TD_QUOTA_ESTIMATE = Object.freeze({
    pricePerHour: 18, engineCandlePerHour: 34, chartPerHour: 0,
    appPerHour: 52, workerPerHour: 10.5, combinedPerHour: 62.5
  });

  function normalizeTimeframe(tf) {
    let clean = String(tf || 'M15').trim().toUpperCase();
    if (clean === 'MN' || clean === 'M' || clean === '1M') clean = 'MN1';
    if (clean === 'Y1' || clean === '1Y' || clean === 'Y') clean = '1Y';
    if (clean === 'D' || clean === '1D') clean = 'D1';
    if (clean === 'W' || clean === '1W') clean = 'W1';
    return ALL_TIMEFRAMES.includes(clean) ? clean : 'M15';
  }

  function toTwelveDataSymbol(pair) {
    const p = normalizePair(pair);
    if (p === 'XAUUSD') return 'XAU/USD';
    if (p === 'EURUSD') return 'EUR/USD';
    if (p === 'US100') return 'NDX';
    return p;
  }

  function getTwelveDataApiKey(overrideKey) {
    if (typeof overrideKey === 'string' && overrideKey.trim()) {
      return overrideKey.trim();
    }
    if (typeof global.LIAM_TWELVEDATA_KEY === 'string' && global.LIAM_TWELVEDATA_KEY.trim()) {
      return global.LIAM_TWELVEDATA_KEY.trim();
    }
    if (typeof global.TWELVEDATA_API_KEY === 'string' && global.TWELVEDATA_API_KEY.trim()) {
      return global.TWELVEDATA_API_KEY.trim();
    }
    try {
      const storage = global.localStorage;
      if (storage) {
        const direct = storage.getItem('liamvtrade_twelvedata_key') || storage.getItem('liamvtrade_td_apikey') || '';
        if (direct && direct.trim()) return direct.trim();
        const cfgRaw = storage.getItem('liamvtrade_api_config_v1') || storage.getItem('liamvtrade_cfg_v1');
        if (cfgRaw) {
          const parsed = JSON.parse(cfgRaw);
          const fromCfg = parsed && (parsed.tdApiKey || parsed.twelvedataApiKey || parsed.twelveDataKey);
          if (typeof fromCfg === 'string' && fromCfg.trim()) return fromCfg.trim();
        }
      }
    } catch (_) {}
    return '';
  }

  function setTwelveDataApiKey(key) {
    const clean = String(key || '').trim();
    global.LIAM_TWELVEDATA_KEY = clean;
    try {
      if (global.localStorage) {
        if (clean) {
          global.localStorage.setItem('liamvtrade_twelvedata_key', clean);
        } else {
          global.localStorage.removeItem('liamvtrade_twelvedata_key');
        }
      }
    } catch (_) {}
  }

  function normalizeCandles(rawList) {
    // Parse sendiri di sini (termasuk datetime TwelveData sebagai UTC).
    // JANGAN delegasikan item mentah ke LiamMethods.normalizeCandleArray:
    // versi lama mengabaikan 'datetime' dan mengarang ts=(i+1)*60000,
    // lalu ts kecil itu dikali 1000 berulang tiap cache dibaca.
    if (!Array.isArray(rawList)) return [];
    const normalized = [];

    for (let i = 0; i < rawList.length; i += 1) {
      const item = rawList[i];
      if (!item) continue;

      let ts, open, high, low, close, volume;
      if (Array.isArray(item)) {
        ts = Number(item[0]);
        if (ts >= 1e9 && ts < 1e11) ts = ts * 1000;
        open = Number(item[1]);
        high = Number(item[2]);
        low = Number(item[3]);
        close = Number(item[4]);
        volume = Number(item[5] || 0);
      } else {
        ts = Number(item.timestampMs || item.timeMs || item.ts || item.time || item.openTime || 0);
        if (!Number.isFinite(ts) || ts === 0) {
          // P1: datetime TwelveData diminta timezone=UTC dan datang tanpa
          // penanda zona -> parse sebagai UTC, bukan waktu lokal HP.
          const rawDt = String(item.datetime || item.time || '').trim();
          const isoUtc = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(rawDt) && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(rawDt)
            ? rawDt.replace(' ', 'T') + 'Z'
            : rawDt;
          const parsedDate = Date.parse(isoUtc);
          ts = Number.isFinite(parsedDate) ? parsedDate : 0;
        }
        if (ts >= 1e9 && ts < 1e11) ts = ts * 1000; // epoch detik -> ms
        open = Number(item.open !== undefined ? item.open : item.o);
        high = Number(item.high !== undefined ? item.high : item.h);
        low = Number(item.low !== undefined ? item.low : item.l);
        close = Number(item.close !== undefined ? item.close : item.c);
        volume = Number(item.volume !== undefined ? item.volume : (item.v || 0));
      }

      // Tolak timestamp tidak masuk akal (karangan/tercemar cache lama).
      if (!Number.isFinite(ts) || ts < 946684800000 || ts > Date.now() + 86400000) continue;
      if (!Number.isFinite(open) || !Number.isFinite(high) || !Number.isFinite(low) || !Number.isFinite(close)) {
        continue;
      }
      if (open <= 0 || high <= 0 || low <= 0 || close <= 0) continue;

      const realHigh = Math.max(open, high, low, close);
      const realLow = Math.min(open, high, low, close);

      normalized.push({
        ts,
        timestampMs: ts,
        open,
        high: realHigh,
        low: realLow,
        close,
        volume: Number.isFinite(volume) ? volume : 0
      });
    }

    normalized.sort((a, b) => a.ts - b.ts);

    const deduped = [];
    for (let i = 0; i < normalized.length; i += 1) {
      const c = normalized[i];
      if (deduped.length > 0 && deduped[deduped.length - 1].ts === c.ts) {
        deduped[deduped.length - 1] = c;
      } else {
        deduped.push(c);
      }
    }
    return deduped;
  }

  function getCacheKey(pair, timeframe, options) {
    return `${CACHE_PREFIX}${cacheScopeForPair(pair, options)}_${normalizePair(pair)}_${normalizeTimeframe(timeframe)}`;
  }

  function readStorageCache(cacheKey) {
    try {
      if (!global.localStorage) return null;
      const raw = global.localStorage.getItem(cacheKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.candles)) return null;
      return {
        candles: normalizeCandles(parsed.candles),
        fetchedAt: Number(parsed.fetchedAt) || 0,
        source: parsed.source || 'cache',
        instrumentId: parsed.instrumentId || null,
        instrumentLabel: parsed.instrumentLabel || null,
        instrumentKind: parsed.instrumentKind || null,
        isSpot: parsed.isSpot
      };
    } catch (_) {
      return null;
    }
  }

  function writeStorageCache(cacheKey, payload) {
    try {
      if (!global.localStorage) return;
      global.localStorage.setItem(cacheKey, JSON.stringify(payload));
    } catch (_) {}
  }

  function getCachedCandles(pair, timeframe, options) {
    const opts = options || {};
    const p = normalizePair(pair);
    const tf = normalizeTimeframe(timeframe);
    const key = getCacheKey(p, tf, opts);
    const ttlMs = Number.isFinite(Number(opts.ttlMs))
      ? Number(opts.ttlMs)
      : (DEFAULT_TTL_MS[tf] || 45000);
    const now = Date.now();

    let entry = memoryCache.get(key);
    if (!entry) {
      entry = readStorageCache(key);
      if (entry) memoryCache.set(key, entry);
    }

    if (!entry || !Array.isArray(entry.candles) || entry.candles.length === 0) {
      return null;
    }

    // Penjaga terakhir: ruang spot tidak pernah menyajikan non-spot,
    // walau payload lama/asing somehow masuk ke kunci itu.
    const inst = instrumentForSource(p, entry.source);
    if (cacheScopeForPair(p, opts) === 'spot' && (p === 'XAUUSD' || p === 'EURUSD') && !inst.isSpot) return null;
    const ageMs = now - (entry.fetchedAt || 0);
    const isFresh = ageMs >= 0 && ageMs <= ttlMs;
    if (!isFresh && !opts.allowStale) {
      return null;
    }

    return {
      pair: p,
      timeframe: tf,
      candles: entry.candles,
      lastPrice: entry.candles[entry.candles.length - 1].close,
      lastCandleTs: entry.candles[entry.candles.length - 1].ts,
      fetchedAt: entry.fetchedAt,
      ageMs,
      isFresh,
      source: entry.source || 'cache',
      instrumentId: entry.instrumentId || inst.instrumentId,
      instrumentLabel: entry.instrumentLabel || inst.instrumentLabel,
      instrumentKind: entry.instrumentKind || inst.instrumentKind,
      isSpot: entry.isSpot !== undefined ? Boolean(entry.isSpot) : inst.isSpot,
      fromCache: true
    };
  }

  function saveCachedCandles(pair, timeframe, candles, source, options) {
    const p = normalizePair(pair);
    const tf = normalizeTimeframe(timeframe);
    const inst = instrumentForSource(p, source);
    // Non-spot selalu masuk ruang chart, spot masuk ruang spot: keduanya
    // tidak saling menimpa. US100 indeks masuk ruang index-ndx.
    const scopeOpts = (p === 'XAUUSD' || p === 'EURUSD')
      ? { instrumentScope: inst.isSpot ? 'spot' : 'chart' } : (options || {});
    const key = getCacheKey(p, tf, scopeOpts);
    const cleanCandles = normalizeCandles(candles);
    if (cleanCandles.length === 0) return null;

    const payload = {
      pair: p,
      timeframe: tf,
      candles: cleanCandles.slice(-300),
      fetchedAt: Date.now(),
      source: source || 'live',
      instrumentId: inst.instrumentId,
      instrumentLabel: inst.instrumentLabel,
      instrumentKind: inst.instrumentKind,
      isSpot: inst.isSpot
    };

    memoryCache.set(key, payload);
    writeStorageCache(key, payload);

    return {
      pair: p,
      timeframe: tf,
      candles: payload.candles,
      lastPrice: payload.candles[payload.candles.length - 1].close,
      lastCandleTs: payload.candles[payload.candles.length - 1].ts,
      fetchedAt: payload.fetchedAt,
      ageMs: 0,
      isFresh: true,
      source: payload.source,
      instrumentId: inst.instrumentId,
      instrumentLabel: inst.instrumentLabel,
      instrumentKind: inst.instrumentKind,
      isSpot: inst.isSpot,
      fromCache: false
    };
  }


  var FETCH_TIMEOUT_MS = 8000;
  function fetchWithTimeout(url, options, timeoutMs) {
    var ms = Number(timeoutMs) > 0 ? Number(timeoutMs) : FETCH_TIMEOUT_MS;
    if (typeof AbortController === 'undefined') return fetch(url, options || {});
    var ctrl = new AbortController();
    var timer = setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, ms);
    var opts = Object.assign({}, options || {}, { signal: ctrl.signal });
    return fetch(url, opts).then(function (resp) {
      clearTimeout(timer);
      return resp;
    }, function (err) {
      clearTimeout(timer);
      if (err && (err.name === 'AbortError' || ctrl.signal.aborted)) {
        throw new Error('Timeout ' + Math.round(ms / 1000) + ' detik mengambil candle (jaringan lambat/tergantung)');
      }
      throw err;
    });
  }

  async function fetchBinanceKlines(pair, timeframe, limit, timeoutMs) {
    const p = normalizePair(pair);
    const tf = normalizeTimeframe(timeframe);
    const interval = TF_TO_BINANCE[tf];
    const safeLimit = Math.min(500, Math.max(20, Number(limit) || 150));
    const endpoints = [
      `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(p)}&interval=${encodeURIComponent(interval)}&limit=${safeLimit}`,
      `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(p)}&interval=${encodeURIComponent(interval)}&limit=${safeLimit}`
    ];

    let lastErr = null;
    for (let i = 0; i < endpoints.length; i += 1) {
      try {
        const resp = await fetchWithTimeout(endpoints[i], { cache: 'no-store' }, timeoutMs);
        if (!resp.ok) {
          throw new Error(`Binance klines HTTP ${resp.status}`);
        }
        const json = await resp.json();
        if (!Array.isArray(json)) {
          throw new Error('Format respons Binance klines tidak valid');
        }
        const candles = normalizeCandles(json);
        if (candles.length === 0) {
          throw new Error('Candle Binance kosong');
        }
        return candles;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Gagal mengambil candle Binance');
  }

  async function fetchTwelveDataSeries(pair, timeframe, limit, apiKeyOverride, timeoutMs) {
    const p = normalizePair(pair);
    const tf = normalizeTimeframe(timeframe);
    const interval = TF_TO_TWELVEDATA[tf];
    const symbol = toTwelveDataSymbol(p);
    const outputsize = Math.min(300, Math.max(20, Number(limit) || 120));
    const apiKey = getTwelveDataApiKey(apiKeyOverride);

    if (!apiKey) {
      throw new Error('TwelveData API key belum diatur');
    }

    incrementTdQuota(1, 'candle');
    const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&outputsize=${outputsize}&timezone=UTC&apikey=${encodeURIComponent(apiKey)}`;
    const resp = await fetchWithTimeout(url, { cache: 'no-store' }, timeoutMs);
    if (!resp.ok) {
      throw new Error(`TwelveData HTTP ${resp.status}`);
    }
    const json = await resp.json();
    if (!json || json.status === 'error' || !Array.isArray(json.values)) {
      throw new Error(json && json.message ? `TwelveData: ${json.message}` : 'Respons TwelveData tidak valid');
    }

    const candles = normalizeCandles(json.values);
    if (candles.length === 0) {
      throw new Error('Candle TwelveData kosong');
    }
    return candles;
  }


  // ===== Kolaborasi multi-sumber gratis (tanpa key) =====
  // Chart memakai sumber gratis dulu; TwelveData (kuota 800/hari, 8/menit,
  // berbagi worker) hanya cadangan bila sumber gratis gagal/basi.
  // Instrumen beda TIDAK dicampur diam-diam: label sumber menyebutnya
  // (GC=F = futures emas, bukan spot XAUUSD; ^NDX = indeks, bukan CFD).
  const YAHOO_SYMBOL = { XAUUSD: 'GC=F', EURUSD: 'EURUSD=X', US100: '^NDX' };
  const YAHOO_LABEL = {
    XAUUSD: 'yahoo-gcf-futures', EURUSD: 'yahoo-eurusd-spot', US100: 'yahoo-ndx-index'
  };
  const TF_TO_YAHOO = {
    M1: ['1m', '1d'], M5: ['5m', '5d'], M15: ['15m', '5d'], M30: ['30m', '1mo'],
    H1: ['60m', '1mo'], H2: ['60m', '3mo'], H4: ['60m', '6mo'],
    D1: ['1d', '1y'], W1: ['1wk', '5y'], MN1: ['1mo', 'max']
  };
  async function fetchYahooCandles(pair, timeframe, limit, timeoutMs) {
    const p = normalizePair(pair);
    const tf = normalizeTimeframe(timeframe);
    const symbol = YAHOO_SYMBOL[p];
    const spec = TF_TO_YAHOO[tf];
    if (!symbol || !spec) throw new Error('Yahoo tidak mendukung ' + p + ' ' + tf);
    const yUrl = 'https://query1.finance.yahoo.com/v8/finance/chart/' +
      encodeURIComponent(symbol) + '?interval=' + spec[0] + '&range=' + spec[1];
    const urls = [
      'https://api.allorigins.win/raw?url=' + encodeURIComponent(yUrl),
      yUrl
    ];
    let lastErr = null;
    for (const url of urls) {
      try {
        const resp = await fetchWithTimeout(url, { cache: 'no-store' }, timeoutMs);
        if (!resp.ok) throw new Error('Yahoo HTTP ' + resp.status);
        const json = await resp.json();
        const result = json && json.chart && json.chart.result && json.chart.result[0];
        const quote = result && result.indicators && result.indicators.quote &&
          result.indicators.quote[0];
        if (!result || !Array.isArray(result.timestamp) || !quote) {
          throw new Error('Format Yahoo tidak valid');
        }
        const rows = result.timestamp.map((t, i) => ({
          ts: Number(t) * 1000,
          open: quote.open && quote.open[i], high: quote.high && quote.high[i],
          low: quote.low && quote.low[i], close: quote.close && quote.close[i],
          volume: (quote.volume && quote.volume[i]) || 0
        }));
        let candles = normalizeCandles(rows);
        if (tf === 'H2' || tf === 'H4') candles = aggregateCandles(candles, tf);
        candles = candles.slice(-Math.max(20, Number(limit) || 150));
        if (candles.length < 20) throw new Error('Candle Yahoo kurang dari 20');
        return candles;
      } catch (err) { lastErr = err; }
    }
    throw lastErr || new Error('Gagal mengambil candle Yahoo');
  }

  const TF_TO_COINBASE = { M1: 60, M5: 300, M15: 900, H1: 3600, H4: 21600, D1: 86400 };
  async function fetchCoinbaseCandles(timeframe, limit, timeoutMs) {
    const tf = normalizeTimeframe(timeframe);
    const gran = TF_TO_COINBASE[tf];
    if (!gran) throw new Error('Coinbase tidak mendukung ' + tf);
    const resp = await fetchWithTimeout(
      'https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=' + gran,
      { cache: 'no-store' }, timeoutMs);
    if (!resp.ok) throw new Error('Coinbase HTTP ' + resp.status);
    const json = await resp.json();
    if (!Array.isArray(json)) throw new Error('Format Coinbase tidak valid');
    // Coinbase: [time, low, high, open, close, volume]
    const rows = json.map((r) => ({ ts: Number(r[0]) * 1000, low: r[1], high: r[2],
      open: r[3], close: r[4], volume: r[5] || 0 }));
    const candles = normalizeCandles(rows).slice(-Math.max(20, Number(limit) || 150));
    if (candles.length < 20) throw new Error('Candle Coinbase kurang dari 20');
    return candles;
  }

  // Daftar percobaan sumber. preferFree: gratis dulu, TwelveData cadangan.
  // Engine XAUUSD/EURUSD hanya spot: GC=F futures tidak pernah jadi
  // fallback engine. US100 selalu Yahoo ^NDX dulu (gratis), TD cadangan.
  function candleSourceAttempts(p, tf, opts) {
    const free = [];
    if (p === 'BTCUSDT') {
      free.push({ source: 'binance', run: () => fetchBinanceKlines(p, tf, opts.limit, opts.timeoutMs) });
      free.push({ source: 'coinbase-btcusd-spot', run: () => fetchCoinbaseCandles(tf, opts.limit, opts.timeoutMs) });
    } else if (YAHOO_SYMBOL[p] && TF_TO_YAHOO[tf]) {
      free.push({ source: YAHOO_LABEL[p], run: () => fetchYahooCandles(p, tf, opts.limit, opts.timeoutMs) });
    }
    const td = TF_TO_TWELVEDATA[tf]
      ? [{ source: 'twelvedata', run: () => fetchTwelveDataSeries(p, tf, opts.limit, opts.apiKey, opts.timeoutMs) }]
      : [];
    const scope = instrumentScopeOf(opts);
    if (p === 'US100' || p === 'BTCUSDT') return free.concat(td);
    if (scope === 'spot') {
      // EURUSD punya fallback spot Yahoo; XAUUSD tidak punya candle spot
      // gratis yang setara, jadi hanya TwelveData spot.
      const spotFree = free.filter((a) => instrumentForSource(p, a.source).isSpot);
      return td.concat(spotFree);
    }
    return opts.preferFree ? free.concat(td) : td.concat(free);
  }

  async function fetchCandles(pair, timeframe, options) {
    const opts = options || {};
    const p = normalizePair(pair);
    const tf = normalizeTimeframe(timeframe);
    const force = Boolean(opts.force);
    // XLIAMVR V6 (XAUUSD M5) butuh >= 211 candle tertutup untuk EMA200.
    const limit = p === 'XAUUSD' && tf === 'M5'
      ? Math.max(260, Number(opts.limit) || 150)
      : Number(opts.limit) || 150;

    if (!force) {
      const cached = getCachedCandles(p, tf, { ttlMs: opts.ttlMs, allowStale: false, instrumentScope: opts.instrumentScope, allowNonSpot: opts.allowNonSpot });
      if (cached) return cached;
    }

    const support = timeframeSupport(p, tf);
    if (support.mode === 'aggregate') {
      const baseLimit = Math.min(500, Math.max(60, limit * support.factor));
      const baseRes = await fetchCandles(p, support.base, {
        ...opts, limit: baseLimit
      });
      const aggregated = aggregateCandles(baseRes.candles || [], tf).slice(-limit);
      if (aggregated.length > 0) {
        const saved = saveCachedCandles(p, tf, aggregated,
          `${baseRes.source || support.source}-agg-${support.base}`, opts);
        if (saved) return { ...saved, aggregatedFrom: support.base };
      }
      const staleAgg = getCachedCandles(p, tf, { allowStale: true, instrumentScope: opts.instrumentScope, allowNonSpot: opts.allowNonSpot });
      if (staleAgg) return { ...staleAgg, staleFallback: true, aggregatedFrom: support.base };
      return {
        pair: p, timeframe: tf, candles: [], lastPrice: null,
        lastCandleTs: null, fetchedAt: null, isFresh: false, fromCache: false,
        source: support.source, aggregatedFrom: support.base,
        error: baseRes.error || `Candle ${tf} hasil agregasi ${support.base} kosong`
      };
    }
    if (support.mode === 'unavailable') {
      return {
        pair: p, timeframe: tf, candles: [], lastPrice: null,
        lastCandleTs: null, fetchedAt: null, isFresh: false, fromCache: false,
        source: support.source, error: `Timeframe ${tf} tidak tersedia dari sumber data`
      };
    }

    const reqKey = `${cacheScopeForPair(p, opts)}_${p}_${tf}_${limit}_${opts.preferFree ? 'free' : 'std'}`;
    if (inFlightRequests.has(reqKey)) {
      return inFlightRequests.get(reqKey);
    }

    const task = (async () => {
      try {
        // Rotasi/fallback otomatis: sumber berikutnya dicoba bila gagal,
        // kosong, atau candle terakhir terlalu basi (>2x TF).
        const attempts = candleSourceAttempts(p, tf,
          Object.assign({}, opts, { limit }));
        if (!attempts.length) throw new Error('Tidak ada sumber candle untuk ' + p + ' ' + tf);
        let lastErr = null;
        for (let i = 0; i < attempts.length; i += 1) {
          try {
            const candles = await attempts[i].run();
            const lastTs = candles.length ? candles[candles.length - 1].ts : 0;
            const staleLimit = Math.max(2 * (TF_MS[tf] || 900000), 30 * 60000);
            if (i < attempts.length - 1 && Date.now() - lastTs > staleLimit) {
              lastErr = new Error(attempts[i].source + ' basi');
              continue;
            }
            const saved = saveCachedCandles(p, tf, candles, attempts[i].source, opts);
            if (saved) return Object.assign({}, saved, {
              sourceAttempts: attempts.slice(0, i + 1).map((a) => a.source)
            });
          } catch (err) { lastErr = err; }
        }
        throw lastErr || new Error('Semua sumber candle gagal');
      } catch (err) {
        const stale = getCachedCandles(p, tf, { allowStale: true, instrumentScope: opts.instrumentScope, allowNonSpot: opts.allowNonSpot });
        if (stale && stale.candles.length > 0) {
          return Object.assign({}, stale, {
            isFresh: false,
            staleFallback: true,
            error: err && err.message ? err.message : String(err)
          });
        }
        return {
          pair: p,
          timeframe: tf,
          candles: [],
          lastPrice: null,
          lastCandleTs: null,
          fetchedAt: null,
          isFresh: false,
          fromCache: false,
          source: p === 'BTCUSDT' ? 'binance' : 'twelvedata',
          error: err && err.message ? err.message : String(err)
        };
      } finally {
        inFlightRequests.delete(reqKey);
      }
    })();

    inFlightRequests.set(reqKey, task);
    return task;
  }

  async function fetchMultiTimeframeBundle(pair, entryTimeframe, options) {
    const opts = options || {};
    const p = normalizePair(pair);
    const tf = normalizeTimeframe(entryTimeframe || 'M15');
    const limit = Number(opts.limit) || 150;

    const [entryRes, h1Res, h4Res] = await Promise.all([
      fetchCandles(p, tf, Object.assign({}, opts, { limit })),
      tf === 'H1' ? Promise.resolve(null) : fetchCandles(p, 'H1', Object.assign({}, opts, { limit: Math.min(limit, 120) })),
      tf === 'H4' ? Promise.resolve(null) : fetchCandles(p, 'H4', Object.assign({}, opts, { limit: Math.min(limit, 120) }))
    ]);

    const candles = (entryRes && entryRes.candles) || [];
    const h1Candles = tf === 'H1' ? candles : ((h1Res && h1Res.candles) || []);
    const h4Candles = tf === 'H4' ? candles : ((h4Res && h4Res.candles) || []);

    const primaryMeta = entryRes || {};
    const livePrice = Number.isFinite(Number(primaryMeta.lastPrice)) && primaryMeta.lastPrice > 0
      ? Number(primaryMeta.lastPrice)
      : (candles.length > 0 ? candles[candles.length - 1].close : null);

    const lastCandleTs = Number.isFinite(Number(primaryMeta.lastCandleTs)) && primaryMeta.lastCandleTs > 0
      ? Number(primaryMeta.lastCandleTs)
      : (candles.length > 0 ? candles[candles.length - 1].ts : null);

    const isVerifiedLive = Boolean(
      primaryMeta.fromCache === false &&
      primaryMeta.isFresh === true &&
      !primaryMeta.error &&
      candles.length > 0
    );

    return {
      pair: p,
      timeframe: tf,
      candles,
      h1Candles,
      h4Candles,
      livePrice,
      lastCandleTs,
      fetchedAt: primaryMeta.fetchedAt || null,
      source: primaryMeta.source || 'unknown',
      instrumentId: primaryMeta.instrumentId || null,
      instrumentLabel: primaryMeta.instrumentLabel || null,
      instrumentKind: primaryMeta.instrumentKind || null,
      isSpot: primaryMeta.isSpot,
      fromCache: Boolean(primaryMeta.fromCache),
      isVerifiedLive,
      error: primaryMeta.error || null,
      meta: {
        entry: entryRes,
        h1: h1Res,
        h4: h4Res
      }
    };
  }

  function clearCandleCache(pair, timeframe) {
    if (pair && timeframe) {
      for (const scope of ['spot', 'chart', 'index-ndx']) {
        const key = getCacheKey(pair, timeframe, { instrumentScope: scope === 'chart' ? 'chart' : 'spot' });
        memoryCache.delete(key);
        try {
          if (global.localStorage) global.localStorage.removeItem(key);
        } catch (_) {}
      }
      return;
    }
    memoryCache.clear();
    try {
      if (!global.localStorage) return;
      const keysToRemove = [];
      for (let i = 0; i < global.localStorage.length; i += 1) {
        const k = global.localStorage.key(i);
        if (k && (k.startsWith(CACHE_PREFIX) || k.startsWith(LEGACY_CACHE_PREFIX))) keysToRemove.push(k);
      }
      for (let i = 0; i < keysToRemove.length; i += 1) {
        global.localStorage.removeItem(keysToRemove[i]);
      }
    } catch (_) {}
  }

  // Bersihkan cache v1 yang tercemar timestamp karangan.
  try {
    if (global.localStorage) {
      const legacy = [];
      for (let i = 0; i < global.localStorage.length; i += 1) {
        const k = global.localStorage.key(i);
        if (k && k.startsWith(LEGACY_CACHE_PREFIX)) legacy.push(k);
      }
      legacy.forEach((k) => global.localStorage.removeItem(k));
    }
  } catch (_) {}

  global.LiamCandles = {
    version: '4.8.0',
    ALL_TIMEFRAMES,
    DEFAULT_TTL_MS,
    timeframeSupport,
    aggregateCandles,
    normalizePair,
    normalizeTimeframe,
    toTwelveDataSymbol,
    getTwelveDataApiKey,
    setTwelveDataApiKey,
    normalizeCandles,
    getCachedCandles,
    fetchCandles,
    fetchWithTimeout,
    FETCH_TIMEOUT_MS,
    fetchMultiTimeframeBundle,
    clearCandleCache,
    instrumentForSource,
    incrementTdQuota,
    TD_QUOTA_ESTIMATE
  };
})(typeof window !== 'undefined' ? window : globalThis);
