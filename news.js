/**
 * Liamvtrade Quant Terminal v3.0 — news.js (FULL INSTITUTIONAL + LIVE CALENDAR SYNC + ENGINE BRIDGE)
 * Kalender Ekonomi Live (ff_calendar_thisweek.json) + Fallback Agenda Lengkap
 * + Live Macro Wire + Scan Peluang News Terbaik + Analisa Sementara & Fundamental
 * + Dual Zona POI (Entry/SL/TP) + News Lock Warning Detector + Engine Event Bridge
 */

(function (global) {
  'use strict';

  const CALENDAR_CACHE_KEY = 'liamvtrade_live_ff_calendar_v1';
  const CALENDAR_CACHE_TTL_MS = 15 * 60 * 1000;
  const FF_THIS_WEEK_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
  const FF_NEXT_WEEK_URL = 'https://nfs.faireconomy.media/ff_calendar_nextweek.json';
  const DEFAULT_LOCK_WINDOW_MINUTES = 30;

  const FALLBACK_DEFAULT_PRICES = Object.freeze({
    XAUUSD: 3555.00,
    US100: 21500.00,
    BTCUSDT: 95000.00,
    EURUSD: 1.08500
  });

  function sanitizeActualForecast(val, placeholderFallback) {
    if (val === undefined || val === null) return placeholderFallback || null;
    if (typeof val === 'string' && val.trim() === '') return placeholderFallback || null;
    return String(val).trim();
  }

  function extractNumericActualForecast(val) {
    if (val === undefined || val === null) return null;
    if (typeof val === 'string' && val.trim() === '') return null;
    const cleaned = String(val).replace(/[^0-9.\-]/g, '').trim();
    if (!cleaned || cleaned === '-' || cleaned === '.') return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }

  function resolveEffectivePrices(prices) {
    let bridgePrices = null;
    try {
      const bridge = global.__LIAM_TERMINAL_BRIDGE__;
      if (bridge && typeof bridge.getCalibratedPrice === 'function') {
        bridgePrices = {
          XAUUSD: bridge.getCalibratedPrice('XAUUSD'),
          US100: bridge.getCalibratedPrice('US100'),
          BTCUSDT: bridge.getCalibratedPrice('BTCUSDT'),
          EURUSD: bridge.getCalibratedPrice('EURUSD')
        };
      }
    } catch (_) {}

    let cached = null;
    try {
      if (global.LiamPriceFeed && typeof global.LiamPriceFeed.loadCache === 'function') {
        cached = global.LiamPriceFeed.loadCache();
      }
    } catch (_) {}

    const base =
      (global.LiamPriceFeed && global.LiamPriceFeed.BASELINE_PRICES) || FALLBACK_DEFAULT_PRICES;

    const numOr = (v1, v2, v3, def) => {
      for (const candidate of [v1, v2, v3]) {
        const n = Number(candidate);
        if (Number.isFinite(n) && n > 0) return n;
      }
      return def;
    };

    return {
      XAUUSD: numOr(prices?.XAUUSD, bridgePrices?.XAUUSD, cached?.XAUUSD, base.XAUUSD),
      US100: numOr(prices?.US100, bridgePrices?.US100, cached?.US100, base.US100),
      BTCUSDT: numOr(prices?.BTCUSDT, bridgePrices?.BTCUSDT, cached?.BTCUSDT, base.BTCUSDT),
      EURUSD: numOr(prices?.EURUSD, bridgePrices?.EURUSD, cached?.EURUSD, base.EURUSD)
    };
  }

  function getWibTodayStrings() {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    const wib = new Date(utcMs + 7 * 3600000);

    const fmtDate = (d) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    const addDays = (days) => {
      const copy = new Date(wib.getTime() + days * 86400000);
      return fmtDate(copy);
    };

    return {
      today: fmtDate(wib),
      day1: addDays(1),
      day2: addDays(2),
      day3: addDays(3),
      day4: addDays(4),
      day6: addDays(6),
      day8: addDays(8),
      day10: addDays(10),
      day14: addDays(14),
      day18: addDays(18),
      wibNow: wib
    };
  }

  function loadLiveCalendarCache() {
    try {
      const raw = localStorage.getItem(CALENDAR_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && Array.isArray(parsed.items) ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function saveLiveCalendarCache(items) {
    try {
      localStorage.setItem(
        CALENDAR_CACHE_KEY,
        JSON.stringify({ savedAtMs: Date.now(), items })
      );
    } catch (_) {}
  }

  function parseIsoDateToWib(isoStr, rawTimeStr) {
    if (!isoStr || typeof isoStr !== 'string') return null;
    const dt = new Date(isoStr);
    if (!Number.isFinite(dt.getTime())) return null;
    const utcMs = dt.getTime() + dt.getTimezoneOffset() * 60000;
    const wib = new Date(utcMs + 7 * 3600000);
    const y = wib.getFullYear();
    const m = String(wib.getMonth() + 1).padStart(2, '0');
    const day = String(wib.getDate()).padStart(2, '0');
    const hh = String(wib.getHours()).padStart(2, '0');
    const mm = String(wib.getMinutes()).padStart(2, '0');
    const isAllDayOrTentative = /all\s*day|tentative/i.test(String(rawTimeStr || ''));
    const hasExplicitClock = /T\d{2}:\d{2}/.test(isoStr) && !isAllDayOrTentative;

    return {
      dateStr: `${y}-${m}-${day}`,
      timeWib: hasExplicitClock ? `${hh}:${mm} WIB` : (rawTimeStr ? `${String(rawTimeStr).trim()} WIB` : 'Tentatif WIB'),
      timestampMs: hasExplicitClock ? dt.getTime() : null,
      hasExactTime: hasExplicitClock
    };
  }

  function parseWibDateTimeMs(dateStr, timeWibStr) {
    try {
      if (/tentatif|all\s*day/i.test(String(timeWibStr || ''))) return null;
      const [y, m, d] = String(dateStr).split('-').map(Number);
      const match = String(timeWibStr || '').match(/(\d{1,2}):(\d{2})/);
      if (!y || !m || !d || !match) return null;
      const hh = Number(match[1]);
      const mm = Number(match[2]);
      if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
      return Date.UTC(y, m - 1, d, hh - 7, mm, 0);
    } catch (_) {
      return null;
    }
  }

  function mapRawLiveEventToInstitutionalCard(raw) {

    const ccy = String(raw.country || 'USD').toUpperCase();
    const title = String(raw.title || 'Macro Economic Data');
    const tLow = title.toLowerCase();
    const impact = String(raw.impact || '').toLowerCase() === 'high' ? 'high' : 'medium';
    const wibInfo = parseIsoDateToWib(raw.date, raw.time);
    const hasExactTime = Boolean(wibInfo && wibInfo.hasExactTime);
    const resolvedWib = wibInfo || {
      dateStr: getWibTodayStrings().today,
      timeWib: raw.time ? `${String(raw.time).trim()} WIB` : 'Tentatif WIB',
      timestampMs: null
    };

    const affectedPairs =
      ccy === 'USD'
        ? ['XAUUSD', 'US100', 'EURUSD', 'BTCUSDT']
        : ccy === 'EUR'
        ? ['EURUSD']
        : ['XAUUSD', 'EURUSD'];

    let primaryPair = 'XAUUSD';
    if (ccy === 'EUR') primaryPair = 'EURUSD';
    else if (tLow.includes('consumer confidence') || tLow.includes('ism manufacturing') || tLow.includes('nasdaq')) {
      primaryPair = 'US100';
    } else if (tLow.includes('pce')) {
      primaryPair = 'BTCUSDT';
    }

    const forecastStr = sanitizeActualForecast(raw.forecast, '-');
    const prevStr = sanitizeActualForecast(raw.previous, '-');
    const actualDisplay = sanitizeActualForecast(raw.actual, 'Menunggu Rilis');
    const actualNum = extractNumericActualForecast(raw.actual);
    const forecastNum = extractNumericActualForecast(raw.forecast);

    // Arah HANYA dari actual vs forecast numerik yang sama-sama ada dan
    // arah ekonominya jelas. Kata kunci judul tidak pernah menentukan arah.
    const inverseIndicator =
      tLow.includes('jobless') ||
      tLow.includes('unemployment') ||
      tLow.includes('continuing claims');
    const knownIndicator =
      inverseIndicator ||
      /cpi|pce|ppi|inflation|nfp|non-farm|nonfarm|payroll|employment change|pmi|ism|retail sales|gdp|consumer confidence|durable goods|housing starts|building permits|industrial production|trade balance/.test(tLow);

    let direction = 'WAIT';
    let verdictConfidence = 'Menunggu rilis data';
    if (actualNum !== null && forecastNum !== null && actualNum !== forecastNum && knownIndicator) {
      // currencyStronger: mata uang event menguat dari data ini.
      // Indikator terbalik (jobless/unemployment naik = mata uang melemah).
      const aboveForecast = actualNum > forecastNum;
      const currencyStronger = inverseIndicator ? !aboveForecast : aboveForecast;
      if (ccy === 'USD' && (primaryPair === 'XAUUSD' || primaryPair === 'EURUSD')) {
        // USD kuat menekan XAU & EUR; USD lemah mengangkatnya.
        direction = currencyStronger ? 'SELL' : 'BUY';
      } else if (ccy === 'EUR' && primaryPair === 'EURUSD') {
        direction = currencyStronger ? 'BUY' : 'SELL';
      }
      // USD untuk US100/BTC dan mata uang lain: netral, tetap WAIT.
      verdictConfidence = direction === 'WAIT'
        ? 'Data sudah rilis — arah pair ini netral/tidak jelas'
        : 'Berdasarkan actual vs forecast — bukan sinyal entry';
    } else if (actualNum !== null && forecastNum !== null) {
      verdictConfidence = actualNum === forecastNum
        ? 'Actual sesuai forecast — tidak ada kejutan arah'
        : 'Data sudah rilis — arah ekonominya tidak cukup jelas';
    }

    // POI tidak dikarang dari offset harga tetap.
    const poiNote = 'Zona dihitung dari struktur candle asli di tab Chart/Sinyal, bukan offset tetap';
    const poiPreNews = { label: 'Zona Pre-News', range: '--', note: poiNote };
    const poiPostNews = { label: 'Zona Post-News', range: '--', note: poiNote };
    const tradePlan = null;

    const slug = `${resolvedWib.dateStr}-${ccy}-${title}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 44);

    return {
      id: `ff-live-${slug}`,
      dateStr: resolvedWib.dateStr,
      timeWib: resolvedWib.timeWib,
      timestampMs: hasExactTime ? resolvedWib.timestampMs : null,
      currency: ccy,
      impact,
      title,
      affectedPairs,
      primaryPair,
      forecast: forecastStr,
      previous: prevStr,
      actual: actualDisplay,
      actualNum,
      forecastNum,
      verdictDirection: direction,
      verdictPair: primaryPair,
      verdictConfidence,
      verdictSummary: `Jadwal Kalender Live (${ccy}): ${title}. Forecast: ${forecastStr} | Previous: ${prevStr} | Actual: ${actualDisplay}. Arah hanya ditampilkan bila actual dan forecast numerik sama-sama tersedia; entry tetap menunggu konfirmasi struktur candle asli.`,
      fundamentalReasoning: `Data makro ${ccy} (${title}) dipantau langsung pelaku pasar institusional untuk mengukur tekanan inflasi, ketenagakerjaan, dan ekspektasi suku bunga bank sentral.`,
      poiPreNews,
      poiPostNews,
      tradePlan,
      isLiveCalendar: true
    };
  }

  function buildFallbackStaticEvents() {
    // Tidak ada jadwal karangan: bila kalender live tidak tersedia,
    // UI menampilkan keadaan kosong yang jujur.
    return [];
  }

  function buildDynamicEconomicEvents(prices) {
    const cached = loadLiveCalendarCache();
    if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
      const relevant = cached.items.filter((item) => {
        const ccy = String(item?.country || '').toUpperCase();
        const imp = String(item?.impact || '').toLowerCase();
        return ['USD', 'EUR', 'GBP', 'JPY'].includes(ccy) && (imp === 'high' || imp === 'medium');
      });
      if (relevant.length > 0) {
        return relevant.map((raw) => mapRawLiveEventToInstitutionalCard(raw, prices));
      }
    }
    return buildFallbackStaticEvents(prices);
  }

  function dispatchNewsEventsToEngine(events, prices) {
    const safeEvents = Array.isArray(events) ? events : buildDynamicEconomicEvents(prices);
    global.LiamNewsEvents = safeEvents;
    global.LiamEngineNews = buildEngineNewsPayload(prices, 'ALL', Date.now(), DEFAULT_LOCK_WINDOW_MINUTES, safeEvents);

    try {
      if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
        global.dispatchEvent(
          new global.CustomEvent('liamvtrade:news-updated', {
            detail: {
              events: safeEvents,
              enginePayload: global.LiamEngineNews,
              syncedAtMs: Date.now()
            }
          })
        );
      }
    } catch (_) {}

    return safeEvents;
  }

  async function syncLiveEconomicCalendar(force = false) {
    const cached = loadLiveCalendarCache();
    if (!force && cached && Date.now() - Number(cached.savedAtMs || 0) < CALENDAR_CACHE_TTL_MS) {
      dispatchNewsEventsToEngine(buildDynamicEconomicEvents());
      return cached.items;
    }

    // Kalender ForexFactory asli: minggu ini + minggu depan, digabung & dedupe.
    const fetchWeek = async (weekUrl) => {
      for (const url of [weekUrl, `https://api.allorigins.win/raw?url=${encodeURIComponent(weekUrl)}`]) {
        try {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 6000);
          const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
          clearTimeout(tid);
          if (!res.ok) continue;
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) return data;
        } catch (_) {}
      }
      return [];
    };
    const [thisWeek, nextWeek] = await Promise.all([
      fetchWeek(FF_THIS_WEEK_URL),
      fetchWeek(FF_NEXT_WEEK_URL)
    ]);
    const seen = new Set();
    const merged = [...thisWeek, ...nextWeek].filter((e) => {
      const key = `${e.date}|${e.country}|${e.title}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (merged.length > 0) {
      saveLiveCalendarCache(merged);
      dispatchNewsEventsToEngine(buildDynamicEconomicEvents());
      return merged;
    }

    const fallbackItems = cached ? cached.items : [];
    dispatchNewsEventsToEngine(buildDynamicEconomicEvents());
    return fallbackItems;
  }

  function getActiveNewsLock(nowMs = Date.now(), pair = 'ALL', windowMinutes = DEFAULT_LOCK_WINDOW_MINUTES) {
    const events = buildDynamicEconomicEvents({});
    const windowMs = Math.max(5, Number(windowMinutes) || DEFAULT_LOCK_WINDOW_MINUTES) * 60000;

    for (const evt of events) {
      if (evt.impact !== 'high') continue;
      if (pair && pair !== 'ALL' && Array.isArray(evt.affectedPairs) && !evt.affectedPairs.includes(pair)) {
        continue;
      }
      const evtMs = evt.timestampMs || parseWibDateTimeMs(evt.dateStr, evt.timeWib);
      if (!evtMs) continue;

      if (Math.abs(nowMs - evtMs) <= windowMs) {
        return {
          locked: true,
          event: evt,
          minutesAway: Math.round((evtMs - nowMs) / 60000),
          reason: `Peringatan News (±${Math.round(windowMs / 60000)}m): ${evt.title} (${evt.timeWib})`
        };
      }
    }

    return { locked: false, event: null, minutesAway: null, reason: '' };
  }

  function buildEngineNewsPayload(prices, pair = 'ALL', nowMs = Date.now(), windowMinutes = DEFAULT_LOCK_WINDOW_MINUTES, prebuiltEvents = null) {
    const events = Array.isArray(prebuiltEvents) ? prebuiltEvents : buildDynamicEconomicEvents(prices);
    const lock = getActiveNewsLock(nowMs, pair, windowMinutes);
    const highImpactEvents = events
      .filter((e) => e.impact === 'high')
      .map((e) => ({
        id: e.id,
        title: e.title,
        currency: e.currency,
        impact: e.impact,
        timestampMs: e.timestampMs || parseWibDateTimeMs(e.dateStr, e.timeWib),
        timeWib: e.timeWib,
        actual: e.actualNum !== null && e.actualNum !== undefined ? e.actualNum : null,
        forecast: e.forecastNum !== null && e.forecastNum !== undefined ? e.forecastNum : null,
        rawActual: e.actual,
        rawForecast: e.forecast,
        affectedPairs: e.affectedPairs
      }));

    return {
      highImpactEvents,
      allEvents: events,
      newsLockActive: Boolean(lock.locked),
      lockDetail: lock
    };
  }

  function getStaticFallbackWire() {
    // Tidak ada headline karangan bila feed live gagal.
    return [];
  }

  async function fetchLiveMacroWire() {
    await syncLiveEconomicCalendar();

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(
        'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.fxstreet.com%2Frss%2Fnews',
        { signal: controller.signal }
      );
      clearTimeout(timeoutId);
      if (!res.ok) throw new Error('RSS non-200');
      const data = await res.json();
      if (data && Array.isArray(data.items) && data.items.length > 0) {
        return data.items.slice(0, 5).map((item) => ({
          title: item.title || 'Update Pasar Global',
          source: 'FXSTREET LIVE WIRE',
          time: item.pubDate ? item.pubDate.slice(11, 16) + ' UTC' : 'Live',
          impactTag: 'LIVE FEED'
        }));
      }
    } catch (_) {}

    return getStaticFallbackWire();
  }

  function pickBestNewsOpportunity(events, pairFilter) {
    if (!Array.isArray(events) || events.length === 0) return null;
    const nowMs = Date.now();
    const pool =
      pairFilter && pairFilter !== 'ALL'
        ? events.filter((e) => e.affectedPairs.includes(pairFilter))
        : events;

    const highEvents = pool.filter((e) => e.impact === 'high');
    const candidates = highEvents.length > 0 ? highEvents : pool;
    const upcoming = candidates.filter((e) => {
      const ts = e.timestampMs || parseWibDateTimeMs(e.dateStr, e.timeWib);
      return ts && ts >= nowMs - 30 * 60000;
    });

    return upcoming[0] || candidates[0] || null;
  }

  function getCalendarStatusMeta() {
    const cached = loadLiveCalendarCache();
    if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
      const ageMs = Math.max(0, Date.now() - Number(cached.savedAtMs || Date.now()));
      return {
        isLive: true,
        count: cached.items.length,
        ageMinutes: Math.floor(ageMs / 60000)
      };
    }
    return { isLive: false, count: 0, ageMinutes: null };
  }

  syncLiveEconomicCalendar();

  global.LiamNews = {
    getWibTodayStrings,
    buildDynamicEconomicEvents,
    buildEngineNewsPayload,
    dispatchNewsEventsToEngine,
    syncLiveEconomicCalendar,
    getActiveNewsLock,
    fetchLiveMacroWire,
    pickBestNewsOpportunity,
    getCalendarStatusMeta
  };
})(window);
