/**
 * LiamvTrade — chart.js (ala TradingView)
 * Canvas 2D: zoom/pan mulus, sumbu harga/waktu bisa diseret, alat gambar
 * lengkap, SMC/Fibo/sesi/struktur otomatis, indikator, mode gelap/terang.
 * Semua zona & indikator dihitung dari candle ASLI.
 */
(function (global) {
  'use strict';

  var PALETTES = {
    light: {
      bg: '#f7f7f5', grid: 'rgba(60,70,90,0.08)', axisText: '#5b6472',
      upFill: '#7fb2e5', upEdge: '#4a7fb5', downFill: '#ffffff', downEdge: '#3c4656',
      wick: '#3c4656', zoneGray: 'rgba(120,130,145,0.16)', zoneBlue: 'rgba(127,178,229,0.38)',
      risk: 'rgba(240,140,140,0.30)', reward: 'rgba(127,178,229,0.35)',
      line: '#3c4656', lineRed: '#c0392b', lastPrice: '#2962ff', label: '#3c4656',
      draw: '#26303d', selected: '#d97706', crosshair: 'rgba(60,70,90,0.55)',
      legendBg: 'rgba(255,255,255,0.9)', title: '#2962ff', watermark: 'rgba(60,70,90,0.10)',
      upText: '#1e7d46', downText: '#c0392b',
      sessionAsia: 'rgba(255,193,7,0.07)', sessionLondon: 'rgba(41,98,255,0.06)',
      sessionNy: 'rgba(156,39,176,0.06)'
    },
    dark: {
      bg: '#131722', grid: '#1e222d', axisText: '#787b86',
      upFill: '#2962ff', upEdge: '#2962ff', downFill: '#434651', downEdge: '#787b86',
      wick: '#787b86', zoneGray: 'rgba(120,130,145,0.20)', zoneBlue: 'rgba(41,98,255,0.30)',
      risk: 'rgba(239,83,80,0.28)', reward: 'rgba(41,98,255,0.30)',
      line: '#d1d4dc', lineRed: '#ef5350', lastPrice: '#2962ff', label: '#d1d4dc',
      draw: '#d1d4dc', selected: '#ff9800', crosshair: 'rgba(209,212,220,0.55)',
      legendBg: 'rgba(19,23,34,0.9)', title: '#5b8cff', watermark: 'rgba(255,255,255,0.10)',
      upText: '#26a69a', downText: '#ef5350',
      sessionAsia: 'rgba(255,193,7,0.08)', sessionLondon: 'rgba(41,98,255,0.10)',
      sessionNy: 'rgba(156,39,176,0.10)'
    },
    olympus: {
      bg: '#fbf6e9', grid: 'rgba(138,92,0,0.10)', axisText: '#6b5320',
      upFill: '#d9a441', upEdge: '#8a5c00', downFill: '#fffdf6', downEdge: '#5c4a1f',
      wick: '#5c4a1f', zoneGray: 'rgba(138,92,0,0.14)', zoneBlue: 'rgba(217,164,65,0.32)',
      risk: 'rgba(192,57,43,0.22)', reward: 'rgba(217,164,65,0.30)',
      line: '#5c4a1f', lineRed: '#c0392b', lastPrice: '#8a5c00', label: '#5c4a1f',
      draw: '#3d2f0e', selected: '#b45309', crosshair: 'rgba(138,92,0,0.55)',
      legendBg: 'rgba(255,252,242,0.92)', title: '#8a5c00', watermark: 'rgba(138,92,0,0.10)',
      upText: '#1e7d46', downText: '#c0392b',
      sessionAsia: 'rgba(217,164,65,0.10)', sessionLondon: 'rgba(41,98,255,0.06)',
      sessionNy: 'rgba(156,39,176,0.06)'
    },
    asgard: {
      bg: '#120826', grid: 'rgba(167,139,250,0.12)', axisText: '#b7a6e8',
      upFill: '#8b5cf6', upEdge: '#c4b5fd', downFill: '#2a1b4d', downEdge: '#8b7cc8',
      wick: '#a78bfa', zoneGray: 'rgba(167,139,250,0.18)', zoneBlue: 'rgba(139,92,246,0.34)',
      risk: 'rgba(239,83,80,0.26)', reward: 'rgba(139,92,246,0.32)',
      line: '#e9e4ff', lineRed: '#fb7185', lastPrice: '#c4b5fd', label: '#e9e4ff',
      draw: '#e9e4ff', selected: '#fbbf24', crosshair: 'rgba(196,181,253,0.55)',
      legendBg: 'rgba(18,8,38,0.92)', title: '#c4b5fd', watermark: 'rgba(196,181,253,0.12)',
      upText: '#34d399', downText: '#fb7185',
      sessionAsia: 'rgba(251,191,36,0.08)', sessionLondon: 'rgba(96,165,250,0.10)',
      sessionNy: 'rgba(192,132,252,0.12)'
    },
    tartarus: {
      bg: '#000000', grid: 'rgba(255,255,255,0.10)', axisText: '#a3a3a3',
      upFill: '#ffffff', upEdge: '#ffffff', downFill: '#000000', downEdge: '#d4d4d4',
      wick: '#d4d4d4', zoneGray: 'rgba(255,255,255,0.14)', zoneBlue: 'rgba(255,255,255,0.22)',
      risk: 'rgba(255,255,255,0.18)', reward: 'rgba(255,255,255,0.26)',
      line: '#ffffff', lineRed: '#ffffff', lastPrice: '#ffffff', label: '#ffffff',
      draw: '#ffffff', selected: '#ffffff', crosshair: 'rgba(255,255,255,0.55)',
      legendBg: 'rgba(0,0,0,0.92)', title: '#ffffff', watermark: 'rgba(255,255,255,0.12)',
      upText: '#ffffff', downText: '#a3a3a3',
      sessionAsia: 'rgba(255,255,255,0.05)', sessionLondon: 'rgba(255,255,255,0.07)',
      sessionNy: 'rgba(255,255,255,0.09)'
    }
  };
  var IND_COLORS = {
    ema20: '#e67e22', ema50: '#8e44ad', sma50: '#009688', vwap: '#0e9594',
    bb: '#5b8cff', rsi: '#7e57c2', macd: '#2962ff', macdSignal: '#ff6d00',
    stochK: '#2962ff', stochD: '#ff6d00', atr: '#00acc1'
  };
  var FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  var FIB_EXT_LEVELS = [0, 0.618, 1, 1.272, 1.618, 2];
  var TOOLS = ['cursor', 'trend', 'hline', 'vline', 'ray', 'arrow', 'rect',
    'ellipse', 'fib', 'fibext', 'text', 'pricelabel', 'measure', 'channel'];
  var THREE_POINT = { channel: 1 };
  var ONE_POINT = { hline: 1, vline: 1, text: 1, pricelabel: 1 };
  var IND_KEY = 'liamvtrade_chart_indicators';
  var TYPE_KEY = 'liamvtrade_chart_type';
  var MAGNET_KEY = 'liamvtrade_chart_magnet';
  var TEMPLATE_KEY = 'liamvtrade_chart_template';
  var PARAM_KEY = 'liamvtrade_chart_indicator_params';
  var TOMBSTONE_KEY = 'liamvtrade_drawings_tombstones';
  var PARAM_DEFAULTS = {
    emaFast: 20, emaSlow: 50, sma: 50, rsi: 14, atr: 14,
    bbPeriod: 20, bbDev: 2
  };
  var PARAM_LIMITS = {
    emaFast: [2, 200], emaSlow: [2, 300], sma: [2, 300], rsi: [2, 50],
    atr: [2, 50], bbPeriod: [5, 100], bbDev: [0.5, 4]
  };
  var CHART_TYPES = ['candle', 'heikin', 'line', 'area'];
  var THEME_KEY = 'liamvtrade_chart_theme';
  var IND_DEFAULTS = {
    ema20: true, ema50: true, sma50: false, bb: false, vwap: false,
    rsi: false, macd: false, stoch: false, atr: false, volume: false, sessionavg: false,
    smc: true, autofib: false, sessions: false, structure: true
  };
  var PANEL_INDS = ['rsi', 'macd', 'stoch', 'atr'];
  var RIGHT_OFFSET_RATIO = 0.15; // margin kanan ala TV: candle terakhir ~85% lebar
  var TF_MS = {
    M1: 60000, M3: 180000, M5: 300000, M10: 600000, M15: 900000,
    M30: 1800000, H1: 3600000, H2: 7200000, H4: 14400000,
    H12: 43200000, D1: 86400000, W1: 604800000,
    MN1: 2592000000, '1Y': 31536000000
  };
  function defaultView() {
    return { count: 70, offset: -70 * RIGHT_OFFSET_RATIO, priceScale: 1, priceCenter: null };
  }
  function clampView(view, candleCount) {
    if (!Number.isFinite(view.count)) view.count = 70;
    if (!Number.isFinite(view.offset)) view.offset = -view.count * RIGHT_OFFSET_RATIO;
    if (!Number.isFinite(view.priceScale) || view.priceScale <= 0) view.priceScale = 1;
    if (view.priceCenter !== null && !Number.isFinite(view.priceCenter)) view.priceCenter = null;
    view.count = Math.max(12, Math.min(candleCount + 60, view.count));
    // Pan bebas: boleh jauh ke area kosong kanan (offset negatif besar)
    // dan ke kiri melewati candle pertama secukupnya.
    var minOffset = -Math.max(24, view.count * 0.8);
    var maxOffset = candleCount - Math.max(4, view.count * 0.2);
    view.offset = Math.max(minOffset, Math.min(maxOffset, view.offset));
    return view;
  }
  function fmtAge(fetchedAt) {
    var t = Number(fetchedAt);
    if (!Number.isFinite(t) || t <= 0) return '';
    var sec = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (sec < 5) return 'baru saja';
    if (sec < 60) return sec + ' dtk lalu';
    var min = Math.floor(sec / 60);
    if (min < 60) return min + ' mnt lalu';
    return Math.floor(min / 60) + ' jam lalu';
  }
  function fmtCountdown(ms) {
    if (!Number.isFinite(ms)) return '';
    var sec = Math.max(0, Math.ceil(ms / 1000));
    var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), ss = sec % 60;
    var mm = String(m).padStart(2, '0'), s2 = String(ss).padStart(2, '0');
    return h > 0 ? h + ':' + mm + ':' + s2 : mm + ':' + s2;
  }

  function loadJSON(key, fallback) {
    try {
      var raw = global.localStorage && global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) { return fallback; }
  }
  function saveJSON(key, value) {
    try {
      if (global.localStorage) global.localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }
  function indicatorSettings() {
    var d = Object.assign({}, IND_DEFAULTS);
    var saved = loadJSON(IND_KEY, null);
    if (saved && typeof saved === 'object') {
      Object.keys(d).forEach(function (k) {
        if (typeof saved[k] === 'boolean') d[k] = saved[k];
      });
    }
    return d;
  }
  function sanitizeParams(raw) {
    var out = Object.assign({}, PARAM_DEFAULTS);
    if (raw && typeof raw === 'object') {
      Object.keys(PARAM_DEFAULTS).forEach(function (k) {
        var v = Number(raw[k]);
        if (!Number.isFinite(v)) return;
        var lim = PARAM_LIMITS[k];
        v = Math.max(lim[0], Math.min(lim[1], v));
        out[k] = k === 'bbDev' ? Math.round(v * 10) / 10 : Math.round(v);
      });
    }
    return out;
  }
  function indicatorParams() {
    return sanitizeParams(loadJSON(PARAM_KEY, null));
  }
  function chartState(canvas) {
    if (!canvas._liamState) {
      canvas._liamState = {
        tool: 'cursor', drawings: [], selectedId: null, pending: null,
        crosshair: null, key: null, indicators: indicatorSettings(), params: indicatorParams(), pendingPoints: [],
        theme: loadJSON(THEME_KEY, null), panelOrder: [], lastLivePrice: null, liveDir: 0,
        chartType: CHART_TYPES.indexOf(loadJSON(TYPE_KEY, 'candle')) >= 0
          ? loadJSON(TYPE_KEY, 'candle') : 'candle',
        magnet: loadJSON(MAGNET_KEY, true) !== false,
        replay: { active: false, index: 0, playing: false, timer: null, key: null },
        onPriceAlert: null, onReplayChange: null
      };
      var st0 = canvas._liamState;
      PANEL_INDS.forEach(function (p) { if (st0.indicators[p]) st0.panelOrder.push(p); });
    }
    return canvas._liamState;
  }
  function palette(canvas, opts) {
    var st = chartState(canvas);
    /* Palet mengikuti tema aplikasi (Olympus/Asgard/Tartarus) bila ada;
       pilihan manual terang/gelap lama tetap dihormati sebagai fallback. */
    var appTheme = opts && opts.appTheme;
    if (appTheme === 'olympus' || appTheme === 'asgard' || appTheme === 'tartarus') {
      st.theme = appTheme;
      return PALETTES[appTheme];
    }
    var theme = st.theme;
    if (!PALETTES[theme]) {
      theme = appTheme === 'light' ? 'olympus' : 'asgard';
      st.theme = theme;
    }
    return PALETTES[theme];
  }

  // ---------- Seri indikator ----------
  function emaSeries(candles, period) {
    var out = new Array(candles.length).fill(null);
    if (candles.length < period) return out;
    var k = 2 / (period + 1), sum = 0, prev = null;
    for (var i = 0; i < candles.length; i += 1) {
      if (i < period) {
        sum += candles[i].close;
        if (i === period - 1) { prev = sum / period; out[i] = prev; }
      } else { prev = candles[i].close * k + prev * (1 - k); out[i] = prev; }
    }
    return out;
  }
  function smaSeries(candles, period) {
    var out = new Array(candles.length).fill(null), sum = 0;
    for (var i = 0; i < candles.length; i += 1) {
      sum += candles[i].close;
      if (i >= period) sum -= candles[i - period].close;
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  }
  function bollingerSeries(candles, period, mult) {
    var mid = smaSeries(candles, period);
    var upper = new Array(candles.length).fill(null);
    var lower = new Array(candles.length).fill(null);
    for (var i = period - 1; i < candles.length; i += 1) {
      var s = 0;
      for (var j = i - period + 1; j <= i; j += 1) {
        var d = candles[j].close - mid[i]; s += d * d;
      }
      var sd = Math.sqrt(s / period);
      upper[i] = mid[i] + mult * sd;
      lower[i] = mid[i] - mult * sd;
    }
    return { mid: mid, upper: upper, lower: lower };
  }
  function vwapSeries(candles) {
    var out = new Array(candles.length).fill(null);
    var day = null, pv = 0, vol = 0;
    candles.forEach(function (c, i) {
      var d = c.ts ? new Date(c.ts + 7 * 3600 * 1000).toISOString().slice(0, 10) : 'x';
      if (d !== day) { day = d; pv = 0; vol = 0; }
      var w = Number.isFinite(c.volume) && c.volume > 0 ? c.volume : 1;
      pv += ((c.high + c.low + c.close) / 3) * w; vol += w;
      out[i] = vol > 0 ? pv / vol : null;
    });
    return out;
  }
  function rsiSeries(candles, period) {
    period = period || 14;
    var out = new Array(candles.length).fill(null);
    if (candles.length <= period) return out;
    var gain = 0, loss = 0, i;
    for (i = 1; i <= period; i += 1) {
      var diff = candles[i].close - candles[i - 1].close;
      if (diff > 0) gain += diff; else loss -= diff;
    }
    gain /= period; loss /= period;
    out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    for (i = period + 1; i < candles.length; i += 1) {
      var d2 = candles[i].close - candles[i - 1].close;
      gain = (gain * (period - 1) + Math.max(d2, 0)) / period;
      loss = (loss * (period - 1) + Math.max(-d2, 0)) / period;
      out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    }
    return out;
  }
  function macdSeries(candles) {
    var fast = emaSeries(candles, 12), slow = emaSeries(candles, 26);
    var macd = candles.map(function (_, i) {
      return fast[i] !== null && slow[i] !== null ? fast[i] - slow[i] : null;
    });
    var signal = new Array(candles.length).fill(null);
    var vals = [], idx = [];
    macd.forEach(function (v, i) { if (v !== null) { vals.push(v); idx.push(i); } });
    if (vals.length >= 9) {
      var k = 2 / 10, prev = null, sum = 0;
      vals.forEach(function (v, j) {
        if (j < 9) { sum += v; if (j === 8) { prev = sum / 9; signal[idx[j]] = prev; } }
        else { prev = v * k + prev * (1 - k); signal[idx[j]] = prev; }
      });
    }
    var hist = macd.map(function (v, i) {
      return v !== null && signal[i] !== null ? v - signal[i] : null;
    });
    return { macd: macd, signal: signal, hist: hist };
  }
  function stochSeries(candles, period, smoothK, smoothD) {
    var rawK = new Array(candles.length).fill(null);
    for (var i = period - 1; i < candles.length; i += 1) {
      var hi = -Infinity, lo = Infinity;
      for (var j = i - period + 1; j <= i; j += 1) {
        hi = Math.max(hi, candles[j].high); lo = Math.min(lo, candles[j].low);
      }
      rawK[i] = hi === lo ? 50 : (candles[i].close - lo) / (hi - lo) * 100;
    }
    function smooth(series, n) {
      var out = new Array(series.length).fill(null);
      for (var i2 = 0; i2 < series.length; i2 += 1) {
        var s = 0, cnt = 0;
        for (var j2 = i2 - n + 1; j2 <= i2; j2 += 1) {
          if (j2 >= 0 && series[j2] !== null) { s += series[j2]; cnt += 1; }
        }
        if (cnt === n) out[i2] = s / n;
      }
      return out;
    }
    var kLine = smooth(rawK, smoothK);
    return { k: kLine, d: smooth(kLine, smoothD) };
  }

  // ATR Wilder: rata-rata true range, panel bawah.
  function atrSeries(candles, period) {
    period = Math.max(2, Math.round(period) || 14);
    var out = new Array(candles.length).fill(null);
    if (candles.length <= period) return out;
    var trs = candles.map(function (c, i) {
      if (i === 0) return c.high - c.low;
      var pc = candles[i - 1].close;
      return Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc));
    });
    var atr = 0;
    for (var i = 1; i <= period; i += 1) atr += trs[i];
    atr /= period;
    out[period] = atr;
    for (var j = period + 1; j < candles.length; j += 1) {
      atr = (atr * (period - 1) + trs[j]) / period;
      out[j] = atr;
    }
    return out;
  }
  // Titik keempat channel sejajar: garis kedua melalui titik ketiga,
  // sejajar garis utama a->b.
  function channelFourth(a, b, c) {
    return { ts: (c.ts || 0) + ((b.ts || 0) - (a.ts || 0)), price: c.price + (b.price - a.price) };
  }

  function fmtTimeWIB(ts) {
    if (!ts) return '';
    var d = new Date(ts + 7 * 3600 * 1000);
    return String(d.getUTCDate()).padStart(2, '0') + '/' +
      String(d.getUTCMonth() + 1).padStart(2, '0') + ' ' +
      String(d.getUTCHours()).padStart(2, '0') + ':' +
      String(d.getUTCMinutes()).padStart(2, '0') + ' WIB';
  }
  function clockWIB() {
    var d = new Date(Date.now() + 7 * 3600 * 1000);
    return String(d.getUTCHours()).padStart(2, '0') + ':' +
      String(d.getUTCMinutes()).padStart(2, '0') + ':' +
      String(d.getUTCSeconds()).padStart(2, '0') + ' WIB';
  }
  function fmt(price, decimals) {
    var n = Number(price);
    if (!Number.isFinite(n)) return '--';
    var d = Number.isFinite(decimals) ? decimals : 2;
    return n.toLocaleString('en-US', {
      minimumFractionDigits: d, maximumFractionDigits: d
    });
  }
  function fmtCompact(price, decimals) {
    return fmt(price, decimals).replace(/,/g, '');
  }
  function validDrawing(d) {
    return Boolean(d && TOOLS.indexOf(d.type) >= 0 && Array.isArray(d.points) &&
      d.points.length > 0 &&
      (d.type !== 'channel' || d.points.length === 3) &&
      d.points.every(function (pt) {
        return pt && Number.isFinite(Number(pt.price)) &&
          (pt.ts === null || pt.ts === undefined || Number.isFinite(Number(pt.ts)));
      }));
  }
  function normalize(candles) {
    if (!Array.isArray(candles)) return [];
    var out = candles.map(function (c) {
      var ts = Number(c.ts || c.timestampMs || c.timeMs || c.timestamp);
      if (!Number.isFinite(ts) || ts <= 0) {
        var rawDt = String(c.datetime || c.time || '').trim();
        var isoUtc = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(rawDt) &&
          !/[zZ]|[+-]\d{2}:?\d{2}$/.test(rawDt)
          ? rawDt.replace(' ', 'T') + 'Z' : rawDt;
        var parsedDt = Date.parse(isoUtc);
        ts = Number.isFinite(parsedDt) ? parsedDt : 0;
      }
      if (ts >= 1e9 && ts < 1e11) ts *= 1000; // epoch detik -> ms saja
      if (!(ts >= 946684800000 && ts <= Date.now() + 86400000)) ts = 0;
      return {
        ts: Number.isFinite(ts) && ts > 0 ? ts : null,
        open: Number(c.open), high: Number(c.high),
        low: Number(c.low), close: Number(c.close), volume: Number(c.volume)
      };
    }).filter(function (c) {
      return [c.open, c.high, c.low, c.close].every(function (v) {
        return Number.isFinite(v) && v > 0;
      }) && c.high >= c.low;
    });
    if (out.every(function (c) { return c.ts; })) {
      out.sort(function (a, b) { return a.ts - b.ts; });
    }
    return out;
  }

  // Heikin Ashi hanya tampilan: dihitung dari OHLC asli, indikator/zona
  // tetap memakai candle asli agar tidak mengubah analisa.
  function heikinAshi(candles) {
    var out = [], prevOpen = null, prevClose = null;
    candles.forEach(function (c, i) {
      var haClose = (c.open + c.high + c.low + c.close) / 4;
      var haOpen = i === 0 ? (c.open + c.close) / 2 : (prevOpen + prevClose) / 2;
      out.push({
        ts: c.ts, open: haOpen, close: haClose,
        high: Math.max(c.high, haOpen, haClose),
        low: Math.min(c.low, haOpen, haClose), volume: c.volume
      });
      prevOpen = haOpen; prevClose = haClose;
    });
    return out;
  }
  function sessionAverageSeries(candles) {
    var out = new Array(candles.length).fill(null);
    var day = null, sum = 0, count = 0;
    candles.forEach(function (c, i) {
      var d = c.ts ? new Date(c.ts + 7 * 3600 * 1000).toISOString().slice(0, 10) : 'x';
      if (d !== day) { day = d; sum = 0; count = 0; }
      sum += c.close; count += 1;
      out[i] = sum / count;
    });
    return out;
  }

  // ---------- Struktur ----------
  function swingPoints(candles) {
    var highs = [], lows = [];
    for (var i = 2; i < candles.length - 2; i += 1) {
      var c = candles[i];
      if (c.high > candles[i - 1].high && c.high > candles[i - 2].high &&
          c.high > candles[i + 1].high && c.high > candles[i + 2].high) {
        highs.push({ index: i, price: c.high });
      }
      if (c.low < candles[i - 1].low && c.low < candles[i - 2].low &&
          c.low < candles[i + 1].low && c.low < candles[i + 2].low) {
        lows.push({ index: i, price: c.low });
      }
    }
    return { highs: highs, lows: lows };
  }
  function lastFvg(candles) {
    for (var i = candles.length - 1; i >= 2; i -= 1) {
      var a = candles[i - 2], c = candles[i];
      if (c.low > a.high) return { type: 'bullish', index: i - 1, top: c.low, bottom: a.high };
      if (c.high < a.low) return { type: 'bearish', index: i - 1, top: a.low, bottom: c.high };
    }
    return null;
  }
  function lastOrderBlock(candles) {
    for (var i = candles.length - 1; i >= 21; i -= 1) {
      var body = Math.abs(candles[i].close - candles[i].open), sum = 0;
      for (var j = i - 20; j < i; j += 1) sum += Math.abs(candles[j].close - candles[j].open);
      var avg = sum / 20;
      if (avg <= 0 || body < avg * 1.6) continue;
      var bullishDisp = candles[i].close > candles[i].open;
      for (var k = i - 1; k >= Math.max(0, i - 5); k -= 1) {
        var ob = candles[k];
        if (bullishDisp ? ob.close < ob.open : ob.close > ob.open) {
          return {
            type: bullishDisp ? 'bullish' : 'bearish', index: k,
            top: Math.max(ob.open, ob.close), bottom: Math.min(ob.open, ob.close)
          };
        }
      }
    }
    return null;
  }
  function equalLevels(points, tolerance) {
    var best = null;
    for (var i = points.length - 1; i >= 1; i -= 1) {
      for (var j = i - 1; j >= Math.max(0, i - 6); j -= 1) {
        if (Math.abs(points[i].price - points[j].price) <= tolerance) {
          var level = (points[i].price + points[j].price) / 2;
          if (!best || points[i].index > best.index) best = { index: points[j].index, price: level };
          break;
        }
      }
    }
    return best;
  }
  function structureBreaks(candles, swings) {
    // BOS/CHoCH: close menembus swing terakhir; arah berlawanan tren = CHoCH.
    var events = [], trend = 0;
    var hi = swings.highs.slice(), lo = swings.lows.slice();
    for (var i = 5; i < candles.length; i += 1) {
      var lastHi = null, lastLo = null, j;
      for (j = hi.length - 1; j >= 0; j -= 1) if (hi[j].index < i - 2) { lastHi = hi[j]; break; }
      for (j = lo.length - 1; j >= 0; j -= 1) if (lo[j].index < i - 2) { lastLo = lo[j]; break; }
      var c = candles[i];
      if (lastHi && c.close > lastHi.price && candles[i - 1].close <= lastHi.price) {
        events.push({ index: i, price: lastHi.price, dir: 1, label: trend < 0 ? 'CHoCH' : 'BOS' });
        trend = 1;
      } else if (lastLo && c.close < lastLo.price && candles[i - 1].close >= lastLo.price) {
        events.push({ index: i, price: lastLo.price, dir: -1, label: trend > 0 ? 'CHoCH' : 'BOS' });
        trend = -1;
      }
    }
    return events.slice(-8);
  }
  function sessionOf(ts) {
    if (!ts) return null;
    var h = new Date(ts).getUTCHours();
    if (h >= 12 && h < 21) return 'ny';
    if (h >= 7 && h < 16) return 'london';
    if (h >= 0 && h < 8) return 'asia';
    return null;
  }

  function stopReplayTimer(st) {
    if (st.replay && st.replay.timer) {
      clearInterval(st.replay.timer);
      st.replay.timer = null;
    }
    if (st.replay) st.replay.playing = false;
  }
  function notifyReplay(st) {
    if (typeof st.onReplayChange === 'function') {
      try { st.onReplayChange(Object.assign({}, st.replay, { timer: null })); } catch (_) {}
    }
  }
  // Alert garis horizontal: hanya saat aplikasi terbuka & harga live masuk.
  // Sekali tersentuh lalu nonaktif. Push latar belakang tetap urusan worker.
  function checkPriceAlerts(canvas, pair, tf, prevPrice, livePrice) {
    var st = chartState(canvas);
    if (st.replay.active) return;
    var changed = false;
    st.drawings.forEach(function (d) {
      if (!d.alert || !d.alert.active || !d.points || !d.points[0]) return;
      var target = Number(d.points[0].price);
      if (!Number.isFinite(target)) return;
      var crossed = Number.isFinite(prevPrice) &&
        ((prevPrice < target && livePrice >= target) ||
         (prevPrice > target && livePrice <= target));
      var touched = Math.abs(livePrice - target) / target < 0.0002;
      if (!crossed && !touched) return;
      d.alert.active = false;
      d.alert.triggeredAt = Date.now();
      changed = true;
      try { if (global.navigator && global.navigator.vibrate) global.navigator.vibrate([120, 60, 120]); } catch (_) {}
      try {
        if (global.Notification && global.Notification.permission === 'granted') {
          new global.Notification('Alert harga ' + pair, {
            body: pair + ' ' + tf + ' menyentuh ' + target + ' (live ' + livePrice + ')'
          });
        }
      } catch (_) {}
      try {
        var AC = global.AudioContext || global.webkitAudioContext;
        if (AC) {
          var ac = new AC();
          var osc = ac.createOscillator(); var gain = ac.createGain();
          osc.frequency.value = 880; gain.gain.value = 0.04;
          osc.connect(gain); gain.connect(ac.destination);
          osc.start(); osc.stop(ac.currentTime + 0.18);
        }
      } catch (_) {}
      if (typeof st.onPriceAlert === 'function') {
        try { st.onPriceAlert({ pair: pair, timeframe: tf, target: target, price: livePrice }); } catch (_) {}
      }
    });
    if (changed && st.key) saveJSON(st.key, st.drawings);
  }

  // Watermark memakai Pirata One (font display OLF yang sudah dimuat di
  // index.html). Canvas tidak menunggu webfont: minta font dimuat sekali,
  // lalu gambar ulang canvas terakhir agar watermark langsung berganti
  // begitu font tiba, tanpa menunggu tick/render berikutnya.
  var WATERMARK_FONT = '"Pirata One", "Cinzel Decorative", Georgia, serif';
  var watermarkFontRequested = false;
  function ensureWatermarkFont(canvas) {
    if (watermarkFontRequested) return;
    watermarkFontRequested = true;
    try {
      var fonts = global.document && global.document.fonts;
      if (!fonts || !fonts.load) return;
      if (fonts.check && fonts.check('52px "Pirata One"')) return;
      fonts.load('52px "Pirata One"').then(function () {
        if (canvas && canvas._liamLast) rerenderCanvas(canvas);
      }).catch(function () {});
    } catch (_) {}
  }
  function watermarkFont(size) { return size + 'px ' + WATERMARK_FONT; }

  // ---------- Render ----------
  function render(canvas, rawCandles, opts) {
    opts = opts || {};
    if (!canvas || !canvas.getContext) return null;
    var candles = normalize(rawCandles);
    var pair = opts.pair || 'XAUUSD';
    var tf = opts.timeframe || 'M15';
    var decimals = Number.isFinite(opts.decimals) ? opts.decimals : 2;
    var pipSize = Number.isFinite(opts.pipSize) && opts.pipSize > 0 ? opts.pipSize : 0.1;
    // Panel multi-chart: "clean" adalah bawaan agar panel kecil mudah dibaca.
    // "full" mempertahankan label SMC/struktur/indikator seperti sebelumnya.
    // Chart utama (tanpa opts.mini) tidak terpengaruh sama sekali.
    var miniClean = Boolean(opts.mini && opts.miniDensity !== 'full');
    var st = chartState(canvas);
    var C = palette(canvas, opts);
    if (typeof opts.onPriceAlert === 'function') st.onPriceAlert = opts.onPriceAlert;
    if (typeof opts.onReplayChange === 'function') st.onReplayChange = opts.onReplayChange;
    var fullCandles = candles;
    var replayKey = pair + '_' + tf;
    if (st.replay.active && st.replay.key && st.replay.key !== replayKey) {
      stopReplayTimer(st); st.replay.active = false; st.replay.playing = false;
    }
    if (st.replay.active) {
      st.replay.key = replayKey;
      st.replay.index = Math.max(19, Math.min(fullCandles.length - 1, st.replay.index));
      // Replay: hanya candle sampai titik putar. Indikator, zona, struktur,
      // sinyal, dan harga live masa depan tidak ikut dihitung/digambar.
      candles = fullCandles.slice(0, st.replay.index + 1);
      opts = Object.assign({}, opts, { signal: null, eventMarker: null, livePrice: null });
    }
    // Harga live aplikasi (tick) — garis/label & candle terakhir mengikuti ini,
    // bukan close candle cache, agar sama persis dengan harga real-time aplikasi.
    var livePrice = Number(opts.livePrice);
    var hasLive = Number.isFinite(livePrice) && livePrice > 0;
    if (hasLive) {
      if (Number.isFinite(st.lastLivePrice) && livePrice !== st.lastLivePrice) {
        st.liveDir = livePrice > st.lastLivePrice ? 1 : -1;
      }
      var prevLive = st.lastLivePrice;
      st.lastLivePrice = livePrice;
      checkPriceAlerts(canvas, pair, tf, prevLive, livePrice);
      var tfMs0 = TF_MS[tf] || 900000;
      var lc = candles[candles.length - 1];
      // Hanya candle PERIODE BERJALAN yang diubah visualnya. Bila candle
      // terakhir sudah lewat periodenya (data basi), OHLC-nya tidak disentuh;
      // harga live tetap tampil sebagai garis/label terpisah.
      var nowMs0 = Date.now();
      if (lc && lc.ts && lc.ts <= nowMs0 && nowMs0 < lc.ts + tfMs0) {
        lc.close = livePrice;
        lc.high = Math.max(lc.high, livePrice);
        lc.low = Math.min(lc.low, livePrice);
      }
    }
    var drawKey = 'liamvtrade_drawings_' + pair + '_' + tf;
    if (st.key !== drawKey) {
      st.key = drawKey;
      st.drawings = loadJSON(drawKey, []);
      if (!Array.isArray(st.drawings)) st.drawings = [];
      st.drawings = st.drawings.filter(validDrawing);
      st.selectedId = null; st.pending = null; st.crosshair = null;
      canvas._liamView = null;
    }

    var cssW = canvas.clientWidth || 360;
    var cssH = canvas.clientHeight || 480;
    var dpr = global.devicePixelRatio || 1;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, cssW, cssH);
    canvas.parentElement && (canvas.parentElement.style.background = C.bg);

    var last = candles[candles.length - 1];
    var prev = candles[candles.length - 2];
    var chgPct = last && prev && prev.close
      ? (last.close - prev.close) / prev.close * 100 : 0;

    // Header tiga baris agar pair/jam, OHLC, dan sumber data tidak bertabrakan
    // pada lebar HP sekitar 390px.
    var headerH = miniClean ? 22 : (opts.mini ? 34 : 58);
    if (miniClean) {
      // Satu baris saja: pair · TF di kiri, harga + % kecil di kanan.
      var miniPrice = hasLive ? livePrice : (last ? last.close : NaN);
      var miniLeft = pair + ' \u00b7 ' + tf;
      var miniChg = Number.isFinite(miniPrice) && prev && prev.close
        ? (miniPrice - prev.close) / prev.close * 100 : chgPct;
      var miniRight = Number.isFinite(miniPrice)
        ? fmtCompact(miniPrice, decimals) + '  ' +
          (miniChg >= 0 ? '+' : '') + miniChg.toFixed(2) + '%'
        : '--';
      var miniFont = cssW < 190 ? 9 : 10;
      ctx.font = '700 ' + miniFont + 'px ui-monospace, monospace';
      while (miniFont > 8 &&
          ctx.measureText(miniLeft).width + ctx.measureText(miniRight).width > cssW - 20) {
        miniFont -= 0.5;
        ctx.font = '700 ' + miniFont + 'px ui-monospace, monospace';
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = C.title;
      ctx.fillText(miniLeft, 6, 14);
      ctx.textAlign = 'right';
      ctx.fillStyle = miniChg >= 0 ? C.upText : C.downText;
      ctx.fillText(miniRight, cssW - 6, 14);
    } else {
      ctx.textAlign = 'left';
      ctx.fillStyle = C.title;
      ctx.font = '700 14px system-ui, sans-serif';
      var typeLabel = { candle: 'Candle', heikin: 'Heikin Ashi (tampilan)', line: 'Garis', area: 'Area' }[st.chartType] || 'Candle';
      ctx.fillText(pair + ' \u00b7 ' + tf + ' \u00b7 ' + typeLabel +
        (st.replay.active ? ' \u00b7 REPLAY ' + (st.replay.index + 1) + '/' + fullCandles.length : ''), 8, 17);
      ctx.textAlign = 'right';
      ctx.fillStyle = C.axisText;
      ctx.font = '600 10px ui-monospace, monospace';
      ctx.fillText(clockWIB(), cssW - 8, 17);
      if (last && !opts.mini) {
        var headFmt = cssW < 430 ? fmtCompact : fmt;
        var head = 'O ' + headFmt(last.open, decimals) + '  H ' + headFmt(last.high, decimals) +
          '  L ' + headFmt(last.low, decimals) + '  C ' + headFmt(last.close, decimals) +
          '  ' + (chgPct >= 0 ? '+' : '') + chgPct.toFixed(2) + '%';
        var headSize = 10;
        ctx.font = '600 ' + headSize + 'px ui-monospace, monospace';
        while (headSize > 8 && ctx.measureText(head).width > cssW - 16) {
          headSize -= 0.5;
          ctx.font = '600 ' + headSize + 'px ui-monospace, monospace';
        }
        ctx.textAlign = 'left';
        ctx.fillStyle = chgPct >= 0 ? C.upText : C.downText;
        ctx.fillText(head, 8, 32);
      }
      var srcLabel = opts.dataSource ? String(opts.dataSource) : '';
      var ageLabel = fmtAge(opts.dataFetchedAt);
      var candleLabel = last && last.ts ? 'candle ' + fmtTimeWIB(last.ts).slice(6, 11) + ' WIB' : '';
      var sourceLine = [srcLabel, ageLabel, candleLabel].filter(Boolean).join(' \u00b7 ');
      if (sourceLine && !opts.mini) {
        ctx.textAlign = 'left';
        ctx.font = '600 9px ui-monospace, monospace';
        ctx.fillStyle = C.axisText;
        ctx.fillText(sourceLine, 8, 46);
      }
    }
    ensureWatermarkFont(canvas);
    ctx.fillStyle = C.watermark;
    ctx.textAlign = 'center';
    ctx.save();
    // Glow sangat tipis mengikuti warna judul tema; alpha watermark tetap
    // rendah agar candle/zona di atasnya tidak terganggu.
    ctx.shadowColor = C.title;
    ctx.shadowBlur = miniClean ? 4 : 10;
    if (miniClean) {
      // Hanya watermark xliamvr sangat halus di panel bersih.
      ctx.font = watermarkFont(Math.max(13, Math.min(17, cssW * 0.085)));
      ctx.fillText('xliamvr', cssW / 2, cssH * 0.58);
    } else {
      var pairSize = Math.max(30, Math.min(52, cssW * 0.13));
      ctx.font = '800 ' + pairSize + 'px "Plus Jakarta Sans", system-ui, sans-serif';
      try { ctx.letterSpacing = '2px'; } catch (_) {}
      ctx.fillText(pair, cssW / 2, cssH * 0.56);
      try { ctx.letterSpacing = '0px'; } catch (_) {}
      ctx.font = watermarkFont(Math.max(24, Math.min(40, cssW * 0.10)));
      ctx.fillText('xliamvr', cssW / 2, cssH * 0.56 + pairSize * 0.98);
    }
    ctx.restore();
    if (candles.length < 20) {
      ctx.fillStyle = C.label;
      ctx.font = (miniClean ? '10px' : '13px') + ' system-ui, sans-serif';
      ctx.fillText(miniClean ? 'Data belum cukup' :
        'Data candle belum cukup (' + candles.length + '/20)', cssW / 2, cssH / 2 + 34);
      if (!miniClean) {
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillText('Isi TwelveData API key / tunggu feed candle asli.', cssW / 2, cssH / 2 + 54);
      }
      canvas._liamLast = { candles: candles, fullCandles: fullCandles, opts: opts };
      attachGestures(canvas);
      return { ok: false, count: candles.length };
    }

    // Viewport kontinu: count (zoom waktu), offsetFloat (pan), skala harga manual
    var view = clampView(canvas._liamView || (miniClean
      ? { count: 42, offset: -4, priceScale: 1, priceCenter: null }
      : defaultView()), candles.length);
    canvas._liamView = view;
    var endFloat = candles.length - view.offset;
    var startFloat = endFloat - view.count;
    var baseIndex = Math.max(0, Math.floor(startFloat));
    var endIndex = Math.min(candles.length, Math.ceil(endFloat));
    var visible = candles.slice(baseIndex, endIndex);

    var axisW = miniClean ? 54 : 66;
    var plotW = cssW - axisW - 6;
    var plotTop = headerH;
    var totalPlotH = Math.max(120, cssH - plotTop - 24);
    var panels = opts.mini ? [] : PANEL_INDS.filter(function (p) { return st.indicators[p]; }).slice(0, 2);
    var panelH = panels.length ? Math.max(34, Math.round(totalPlotH * 0.16)) : 0;
    var plotH = totalPlotH - panels.length * (panelH + 6);

    // Skala default hanya mengikuti candle yang tampil. Level sinyal yang jauh
    // tidak lagi memaksa chart melebar; tombol Gambar Sinyal memakai
    // centerOnPrice() bila pengguna memang ingin memusatkan zona sinyal.
    var displayCandles = !miniClean && st.chartType === 'heikin' ? heikinAshi(candles) : candles;
    var displayVisible = displayCandles.slice(baseIndex, endIndex);
    var scaleCandles = displayVisible.length ? displayVisible : displayCandles.slice(-Math.min(30, displayCandles.length));
    var minP = Infinity, maxP = -Infinity;
    scaleCandles.forEach(function (c) {
      minP = Math.min(minP, c.low); maxP = Math.max(maxP, c.high);
    });
    if (!Number.isFinite(minP) || !Number.isFinite(maxP)) {
      minP = last.close * 0.999;
      maxP = last.close * 1.001;
    }
    var candleRange = maxP - minP;
    var minRange = Math.max(Math.abs(last.close) * 0.0005,
      Math.pow(10, -decimals) * 10, 1e-9);
    if (candleRange < minRange) {
      var midP = (minP + maxP) / 2;
      minP = midP - minRange / 2;
      maxP = midP + minRange / 2;
      candleRange = minRange;
    }
    // Harga live normal tetap masuk skala. Tick yang sangat jauh (mis. kalibrasi
    // salah) tidak mengecilkan candle; labelnya nanti ditempel di tepi plot.
    var liveOutsideScale = false;
    if (hasLive) {
      if (livePrice >= minP - candleRange * 0.35 &&
          livePrice <= maxP + candleRange * 0.35) {
        minP = Math.min(minP, livePrice);
        maxP = Math.max(maxP, livePrice);
      } else {
        liveOutsideScale = true;
      }
    }
    var sig = opts.signal || null;
    var pad = Math.max((maxP - minP) * 0.07, minRange * 0.25);
    minP -= pad; maxP += pad;
    if (view.priceScale !== 1) {
      var center = Number.isFinite(view.priceCenter)
        ? view.priceCenter : (minP + maxP) / 2;
      var safeScale = Math.max(0.05, Math.min(20, Number(view.priceScale) || 1));
      var half = (maxP - minP) / 2 / safeScale;
      minP = center - half; maxP = center + half;
    }
    if (!(maxP > minP)) {
      minP -= minRange / 2;
      maxP += minRange / 2;
    }

    var step = plotW / view.count;
    var bodyW = Math.max(1.5, Math.min(16, step * 0.62));
    function x(idx) { return 4 + (idx - startFloat + 0.5) * step; }
    function y(price) { return plotTop + (maxP - price) / (maxP - minP) * plotH; }

    // Arsir sesi
    if (!miniClean && st.indicators.sessions) {
      var sessColors = { asia: C.sessionAsia, london: C.sessionLondon, ny: C.sessionNy };
      var sessLabels = { asia: 'ASIA', london: 'LONDON', ny: 'NEW YORK' };
      var runStart = null, runSess = null;
      for (var si = 0; si <= visible.length; si += 1) {
        var sess = si < visible.length ? sessionOf(visible[si].ts) : null;
        if (sess !== runSess) {
          if (runSess && runStart !== null) {
            var sx1 = x(baseIndex + runStart) - step / 2;
            var sx2 = x(baseIndex + si - 1) + step / 2;
            ctx.fillStyle = sessColors[runSess];
            ctx.fillRect(Math.max(0, sx1), plotTop, sx2 - sx1, plotH);
            if (sx2 - sx1 > 44) {
              ctx.fillStyle = C.axisText;
              ctx.font = '700 8px system-ui, sans-serif';
              ctx.textAlign = 'left';
              ctx.fillText(sessLabels[runSess], Math.max(2, sx1 + 3), plotTop + plotH - 4);
            }
          }
          runStart = si; runSess = sess;
        }
      }
    }

    // Grid + sumbu harga
    ctx.font = (miniClean ? '8.5px' : '10px') + ' ui-monospace, monospace';
    var rows = miniClean ? 2 : 8; // bersih: tepat 3 label sumbu harga
    for (var r = 0; r <= rows; r += 1) {
      var p = minP + (maxP - minP) * r / rows;
      var yy = y(p);
      ctx.strokeStyle = C.grid;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW + 4, yy); ctx.stroke();
      ctx.fillStyle = C.axisText;
      ctx.textAlign = 'left';
      ctx.fillText(miniClean ? fmtCompact(p, decimals) : fmt(p, decimals), plotW + 6, yy + 3);
    }

    // Penanda waktu event news (dari tombol Lihat di Chart di tab News):
    // garis vertikal putus-putus di candle terdekat waktu rilis, bila masuk
    // rentang yang tampil. Event di masa depan di luar candle tidak digambar.
    if (!miniClean && opts.eventMarker && Number.isFinite(Number(opts.eventMarker.timestampMs))) {
      var evTs = Number(opts.eventMarker.timestampMs);
      var evIdx = -1, evBest = Infinity;
      candles.forEach(function (c, i) {
        if (!c.ts) return;
        var d = Math.abs(c.ts - evTs);
        if (d < evBest) { evBest = d; evIdx = i; }
      });
      var tfMsEv = TF_MS[tf] || 900000;
      if (evIdx >= 0 && evBest <= tfMsEv * 1.5) {
        var evX = x(evIdx);
        if (evX >= 0 && evX <= plotW + 4) {
          ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 1.4;
          ctx.setLineDash([5, 4]);
          ctx.beginPath(); ctx.moveTo(evX, plotTop); ctx.lineTo(evX, plotTop + plotH); ctx.stroke();
          ctx.setLineDash([]);
          var evLabel = String(opts.eventMarker.label || 'NEWS');
          ctx.font = '700 9px system-ui, sans-serif';
          var evW = ctx.measureText(evLabel).width;
          var evTx = Math.max(2, Math.min(plotW - evW - 4, evX + 4));
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(evTx - 2, plotTop + 2, evW + 4, 12);
          ctx.fillStyle = '#111827'; ctx.textAlign = 'left';
          ctx.fillText(evLabel, evTx, plotTop + 11);
        }
      }
    }

    var swings = swingPoints(candles);
    var rangeWin = candles.slice(-60);
    var rangeHigh = Math.max.apply(null, rangeWin.map(function (c) { return c.high; }));
    var rangeLow = Math.min.apply(null, rangeWin.map(function (c) { return c.low; }));
    var eq = (rangeHigh + rangeLow) / 2;
    var pdPct = Math.round((last.close - rangeLow) / Math.max(1e-9, rangeHigh - rangeLow) * 100);

    var levelLabels = [];
    function queueLevelLabel(xPos, yPos, text, color) {
      if (!Number.isFinite(xPos) || !Number.isFinite(yPos) || !text) return;
      if (yPos < plotTop - 2 || yPos > plotTop + plotH + 2) return;
      levelLabels.push({
        x: Math.max(2, Math.min(plotW - 2, xPos)),
        y: Math.max(plotTop + 9, Math.min(plotTop + plotH - 2, yPos)),
        text: text, color: color
      });
    }
    function flushLevelLabels() {
      // Hindari label level saling menimpa: urutkan vertikal lalu beri jarak
      // minimum, sambil tetap berada di dalam area plot.
      levelLabels.sort(function (a, b) { return a.y - b.y; });
      var minGap = 11;
      for (var i = 1; i < levelLabels.length; i += 1) {
        if (levelLabels[i].y - levelLabels[i - 1].y < minGap) {
          levelLabels[i].y = levelLabels[i - 1].y + minGap;
        }
      }
      var overflow = levelLabels.length
        ? levelLabels[levelLabels.length - 1].y - (plotTop + plotH - 2) : 0;
      if (overflow > 0) {
        levelLabels.forEach(function (it) { it.y -= overflow; });
        for (var j = levelLabels.length - 2; j >= 0; j -= 1) {
          if (levelLabels[j + 1].y - levelLabels[j].y < minGap) {
            levelLabels[j].y = levelLabels[j + 1].y - minGap;
          }
        }
      }
      ctx.font = '700 9px system-ui, sans-serif';
      levelLabels.forEach(function (it) {
        if (it.y < plotTop + 8 || it.y > plotTop + plotH) return;
        var w = ctx.measureText(it.text).width;
        var tx = Math.max(2, Math.min(plotW - w - 2, it.x));
        ctx.fillStyle = C.legendBg;
        ctx.fillRect(tx - 2, it.y - 9, w + 4, 11);
        ctx.fillStyle = it.color;
        ctx.textAlign = 'left';
        ctx.fillText(it.text, tx, it.y);
      });
      levelLabels = [];
    }
    function zoneBox(fromIdx, top, bottom, fill, label) {
      if (!Number.isFinite(top) || !Number.isFinite(bottom)) return;
      var yTop = y(Math.max(top, bottom));
      var yBottom = y(Math.min(top, bottom));
      if (yBottom < plotTop || yTop > plotTop + plotH) return;
      var x1 = Math.max(0, Math.min(plotW + 4, x(fromIdx) - step / 2));
      var clippedTop = Math.max(plotTop, yTop);
      var clippedBottom = Math.min(plotTop + plotH, yBottom);
      ctx.fillStyle = fill;
      ctx.fillRect(x1, clippedTop, plotW + 4 - x1,
        Math.max(2, clippedBottom - clippedTop));
      if (label) queueLevelLabel(plotW - 34, clippedTop + 11, label, C.label);
    }
    function levelLine(fromIdx, price, color, dashed, label) {
      if (!Number.isFinite(Number(price))) return;
      var yy = y(Number(price));
      if (yy < plotTop || yy > plotTop + plotH) return;
      var x1 = Math.max(0, Math.min(plotW + 4, x(fromIdx)));
      ctx.strokeStyle = color; ctx.lineWidth = 1;
      ctx.setLineDash(dashed ? [4, 4] : []);
      ctx.beginPath();
      ctx.moveTo(x1, yy);
      ctx.lineTo(plotW + 4, yy);
      ctx.stroke(); ctx.setLineDash([]);
      if (label) {
        queueLevelLabel(x1 + 3, yy - 3, label + ' ' + fmt(price, decimals), color);
      }
    }

    var fvg = null, ob = null;
    if (!miniClean && st.indicators.smc) {
      levelLine(baseIndex, eq, C.crosshair, true,
        'EQ ' + (pdPct >= 50 ? 'PREMIUM' : 'DISCOUNT') + ' ' + pdPct + '%');
      fvg = lastFvg(candles);
      if (fvg && fvg.index >= baseIndex - 5) zoneBox(fvg.index, fvg.top, fvg.bottom, C.zoneGray, 'FVG');
      ob = lastOrderBlock(candles);
      if (ob && ob.index >= baseIndex - 5) zoneBox(ob.index, ob.top, ob.bottom, C.zoneBlue, 'OB');
      var tol = (rangeHigh - rangeLow) * 0.0015;
      var bsl = equalLevels(swings.highs, tol);
      var ssl = equalLevels(swings.lows, tol);
      if (bsl) levelLine(bsl.index, bsl.price, C.lineRed, true, 'BSL');
      if (ssl) levelLine(ssl.index, ssl.price, C.lineRed, true, 'SSL');
      var lastHigh = swings.highs[swings.highs.length - 1];
      var lastLow = swings.lows[swings.lows.length - 1];
      if (lastHigh) levelLine(lastHigh.index, lastHigh.price, C.line, false, 'IDM');
      if (lastLow) levelLine(lastLow.index, lastLow.price, C.line, false, 'ZONA PANTAU');
    }

    // Fibonacci otomatis dari swing terakhir
    if (!miniClean && st.indicators.autofib) {
      var lh = swings.highs[swings.highs.length - 1];
      var ll = swings.lows[swings.lows.length - 1];
      if (lh && ll) {
        var from = lh.index < ll.index ? lh : ll;
        var to = lh.index < ll.index ? ll : lh;
        FIB_LEVELS.forEach(function (lvl) {
          var price = from.price + (to.price - from.price) * lvl;
          var fy = y(price);
          if (fy < plotTop || fy > plotTop + plotH) return;
          ctx.strokeStyle = lvl === 0.618 || lvl === 0.5
            ? 'rgba(255,152,0,0.85)' : 'rgba(120,123,134,0.55)';
          ctx.lineWidth = lvl === 0.618 ? 1.6 : 1;
          ctx.beginPath();
          ctx.moveTo(Math.max(0, Math.min(plotW + 4, x(from.index))), fy);
          ctx.lineTo(plotW + 4, fy);
          ctx.stroke();
          queueLevelLabel(Math.max(2, x(from.index) + 3), fy - 3,
            'FIB ' + lvl.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') +
            ' ' + fmt(price, decimals), C.axisText);
        });
      }
    }

    // Struktur BOS/CHoCH: hanya empat kejadian terlihat terbaru agar label
    // tidak memenuhi chart, dan tidak ada label yang keluar dari plot.
    if (!miniClean && st.indicators.structure) {
      var visibleBreaks = structureBreaks(candles, swings).filter(function (ev) {
        var ex = x(ev.index), ey = y(ev.price);
        return ev.index >= baseIndex && ex >= 0 && ex <= plotW + 4 &&
          ey >= plotTop && ey <= plotTop + plotH;
      }).slice(-4);
      var occupiedLabels = [];
      visibleBreaks.forEach(function (ev) {
        var color = ev.dir > 0 ? C.upText : C.downText;
        var ex = x(ev.index), ey = y(ev.price);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.moveTo(Math.max(0, x(ev.index - 6)), ey);
        ctx.lineTo(Math.min(plotW + 4, ex), ey);
        ctx.stroke(); ctx.setLineDash([]);
        var labelX = Math.max(24, Math.min(plotW - 24, x(ev.index - 3)));
        var labelY = ey + (ev.dir > 0 ? -5 : 13);
        occupiedLabels.forEach(function (used) {
          if (Math.abs(used.x - labelX) < 52 && Math.abs(used.y - labelY) < 12) {
            labelY = used.y + (ev.dir > 0 ? -12 : 12);
          }
        });
        labelY = Math.max(plotTop + 9, Math.min(plotTop + plotH - 2, labelY));
        occupiedLabels.push({ x: labelX, y: labelY });
        ctx.font = '700 9px system-ui, sans-serif';
        var labelW = ctx.measureText(ev.label).width;
        ctx.fillStyle = C.legendBg;
        ctx.fillRect(labelX - labelW / 2 - 2, labelY - 9, labelW + 4, 11);
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.fillText(ev.label, labelX, labelY);
      });
    }

    // Sinyal BUY/SELL: kotak risiko/reward + garis entry/SL/TP + label arah besar.
    // Siklus hidup: selesai (TP3/SL/EXPIRED/TPn SELESAI) tampil pudar berlabel
    // jelas, TP kena ditandai centang, tidak berkedip seolah masih aktif.
    if (!miniClean && sig && Number.isFinite(Number(sig.entry))) {
      var lc = sig.lifecycle || {};
      var lcStatus = lc.status || 'AKTIF';
      var lcDone = /SELESAI|SL KENA|EXPIRED/.test(lcStatus);
      var lcMaxTp = Number(lc.maxTpReached) || 0;
      if (lcDone) { ctx.save(); ctx.globalAlpha = 0.55; }
      var entry = Number(sig.entry), sl = Number(sig.sl), tp2 = Number(sig.tp2 || sig.tp1);
      var sigFrom = Math.max(0, candles.length - 12);
      var sigX = Math.max(0, x(sigFrom));
      function signalBox(otherPrice, fill) {
        if (!Number.isFinite(otherPrice)) return;
        var top = Math.max(plotTop, Math.min(y(entry), y(otherPrice)));
        var bottom = Math.min(plotTop + plotH, Math.max(y(entry), y(otherPrice)));
        if (bottom <= top) return;
        ctx.fillStyle = fill;
        ctx.fillRect(sigX, top, plotW + 4 - sigX, bottom - top);
      }
      signalBox(sl, C.risk);
      signalBox(tp2, C.reward);
      // Garis entry berkedip halus saat harga live mendekati entry (<0,1%).
      var nearEntry = !lcDone && hasLive && Math.abs(livePrice - entry) / entry < 0.001;
      if (nearEntry && y(entry) >= plotTop && y(entry) <= plotTop + plotH) {
        ctx.save();
        ctx.globalAlpha = 0.45 + 0.4 * Math.abs(Math.sin(Date.now() / 280));
        ctx.strokeStyle = '#ff9800'; ctx.lineWidth = 3.4;
        ctx.beginPath(); ctx.moveTo(sigX, y(entry)); ctx.lineTo(plotW + 4, y(entry)); ctx.stroke();
        ctx.restore();
      }
      levelLine(sigFrom, entry, nearEntry ? '#ff9800' : C.line, false,
        (sig.direction || '') + ' ENTRY' + (nearEntry ? ' — harga dekat!' : ''));
      if (Number.isFinite(sl)) levelLine(sigFrom, sl, C.lineRed, false, lcStatus === 'SL KENA' ? 'SL \u2713 KENA' : 'SL');
      if (Number.isFinite(Number(sig.tp1))) levelLine(sigFrom, Number(sig.tp1), C.lastPrice, false, lcMaxTp >= 1 ? 'TP1 \u2713' : 'TP1');
      if (Number.isFinite(tp2)) levelLine(sigFrom, tp2, C.lastPrice, false, lcMaxTp >= 2 ? 'TP2 \u2713' : 'TP2');
      if (Number.isFinite(Number(sig.tp3))) levelLine(sigFrom, Number(sig.tp3), C.lastPrice, true, lcMaxTp >= 3 ? 'TP3 \u2713' : 'TP3');
      // Label arah besar + skor (kiri atas area plot, di bawah legenda indikator).
      var isBuy = String(sig.direction || '').toUpperCase() === 'BUY';
      var scoreTxt = Number.isFinite(Number(sig.score))
        ? ' · Skor ' + Number(sig.score).toFixed(1) + '/10' : '';
      var badge = (isBuy ? 'BUY' : 'SELL') + ' ' + lcStatus + scoreTxt +
        (sig.timeframe ? ' · ' + sig.timeframe : '');
      ctx.font = '800 13px system-ui, sans-serif';
      var bw = ctx.measureText(badge).width + 18;
      ctx.fillStyle = lcDone ? '#5b6472' : (isBuy ? '#1e7d46' : '#c0392b');
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(6, plotTop + 20, bw, 24, 7);
      else ctx.rect(6, plotTop + 20, bw, 24);
      ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left';
      ctx.fillText(badge, 15, plotTop + 37);
      var guide = lcStatus === 'TP1 KENA' ? 'Parsial 50% \u00b7 SL ke BE+biaya \u00b7 runner ke TP2'
        : lcStatus === 'TP2 KENA' ? 'Parsial lagi \u00b7 trailing swing terkonfirmasi'
        : lcDone ? 'Sinyal selesai \u2014 hasil tercatat di jurnal'
        : lcStatus === 'RUNNING' ? 'Berjalan \u00b7 parsial di TP1, BE setelahnya'
        : 'Menunggu entry \u00b7 batal bila TP/SL kena duluan';
      ctx.font = '700 9px system-ui, sans-serif';
      var gw = ctx.measureText(guide).width + 12;
      ctx.fillStyle = C.legendBg;
      ctx.fillRect(6, plotTop + 46, gw, 14);
      ctx.fillStyle = C.label;
      ctx.fillText(guide, 12, plotTop + 56);
      if (lcDone) ctx.restore();
    }

    var indLabels = [];
    // Jenis chart: candle / Heikin Ashi (tampilan) / garis / area.
    // Indikator & zona di atas tetap dari candle asli.
    if (!miniClean && (st.chartType === 'line' || st.chartType === 'area')) {
      ctx.beginPath();
      var lineStarted = false, firstX = null, lastX = null;
      displayVisible.forEach(function (c, i) {
        var cx = x(baseIndex + i);
        if (cx < -step || cx > plotW + step) return;
        if (!lineStarted) { ctx.moveTo(cx, y(c.close)); lineStarted = true; firstX = cx; }
        else ctx.lineTo(cx, y(c.close));
        lastX = cx;
      });
      if (st.chartType === 'area' && lineStarted) {
        ctx.save();
        ctx.lineTo(lastX, plotTop + plotH);
        ctx.lineTo(firstX, plotTop + plotH);
        ctx.closePath();
        ctx.fillStyle = 'rgba(41,98,255,0.18)';
        ctx.fill();
        ctx.restore();
        ctx.beginPath();
        displayVisible.forEach(function (c, i) {
          var cx = x(baseIndex + i);
          if (i === 0) ctx.moveTo(cx, y(c.close)); else ctx.lineTo(cx, y(c.close));
        });
      }
      ctx.strokeStyle = C.lastPrice; ctx.lineWidth = 1.8; ctx.stroke();
    } else {
      displayVisible.forEach(function (c, i) {
        var cx = x(baseIndex + i);
        if (cx < -step || cx > plotW + step) return;
        var up = c.close >= c.open;
        ctx.strokeStyle = C.wick; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(cx, y(c.high)); ctx.lineTo(cx, y(c.low)); ctx.stroke();
        var top = y(Math.max(c.open, c.close));
        var height = Math.max(1, Math.abs(y(c.close) - y(c.open)));
        ctx.fillStyle = up ? C.upFill : C.downFill;
        ctx.strokeStyle = up ? C.upEdge : C.downEdge;
        ctx.fillRect(cx - bodyW / 2, top, bodyW, height);
        ctx.strokeRect(cx - bodyW / 2, top, bodyW, height);
      });
    }
    // Volume bars (hanya bila data volume asli ada, mis. BTC Binance).
    if (!miniClean && st.indicators.volume) {
      var maxVol = 0;
      visible.forEach(function (c) {
        if (Number.isFinite(c.volume) && c.volume > 0) maxVol = Math.max(maxVol, c.volume);
      });
      if (maxVol > 0) {
        var volH = plotH * 0.12;
        visible.forEach(function (c, i) {
          if (!Number.isFinite(c.volume) || c.volume <= 0) return;
          var cx = x(baseIndex + i);
          var h = Math.max(1, c.volume / maxVol * volH);
          ctx.fillStyle = c.close >= c.open ? 'rgba(38,166,154,0.45)' : 'rgba(239,83,80,0.45)';
          ctx.fillRect(cx - bodyW / 2, plotTop + plotH - h, bodyW, h);
        });
        indLabels.push(['VOL', C.axisText]);
      }
    }

    // Indikator overlay
    function drawSeries(series, color, width, yFn, top, height) {
      ctx.strokeStyle = color; ctx.lineWidth = width || 1.4;
      ctx.beginPath();
      var started = false;
      for (var i2 = 0; i2 < visible.length; i2 += 1) {
        var v = series[baseIndex + i2];
        if (!Number.isFinite(v)) { started = false; continue; }
        var px = x(baseIndex + i2), py = yFn(v);
        if (py < top - 6 || py > top + height + 6) { started = false; continue; }
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    var prm = st.params || PARAM_DEFAULTS;
    if (miniClean) {
      // Satu-satunya indikator panel bersih: EMA cepat, tanpa legenda.
      drawSeries(emaSeries(candles, prm.emaFast), IND_COLORS.ema20, 1.2, y, plotTop, plotH);
    } else {
      if (st.indicators.ema20) { drawSeries(emaSeries(candles, prm.emaFast), IND_COLORS.ema20, 1.4, y, plotTop, plotH); indLabels.push(['EMA' + prm.emaFast, IND_COLORS.ema20]); }
      if (st.indicators.ema50) { drawSeries(emaSeries(candles, prm.emaSlow), IND_COLORS.ema50, 1.4, y, plotTop, plotH); indLabels.push(['EMA' + prm.emaSlow, IND_COLORS.ema50]); }
      if (st.indicators.sma50) { drawSeries(smaSeries(candles, prm.sma), IND_COLORS.sma50, 1.4, y, plotTop, plotH); indLabels.push(['SMA' + prm.sma, IND_COLORS.sma50]); }
      if (st.indicators.vwap) { drawSeries(vwapSeries(candles), IND_COLORS.vwap, 1.4, y, plotTop, plotH); var hasVol = candles.some(function (c) { return Number.isFinite(c.volume) && c.volume > 0; }); indLabels.push([hasVol ? 'VWAP' : 'RATA-RATA SESI (TANPA VOLUME)', IND_COLORS.vwap]); }
      if (st.indicators.sessionavg) { drawSeries(sessionAverageSeries(candles), '#f59e0b', 1.4, y, plotTop, plotH); indLabels.push(['RATA SESI', '#f59e0b']); }
    }
    if (!miniClean && st.indicators.bb) {
      var bb = bollingerSeries(candles, prm.bbPeriod, prm.bbDev);
      drawSeries(bb.upper, IND_COLORS.bb, 1, y, plotTop, plotH);
      drawSeries(bb.mid, IND_COLORS.bb, 1, y, plotTop, plotH);
      drawSeries(bb.lower, IND_COLORS.bb, 1, y, plotTop, plotH);
      indLabels.push(['BB ' + prm.bbPeriod + '/' + prm.bbDev, IND_COLORS.bb]);
    }
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.textAlign = 'left';
    var lx = 6;
    indLabels.forEach(function (it) {
      ctx.fillStyle = it[1];
      ctx.fillText(it[0], lx, plotTop + 11);
      lx += ctx.measureText(it[0]).width + 10;
    });

    // Panel bawah (maks 2)
    panels.forEach(function (name, pi) {
      var pTop = plotTop + plotH + 6 + pi * (panelH + 6);
      ctx.strokeStyle = C.grid;
      ctx.strokeRect(0, pTop, plotW + 4, panelH);
      ctx.font = '700 9px system-ui, sans-serif';
      ctx.textAlign = 'left';
      if (name === 'rsi' || name === 'stoch') {
        var series = name === 'rsi'
          ? { a: rsiSeries(candles, prm.rsi), b: null, label: 'RSI ' + prm.rsi, ca: IND_COLORS.rsi, cb: null }
          : (function () {
              var s = stochSeries(candles, 14, 3, 3);
              return { a: s.k, b: s.d, label: 'STOCH 14/3/3', ca: IND_COLORS.stochK, cb: IND_COLORS.stochD };
            })();
        [20, 80].forEach(function (lvl) {
          if (name === 'rsi' && lvl === 20) lvl = 30;
          if (name === 'rsi' && lvl === 80) lvl = 70;
          var ly = pTop + (100 - lvl) / 100 * panelH;
          ctx.strokeStyle = 'rgba(239,83,80,0.45)';
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(plotW + 4, ly); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = C.axisText;
          ctx.font = '9px ui-monospace, monospace';
          ctx.fillText(String(lvl), plotW + 8, ly + 3);
        });
        var yPanel = function (v) { return pTop + (100 - v) / 100 * panelH; };
        drawSeries(series.a, series.ca, 1.4, yPanel, pTop, panelH);
        if (series.b) drawSeries(series.b, series.cb, 1.2, yPanel, pTop, panelH);
        var lastVal = null;
        for (var vi = series.a.length - 1; vi >= 0; vi -= 1) {
          if (Number.isFinite(series.a[vi])) { lastVal = series.a[vi]; break; }
        }
        ctx.fillStyle = series.ca;
        ctx.font = '700 9px system-ui, sans-serif';
        ctx.fillText(series.label + (lastVal !== null
          ? '  ' + lastVal.toFixed(1) : '  data belum cukup'), 6, pTop + 11);
      } else if (name === 'atr') {
        var atrS = atrSeries(candles, prm.atr);
        var aMin = Infinity, aMax = -Infinity;
        visible.forEach(function (_, ia) {
          var av = atrS[baseIndex + ia];
          if (Number.isFinite(av)) { aMin = Math.min(aMin, av); aMax = Math.max(aMax, av); }
        });
        if (!Number.isFinite(aMin)) { aMin = 0; aMax = 1; }
        if (aMax === aMin) { aMax += 1; }
        var aPad = (aMax - aMin) * 0.15;
        aMin = Math.max(0, aMin - aPad); aMax += aPad;
        var yAtr = function (v) { return pTop + (aMax - v) / (aMax - aMin) * panelH; };
        drawSeries(atrS, IND_COLORS.atr, 1.4, yAtr, pTop, panelH);
        var lastAtr = null;
        for (var vai = atrS.length - 1; vai >= 0; vai -= 1) {
          if (Number.isFinite(atrS[vai])) { lastAtr = atrS[vai]; break; }
        }
        ctx.fillStyle = IND_COLORS.atr;
        ctx.font = '700 9px system-ui, sans-serif';
        ctx.fillText('ATR ' + prm.atr + (lastAtr !== null
          ? '  ' + fmt(lastAtr, decimals) : '  data belum cukup'), 6, pTop + 11);
        ctx.fillStyle = C.axisText;
        ctx.font = '9px ui-monospace, monospace';
        ctx.fillText(fmt(aMax, decimals), plotW + 8, pTop + 10);
        ctx.fillText(fmt(aMin, decimals), plotW + 8, pTop + panelH - 2);
      } else if (name === 'macd') {
        var m = macdSeries(candles);
        var mMin = Infinity, mMax = -Infinity;
        visible.forEach(function (_, i3) {
          [m.macd[baseIndex + i3], m.signal[baseIndex + i3], m.hist[baseIndex + i3]]
            .forEach(function (v) {
              if (Number.isFinite(v)) { mMin = Math.min(mMin, v); mMax = Math.max(mMax, v); }
            });
        });
        if (!Number.isFinite(mMin)) { mMin = -1; mMax = 1; }
        if (mMax === mMin) { mMax += 1; mMin -= 1; }
        var yMacd = function (v) { return pTop + (mMax - v) / (mMax - mMin) * panelH; };
        ctx.strokeStyle = C.crosshair;
        ctx.beginPath(); ctx.moveTo(0, yMacd(0)); ctx.lineTo(plotW + 4, yMacd(0)); ctx.stroke();
        visible.forEach(function (_, i4) {
          var hv = m.hist[baseIndex + i4];
          if (!Number.isFinite(hv)) return;
          ctx.fillStyle = hv >= 0 ? 'rgba(38,166,154,0.7)' : 'rgba(239,83,80,0.7)';
          var hx = x(baseIndex + i4);
          ctx.fillRect(hx - bodyW / 2, Math.min(yMacd(0), yMacd(hv)),
            bodyW, Math.max(1, Math.abs(yMacd(hv) - yMacd(0))));
        });
        drawSeries(m.macd, IND_COLORS.macd, 1.4, yMacd, pTop, panelH);
        drawSeries(m.signal, IND_COLORS.macdSignal, 1.2, yMacd, pTop, panelH);
        ctx.fillStyle = IND_COLORS.macd;
        ctx.font = '700 9px system-ui, sans-serif';
        ctx.fillText(m.macd.some(Number.isFinite) ? 'MACD 12/26/9' : 'MACD  data belum cukup', 6, pTop + 11);
      }
    });

    flushLevelLabels();

    // Drawing pengguna
    function idxFloatFromTs(ts) {
      if (!ts || !candles.length) return baseIndex;
      if (ts <= candles[0].ts) {
        var s0 = candles.length > 1 && candles[1].ts && candles[0].ts
          ? candles[1].ts - candles[0].ts : 900000;
        return (ts - candles[0].ts) / s0;
      }
      for (var i5 = 1; i5 < candles.length; i5 += 1) {
        if (candles[i5].ts >= ts) {
          var span = candles[i5].ts - candles[i5 - 1].ts || 1;
          return (i5 - 1) + (ts - candles[i5 - 1].ts) / span;
        }
      }
      var n = candles.length;
      var sMs = n > 1 ? (candles[n - 1].ts - candles[n - 2].ts || 900000) : 900000;
      return (n - 1) + (ts - candles[n - 1].ts) / sMs;
    }
    function ptX(pt) { return x(idxFloatFromTs(pt.ts)); }
    function drawOne(d, previewTo) {
      if (!validDrawing(d)) return;
      var sel = d.id && d.id === st.selectedId;
      ctx.strokeStyle = sel ? C.selected : C.draw;
      ctx.fillStyle = sel ? C.selected : C.draw;
      ctx.lineWidth = sel ? 2.2 : 1.6;
      var a = d.points && d.points[0];
      var b = (d.points && d.points[1]) || previewTo;
      if (!a) return;
      if (d.type === 'hline') {
        if (y(a.price) < plotTop || y(a.price) > plotTop + plotH) return;
        ctx.beginPath(); ctx.moveTo(0, y(a.price)); ctx.lineTo(plotW + 4, y(a.price)); ctx.stroke();
        ctx.font = '700 9px ui-monospace, monospace'; ctx.textAlign = 'left';
        ctx.fillText(fmt(a.price, decimals) + (d.alert && d.alert.active ? '  ALERT AKTIF' : ''), 6, y(a.price) - 3);
      } else if (d.type === 'vline') {
        if (ptX(a) < 0 || ptX(a) > plotW + 4) return;
        ctx.beginPath(); ctx.moveTo(ptX(a), plotTop); ctx.lineTo(ptX(a), plotTop + totalPlotH); ctx.stroke();
        ctx.font = '700 9px ui-monospace, monospace'; ctx.textAlign = 'left';
        ctx.fillText(fmtTimeWIB(a.ts), ptX(a) + 4, plotTop + 11);
      } else if (d.type === 'text') {
        if (ptX(a) < 0 || ptX(a) > plotW || y(a.price) < plotTop ||
            y(a.price) > plotTop + plotH) return;
        ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(String(d.text || '').slice(0, 60),
          Math.max(2, Math.min(plotW - 40, ptX(a))), y(a.price));
      } else if (d.type === 'pricelabel') {
        ctx.beginPath(); ctx.moveTo(ptX(a), y(a.price)); ctx.lineTo(plotW + 4, y(a.price)); ctx.stroke();
        ctx.fillRect(plotW + 5, y(a.price) - 9, axisW - 4, 18);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 10px ui-monospace, monospace'; ctx.textAlign = 'left';
        ctx.fillText(fmt(a.price, decimals), plotW + 8, y(a.price) + 3.5);
      } else if (!b) {
        ctx.beginPath(); ctx.arc(ptX(a), y(a.price), 3, 0, Math.PI * 2); ctx.fill();
      } else if (d.type === 'trend' || d.type === 'arrow' || d.type === 'ray') {
        var x2 = ptX(b), y2 = y(b.price);
        if (d.type === 'ray') {
          var dxr = x2 - ptX(a), dyr = y2 - y(a.price);
          var tEnd = dxr !== 0 ? (plotW + 4 - ptX(a)) / dxr : 0;
          if (tEnd > 1) { x2 = plotW + 4; y2 = y(a.price) + dyr * tEnd; }
        }
        ctx.beginPath(); ctx.moveTo(ptX(a), y(a.price)); ctx.lineTo(x2, y2); ctx.stroke();
        if (d.type === 'arrow') {
          var ang = Math.atan2(y2 - y(a.price), x2 - ptX(a));
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - 10 * Math.cos(ang - 0.42), y2 - 10 * Math.sin(ang - 0.42));
          ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - 10 * Math.cos(ang + 0.42), y2 - 10 * Math.sin(ang + 0.42));
          ctx.stroke();
        }
      } else if (d.type === 'rect' || d.type === 'ellipse') {
        var rx1 = Math.min(ptX(a), ptX(b)), rx2 = Math.max(ptX(a), ptX(b));
        var ry1 = Math.min(y(a.price), y(b.price)), ry2 = Math.max(y(a.price), y(b.price));
        ctx.fillStyle = sel ? 'rgba(255,152,0,0.16)' : C.zoneBlue;
        if (d.type === 'rect') {
          ctx.fillRect(rx1, ry1, rx2 - rx1, ry2 - ry1);
          ctx.strokeRect(rx1, ry1, rx2 - rx1, ry2 - ry1);
        } else {
          ctx.beginPath();
          ctx.ellipse((rx1 + rx2) / 2, (ry1 + ry2) / 2,
            Math.max(2, (rx2 - rx1) / 2), Math.max(2, (ry2 - ry1) / 2), 0, 0, Math.PI * 2);
          ctx.fill(); ctx.stroke();
        }
      } else if (d.type === 'fib' || d.type === 'fibext') {
        var levels = d.type === 'fib' ? FIB_LEVELS : FIB_EXT_LEVELS;
        var fx1 = Math.min(ptX(a), ptX(b)), fx2 = Math.max(ptX(a), ptX(b));
        levels.forEach(function (lvl) {
          var price = a.price + (b.price - a.price) * lvl;
          if (y(price) < plotTop || y(price) > plotTop + plotH) return;
          ctx.strokeStyle = sel ? C.selected : C.crosshair;
          ctx.lineWidth = lvl === 0.618 || lvl === 0.5 ? 1.7 : 1;
          ctx.beginPath(); ctx.moveTo(fx1, y(price)); ctx.lineTo(fx2, y(price)); ctx.stroke();
          ctx.fillStyle = sel ? C.selected : C.draw;
          ctx.font = '700 9px ui-monospace, monospace'; ctx.textAlign = 'left';
          ctx.fillText(lvl.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') +
            '  ' + fmt(price, decimals), Math.max(2, Math.min(plotW - 76, fx2 + 4)), y(price) + 3);
        });
        ctx.strokeStyle = sel ? C.selected : C.draw;
        ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(ptX(a), y(a.price)); ctx.lineTo(ptX(b), y(b.price)); ctx.stroke();
        ctx.setLineDash([]);
      } else if (d.type === 'channel') {
        var cPt = d.points[2] || previewTo;
        ctx.beginPath(); ctx.moveTo(ptX(a), y(a.price)); ctx.lineTo(ptX(b), y(b.price)); ctx.stroke();
        if (cPt) {
          var dPt = channelFourth(a, b, cPt);
          ctx.fillStyle = sel ? 'rgba(255,152,0,0.14)' : C.zoneBlue;
          ctx.beginPath();
          ctx.moveTo(ptX(a), y(a.price)); ctx.lineTo(ptX(b), y(b.price));
          ctx.lineTo(ptX(dPt), y(dPt.price)); ctx.lineTo(ptX(cPt), y(cPt.price));
          ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(ptX(cPt), y(cPt.price)); ctx.lineTo(ptX(dPt), y(dPt.price)); ctx.stroke();
          ctx.setLineDash([3, 4]);
          ctx.beginPath();
          ctx.moveTo((ptX(a) + ptX(cPt)) / 2, (y(a.price) + y(cPt.price)) / 2);
          ctx.lineTo((ptX(b) + ptX(dPt)) / 2, (y(b.price) + y(dPt.price)) / 2);
          ctx.stroke(); ctx.setLineDash([]);
        }
        if (d.locked) {
          ctx.fillStyle = sel ? C.selected : C.draw;
          ctx.font = '700 9px system-ui, sans-serif'; ctx.textAlign = 'left';
          ctx.fillText('TERKUNCI', ptX(a) + 4, y(a.price) - 4);
        }
      } else if (d.type === 'measure') {
        var mx1 = ptX(a), mx2 = ptX(b), my1 = y(a.price), my2 = y(b.price);
        ctx.fillStyle = b.price >= a.price ? 'rgba(38,166,154,0.16)' : 'rgba(239,83,80,0.16)';
        ctx.fillRect(Math.min(mx1, mx2), Math.min(my1, my2),
          Math.abs(mx2 - mx1), Math.abs(my2 - my1));
        ctx.strokeRect(Math.min(mx1, mx2), Math.min(my1, my2),
          Math.abs(mx2 - mx1), Math.abs(my2 - my1));
        var dPrice = b.price - a.price;
        var dPct = a.price ? dPrice / a.price * 100 : 0;
        var dCandles = Math.abs(Math.round(idxFloatFromTs(b.ts) - idxFloatFromTs(a.ts)));
        var label = (dPrice >= 0 ? '+' : '') + fmt(dPrice, decimals) +
          ' (' + (dPct >= 0 ? '+' : '') + dPct.toFixed(2) + '%) · ' +
          Math.abs(dPrice / pipSize).toFixed(1) + ' pips · ' + dCandles + ' candle';
        ctx.font = '700 10px ui-monospace, monospace';
        var mw = ctx.measureText(label).width + 12;
        var mtx = Math.max(2, Math.min(plotW - mw, (mx1 + mx2) / 2 - mw / 2));
        var mty = Math.min(my1, my2) - 24;
        if (mty < plotTop) mty = Math.max(my1, my2) + 6;
        ctx.fillStyle = C.draw;
        ctx.fillRect(mtx, mty, mw, 18);
        ctx.fillStyle = C.bg; ctx.textAlign = 'center';
        ctx.fillText(label, mtx + mw / 2, mty + 12.5);
      }
    }
    if (!opts.mini && !opts.hideDrawings) st.drawings.forEach(function (d) {
      drawOne(d, null);
      if (d.locked && d.type !== 'channel' && d.points[0]) {
        ctx.fillStyle = d.id === st.selectedId ? C.selected : C.axisText;
        ctx.font = '700 8px system-ui, sans-serif'; ctx.textAlign = 'left';
        ctx.fillText('TERKUNCI', Math.max(2, ptX(d.points[0]) + 4), y(d.points[0].price) - 4);
      }
    });
    // Pegangan edit drawing terpilih (seret ujung / badan).
    var selDraw = st.drawings.filter(function (d) { return d.id === st.selectedId; })[0];
    if (!opts.mini && selDraw && st.tool === 'cursor') {
      selDraw.points.forEach(function (pt) {
        ctx.fillStyle = C.bg; ctx.strokeStyle = C.selected; ctx.lineWidth = 2;
        if (selDraw.locked) {
          ctx.fillRect(ptX(pt) - 5, y(pt.price) - 5, 10, 10);
          ctx.strokeRect(ptX(pt) - 5, y(pt.price) - 5, 10, 10);
        } else {
          ctx.beginPath(); ctx.arc(ptX(pt), y(pt.price), 6, 0, Math.PI * 2);
          ctx.fill(); ctx.stroke();
        }
      });
    }
    if (!opts.mini && st.pendingPoints && st.pendingPoints.length) {
      drawOne({ type: st.tool, points: st.pendingPoints.slice() },
        st.crosshair ? st.crosshair.point : null);
    } else if (!opts.mini && st.pending && st.crosshair) {
      drawOne({ type: st.tool, points: [st.pending] }, st.crosshair.point);
    } else if (!opts.mini && st.pending) {
      drawOne({ type: st.tool, points: [st.pending] }, null);
    }

    // Crosshair
    if (!miniClean && st.crosshair) {
      var ch = st.crosshair;
      var chIdx = Math.max(0, Math.min(candles.length - 1, Math.round(ch.idxFloat)));
      var chCandle = candles[chIdx];
      var chX = x(chIdx);
      ctx.strokeStyle = C.crosshair; ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(chX, plotTop); ctx.lineTo(chX, plotTop + totalPlotH); ctx.stroke();
      if (ch.y >= plotTop && ch.y <= plotTop + plotH) {
        ctx.beginPath(); ctx.moveTo(0, ch.y); ctx.lineTo(plotW + 4, ch.y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = C.draw;
        ctx.fillRect(plotW + 5, ch.y - 9, axisW - 4, 18);
        ctx.fillStyle = C.bg;
        ctx.font = '700 10px ui-monospace, monospace'; ctx.textAlign = 'left';
        ctx.fillText(fmt(ch.point.price, decimals), plotW + 8, ch.y + 3.5);
      } else ctx.setLineDash([]);
      if (chCandle.ts) {
        var timeLabel = fmtTimeWIB(chCandle.ts);
        ctx.font = '700 9px ui-monospace, monospace';
        var tw = ctx.measureText(timeLabel).width + 10;
        var tx = Math.max(0, Math.min(plotW - tw, chX - tw / 2));
        ctx.fillStyle = C.draw;
        ctx.fillRect(tx, cssH - 20, tw, 15);
        ctx.fillStyle = C.bg; ctx.textAlign = 'center';
        ctx.fillText(timeLabel, tx + tw / 2, cssH - 9);
      }
      var chg = chCandle.open ? (chCandle.close - chCandle.open) / chCandle.open * 100 : 0;
      var legend = pair + ' ' + tf + '  O ' + fmt(chCandle.open, decimals) +
        '  H ' + fmt(chCandle.high, decimals) + '  L ' + fmt(chCandle.low, decimals) +
        '  C ' + fmt(chCandle.close, decimals) +
        '  ' + (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%';
      ctx.font = '700 10px ui-monospace, monospace';
      var lw = ctx.measureText(legend).width + 14;
      ctx.fillStyle = C.legendBg;
      ctx.fillRect(4, plotTop + 48, Math.min(lw, plotW), 18);
      ctx.fillStyle = chg >= 0 ? C.upText : C.downText;
      ctx.textAlign = 'left';
      ctx.fillText(legend, 11, plotTop + 61);
    }

    // Garis + label harga LIVE aplikasi (fallback: close candle terakhir).
    var shownPrice = hasLive ? livePrice : last.close;
    var tickColor = st.liveDir > 0 ? '#26a69a' : (st.liveDir < 0 ? '#ef5350' : C.lastPrice);
    ctx.strokeStyle = tickColor;
    ctx.lineWidth = miniClean ? 1 : 1.2;
    ctx.setLineDash([3, 4]);
    var liveLineY = Math.max(plotTop, Math.min(plotTop + plotH, y(shownPrice)));
    ctx.beginPath(); ctx.moveTo(0, liveLineY); ctx.lineTo(plotW + 4, liveLineY); ctx.stroke();
    ctx.setLineDash([]);
    var tfMs = TF_MS[tf] || 900000;
    var countdown = '';
    if (last.ts) {
      var remainingMs = last.ts + tfMs - Date.now();
      if (remainingMs > 0 && remainingMs <= tfMs + 60000) {
        countdown = fmtCountdown(remainingMs);
      } else if (remainingMs <= 0) {
        // Candle terakhir sudah melewati periodenya (mis. feed hanya memberi
        // candle tertutup): tampilkan umur candle, jangan 00:00 menyesatkan.
        var candleAgeMin = Math.floor((Date.now() - last.ts) / 60000);
        countdown = 'data ' + (candleAgeMin < 60
          ? candleAgeMin + 'm' : Math.floor(candleAgeMin / 60) + 'j');
      } else {
        countdown = 'cek waktu';
      }
    }
    if (miniClean) countdown = '';
    var labelH = miniClean ? 14 : (countdown ? 29 : 18);
    var shownY = y(shownPrice);
    var labelY = Math.max(plotTop, Math.min(plotTop + plotH - labelH, shownY - labelH / 2));
    ctx.fillStyle = tickColor;
    ctx.fillRect(plotW + 5, labelY, axisW - 4, labelH);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 ' + (miniClean ? '8.5px' : '10px') + ' ui-monospace, monospace'; ctx.textAlign = 'left';
    ctx.fillText(miniClean ? fmtCompact(shownPrice, decimals) : fmt(shownPrice, decimals),
      plotW + 7, labelY + (miniClean ? 10 : 12));
    if (countdown) {
      ctx.font = '600 9px ui-monospace, monospace';
      ctx.fillText(countdown, plotW + 8, labelY + 24);
    }
    if (!miniClean && liveOutsideScale) {
      ctx.fillStyle = tickColor;
      ctx.font = '700 9px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(shownPrice > maxP ? 'harga di atas skala' : 'harga di bawah skala',
        plotW, shownPrice > maxP ? plotTop + 10 : plotTop + plotH - 4);
    }

    // Sumbu waktu: panel bersih tepat 2 label (awal & akhir yang terlihat);
    // chart utama/lengkap dibatasi lebar piksel agar tidak bertumpuk.
    ctx.fillStyle = C.axisText;
    ctx.font = (miniClean ? '8.5px' : '9px') + ' ui-monospace, monospace';
    ctx.textAlign = 'center';
    function timeAxisText(cnd) {
      var dd = new Date(cnd.ts + 7 * 3600 * 1000);
      var txt = String(dd.getUTCHours()).padStart(2, '0') + ':' +
        String(dd.getUTCMinutes()).padStart(2, '0');
      if (tf === 'H4' || tf === 'D1' || tf === 'W1' || tf === 'MN1' || tf === '1Y' ||
          dd.getUTCHours() === 0) {
        txt = String(dd.getUTCDate()).padStart(2, '0') + '/' +
          String(dd.getUTCMonth() + 1).padStart(2, '0') + ' ' + txt;
      }
      return txt;
    }
    if (miniClean) {
      var timed = visible.map(function (cnd, i) { return { cnd: cnd, i: i }; })
        .filter(function (it) { return it.cnd.ts; });
      if (timed.length) {
        var picks = timed.length === 1 ? [timed[0]] : [timed[0], timed[timed.length - 1]];
        picks.forEach(function (it, pi) {
          var labelX = Math.max(22, Math.min(plotW - 22, x(baseIndex + it.i)));
          // Pada panel sangat sempit, jaga dua label tetap terpisah.
          if (pi === 1) labelX = Math.max(labelX, 58);
          ctx.fillText(timeAxisText(it.cnd), labelX, cssH - 6);
        });
      }
    } else {
      var timeLabelGap = (tf === 'H4' || tf === 'D1') ? 78 : 54;
      var maxTimeLabels = Math.max(2, Math.floor(plotW / timeLabelGap));
      var timeStride = Math.max(1, Math.ceil(visible.length / maxTimeLabels));
      var lastLabelX = -Infinity;
      for (var t = 0; t < visible.length; t += timeStride) {
        var cnd = visible[t];
        if (!cnd.ts) continue;
        var labelX = x(baseIndex + t);
        if (labelX < 24 || labelX > plotW - 20) continue;
        if (labelX - lastLabelX < timeLabelGap - 4) continue;
        ctx.fillText(timeAxisText(cnd), labelX, cssH - 6);
        lastLabelX = labelX;
      }
    }
    canvas._liamGeom = {
      plotW: plotW, plotTop: plotTop, plotH: plotH, totalPlotH: totalPlotH,
      minP: minP, maxP: maxP, baseIndex: baseIndex, startFloat: startFloat,
      step: step, cssW: cssW, cssH: cssH, decimals: decimals, axisW: axisW
    };
    canvas._liamLast = { candles: candles, fullCandles: fullCandles, opts: opts };
    attachGestures(canvas);
    return { ok: true, count: candles.length, fvg: fvg, ob: ob, pdPct: pdPct, miniClean: miniClean };
  }

  // ---------- Gestur ala TradingView ----------
  function attachGestures(canvas) {
    if (canvas._liamGestures) return;
    canvas._liamGestures = true;
    canvas.style.touchAction = 'none';
    var pointers = {};
    var pinch = null;      // {dist, midX, count, offset}
    var drag = null;       // {mode:'pan'|'price'|'time', startX,startY, view snapshot, lastX,lastY, vel}
    var downPos = null, downTime = 0, moved = false;
    var editDrag = null; // {id, handleIndex|null, startPoint, origPoints}
    var rafPending = false, momentumId = null;

    function rerender() {
      if (rafPending) return;
      rafPending = true;
      var run = function () {
        rafPending = false;
        var last = canvas._liamLast;
        if (last) render(canvas, last.fullCandles || last.candles, last.opts);
      };
      if (global.requestAnimationFrame) global.requestAnimationFrame(run);
      else run();
    }
    function posOf(e) {
      var rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }
    function view() {
      if (!canvas._liamView) canvas._liamView = defaultView();
      return canvas._liamView;
    }
    function pointAt(pos) {
      var g = canvas._liamGeom, last = canvas._liamLast;
      if (!g || !last) return null;
      var candles = last.candles;
      var idxFloat = g.startFloat + (pos.x - 4) / g.step - 0.5;
      idxFloat = Math.max(-80, Math.min(candles.length + 80, idxFloat));
      var price = g.maxP - (pos.y - g.plotTop) / g.plotH * (g.maxP - g.minP);
      var i0 = Math.max(0, Math.min(candles.length - 2, Math.floor(idxFloat)));
      var ts = null;
      if (candles[i0] && candles[i0].ts) {
        var nextTs = candles[i0 + 1] && candles[i0 + 1].ts
          ? candles[i0 + 1].ts : candles[i0].ts + 900000;
        // Ekstrapolasi jujur ke area kosong kiri/kanan memakai jarak candle terakhir.
        ts = Math.round(candles[i0].ts + (nextTs - candles[i0].ts) * (idxFloat - i0));
      }
      var stM = chartState(canvas);
      if (stM.magnet && (stM.tool !== 'cursor' || editDrag) && candles.length) {
        var nearIdx = Math.max(0, Math.min(candles.length - 1, Math.round(idxFloat)));
        var nc = candles[nearIdx];
        if (nc && Math.abs(pos.x - (4 + (nearIdx - g.startFloat + 0.5) * g.step)) <= Math.max(18, g.step)) {
          var fields = ['open', 'high', 'low', 'close'];
          var best = null, bestDist = 19;
          fields.forEach(function (f) {
            var fy = g.plotTop + (g.maxP - nc[f]) / (g.maxP - g.minP) * g.plotH;
            var dist = Math.abs(pos.y - fy);
            if (dist < bestDist) { bestDist = dist; best = nc[f]; }
          });
          if (best !== null) { price = best; ts = nc.ts || ts; idxFloat = nearIdx; }
        }
      }
      return { idxFloat: idxFloat, point: { ts: ts, price: price } };
    }
    function updateCrosshair(pos) {
      var at = pointAt(pos);
      if (!at) return;
      chartState(canvas).crosshair =
        { x: pos.x, y: pos.y, idxFloat: at.idxFloat, point: at.point };
    }
    function saveDrawings() {
      var st = chartState(canvas);
      if (st.key) saveJSON(st.key, st.drawings);
    }
    function zoomAt(centerX, factor) {
      // factor <1 zoom-in (candle lebih sedikit), berpusat di centerX.
      var g = canvas._liamGeom, v = view();
      if (!g) return;
      var candles = canvas._liamLast.candles;
      var idxAtCenter = g.startFloat + (centerX - 4) / g.step;
      var newCount = Math.max(12, Math.min(candles.length + 60, v.count * factor));
      var ratio = (centerX - 4) / g.plotW;
      var newStart = idxAtCenter - ratio * newCount;
      v.count = newCount;
      v.offset = candles.length - (newStart + newCount);
    }
    function distToSegment(px, py, x1, y1, x2, y2) {
      var dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1;
      var t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }
    function hitTest(pos) {
      var st = chartState(canvas), g = canvas._liamGeom, last = canvas._liamLast;
      if (!g || !last) return null;
      function px(pt) {
        var candles = last.candles, idx = g.baseIndex;
        if (pt.ts && candles.length) {
          var n = candles.length;
          var stepMs = n > 1 && candles[n - 1].ts && candles[n - 2].ts
            ? (candles[n - 1].ts - candles[n - 2].ts || 900000) : 900000;
          if (pt.ts <= candles[0].ts) {
            idx = (pt.ts - candles[0].ts) / stepMs;
          } else if (pt.ts >= candles[n - 1].ts) {
            idx = (n - 1) + (pt.ts - candles[n - 1].ts) / stepMs;
          } else {
            for (var i = 1; i < n; i += 1) {
              if (candles[i].ts >= pt.ts) {
                var span = candles[i].ts - candles[i - 1].ts || 1;
                idx = (i - 1) + (pt.ts - candles[i - 1].ts) / span;
                break;
              }
            }
          }
        }
        return {
          x: 4 + (idx - g.startFloat + 0.5) * g.step,
          y: g.plotTop + (g.maxP - pt.price) / (g.maxP - g.minP) * g.plotH
        };
      }
      for (var i = st.drawings.length - 1; i >= 0; i -= 1) {
        var d = st.drawings[i], a = px(d.points[0]);
        if (d.type === 'hline' || d.type === 'pricelabel') {
          if (Math.abs(pos.y - a.y) < 10) return d.id;
        } else if (d.type === 'vline') {
          if (Math.abs(pos.x - a.x) < 10) return d.id;
        } else if (d.type === 'text') {
          if (Math.hypot(pos.x - a.x, pos.y - a.y) < 26) return d.id;
        } else if (d.type === 'channel' && d.points[2]) {
          var b0 = px(d.points[1]), c0 = px(d.points[2]);
          var d0 = px(channelFourth(d.points[0], d.points[1], d.points[2]));
          if (distToSegment(pos.x, pos.y, a.x, a.y, b0.x, b0.y) < 12 ||
              distToSegment(pos.x, pos.y, c0.x, c0.y, d0.x, d0.y) < 12) return d.id;
        } else if (d.points[1]) {
          var b = px(d.points[1]);
          if (d.type === 'rect' || d.type === 'ellipse' || d.type === 'measure') {
            if (pos.x >= Math.min(a.x, b.x) - 6 && pos.x <= Math.max(a.x, b.x) + 6 &&
                pos.y >= Math.min(a.y, b.y) - 6 && pos.y <= Math.max(a.y, b.y) + 6) return d.id;
          } else if (distToSegment(pos.x, pos.y, a.x, a.y, b.x, b.y) < 12) {
            return d.id;
          } else if (d.type === 'fib' || d.type === 'fibext') {
            var levels = d.type === 'fib' ? FIB_LEVELS : FIB_EXT_LEVELS;
            var hit = levels.some(function (lvl) {
              var ly = a.y + (b.y - a.y) * lvl;
              return Math.abs(pos.y - ly) < 8 &&
                pos.x >= Math.min(a.x, b.x) - 6 && pos.x <= Math.max(a.x, b.x) + 60;
            });
            if (hit) return d.id;
          }
        }
      }
      return null;
    }
    function pointPx(pt) {
      var g = canvas._liamGeom, last = canvas._liamLast;
      if (!g || !last) return { x: 0, y: 0 };
      var candles = last.candles, idx = g.baseIndex;
      if (pt.ts && candles.length) {
        var n = candles.length;
        var stepMs = n > 1 && candles[n - 1].ts && candles[n - 2].ts
          ? (candles[n - 1].ts - candles[n - 2].ts || 900000) : 900000;
        if (pt.ts <= candles[0].ts) idx = (pt.ts - candles[0].ts) / stepMs;
        else if (pt.ts >= candles[n - 1].ts) idx = (n - 1) + (pt.ts - candles[n - 1].ts) / stepMs;
        else {
          for (var i = 1; i < n; i += 1) {
            if (candles[i].ts >= pt.ts) {
              var span = candles[i].ts - candles[i - 1].ts || 1;
              idx = (i - 1) + (pt.ts - candles[i - 1].ts) / span;
              break;
            }
          }
        }
      }
      return {
        x: 4 + (idx - g.startFloat + 0.5) * g.step,
        y: g.plotTop + (g.maxP - pt.price) / (g.maxP - g.minP) * g.plotH
      };
    }
    function hitInfo(pos) {
      var st = chartState(canvas);
      for (var i = st.drawings.length - 1; i >= 0; i -= 1) {
        var d = st.drawings[i];
        for (var j = 0; j < d.points.length; j += 1) {
          var pp = pointPx(d.points[j]);
          if (Math.hypot(pos.x - pp.x, pos.y - pp.y) <= 18) {
            return { id: d.id, handleIndex: j };
          }
        }
      }
      var bodyId = hitTest(pos);
      return bodyId ? { id: bodyId, handleIndex: null } : null;
    }
    function handleDrawTap(pos) {
      var st = chartState(canvas);
      var at = pointAt(pos);
      if (!at || !at.point.ts) return;
      var tool = st.tool;
      function pushDrawing(extra) {
        var d = Object.assign(
          { id: 'd' + Date.now() + Math.floor(Math.random() * 999), type: tool,
            locked: false, updatedAt: Date.now() }, extra);
        st.drawings.push(d);
        st.selectedId = d.id;
        saveDrawings();
      }
      if (ONE_POINT[tool]) {
        if (tool === 'text') {
          if (global.olfPrompt) {
            var atPoint = at.point;
            global.olfPrompt('Tulis teks untuk label di titik ini.', {
              title: 'Teks Label', placeholder: 'Teks label', icon: 'edit', okText: 'Pasang'
            }).then(function (text) {
              if (text && text.trim()) {
                pushDrawing({ points: [atPoint], text: text.trim().slice(0, 60) });
                rerender();
              }
            });
          }
        } else {
          pushDrawing({ points: [at.point] });
        }
      } else if (THREE_POINT[tool]) {
        st.pendingPoints = (st.pendingPoints || []).concat([at.point]);
        st.pending = st.pendingPoints[0];
        if (st.pendingPoints.length >= 3) {
          pushDrawing({ points: st.pendingPoints.slice(0, 3) });
          st.pendingPoints = []; st.pending = null;
        }
      } else if (!st.pending) {
        st.pending = at.point;
        st.pendingPoints = [at.point];
      } else {
        pushDrawing({ points: [st.pending, at.point] });
        st.pending = null; st.pendingPoints = [];
      }
      rerender();
    }

    canvas.addEventListener('pointerdown', function (e) {
      if (momentumId) { cancelAnimationFrame(momentumId); momentumId = null; }
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      pointers[e.pointerId] = posOf(e);
      var pos = pointers[e.pointerId];
      downPos = pos; downTime = Date.now(); moved = false;
      updateCrosshair(pos);
      var g = canvas._liamGeom, st = chartState(canvas);
      var ids = Object.keys(pointers);
      if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        pinch = {
          dist: Math.hypot(a.x - b.x, a.y - b.y),
          midX: (a.x + b.x) / 2, count: view().count, offset: view().offset
        };
        drag = null;
      } else if (g && pos.x > g.plotW + 4) {
        drag = { mode: 'price', startY: pos.y, scale: view().priceScale,
          center: (g.minP + g.maxP) / 2 };
      } else if (g && pos.y > g.plotTop + g.totalPlotH) {
        drag = { mode: 'time', startX: pos.x, count: view().count, offset: view().offset };
      } else if (st.tool !== 'cursor') {
        drag = null;
        handleDrawTap(pos);
      } else {
        var hit = hitInfo(pos);
        if (hit) {
          st.selectedId = hit.id;
          var target = st.drawings.filter(function (d) { return d.id === hit.id; })[0];
          if (target && target.locked) { editDrag = null; drag = null; rerender(); return; }
          var at0 = pointAt(pos);
          editDrag = {
            id: hit.id, handleIndex: hit.handleIndex,
            startPoint: at0 ? at0.point : null,
            origPoints: target ? target.points.map(function (pt) {
              return { ts: pt.ts, price: pt.price };
            }) : []
          };
          drag = null;
        } else {
          drag = { mode: 'pan', lastX: pos.x, lastY: pos.y, vel: 0, lastT: Date.now() };
        }
        rerender();
      }
    });

    canvas.addEventListener('pointermove', function (e) {
      var pos = posOf(e);
      updateCrosshair(pos);
      if (!pointers[e.pointerId]) { rerender(); return; }
      pointers[e.pointerId] = pos;
      if (downPos && Math.hypot(pos.x - downPos.x, pos.y - downPos.y) > 6) moved = true;
      var ids = Object.keys(pointers), v = view(), g = canvas._liamGeom;
      if (ids.length === 2 && pinch) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var dist = Math.hypot(a.x - b.x, a.y - b.y);
        var midX = (a.x + b.x) / 2;
        if (pinch.dist > 0 && dist > 0) {
          v.count = pinch.count; v.offset = pinch.offset;
          zoomAt(midX, pinch.dist / dist);
        }
        rerender();
      } else if (drag && drag.mode === 'price') {
        var dy = pos.y - drag.startY;
        v.priceScale = Math.max(0.2, Math.min(8, drag.scale * Math.exp(dy / 140)));
        v.priceCenter = drag.center;
        rerender();
      } else if (drag && drag.mode === 'time' && g) {
        var dxT = pos.x - drag.startX;
        v.count = drag.count; v.offset = drag.offset;
        zoomAt(g.plotW, Math.exp(dxT / 160));
        rerender();
      } else if (editDrag && moved) {
        var stE = chartState(canvas);
        var targetE = stE.drawings.filter(function (d) { return d.id === editDrag.id; })[0];
        var atE = pointAt(pos);
        if (targetE && atE && editDrag.startPoint) {
          if (editDrag.handleIndex !== null) {
            targetE.points[editDrag.handleIndex] = atE.point;
          } else {
            var dPrice = atE.point.price - editDrag.startPoint.price;
            var dTs = (atE.point.ts || 0) - (editDrag.startPoint.ts || 0);
            targetE.points = editDrag.origPoints.map(function (pt) {
              return {
                ts: targetE.type === 'hline' ? pt.ts : (pt.ts ? pt.ts + dTs : pt.ts),
                price: targetE.type === 'vline' ? pt.price : pt.price + dPrice
              };
            });
          }
        }
        rerender();
      } else if (drag && drag.mode === 'pan' && g) {
        var dx = pos.x - drag.lastX;
        var now = Date.now();
        var dt = Math.max(1, now - drag.lastT);
        drag.vel = dx / dt; // px per ms
        drag.lastT = now;
        v.offset += dx / g.step;
        drag.lastX = pos.x; drag.lastY = pos.y;
        rerender();
      } else {
        rerender();
      }
    });

    function release(e) {
      var st = chartState(canvas);
      var wasSingle = Object.keys(pointers).length === 1;
      var pos = posOf(e);
      delete pointers[e.pointerId];
      if (Object.keys(pointers).length < 2) pinch = null;
      if (editDrag && moved) {
        var edited = st.drawings.filter(function (d) { return d.id === editDrag.id; })[0];
        if (edited) edited.updatedAt = Date.now();
        saveDrawings();
        rerender();
      } else if (st.tool === 'cursor' && wasSingle && !moved && downPos &&
          Date.now() - downTime < 400) {
        st.selectedId = hitTest(pos);
        rerender();
      } else if (drag && drag.mode === 'pan' && Math.abs(drag.vel) > 0.25 && moved) {
        // Momentum ringan
        var vel = drag.vel, g = canvas._liamGeom;
        var stepFn = function () {
          vel *= 0.92;
          if (Math.abs(vel) < 0.02 || !g) { momentumId = null; return; }
          view().offset += vel * 16 / g.step;
          rerender();
          momentumId = requestAnimationFrame(stepFn);
        };
        momentumId = requestAnimationFrame(stepFn);
      }
      if (Object.keys(pointers).length === 0) { drag = null; downPos = null; editDrag = null; }
    }
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', function (e) {
      if (!pointers[e.pointerId]) {
        chartState(canvas).crosshair = null;
        rerender();
      }
    });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var pos = posOf(e);
      zoomAt(pos.x, e.deltaY < 0 ? 0.88 : 1.14);
      rerender();
    }, { passive: false });
    canvas.addEventListener('dblclick', function (e) {
      var pos = posOf(e), g = canvas._liamGeom, v = view();
      if (g && pos.x > g.plotW + 4) {
        v.priceScale = 1; v.priceCenter = null; // auto skala harga
      } else if (chartState(canvas).tool === 'cursor') {
        canvas._liamView = defaultView();
      }
      rerender();
    });
    // Jam/countdown/kedip entry berjalan (0,5 dtk, hanya bila canvas terlihat)
    setInterval(function () {
      if (!global.document || global.document.hidden) return;
      if (canvas.isConnected === false) return;
      if (canvas.offsetParent !== null && canvas._liamLast) rerender();
    }, 500);
  }

  function rerenderCanvas(canvas) {
    var last = canvas && canvas._liamLast;
    if (last) render(canvas, last.fullCandles || last.candles, last.opts);
  }
  function resetView(canvas) {
    if (!canvas) return;
    canvas._liamView = defaultView();
    rerenderCanvas(canvas);
  }
  // Kembali ke candle terakhir dengan margin kanan (tidak mentok kanan).
  function goLive(canvas) {
    if (!canvas) return;
    var v = canvas._liamView || defaultView();
    v.offset = -v.count * RIGHT_OFFSET_RATIO;
    v.priceScale = 1; v.priceCenter = null;
    canvas._liamView = v;
    rerenderCanvas(canvas);
  }
  // Pusatkan tampilan ke harga tertentu (mis. entry sinyal): candle terakhir
  // di ~62% lebar, skala harga menyesuaikan rentang SL–TP bila diberikan.
  function centerOnPrice(canvas, price, spanPrice) {
    if (!canvas || !Number.isFinite(Number(price))) return;
    var v = canvas._liamView || defaultView();
    v.offset = -v.count * 0.38;
    v.priceCenter = Number(price);
    var g = canvas._liamGeom;
    if (g && Number.isFinite(Number(spanPrice)) && Number(spanPrice) > 0) {
      var curRange = g.maxP - g.minP;
      v.priceScale = Math.max(0.2, Math.min(8, curRange / (Number(spanPrice) / 0.72)));
    }
    canvas._liamView = v;
    rerenderCanvas(canvas);
  }
  // Update tick live tanpa fetch candle ulang.
  function updateLivePrice(canvas, price, meta) {
    if (!canvas || !canvas._liamLast) return;
    var opts = canvas._liamLast.opts || {};
    if (Number.isFinite(Number(price)) && Number(price) > 0) opts.livePrice = Number(price);
    if (meta && typeof meta === 'object') {
      if (meta.dataSource) opts.dataSource = meta.dataSource;
      if (meta.dataFetchedAt) opts.dataFetchedAt = meta.dataFetchedAt;
      if ('signal' in meta) opts.signal = meta.signal;
    }
    canvas._liamLast.opts = opts;
    rerenderCanvas(canvas);
  }
  function zoomStep(canvas, dir) {
    if (!canvas || !canvas._liamGeom) return;
    var g = canvas._liamGeom, v = canvas._liamView;
    if (!v) return;
    var candles = canvas._liamLast.candles;
    var centerX = g.plotW / 2;
    var idxAtCenter = g.startFloat + (centerX - 4) / g.step;
    var newCount = Math.max(12, Math.min(candles.length + 60,
      v.count * (dir > 0 ? 0.75 : 1.33)));
    var newStart = idxAtCenter - 0.5 * newCount;
    v.count = newCount;
    v.offset = candles.length - (newStart + newCount);
    rerenderCanvas(canvas);
  }
  function toPNG(canvas) { return canvas ? canvas.toDataURL('image/png') : null; }
  function setTool(canvas, tool) {
    if (!canvas) return 'cursor';
    var st = chartState(canvas);
    st.tool = TOOLS.indexOf(tool) >= 0 ? tool : 'cursor';
    st.pending = null; st.pendingPoints = [];
    rerenderCanvas(canvas);
    return st.tool;
  }
  function recordTombstones(ids) {
    var tomb = loadJSON(TOMBSTONE_KEY, {});
    if (!tomb || typeof tomb !== 'object') tomb = {};
    ids.forEach(function (id) { if (id) tomb[id] = Date.now(); });
    saveJSON(TOMBSTONE_KEY, tomb);
  }
  function deleteSelected(canvas) {
    if (!canvas) return false;
    var st = chartState(canvas);
    if (!st.selectedId) return false;
    var target = st.drawings.filter(function (d) { return d.id === st.selectedId; })[0];
    if (target && target.locked) return 'locked';
    recordTombstones([st.selectedId]);
    st.drawings = st.drawings.filter(function (d) { return d.id !== st.selectedId; });
    st.selectedId = null;
    if (st.key) saveJSON(st.key, st.drawings);
    rerenderCanvas(canvas);
    return true;
  }
  function clearDrawings(canvas) {
    if (!canvas) return { removed: 0, keptLocked: 0 };
    var st = chartState(canvas);
    var kept = st.drawings.filter(function (d) { return d.locked; });
    recordTombstones(st.drawings.filter(function (d) { return !d.locked; })
      .map(function (d) { return d.id; }));
    var removed = st.drawings.length - kept.length;
    st.drawings = kept;
    if (!kept.some(function (d) { return d.id === st.selectedId; })) st.selectedId = null;
    st.pending = null; st.pendingPoints = [];
    if (st.key) saveJSON(st.key, st.drawings);
    rerenderCanvas(canvas);
    return { removed: removed, keptLocked: kept.length };
  }
  function toggleLockSelected(canvas) {
    if (!canvas) return null;
    var st = chartState(canvas);
    var d = st.drawings.filter(function (x) { return x.id === st.selectedId; })[0];
    if (!d) return null;
    d.locked = !d.locked;
    d.updatedAt = Date.now();
    if (st.key) saveJSON(st.key, st.drawings);
    rerenderCanvas(canvas);
    return { locked: d.locked, id: d.id };
  }
  function setParams(canvas, partial) {
    if (!canvas) return sanitizeParams(partial);
    var st = chartState(canvas);
    st.params = sanitizeParams(Object.assign({}, st.params, partial || {}));
    saveJSON(PARAM_KEY, st.params);
    rerenderCanvas(canvas);
    return Object.assign({}, st.params);
  }
  function resetParams(canvas) {
    if (!canvas) return Object.assign({}, PARAM_DEFAULTS);
    var st = chartState(canvas);
    st.params = Object.assign({}, PARAM_DEFAULTS);
    saveJSON(PARAM_KEY, st.params);
    rerenderCanvas(canvas);
    return Object.assign({}, st.params);
  }
  // Sync drawing: hanya drawing + tombstone, tanpa rahasia apa pun.
  function exportDrawings() {
    var out = { version: 1, exportedAt: Date.now(), byKey: {}, tombstones: loadJSON(TOMBSTONE_KEY, {}) };
    try {
      var ls = global.localStorage;
      if (ls) {
        for (var i = 0; i < ls.length; i += 1) {
          var k = ls.key(i);
          if (k && k.indexOf('liamvtrade_drawings_') === 0) {
            var arr = loadJSON(k, []);
            if (Array.isArray(arr)) out.byKey[k] = arr.filter(validDrawing);
          }
        }
      }
    } catch (_) {}
    return out;
  }
  function mergeDrawingLists(local, remote, tombstones) {
    var byId = {};
    function consider(d) {
      if (!validDrawing(d) || !d.id) return;
      var cur = byId[d.id];
      if (!cur || Number(d.updatedAt || 0) >= Number(cur.updatedAt || 0)) byId[d.id] = d;
    }
    (local || []).forEach(consider);
    (remote || []).forEach(consider);
    return Object.keys(byId).map(function (id) { return byId[id]; })
      .filter(function (d) {
        var tombAt = tombstones && Number(tombstones[d.id] || 0);
        return !(tombAt && tombAt >= Number(d.updatedAt || 0));
      });
  }
  function importDrawings(payload) {
    if (!payload || typeof payload !== 'object' || !payload.byKey) {
      return { keys: 0, drawings: 0 };
    }
    var tomb = Object.assign({}, loadJSON(TOMBSTONE_KEY, {}), payload.tombstones || {});
    // Tombstone lebih baru menang per id.
    var localTomb = loadJSON(TOMBSTONE_KEY, {});
    Object.keys(tomb).forEach(function (id) {
      tomb[id] = Math.max(Number(tomb[id] || 0), Number(localTomb[id] || 0));
    });
    saveJSON(TOMBSTONE_KEY, tomb);
    var keys = 0, total = 0;
    Object.keys(payload.byKey).forEach(function (k) {
      if (k.indexOf('liamvtrade_drawings_') !== 0) return;
      var merged = mergeDrawingLists(loadJSON(k, []), payload.byKey[k], tomb);
      saveJSON(k, merged);
      keys += 1; total += merged.length;
    });
    return { keys: keys, drawings: total };
  }
  function toggleIndicator(canvas, name) {
    if (!canvas) return null;
    var st = chartState(canvas);
    if (!(name in st.indicators)) return null;
    st.indicators[name] = !st.indicators[name];
    if (PANEL_INDS.indexOf(name) >= 0) {
      st.panelOrder = st.panelOrder.filter(function (p) { return p !== name; });
      if (st.indicators[name]) {
        st.panelOrder.push(name);
        while (st.panelOrder.length > 2) {
          st.indicators[st.panelOrder.shift()] = false;
        }
      }
    }
    saveJSON(IND_KEY, st.indicators);
    rerenderCanvas(canvas);
    return st.indicators;
  }
  function setTheme(canvas, theme) {
    if (!canvas) return null;
    var st = chartState(canvas);
    st.theme = PALETTES[theme] ? theme : (theme === 'light' ? 'olympus' : 'asgard');
    saveJSON(THEME_KEY, st.theme);
    rerenderCanvas(canvas);
    return st.theme;
  }
  function toggleTheme(canvas) {
    var st = chartState(canvas);
    var order = ['olympus', 'asgard', 'tartarus'];
    var i = order.indexOf(st.theme);
    return setTheme(canvas, order[(i + 1) % order.length]);
  }
  function getState(canvas) {
    if (!canvas) return null;
    var st = chartState(canvas);
    return {
      tool: st.tool,
      indicators: Object.assign({}, st.indicators),
      drawings: st.drawings.length,
      selectedId: st.selectedId,
      theme: st.theme,
      chartType: st.chartType,
      magnet: st.magnet,
      replay: { active: st.replay.active, index: st.replay.index, playing: st.replay.playing },
      params: Object.assign({}, st.params),
      selectedLocked: Boolean((st.drawings.filter(function (d) {
        return d.id === st.selectedId;
      })[0] || {}).locked),
      alerts: st.drawings.filter(function (d) { return d.alert && d.alert.active; }).length
    };
  }

  function setChartType(canvas, type) {
    if (!canvas) return 'candle';
    var st = chartState(canvas);
    st.chartType = CHART_TYPES.indexOf(type) >= 0 ? type : 'candle';
    saveJSON(TYPE_KEY, st.chartType);
    rerenderCanvas(canvas);
    return st.chartType;
  }
  function toggleMagnet(canvas) {
    if (!canvas) return false;
    var st = chartState(canvas);
    st.magnet = !st.magnet;
    saveJSON(MAGNET_KEY, st.magnet);
    rerenderCanvas(canvas);
    return st.magnet;
  }
  function toggleAlertSelected(canvas) {
    if (!canvas) return null;
    var st = chartState(canvas);
    var d = st.drawings.filter(function (x) { return x.id === st.selectedId; })[0];
    if (!d || (d.type !== 'hline' && d.type !== 'pricelabel')) return null;
    if (d.alert && d.alert.active) d.alert.active = false;
    else d.alert = { active: true, createdAt: Date.now() };
    d.updatedAt = Date.now();
    if (st.key) saveJSON(st.key, st.drawings);
    rerenderCanvas(canvas);
    return { active: d.alert.active, price: d.points[0].price };
  }
  function startReplay(canvas, atIndex) {
    if (!canvas || !canvas._liamLast) return null;
    var st = chartState(canvas);
    var full = canvas._liamLast.fullCandles || canvas._liamLast.candles;
    if (!full || full.length < 25) return null;
    var idx = Number.isFinite(Number(atIndex)) ? Number(atIndex)
      : (st.crosshair ? Math.round(st.crosshair.idxFloat) : Math.floor(full.length * 0.6));
    st.replay.active = true;
    st.replay.index = Math.max(19, Math.min(full.length - 1, idx));
    st.replay.key = null; // diisi render berikutnya dari pair/TF aktif
    stopReplayTimer(st);
    notifyReplay(st);
    rerenderCanvas(canvas);
    return Object.assign({}, st.replay, { timer: null, total: full.length });
  }
  function replayStep(canvas, dir) {
    if (!canvas) return null;
    var st = chartState(canvas);
    if (!st.replay.active) return startReplay(canvas);
    var full = canvas._liamLast.fullCandles || canvas._liamLast.candles;
    st.replay.index = Math.max(19, Math.min(full.length - 1,
      st.replay.index + (dir < 0 ? -1 : 1)));
    notifyReplay(st);
    rerenderCanvas(canvas);
    return Object.assign({}, st.replay, { timer: null, total: full.length });
  }
  function toggleReplayPlay(canvas) {
    if (!canvas) return null;
    var st = chartState(canvas);
    if (!st.replay.active) startReplay(canvas);
    if (st.replay.playing) {
      stopReplayTimer(st);
    } else {
      st.replay.playing = true;
      st.replay.timer = setInterval(function () {
        var full = canvas._liamLast.fullCandles || canvas._liamLast.candles;
        if (st.replay.index >= full.length - 1) {
          stopReplayTimer(st); notifyReplay(st); rerenderCanvas(canvas); return;
        }
        st.replay.index += 1;
        notifyReplay(st);
        rerenderCanvas(canvas);
      }, 700);
    }
    notifyReplay(st);
    rerenderCanvas(canvas);
    return Object.assign({}, st.replay, { timer: null });
  }
  function exitReplay(canvas) {
    if (!canvas) return;
    var st = chartState(canvas);
    stopReplayTimer(st);
    st.replay.active = false;
    notifyReplay(st);
    rerenderCanvas(canvas);
  }
  function saveTemplate(canvas) {
    if (!canvas) return null;
    var st = chartState(canvas);
    var tpl = {
      indicators: Object.assign({}, st.indicators),
      params: Object.assign({}, st.params),
      chartType: st.chartType, magnet: st.magnet, theme: st.theme
    };
    saveJSON(TEMPLATE_KEY, tpl);
    return tpl;
  }
  function loadTemplate(canvas) {
    if (!canvas) return null;
    var tpl = loadJSON(TEMPLATE_KEY, null);
    if (!tpl || typeof tpl !== 'object') return null;
    var st = chartState(canvas);
    if (tpl.indicators) {
      Object.keys(IND_DEFAULTS).forEach(function (k) {
        if (typeof tpl.indicators[k] === 'boolean') st.indicators[k] = tpl.indicators[k];
      });
      st.panelOrder = PANEL_INDS.filter(function (x) { return st.indicators[x]; }).slice(0, 2);
      PANEL_INDS.forEach(function (x) {
        if (st.panelOrder.indexOf(x) < 0) st.indicators[x] = false;
      });
      saveJSON(IND_KEY, st.indicators);
    }
    if (CHART_TYPES.indexOf(tpl.chartType) >= 0) {
      st.chartType = tpl.chartType; saveJSON(TYPE_KEY, st.chartType);
    }
    if (tpl.params) { st.params = sanitizeParams(tpl.params); saveJSON(PARAM_KEY, st.params); }
    if (typeof tpl.magnet === 'boolean') { st.magnet = tpl.magnet; saveJSON(MAGNET_KEY, st.magnet); }
    if (PALETTES[tpl.theme]) {
      st.theme = tpl.theme; saveJSON(THEME_KEY, st.theme);
    }
    rerenderCanvas(canvas);
    return tpl;
  }

  global.LiamChart = {
    render: render, resetView: resetView, goLive: goLive,
    centerOnPrice: centerOnPrice, updateLivePrice: updateLivePrice,
    toPNG: toPNG, zoomStep: zoomStep,
    setTool: setTool, deleteSelected: deleteSelected, toggleLockSelected: toggleLockSelected,
    setParams: setParams, resetParams: resetParams,
    exportDrawings: exportDrawings, importDrawings: importDrawings,
    clearDrawings: clearDrawings, toggleIndicator: toggleIndicator,
    setTheme: setTheme, toggleTheme: toggleTheme, getState: getState,
    setChartType: setChartType, toggleMagnet: toggleMagnet,
    toggleAlertSelected: toggleAlertSelected,
    startReplay: startReplay, replayStep: replayStep,
    toggleReplayPlay: toggleReplayPlay, exitReplay: exitReplay,
    saveTemplate: saveTemplate, loadTemplate: loadTemplate,
    _test: {
      heikinAshi: heikinAshi, sessionAverageSeries: sessionAverageSeries,
      atrSeries: atrSeries, channelFourth: channelFourth,
      sanitizeParams: sanitizeParams, mergeDrawingLists: mergeDrawingLists,
      validDrawing: validDrawing, watermarkFont: watermarkFont, WATERMARK_FONT: WATERMARK_FONT
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
