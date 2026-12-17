/**
 * LiamvTrade — chart.js
 * Chart candle buatan sendiri (Canvas 2D) gaya referensi Liam:
 * terang bersih, candle biru muda/putih, zona abu-abu + kotak biru muda,
 * garis level berlabel. Semua zona dihitung dari candle ASLI:
 * swing fractal, FVG, order block, liquidity BSL/SSL, dealing range EQ.
 * Tidak ada offset karangan; data < 20 candle = pesan jujur.
 */
(function (global) {
  'use strict';

  var COLORS = {
    bg: '#f7f7f5',
    grid: 'rgba(60,70,90,0.08)',
    axisText: '#5b6472',
    upFill: '#7fb2e5',
    upEdge: '#4a7fb5',
    downFill: '#ffffff',
    downEdge: '#3c4656',
    wick: '#3c4656',
    zoneGray: 'rgba(120,130,145,0.16)',
    zoneBlue: 'rgba(127,178,229,0.38)',
    risk: 'rgba(240,140,140,0.30)',
    reward: 'rgba(127,178,229,0.35)',
    line: '#3c4656',
    lineRed: '#c0392b',
    lastPrice: '#4a90d9',
    label: '#3c4656',
    ema20: '#e67e22',
    ema50: '#8e44ad',
    vwap: '#0e9594',
    rsi: '#4a90d9',
    draw: '#26303d',
    selected: '#d97706',
    crosshair: 'rgba(60,70,90,0.55)'
  };

  var FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  var IND_KEY = 'liamvtrade_chart_indicators';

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
    var d = { ema20: true, ema50: true, vwap: false, rsi: false };
    var saved = loadJSON(IND_KEY, null);
    if (saved && typeof saved === 'object') {
      Object.keys(d).forEach(function (k) {
        if (typeof saved[k] === 'boolean') d[k] = saved[k];
      });
    }
    return d;
  }
  function chartState(canvas) {
    if (!canvas._liamState) {
      canvas._liamState = {
        tool: 'cursor', drawings: [], selectedId: null,
        pending: null, crosshair: null, key: null,
        indicators: indicatorSettings()
      };
    }
    return canvas._liamState;
  }
  function emaSeries(candles, period) {
    var out = new Array(candles.length).fill(null);
    if (candles.length < period) return out;
    var k = 2 / (period + 1), sum = 0, prev = null;
    for (var i = 0; i < candles.length; i += 1) {
      if (i < period) {
        sum += candles[i].close;
        if (i === period - 1) { prev = sum / period; out[i] = prev; }
      } else {
        prev = candles[i].close * k + prev * (1 - k);
        out[i] = prev;
      }
    }
    return out;
  }
  function vwapSeries(candles) {
    // VWAP harian reset per hari WIB; volume bila ada, selain itu bobot 1.
    var out = new Array(candles.length).fill(null);
    var day = null, pv = 0, vol = 0;
    candles.forEach(function (c, i) {
      var d = c.ts ? new Date(c.ts + 7 * 3600 * 1000).toISOString().slice(0, 10) : 'x';
      if (d !== day) { day = d; pv = 0; vol = 0; }
      var w = Number.isFinite(c.volume) && c.volume > 0 ? c.volume : 1;
      pv += ((c.high + c.low + c.close) / 3) * w;
      vol += w;
      out[i] = vol > 0 ? pv / vol : null;
    });
    return out;
  }
  function rsiSeries(candles, period) {
    period = period || 14;
    var out = new Array(candles.length).fill(null);
    if (candles.length <= period) return out;
    var gain = 0, loss = 0;
    for (var i = 1; i <= period; i += 1) {
      var diff = candles[i].close - candles[i - 1].close;
      if (diff > 0) gain += diff; else loss -= diff;
    }
    gain /= period; loss /= period;
    out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    for (var j = period + 1; j < candles.length; j += 1) {
      var d2 = candles[j].close - candles[j - 1].close;
      gain = (gain * (period - 1) + Math.max(d2, 0)) / period;
      loss = (loss * (period - 1) + Math.max(-d2, 0)) / period;
      out[j] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    }
    return out;
  }
  function fmtTimeWIB(ts) {
    if (!ts) return '';
    var d = new Date(ts + 7 * 3600 * 1000);
    return String(d.getUTCDate()).padStart(2, '0') + '/' +
      String(d.getUTCMonth() + 1).padStart(2, '0') + ' ' +
      String(d.getUTCHours()).padStart(2, '0') + ':' +
      String(d.getUTCMinutes()).padStart(2, '0') + ' WIB';
  }

  function fmt(price, decimals) {
    var d = Number.isFinite(decimals) ? decimals : 2;
    return Number(price).toLocaleString('en-US', {
      minimumFractionDigits: d, maximumFractionDigits: d
    });
  }

  function normalize(candles) {
    if (!Array.isArray(candles)) return [];
    return candles
      .map(function (c) {
        return {
          ts: Number(c.ts || c.time || c.timestamp) || null,
          open: Number(c.open), high: Number(c.high),
          low: Number(c.low), close: Number(c.close),
          volume: Number(c.volume)
        };
      })
      .filter(function (c) {
        return [c.open, c.high, c.low, c.close].every(Number.isFinite);
      });
  }

  // ---- Deteksi struktur dari candle asli ----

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
      if (c.low > a.high) {
        return { type: 'bullish', index: i - 1, top: c.low, bottom: a.high };
      }
      if (c.high < a.low) {
        return { type: 'bearish', index: i - 1, top: a.low, bottom: c.high };
      }
    }
    return null;
  }

  function lastOrderBlock(candles) {
    // Displacement: body candle > 1.6x rata-rata body 20 candle sebelumnya.
    for (var i = candles.length - 1; i >= 21; i -= 1) {
      var body = Math.abs(candles[i].close - candles[i].open);
      var sum = 0;
      for (var j = i - 20; j < i; j += 1) {
        sum += Math.abs(candles[j].close - candles[j].open);
      }
      var avg = sum / 20;
      if (avg <= 0 || body < avg * 1.6) continue;
      var bullishDisp = candles[i].close > candles[i].open;
      for (var k = i - 1; k >= Math.max(0, i - 5); k -= 1) {
        var ob = candles[k];
        var opposite = bullishDisp ? ob.close < ob.open : ob.close > ob.open;
        if (opposite) {
          return {
            type: bullishDisp ? 'bullish' : 'bearish',
            index: k, top: Math.max(ob.open, ob.close),
            bottom: Math.min(ob.open, ob.close)
          };
        }
      }
    }
    return null;
  }

  function equalLevels(points, tolerance) {
    // Pasangan swing terdekat yang harganya nyaris sama = liquidity pool.
    var best = null;
    for (var i = points.length - 1; i >= 1; i -= 1) {
      for (var j = i - 1; j >= Math.max(0, i - 6); j -= 1) {
        if (Math.abs(points[i].price - points[j].price) <= tolerance) {
          var level = (points[i].price + points[j].price) / 2;
          if (!best || points[i].index > best.index) {
            best = { index: points[j].index, price: level };
          }
          break;
        }
      }
    }
    return best;
  }

  // ---- Render ----

  function render(canvas, rawCandles, opts) {
    opts = opts || {};
    if (!canvas || !canvas.getContext) return null;
    var candles = normalize(rawCandles);
    var pair = opts.pair || 'XAUUSD';
    var tf = opts.timeframe || 'M15';
    var decimals = Number.isFinite(opts.decimals) ? opts.decimals : 2;
    var st = chartState(canvas);
    var drawKey = 'liamvtrade_drawings_' + pair + '_' + tf;
    if (st.key !== drawKey) {
      st.key = drawKey;
      st.drawings = loadJSON(drawKey, []);
      if (!Array.isArray(st.drawings)) st.drawings = [];
      st.selectedId = null;
      st.pending = null;
      st.crosshair = null;
    }

    var cssW = canvas.clientWidth || 360;
    var cssH = canvas.clientHeight || 480;
    var dpr = global.devicePixelRatio || 1;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, cssW, cssH);

    // Judul + watermark
    ctx.fillStyle = 'rgba(74,144,217,0.85)';
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LIAMVTRADE', cssW / 2, 24);
    ctx.fillStyle = COLORS.axisText;
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText(pair + ' · ' + tf, cssW / 2, 38);
    ctx.fillStyle = 'rgba(60,70,90,0.05)';
    ctx.font = '700 44px system-ui, sans-serif';
    ctx.fillText(pair, cssW / 2, cssH / 2);

    if (candles.length < 20) {
      ctx.fillStyle = COLORS.label;
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillText('Data candle belum cukup (' + candles.length + '/20)', cssW / 2, cssH / 2 + 34);
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText('Isi TwelveData API key / tunggu feed candle asli.', cssW / 2, cssH / 2 + 54);
      return { ok: false, count: candles.length };
    }

    // Viewport: pan/zoom disimpan di canvas._liamView
    var view = canvas._liamView || { count: 70, offset: 0 };
    view.count = Math.max(20, Math.min(candles.length, view.count));
    view.offset = Math.max(0, Math.min(candles.length - view.count, view.offset));
    canvas._liamView = view;
    var end = candles.length - view.offset;
    var visible = candles.slice(end - view.count, end);
    var baseIndex = end - view.count;

    var axisW = 64;
    var plotW = cssW - axisW - 6;
    var plotTop = 48;
    var totalPlotH = cssH - plotTop - 22;
    var rsiH = st.indicators.rsi ? Math.round(totalPlotH * 0.18) : 0;
    var plotH = totalPlotH - rsiH - (rsiH ? 8 : 0);
    var rsiTop = plotTop + plotH + 8;

    var minP = Infinity, maxP = -Infinity;
    visible.forEach(function (c) {
      minP = Math.min(minP, c.low);
      maxP = Math.max(maxP, c.high);
    });
    var sig = opts.signal || null;
    if (sig) {
      [sig.entry, sig.sl, sig.tp1, sig.tp2].forEach(function (v) {
        if (Number.isFinite(Number(v))) {
          minP = Math.min(minP, Number(v));
          maxP = Math.max(maxP, Number(v));
        }
      });
    }
    var pad = (maxP - minP) * 0.06 || 1;
    minP -= pad; maxP += pad;

    var step = plotW / visible.length;
    var bodyW = Math.max(2, Math.min(14, step * 0.62));
    function x(idx) { return 4 + (idx - baseIndex + 0.5) * step; }
    function y(price) { return plotTop + (maxP - price) / (maxP - minP) * plotH; }

    // Grid + sumbu harga
    ctx.font = '10px ui-monospace, monospace';
    var rows = 8;
    for (var r = 0; r <= rows; r += 1) {
      var p = minP + (maxP - minP) * r / rows;
      var yy = y(p);
      ctx.strokeStyle = COLORS.grid;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW + 4, yy); ctx.stroke();
      ctx.fillStyle = COLORS.axisText;
      ctx.textAlign = 'left';
      ctx.fillText(fmt(p, decimals), plotW + 8, yy + 3);
    }

    var swings = swingPoints(candles);
    var rangeWin = candles.slice(-60);
    var rangeHigh = Math.max.apply(null, rangeWin.map(function (c) { return c.high; }));
    var rangeLow = Math.min.apply(null, rangeWin.map(function (c) { return c.low; }));
    var eq = (rangeHigh + rangeLow) / 2;
    var last = candles[candles.length - 1];
    var pdPct = Math.round((last.close - rangeLow) / Math.max(1e-9, rangeHigh - rangeLow) * 100);

    function zoneBox(fromIdx, top, bottom, fill, label) {
      var x1 = Math.max(0, x(fromIdx) - step / 2);
      ctx.fillStyle = fill;
      ctx.fillRect(x1, y(top), plotW + 4 - x1, Math.max(2, y(bottom) - y(top)));
      if (label) {
        ctx.fillStyle = COLORS.label;
        ctx.font = '700 9px system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(label, plotW, y(top) + 11);
      }
    }

    function levelLine(fromIdx, price, color, dashed, label) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.setLineDash(dashed ? [4, 4] : []);
      ctx.beginPath();
      ctx.moveTo(Math.max(0, x(fromIdx)), y(price));
      ctx.lineTo(plotW + 4, y(price));
      ctx.stroke();
      ctx.setLineDash([]);
      if (label) {
        ctx.fillStyle = color;
        ctx.font = '700 9px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(label + ' ' + fmt(price, decimals), Math.max(2, x(fromIdx) + 3), y(price) - 3);
      }
    }

    // Dealing range EQ + premium/discount
    levelLine(baseIndex, eq, 'rgba(60,70,90,0.45)', true,
      'EQ ' + (pdPct >= 50 ? 'PREMIUM' : 'DISCOUNT') + ' ' + pdPct + '%');

    // FVG (abu-abu) + OB (biru muda)
    var fvg = lastFvg(candles);
    if (fvg && fvg.index >= baseIndex - 5) {
      zoneBox(fvg.index, fvg.top, fvg.bottom, COLORS.zoneGray, 'FVG');
    }
    var ob = lastOrderBlock(candles);
    if (ob && ob.index >= baseIndex - 5) {
      zoneBox(ob.index, ob.top, ob.bottom, COLORS.zoneBlue, 'OB');
    }

    // Liquidity BSL/SSL dari equal highs/lows
    var tol = (rangeHigh - rangeLow) * 0.0015;
    var bsl = equalLevels(swings.highs, tol);
    var ssl = equalLevels(swings.lows, tol);
    if (bsl) levelLine(bsl.index, bsl.price, COLORS.lineRed, true, 'BSL');
    if (ssl) levelLine(ssl.index, ssl.price, COLORS.lineRed, true, 'SSL');

    // Swing terakhir
    var lastHigh = swings.highs[swings.highs.length - 1];
    var lastLow = swings.lows[swings.lows.length - 1];
    if (lastHigh) levelLine(lastHigh.index, lastHigh.price, COLORS.line, false, 'IDM');
    if (lastLow) levelLine(lastLow.index, lastLow.price, COLORS.line, false, 'ZONA PANTAU');

    // Kotak risiko/reward + garis sinyal
    if (sig && Number.isFinite(Number(sig.entry))) {
      var entry = Number(sig.entry);
      var sl = Number(sig.sl), tp2 = Number(sig.tp2 || sig.tp1);
      var sigX = x(candles.length - 12);
      if (Number.isFinite(sl)) {
        ctx.fillStyle = COLORS.risk;
        ctx.fillRect(sigX, Math.min(y(entry), y(sl)), plotW + 4 - sigX, Math.abs(y(sl) - y(entry)));
      }
      if (Number.isFinite(tp2)) {
        ctx.fillStyle = COLORS.reward;
        ctx.fillRect(sigX, Math.min(y(entry), y(tp2)), plotW + 4 - sigX, Math.abs(y(tp2) - y(entry)));
      }
      levelLine(candles.length - 12, entry, COLORS.line, false,
        (sig.direction || '') + ' ENTRY');
      if (Number.isFinite(sl)) levelLine(candles.length - 12, sl, COLORS.lineRed, false, 'SL');
      if (Number.isFinite(Number(sig.tp1))) levelLine(candles.length - 12, Number(sig.tp1), COLORS.lastPrice, false, 'TP1');
      if (Number.isFinite(tp2)) levelLine(candles.length - 12, tp2, COLORS.lastPrice, false, 'TP2');
    }

    // Candle
    visible.forEach(function (c, i) {
      var cx = x(baseIndex + i);
      var up = c.close >= c.open;
      ctx.strokeStyle = COLORS.wick;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, y(c.high));
      ctx.lineTo(cx, y(c.low));
      ctx.stroke();
      var top = y(Math.max(c.open, c.close));
      var height = Math.max(1, Math.abs(y(c.close) - y(c.open)));
      ctx.fillStyle = up ? COLORS.upFill : COLORS.downFill;
      ctx.strokeStyle = up ? COLORS.upEdge : COLORS.downEdge;
      ctx.fillRect(cx - bodyW / 2, top, bodyW, height);
      ctx.strokeRect(cx - bodyW / 2, top, bodyW, height);
    });

    // ---- Indikator (EMA/VWAP/RSI) dari candle asli ----
    function drawSeries(series, color, width) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width || 1.4;
      ctx.beginPath();
      var started = false;
      for (var i2 = 0; i2 < visible.length; i2 += 1) {
        var v = series[baseIndex + i2];
        if (!Number.isFinite(v)) { started = false; continue; }
        var px = x(baseIndex + i2), py = y(v);
        if (py < plotTop - 4 || py > plotTop + plotH + 4) { started = false; continue; }
        if (!started) { ctx.moveTo(px, py); started = true; }
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    if (st.indicators.ema20) drawSeries(emaSeries(candles, 20), COLORS.ema20);
    if (st.indicators.ema50) drawSeries(emaSeries(candles, 50), COLORS.ema50);
    if (st.indicators.vwap) drawSeries(vwapSeries(candles), COLORS.vwap);
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.textAlign = 'left';
    var indLabelX = 6;
    [['ema20', 'EMA20', COLORS.ema20], ['ema50', 'EMA50', COLORS.ema50],
     ['vwap', 'VWAP', COLORS.vwap]].forEach(function (it) {
      if (!st.indicators[it[0]]) return;
      ctx.fillStyle = it[2];
      ctx.fillText(it[1], indLabelX, plotTop + 11);
      indLabelX += 42;
    });

    if (st.indicators.rsi && rsiH > 0) {
      var rsi = rsiSeries(candles, 14);
      ctx.strokeStyle = COLORS.grid;
      ctx.strokeRect(0, rsiTop, plotW + 4, rsiH);
      [30, 70].forEach(function (lvl) {
        var ly = rsiTop + (100 - lvl) / 100 * rsiH;
        ctx.strokeStyle = 'rgba(192,57,43,0.45)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(plotW + 4, ly); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = COLORS.axisText;
        ctx.font = '9px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(String(lvl), plotW + 8, ly + 3);
      });
      ctx.strokeStyle = COLORS.rsi;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      var rStarted = false, lastRsi = null;
      for (var ri = 0; ri < visible.length; ri += 1) {
        var rv = rsi[baseIndex + ri];
        if (!Number.isFinite(rv)) { rStarted = false; continue; }
        lastRsi = rv;
        var rx = x(baseIndex + ri);
        var ry = rsiTop + (100 - rv) / 100 * rsiH;
        if (!rStarted) { ctx.moveTo(rx, ry); rStarted = true; }
        else ctx.lineTo(rx, ry);
      }
      ctx.stroke();
      ctx.fillStyle = COLORS.rsi;
      ctx.font = '700 9px system-ui, sans-serif';
      ctx.fillText('RSI 14' + (lastRsi !== null ? '  ' + lastRsi.toFixed(1) : ''), 6, rsiTop + 11);
    }

    // ---- Drawing pengguna (koordinat waktu+harga) ----
    function idxFloatFromTs(ts) {
      if (!ts || !candles.length) return baseIndex;
      if (ts <= candles[0].ts) {
        var stepMs0 = candles.length > 1 && candles[1].ts && candles[0].ts
          ? candles[1].ts - candles[0].ts : 900000;
        return (ts - candles[0].ts) / stepMs0;
      }
      for (var i3 = 1; i3 < candles.length; i3 += 1) {
        if (candles[i3].ts >= ts) {
          var span = candles[i3].ts - candles[i3 - 1].ts || 1;
          return (i3 - 1) + (ts - candles[i3 - 1].ts) / span;
        }
      }
      var n = candles.length;
      var stepMs = n > 1 ? (candles[n - 1].ts - candles[n - 2].ts || 900000) : 900000;
      return (n - 1) + (ts - candles[n - 1].ts) / stepMs;
    }
    function ptX(pt) { return x(idxFloatFromTs(pt.ts)); }
    function drawOne(d, previewTo) {
      var sel = d.id && d.id === st.selectedId;
      ctx.strokeStyle = sel ? COLORS.selected : COLORS.draw;
      ctx.fillStyle = sel ? COLORS.selected : COLORS.draw;
      ctx.lineWidth = sel ? 2.2 : 1.6;
      var a = d.points && d.points[0];
      var b = (d.points && d.points[1]) || previewTo;
      if (!a) return;
      if (d.type === 'hline') {
        ctx.beginPath(); ctx.moveTo(0, y(a.price)); ctx.lineTo(plotW + 4, y(a.price)); ctx.stroke();
        ctx.font = '700 9px ui-monospace, monospace'; ctx.textAlign = 'left';
        ctx.fillText(fmt(a.price, decimals), 6, y(a.price) - 3);
      } else if (d.type === 'text') {
        ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(d.text || '', ptX(a), y(a.price));
      } else if (!b) {
        ctx.beginPath(); ctx.arc(ptX(a), y(a.price), 3, 0, Math.PI * 2); ctx.fill();
      } else if (d.type === 'trend') {
        ctx.beginPath(); ctx.moveTo(ptX(a), y(a.price)); ctx.lineTo(ptX(b), y(b.price)); ctx.stroke();
      } else if (d.type === 'rect') {
        var rx1 = Math.min(ptX(a), ptX(b)), rx2 = Math.max(ptX(a), ptX(b));
        var ry1 = Math.min(y(a.price), y(b.price)), ry2 = Math.max(y(a.price), y(b.price));
        ctx.fillStyle = sel ? 'rgba(217,119,6,0.16)' : 'rgba(127,178,229,0.20)';
        ctx.fillRect(rx1, ry1, rx2 - rx1, ry2 - ry1);
        ctx.strokeRect(rx1, ry1, rx2 - rx1, ry2 - ry1);
      } else if (d.type === 'fib') {
        var fx1 = Math.min(ptX(a), ptX(b)), fx2 = Math.max(ptX(a), ptX(b));
        FIB_LEVELS.forEach(function (lvl) {
          var price = a.price + (b.price - a.price) * lvl;
          ctx.strokeStyle = sel ? COLORS.selected : 'rgba(38,48,61,0.75)';
          ctx.lineWidth = lvl === 0.5 ? 1.8 : 1;
          ctx.beginPath(); ctx.moveTo(fx1, y(price)); ctx.lineTo(fx2, y(price)); ctx.stroke();
          ctx.fillStyle = sel ? COLORS.selected : COLORS.draw;
          ctx.font = '700 9px ui-monospace, monospace'; ctx.textAlign = 'left';
          ctx.fillText(lvl.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') +
            '  ' + fmt(price, decimals), fx2 + 4, y(price) + 3);
        });
        ctx.strokeStyle = sel ? COLORS.selected : COLORS.draw;
        ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(ptX(a), y(a.price)); ctx.lineTo(ptX(b), y(b.price)); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    st.drawings.forEach(function (d) { drawOne(d, null); });
    if (st.pending && st.crosshair) {
      drawOne({ type: st.tool, points: [st.pending] }, st.crosshair.point);
    } else if (st.pending) {
      drawOne({ type: st.tool, points: [st.pending] }, null);
    }

    // ---- Crosshair + legenda OHLC ----
    if (st.crosshair) {
      var ch = st.crosshair;
      var chIdx = Math.max(0, Math.min(candles.length - 1, Math.round(ch.idxFloat)));
      var chCandle = candles[chIdx];
      var chX = x(chIdx);
      ctx.strokeStyle = COLORS.crosshair;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(chX, plotTop); ctx.lineTo(chX, plotTop + totalPlotH); ctx.stroke();
      if (ch.y >= plotTop && ch.y <= plotTop + plotH) {
        ctx.beginPath(); ctx.moveTo(0, ch.y); ctx.lineTo(plotW + 4, ch.y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = COLORS.draw;
        ctx.fillRect(plotW + 5, ch.y - 9, axisW - 4, 18);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 10px ui-monospace, monospace'; ctx.textAlign = 'left';
        ctx.fillText(fmt(ch.point.price, decimals), plotW + 8, ch.y + 3.5);
      } else {
        ctx.setLineDash([]);
      }
      if (chCandle.ts) {
        var timeLabel = fmtTimeWIB(chCandle.ts);
        ctx.font = '700 9px ui-monospace, monospace';
        var tw = ctx.measureText(timeLabel).width + 10;
        var tx = Math.max(0, Math.min(plotW - tw, chX - tw / 2));
        ctx.fillStyle = COLORS.draw;
        ctx.fillRect(tx, cssH - 20, tw, 15);
        ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
        ctx.fillText(timeLabel, tx + tw / 2, cssH - 9);
      }
      var chg = chCandle.open ? (chCandle.close - chCandle.open) / chCandle.open * 100 : 0;
      var legend = pair + ' ' + tf + '  O ' + fmt(chCandle.open, decimals) +
        '  H ' + fmt(chCandle.high, decimals) + '  L ' + fmt(chCandle.low, decimals) +
        '  C ' + fmt(chCandle.close, decimals) +
        '  ' + (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%';
      ctx.font = '700 10px ui-monospace, monospace';
      var lw = ctx.measureText(legend).width + 14;
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fillRect(4, plotTop + 34, Math.min(lw, plotW), 18);
      ctx.fillStyle = chg >= 0 ? '#1e7d46' : '#c0392b';
      ctx.textAlign = 'left';
      ctx.fillText(legend, 11, plotTop + 47);
    }

    // Garis harga terakhir + label biru
    ctx.strokeStyle = COLORS.lastPrice;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(0, y(last.close));
    ctx.lineTo(plotW + 4, y(last.close));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = COLORS.lastPrice;
    ctx.fillRect(plotW + 5, y(last.close) - 9, axisW - 4, 18);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 10px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(fmt(last.close, decimals), plotW + 8, y(last.close) + 3.5);

    // Sumbu waktu sederhana (WIB)
    ctx.fillStyle = COLORS.axisText;
    ctx.font = '9px ui-monospace, monospace';
    ctx.textAlign = 'center';
    for (var t = 0; t < visible.length; t += Math.ceil(visible.length / 5)) {
      var cnd = visible[t];
      if (!cnd.ts) continue;
      var d = new Date(cnd.ts + 7 * 3600 * 1000);
      var label = String(d.getUTCHours()).padStart(2, '0') + ':' +
        String(d.getUTCMinutes()).padStart(2, '0');
      ctx.fillText(label, x(baseIndex + t), cssH - 6);
    }

    canvas._liamGeom = {
      plotW: plotW, plotTop: plotTop, plotH: plotH, totalPlotH: totalPlotH,
      minP: minP, maxP: maxP, baseIndex: baseIndex, step: step,
      cssW: cssW, cssH: cssH, decimals: decimals
    };
    canvas._liamLast = { candles: candles, opts: opts };
    attachGestures(canvas);
    return { ok: true, count: candles.length, fvg: fvg, ob: ob, pdPct: pdPct };
  }

  function attachGestures(canvas) {
    if (canvas._liamGestures) return;
    canvas._liamGestures = true;
    canvas.style.touchAction = 'none';
    var pointers = {};
    var lastDist = 0;
    var lastX = null;
    var downPos = null;
    var rafPending = false;

    function rerender() {
      if (rafPending) return;
      rafPending = true;
      var run = function () {
        rafPending = false;
        var last = canvas._liamLast;
        if (last) render(canvas, last.candles, last.opts);
      };
      if (global.requestAnimationFrame) global.requestAnimationFrame(run);
      else run();
    }
    function posOf(e) {
      var rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }
    function pointAt(pos) {
      var g = canvas._liamGeom;
      var last = canvas._liamLast;
      if (!g || !last) return null;
      var candles = last.candles;
      var idxFloat = g.baseIndex + (pos.x - 4) / g.step - 0.5;
      idxFloat = Math.max(-20, Math.min(candles.length + 20, idxFloat));
      var price = g.maxP - (pos.y - g.plotTop) / g.plotH * (g.maxP - g.minP);
      var i0 = Math.max(0, Math.min(candles.length - 2, Math.floor(idxFloat)));
      var frac = idxFloat - i0;
      var ts = null;
      if (candles[i0] && candles[i0].ts) {
        var nextTs = candles[i0 + 1] && candles[i0 + 1].ts
          ? candles[i0 + 1].ts : candles[i0].ts + 900000;
        ts = Math.round(candles[i0].ts + (nextTs - candles[i0].ts) * frac);
      }
      return { idxFloat: idxFloat, point: { ts: ts, price: price } };
    }
    function updateCrosshair(pos) {
      var st = chartState(canvas);
      var at = pointAt(pos);
      if (!at) return;
      st.crosshair = { x: pos.x, y: pos.y, idxFloat: at.idxFloat, point: at.point };
    }
    function saveDrawings() {
      var st = chartState(canvas);
      if (st.key) saveJSON(st.key, st.drawings);
    }
    function distToSegment(px, py, x1, y1, x2, y2) {
      var dx = x2 - x1, dy = y2 - y1;
      var len2 = dx * dx + dy * dy || 1;
      var t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }
    function hitTest(pos) {
      var st = chartState(canvas);
      var g = canvas._liamGeom;
      var last = canvas._liamLast;
      if (!g || !last) return null;
      // Konversi titik drawing ke piksel memakai geometri render terakhir.
      function px(pt) {
        var candles = last.candles;
        var idx = g.baseIndex;
        if (pt.ts && candles.length) {
          idx = candles.length - 1;
          for (var i = 1; i < candles.length; i += 1) {
            if (candles[i].ts >= pt.ts) {
              var span = candles[i].ts - candles[i - 1].ts || 1;
              idx = (i - 1) + (pt.ts - candles[i - 1].ts) / span;
              break;
            }
          }
        }
        return {
          x: 4 + (idx - g.baseIndex + 0.5) * g.step,
          y: g.plotTop + (g.maxP - pt.price) / (g.maxP - g.minP) * g.plotH
        };
      }
      for (var i = st.drawings.length - 1; i >= 0; i -= 1) {
        var d = st.drawings[i];
        var a = px(d.points[0]);
        if (d.type === 'hline') {
          if (Math.abs(pos.y - a.y) < 10) return d.id;
        } else if (d.type === 'text') {
          if (Math.hypot(pos.x - a.x, pos.y - a.y) < 24) return d.id;
        } else if (d.points[1]) {
          var b = px(d.points[1]);
          if (d.type === 'rect') {
            if (pos.x >= Math.min(a.x, b.x) - 6 && pos.x <= Math.max(a.x, b.x) + 6 &&
                pos.y >= Math.min(a.y, b.y) - 6 && pos.y <= Math.max(a.y, b.y) + 6) return d.id;
          } else if (distToSegment(pos.x, pos.y, a.x, a.y, b.x, b.y) < 12) {
            return d.id;
          } else if (d.type === 'fib') {
            var hit = FIB_LEVELS.some(function (lvl) {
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
    function handleDrawTap(pos) {
      var st = chartState(canvas);
      var at = pointAt(pos);
      if (!at || !at.point.ts) return;
      var tool = st.tool;
      if (tool === 'hline') {
        st.drawings.push({ id: 'd' + Date.now(), type: 'hline', points: [at.point] });
        st.selectedId = st.drawings[st.drawings.length - 1].id;
        saveDrawings();
      } else if (tool === 'text') {
        var text = global.prompt ? global.prompt('Teks label:') : null;
        if (text && text.trim()) {
          st.drawings.push({
            id: 'd' + Date.now(), type: 'text',
            points: [at.point], text: text.trim().slice(0, 60)
          });
          st.selectedId = st.drawings[st.drawings.length - 1].id;
          saveDrawings();
        }
      } else if (!st.pending) {
        st.pending = at.point;
      } else {
        st.drawings.push({
          id: 'd' + Date.now(), type: tool,
          points: [st.pending, at.point]
        });
        st.selectedId = st.drawings[st.drawings.length - 1].id;
        st.pending = null;
        saveDrawings();
      }
      rerender();
    }

    canvas.addEventListener('pointerdown', function (e) {
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      lastX = e.clientX;
      downPos = posOf(e);
      updateCrosshair(downPos);
      var st = chartState(canvas);
      if (st.tool !== 'cursor' && Object.keys(pointers).length === 1) {
        handleDrawTap(downPos);
      } else {
        rerender();
      }
    });
    canvas.addEventListener('pointermove', function (e) {
      var pos = posOf(e);
      updateCrosshair(pos);
      if (!pointers[e.pointerId]) { rerender(); return; }
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pointers);
      var view = canvas._liamView || { count: 70, offset: 0 };
      var st = chartState(canvas);
      if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (lastDist > 0 && Math.abs(dist - lastDist) > 12) {
          view.count = Math.round(view.count * (dist > lastDist ? 0.85 : 1.18));
          lastDist = dist;
        } else if (lastDist === 0) {
          lastDist = dist;
        }
        rerender();
      } else if (st.tool === 'cursor' && lastX !== null) {
        var dx = e.clientX - lastX;
        if (Math.abs(dx) > 14) {
          view.offset += dx > 0 ? 3 : -3;
          lastX = e.clientX;
        }
        rerender();
      } else {
        rerender();
      }
    });
    function release(e) {
      var st = chartState(canvas);
      var wasSingle = Object.keys(pointers).length === 1;
      delete pointers[e.pointerId];
      lastDist = 0;
      lastX = null;
      if (st.tool === 'cursor' && wasSingle && downPos) {
        var pos = posOf(e);
        if (Math.hypot(pos.x - downPos.x, pos.y - downPos.y) < 8) {
          st.selectedId = hitTest(pos);
          rerender();
        }
      }
      downPos = null;
    }
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', function () {
      chartState(canvas).crosshair = null;
      rerender();
    });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var view = canvas._liamView || { count: 70, offset: 0 };
      view.count = Math.round(view.count * (e.deltaY < 0 ? 0.85 : 1.18));
      rerender();
    }, { passive: false });
    canvas.addEventListener('dblclick', function () {
      if (chartState(canvas).tool !== 'cursor') return;
      canvas._liamView = { count: 70, offset: 0 };
      rerender();
    });
  }

  function resetView(canvas) {
    if (!canvas) return;
    canvas._liamView = { count: 70, offset: 0 };
    var last = canvas._liamLast;
    if (last) render(canvas, last.candles, last.opts);
  }

  function toPNG(canvas) {
    return canvas ? canvas.toDataURL('image/png') : null;
  }

  function rerenderCanvas(canvas) {
    var last = canvas && canvas._liamLast;
    if (last) render(canvas, last.candles, last.opts);
  }
  function setTool(canvas, tool) {
    if (!canvas) return 'cursor';
    var st = chartState(canvas);
    st.tool = ['cursor', 'trend', 'hline', 'rect', 'fib', 'text'].indexOf(tool) >= 0
      ? tool : 'cursor';
    st.pending = null;
    rerenderCanvas(canvas);
    return st.tool;
  }
  function deleteSelected(canvas) {
    if (!canvas) return false;
    var st = chartState(canvas);
    if (!st.selectedId) return false;
    st.drawings = st.drawings.filter(function (d) { return d.id !== st.selectedId; });
    st.selectedId = null;
    if (st.key) saveJSON(st.key, st.drawings);
    rerenderCanvas(canvas);
    return true;
  }
  function clearDrawings(canvas) {
    if (!canvas) return;
    var st = chartState(canvas);
    st.drawings = [];
    st.selectedId = null;
    st.pending = null;
    if (st.key) saveJSON(st.key, st.drawings);
    rerenderCanvas(canvas);
  }
  function toggleIndicator(canvas, name) {
    if (!canvas) return null;
    var st = chartState(canvas);
    if (!(name in st.indicators)) return null;
    st.indicators[name] = !st.indicators[name];
    saveJSON(IND_KEY, st.indicators);
    rerenderCanvas(canvas);
    return st.indicators;
  }
  function getState(canvas) {
    if (!canvas) return null;
    var st = chartState(canvas);
    return {
      tool: st.tool,
      indicators: Object.assign({}, st.indicators),
      drawings: st.drawings.length,
      selectedId: st.selectedId
    };
  }

  global.LiamChart = {
    render: render, resetView: resetView, toPNG: toPNG,
    setTool: setTool, deleteSelected: deleteSelected,
    clearDrawings: clearDrawings, toggleIndicator: toggleIndicator,
    getState: getState
  };
})(typeof window !== 'undefined' ? window : globalThis);
