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
    label: '#3c4656'
  };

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
          low: Number(c.low), close: Number(c.close)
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
    var plotH = cssH - plotTop - 22;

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

    canvas._liamLast = { candles: candles, opts: opts };
    attachGestures(canvas);
    return { ok: true, count: candles.length, fvg: fvg, ob: ob, pdPct: pdPct };
  }

  function attachGestures(canvas) {
    if (canvas._liamGestures) return;
    canvas._liamGestures = true;
    canvas.style.touchAction = 'pan-y';
    var pointers = {};
    var lastDist = 0;
    var lastX = null;

    function rerender() {
      var last = canvas._liamLast;
      if (last) render(canvas, last.candles, last.opts);
    }

    canvas.addEventListener('pointerdown', function (e) {
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      lastX = e.clientX;
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId]) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pointers);
      var view = canvas._liamView || { count: 70, offset: 0 };
      if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (lastDist > 0 && Math.abs(dist - lastDist) > 12) {
          view.count = Math.round(view.count * (dist > lastDist ? 0.85 : 1.18));
          lastDist = dist;
          rerender();
        } else if (lastDist === 0) {
          lastDist = dist;
        }
      } else if (lastX !== null) {
        var dx = e.clientX - lastX;
        if (Math.abs(dx) > 14) {
          view.offset += dx > 0 ? 3 : -3;
          lastX = e.clientX;
          rerender();
        }
      }
    });
    function release(e) {
      delete pointers[e.pointerId];
      lastDist = 0;
      lastX = null;
    }
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var view = canvas._liamView || { count: 70, offset: 0 };
      view.count = Math.round(view.count * (e.deltaY < 0 ? 0.85 : 1.18));
      rerender();
    }, { passive: false });
    canvas.addEventListener('dblclick', function () {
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

  global.LiamChart = { render: render, resetView: resetView, toPNG: toPNG };
})(typeof window !== 'undefined' ? window : globalThis);
