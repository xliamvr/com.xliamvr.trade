/* ============================================================================
 * Liamvtrade Quant Terminal — methods.js (v3.2.0 ICT/SMC & Pola N Engine)
 * ============================================================================ */
(function (global) {
  "use strict";

  const VERSION = "3.2.0";
  const MIN_RR_TP1 = 1.5;

  const PAIR_SPECS = {
    XAUUSD: {
      symbol: "XAUUSD",
      label: "XAUUSD",
      decimals: 2,
      pipSize: 0.1,
      pipValuePerLot: 10,
      baseAtrM15: 3.2,
      defaultSpreadPips: 2.5
    },
    US100: {
      symbol: "US100",
      label: "US100",
      decimals: 2,
      pipSize: 1.0,
      pipValuePerLot: 1,
      baseAtrM15: 34.0,
      defaultSpreadPips: 2.0
    },
    BTCUSDT: {
      symbol: "BTCUSDT",
      label: "BTCUSDT",
      decimals: 2,
      pipSize: 1.0,
      pipValuePerLot: 1,
      baseAtrM15: 180.0,
      defaultSpreadPips: 15.0
    },
    EURUSD: {
      symbol: "EURUSD",
      label: "EURUSD",
      decimals: 5,
      pipSize: 0.0001,
      pipValuePerLot: 10,
      baseAtrM15: 0.0014,
      defaultSpreadPips: 1.0
    }
  };

  const TF_SPECS = {
    M5: { key: "M5", atrMult: 0.45, expiryMin: 25, candleMs: 5 * 60 * 1000, label: "M5 Scalping" },
    M15: { key: "M15", atrMult: 0.8, expiryMin: 60, candleMs: 15 * 60 * 1000, label: "M15 Intraday" },
    H1: { key: "H1", atrMult: 1.55, expiryMin: 180, candleMs: 60 * 60 * 1000, label: "H1 Session Swing" },
    H4: { key: "H4", atrMult: 2.75, expiryMin: 360, candleMs: 240 * 60 * 1000, label: "H4 HTF Swing" }
  };

  const METHOD_LABELS = {
    auto: "Auto Sniper (Multi-Confluence + Pola N)",
    n_pattern: "Pola N (Impulse-Pullback-Break)",
    judas: "ICT Judas Swing (Asia Range)",
    smc_ob: "SMC Order Block + FVG Confluence",
    sweep: "Liquidity Sweep + MSS",
    silver_bullet: "ICT Silver Bullet (Time-Window FVG)",
    ote: "FIB OTE (0.62–0.79 / Entry 0.705)"
  };

  function normalizePair(pair) {
    const p = String(pair || "XAUUSD").trim().toUpperCase();
    if (p === "XAU" || p === "GOLD" || p === "XAUUSD") return "XAUUSD";
    if (p === "NDX" || p === "NAS100" || p === "NASDAQ" || p === "US100") return "US100";
    if (p === "BTC" || p === "BTCUSD" || p === "BTCUSDT") return "BTCUSDT";
    if (p === "EUR" || p === "EURUSD") return "EURUSD";
    return PAIR_SPECS[p] ? p : "XAUUSD";
  }

  function normalizeTf(tf) {
    const t = String(tf || "M15").trim().toUpperCase();
    return TF_SPECS[t] ? t : "M15";
  }

  function normalizeMethod(method) {
    const m = String(method || "auto").trim().toLowerCase();
    if (m === "pola_n" || m === "npattern" || m === "n_pattern") return "n_pattern";
    if (m === "judas_swing" || m === "judas") return "judas";
    if (m === "ob" || m === "fvg" || m === "smc_ob") return "smc_ob";
    if (m === "liq_sweep" || m === "sweep") return "sweep";
    if (m === "sb" || m === "silver_bullet") return "silver_bullet";
    if (m === "fib_ote" || m === "ote") return "ote";
    return METHOD_LABELS[m] ? m : "auto";
  }

  function formatPrice(pair, value) {
    const p = normalizePair(pair);
    const spec = PAIR_SPECS[p];
    const num = Number(value);
    if (!Number.isFinite(num)) return "--";
    return num.toFixed(spec.decimals);
  }

  function toPips(pair, priceDiff) {
    const p = normalizePair(pair);
    const spec = PAIR_SPECS[p];
    const raw = Math.abs(Number(priceDiff) || 0) / spec.pipSize;
    if (p === "XAUUSD") return Number(raw.toFixed(1));
    if (p === "EURUSD") return Number(raw.toFixed(1));
    return Math.round(raw);
  }

  function formatIsoTime(ts) {
    const num = Number(ts);
    if (!Number.isFinite(num) || num <= 0) return "N/A";
    return new Date(num).toISOString();
  }

  function getNyParts(refTimeMs) {
    const ms = Number.isFinite(Number(refTimeMs)) ? Number(refTimeMs) : Date.now();
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).formatToParts(new Date(ms));

    const map = {};
    for (let i = 0; i < parts.length; i += 1) {
      if (parts[i].type !== "literal") map[parts[i].type] = parts[i].value;
    }

    return {
      dateKey: `${map.year || "2026"}-${map.month || "01"}-${map.day || "01"}`,
      nyHour: Number(map.hour) || 0,
      nyMinute: Number(map.minute) || 0,
      nyWeekday: map.weekday || "Mon"
    };
  }

  function getNySessionContext(refTimeMs) {
    const p = getNyParts(refTimeMs);
    const { nyHour, nyMinute, nyWeekday, dateKey } = p;
    const isWeekend =
      nyWeekday === "Sat" ||
      nyWeekday === "Sun" ||
      (nyWeekday === "Fri" && nyHour >= 17);

    let sessionName = "Off-Session / NY Close";
    const isLondonJudasWindow = nyHour >= 2 && nyHour < 5;
    const isNyOpenJudasWindow = nyHour >= 7 && nyHour < 9;
    const isJudasWindow = isLondonJudasWindow || isNyOpenJudasWindow;

    const silverBulletWindow =
      nyHour === 3 ? "03:00–04:00 NY" :
      nyHour === 10 ? "10:00–11:00 NY" :
      nyHour === 14 ? "14:00–15:00 NY" :
      null;

    if (isLondonJudasWindow) sessionName = "London Killzone";
    else if (nyHour >= 7 && nyHour < 11) sessionName = "New York AM Killzone";
    else if (nyHour >= 13 && nyHour < 16) sessionName = "New York PM Session";
    else if (nyHour >= 19 || nyHour < 2) sessionName = "Asia Range";

    return {
      dateKey,
      nyHour,
      nyMinute,
      nyWeekday,
      isWeekend,
      sessionName,
      isJudasWindow,
      isSilverBulletWindow: Boolean(silverBulletWindow),
      silverBulletWindow
    };
  }

  function normalizeCandleArray(rawCandles) {
    if (!Array.isArray(rawCandles)) return [];
    const list = [];
    for (let i = 0; i < rawCandles.length; i += 1) {
      const c = rawCandles[i];
      if (!c) continue;
      let ts, open, high, low, close;
      if (Array.isArray(c)) {
        ts = Number(c[0]);
        if (ts >= 1e9 && ts < 1e11) ts *= 1000;
        open = Number(c[1]);
        high = Number(c[2]);
        low = Number(c[3]);
        close = Number(c[4]);
      } else {
        ts = Number(c.ts || c.timestampMs || c.timeMs || c.timestamp || 0);
        if (!Number.isFinite(ts) || ts <= 0) {
          // TwelveData: field 'datetime' string UTC tanpa penanda zona
          // (request memakai timezone=UTC) -> parse eksplisit sebagai UTC.
          // DULU field ini diabaikan dan ts diganti (i+1)*60000 karangan,
          // membuat waktu candle meleset total dan urutan terbalik.
          var rawDt = String(c.datetime || c.time || '').trim();
          var isoUtc = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(rawDt) &&
            !/[zZ]|[+-]\d{2}:?\d{2}$/.test(rawDt)
            ? rawDt.replace(' ', 'T') + 'Z' : rawDt;
          var parsedDt = Date.parse(isoUtc);
          ts = Number.isFinite(parsedDt) ? parsedDt : 0;
        }
        // Epoch detik yang masuk akal (2001-2286) -> ms. Nilai kecil lain
        // BUKAN epoch dan tidak boleh dikali 1000 berulang tiap cache dibaca.
        if (ts >= 1e9 && ts < 1e11) ts *= 1000;
        if (!(ts >= 946684800000 && ts <= Date.now() + 86400000)) ts = 0;
        open = Number(c.open !== undefined ? c.open : c.o);
        high = Number(c.high !== undefined ? c.high : c.h);
        low = Number(c.low !== undefined ? c.low : c.l);
        close = Number(c.close !== undefined ? c.close : c.c);
      }
      if (!Number.isFinite(open) || !Number.isFinite(high) || !Number.isFinite(low) || !Number.isFinite(close)) {
        continue;
      }
      if (open <= 0 || high <= 0 || low <= 0 || close <= 0) continue;

      const realHigh = Math.max(open, high, low, close);
      const realLow = Math.min(open, high, low, close);
      list.push({
        index: list.length,
        ts: Number.isFinite(ts) && ts > 0 ? ts : 0,
        open,
        high: realHigh,
        low: realLow,
        close,
        body: Math.abs(close - open),
        range: Math.max(1e-9, realHigh - realLow),
        isBull: close >= open,
        isBear: close < open
      });
    }
    if (list.every((c) => c.ts > 0)) list.sort((a, b) => a.ts - b.ts);
    for (let i = 0; i < list.length; i += 1) list[i].index = i;
    return list;
  }

  function calculateAtrSeries(candles, period = 14) {
    if (!Array.isArray(candles) || candles.length === 0) return [];
    const trList = candles.map((c, i) => {
      if (i === 0) return c.high - c.low;
      const prevClose = candles[i - 1].close;
      return Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
    });
    const atrSeries = new Array(candles.length).fill(0);
    let sum = 0;
    for (let i = 0; i < trList.length; i += 1) {
      sum += trList[i];
      atrSeries[i] = i < period
        ? sum / (i + 1)
        : (atrSeries[i - 1] * (period - 1) + trList[i]) / period;
    }
    return atrSeries;
  }

  function detectFractalSwings(candles, leftBars = 3, rightBars = 3) {
    const swingHighs = [];
    const swingLows = [];
    if (!Array.isArray(candles) || candles.length < leftBars + rightBars + 1) {
      return { swingHighs, swingLows };
    }
    for (let i = leftBars; i < candles.length - rightBars; i += 1) {
      const curr = candles[i];
      let isHigh = true;
      let isLow = true;
      for (let k = i - leftBars; k <= i + rightBars; k += 1) {
        if (k === i) continue;
        if (candles[k].high >= curr.high) isHigh = false;
        if (candles[k].low <= curr.low) isLow = false;
      }
      if (isHigh) swingHighs.push({ index: i, ts: curr.ts, price: curr.high });
      if (isLow) swingLows.push({ index: i, ts: curr.ts, price: curr.low });
    }
    return { swingHighs, swingLows };
  }

  function isDisplacementCandle(candles, idx, atrSeries) {
    const c = candles[idx];
    if (!c) return { valid: false, direction: null };
    const atr = Math.max(1e-9, atrSeries[idx] || c.range);
    if (c.body >= 1.45 * atr) {
      return { valid: true, direction: c.isBull ? "BUY" : "SELL" };
    }
    if (idx >= 2) {
      const c0 = candles[idx - 2];
      const c1 = candles[idx - 1];
      const allBull = c0.isBull && c1.isBull && c.isBull;
      const allBear = c0.isBear && c1.isBear && c.isBear;
      if ((allBull || allBear) && Math.abs(c.close - c0.open) >= atr * 0.75) {
        return { valid: true, direction: allBull ? "BUY" : "SELL" };
      }
    }
    return { valid: false, direction: null };
  }

  function detectFVGs(candles, atrSeries, minAtrRatio = 0.25) {
    const fvgs = [];
    for (let i = 2; i < candles.length; i += 1) {
      const c1 = candles[i - 2];
      const c3 = candles[i];
      const atr = Math.max(1e-9, atrSeries[i] || c3.range);
      const minGap = minAtrRatio * atr;

      if (c3.low > c1.high && c3.low - c1.high >= minGap) {
        const gapSize = c3.low - c1.high;
        let mitigated = false;
        for (let j = i + 1; j < candles.length; j += 1) {
          if (candles[j].low <= c1.high + gapSize * 0.25) {
            mitigated = true;
            break;
          }
        }
        fvgs.push({
          direction: "BUY",
          top: c3.low,
          bottom: c1.high,
          ce: (c3.low + c1.high) / 2,
          createdIndex: i,
          ts: c3.ts,
          mitigated
        });
      }

      if (c3.high < c1.low && c1.low - c3.high >= minGap) {
        const gapSize = c1.low - c3.high;
        let mitigated = false;
        for (let j = i + 1; j < candles.length; j += 1) {
          if (candles[j].high >= c3.high - gapSize * 0.25) {
            mitigated = true;
            break;
          }
        }
        fvgs.push({
          direction: "SELL",
          top: c1.low,
          bottom: c3.high,
          ce: (c1.low + c3.high) / 2,
          createdIndex: i,
          ts: c3.ts,
          mitigated
        });
      }
    }
    return fvgs;
  }

  function detectOrderBlocks(candles, atrSeries, fvgs) {
    const obs = [];
    for (let i = 1; i < candles.length; i += 1) {
      const disp = isDisplacementCandle(candles, i, atrSeries);
      if (!disp.valid) continue;

      if (disp.direction === "BUY") {
        let obCandle = null;
        for (let k = i - 1; k >= Math.max(0, i - 6); k -= 1) {
          if (candles[k].isBear) {
            obCandle = candles[k];
            break;
          }
        }
        if (!obCandle) continue;
        const matchingFvg = fvgs.find(
          (f) =>
            f.direction === "BUY" &&
            f.createdIndex >= i - 1 &&
            f.createdIndex <= i + 2 &&
            f.bottom <= obCandle.high &&
            f.top >= obCandle.low
        );
        let mitigated = false;
        for (let j = i + 1; j < candles.length; j += 1) {
          if (candles[j].close < obCandle.low) {
            mitigated = true;
            break;
          }
        }
        obs.push({
          direction: "BUY",
          top: obCandle.high,
          bottom: obCandle.low,
          mid50: (obCandle.high + obCandle.low) / 2,
          displacementIndex: i,
          ts: obCandle.ts,
          hasFvgOverlap: Boolean(matchingFvg),
          fvg: matchingFvg || null,
          mitigated
        });
      } else {
        let obCandle = null;
        for (let k = i - 1; k >= Math.max(0, i - 6); k -= 1) {
          if (candles[k].isBull) {
            obCandle = candles[k];
            break;
          }
        }
        if (!obCandle) continue;
        const matchingFvg = fvgs.find(
          (f) =>
            f.direction === "SELL" &&
            f.createdIndex >= i - 1 &&
            f.createdIndex <= i + 2 &&
            f.top >= obCandle.low &&
            f.bottom <= obCandle.high
        );
        let mitigated = false;
        for (let j = i + 1; j < candles.length; j += 1) {
          if (candles[j].close > obCandle.high) {
            mitigated = true;
            break;
          }
        }
        obs.push({
          direction: "SELL",
          top: obCandle.high,
          bottom: obCandle.low,
          mid50: (obCandle.high + obCandle.low) / 2,
          displacementIndex: i,
          ts: obCandle.ts,
          hasFvgOverlap: Boolean(matchingFvg),
          fvg: matchingFvg || null,
          mitigated
        });
      }
    }
    return obs;
  }

  function detectStructureShifts(candles, swings) {
    const events = [];
    for (let i = 1; i < candles.length; i += 1) {
      const c = candles[i];
      const prev = candles[i - 1];
      const lastHigh = swings.swingHighs.filter((h) => h.index < i).pop();
      if (lastHigh && c.close > lastHigh.price && prev.close <= lastHigh.price) {
        events.push({ type: "BOS_BULL", direction: "BUY", level: lastHigh.price, index: i, ts: c.ts });
      }
      const lastLow = swings.swingLows.filter((l) => l.index < i).pop();
      if (lastLow && c.close < lastLow.price && prev.close >= lastLow.price) {
        events.push({ type: "BOS_BEAR", direction: "SELL", level: lastLow.price, index: i, ts: c.ts });
      }
    }
    return events;
  }

  function extractLiquidityLevels(candles, swings, pair) {
    const spec = PAIR_SPECS[pair] || PAIR_SPECS.XAUUSD;
    const lastRange = (candles[candles.length - 1] && candles[candles.length - 1].range) || spec.pipSize * 5;
    const eqTol = Math.max(spec.pipSize * 1.5, lastRange * 0.08);
    const levels = [];

    for (let i = 0; i < swings.swingHighs.length; i += 1) {
      const sh = swings.swingHighs[i];
      levels.push({ kind: "SWING_HIGH", side: "HIGH", price: sh.price, index: sh.index, ts: sh.ts, label: `Swing High ${formatPrice(pair, sh.price)}` });
    }
    for (let i = 0; i < swings.swingLows.length; i += 1) {
      const sl = swings.swingLows[i];
      levels.push({ kind: "SWING_LOW", side: "LOW", price: sl.price, index: sl.index, ts: sl.ts, label: `Swing Low ${formatPrice(pair, sl.price)}` });
    }

    for (let i = 0; i < swings.swingHighs.length; i += 1) {
      for (let j = i + 1; j < swings.swingHighs.length; j += 1) {
        if (Math.abs(swings.swingHighs[i].price - swings.swingHighs[j].price) <= eqTol) {
          const avg = (swings.swingHighs[i].price + swings.swingHighs[j].price) / 2;
          levels.push({ kind: "EQH", side: "HIGH", price: avg, index: swings.swingHighs[j].index, ts: swings.swingHighs[j].ts, label: `Equal Highs ${formatPrice(pair, avg)}` });
        }
      }
    }
    for (let i = 0; i < swings.swingLows.length; i += 1) {
      for (let j = i + 1; j < swings.swingLows.length; j += 1) {
        if (Math.abs(swings.swingLows[i].price - swings.swingLows[j].price) <= eqTol) {
          const avg = (swings.swingLows[i].price + swings.swingLows[j].price) / 2;
          levels.push({ kind: "EQL", side: "LOW", price: avg, index: swings.swingLows[j].index, ts: swings.swingLows[j].ts, label: `Equal Lows ${formatPrice(pair, avg)}` });
        }
      }
    }

    const byDate = new Map();
    const asiaByDate = new Map();
    for (let i = 0; i < candles.length; i += 1) {
      const c = candles[i];
      const ny = getNyParts(c.ts);
      if (!byDate.has(ny.dateKey)) {
        byDate.set(ny.dateKey, { high: c.high, low: c.low, ts: c.ts });
      } else {
        const d = byDate.get(ny.dateKey);
        if (c.high > d.high) d.high = c.high;
        if (c.low < d.low) d.low = c.low;
      }
      if (ny.nyHour >= 19) {
        if (!asiaByDate.has(ny.dateKey)) {
          asiaByDate.set(ny.dateKey, { high: c.high, low: c.low, ts: c.ts, endTs: c.ts });
        } else {
          const a = asiaByDate.get(ny.dateKey);
          if (c.high > a.high) a.high = c.high;
          if (c.low < a.low) a.low = c.low;
          a.endTs = c.ts;
        }
      }
    }

    const dateKeys = Array.from(byDate.keys()).sort();
    if (dateKeys.length >= 2) {
      const prevDay = byDate.get(dateKeys[dateKeys.length - 2]);
      levels.push({ kind: "PDH", side: "HIGH", price: prevDay.high, index: candles.length - 1, ts: prevDay.ts, label: `PDH ${formatPrice(pair, prevDay.high)}` });
      levels.push({ kind: "PDL", side: "LOW", price: prevDay.low, index: candles.length - 1, ts: prevDay.ts, label: `PDL ${formatPrice(pair, prevDay.low)}` });
    }

    const asiaKeys = Array.from(asiaByDate.keys()).sort();
    let latestAsia = null;
    if (asiaKeys.length > 0) {
      const lastAsiaKey = asiaKeys[asiaKeys.length - 1];
      latestAsia = Object.assign({ dateKey: lastAsiaKey }, asiaByDate.get(lastAsiaKey));
      levels.push({ kind: "ASIA_HIGH", side: "HIGH", price: latestAsia.high, index: candles.length - 1, ts: latestAsia.endTs, label: `Asia High ${formatPrice(pair, latestAsia.high)}` });
      levels.push({ kind: "ASIA_LOW", side: "LOW", price: latestAsia.low, index: candles.length - 1, ts: latestAsia.endTs, label: `Asia Low ${formatPrice(pair, latestAsia.low)}` });
    }

    return { levels, latestAsia };
  }

  function detectSweeps(candles, liquidityLevels) {
    const sweeps = [];
    for (let i = 0; i < liquidityLevels.length; i += 1) {
      const lvl = liquidityLevels[i];
      if (lvl.index >= candles.length - 1) continue;
      for (let startIdx = lvl.index + 1; startIdx < candles.length; startIdx += 1) {
        const maxWindow = Math.min(candles.length - 1, startIdx + 2);
        if (lvl.side === "LOW") {
          let extremeLow = Infinity;
          let sweepCandle = null;
          for (let k = startIdx; k <= maxWindow; k += 1) {
            if (candles[k].low < lvl.price) {
              if (candles[k].low < extremeLow) extremeLow = candles[k].low;
              if (candles[k].close >= lvl.price) {
                sweepCandle = candles[k];
                break;
              }
            }
          }
          if (sweepCandle && Number.isFinite(extremeLow)) {
            sweeps.push({
              side: "LOW",
              direction: "BUY",
              level: lvl.price,
              levelLabel: lvl.label,
              extremePrice: extremeLow,
              candleIndex: sweepCandle.index,
              ts: sweepCandle.ts,
              timeIso: formatIsoTime(sweepCandle.ts)
            });
            break;
          }
        } else {
          let extremeHigh = -Infinity;
          let sweepCandle = null;
          for (let k = startIdx; k <= maxWindow; k += 1) {
            if (candles[k].high > lvl.price) {
              if (candles[k].high > extremeHigh) extremeHigh = candles[k].high;
              if (candles[k].close <= lvl.price) {
                sweepCandle = candles[k];
                break;
              }
            }
          }
          if (sweepCandle && Number.isFinite(extremeHigh)) {
            sweeps.push({
              side: "HIGH",
              direction: "SELL",
              level: lvl.price,
              levelLabel: lvl.label,
              extremePrice: extremeHigh,
              candleIndex: sweepCandle.index,
              ts: sweepCandle.ts,
              timeIso: formatIsoTime(sweepCandle.ts)
            });
            break;
          }
        }
      }
    }
    sweeps.sort((a, b) => a.candleIndex - b.candleIndex);
    return sweeps;
  }

  function computeHtfBias(h1Candles, entryCandles) {
    const src = Array.isArray(h1Candles) && h1Candles.length >= 15 ? h1Candles : entryCandles;
    const tfTag = Array.isArray(h1Candles) && h1Candles.length >= 15 ? "H1" : "TF";
    const swings = detectFractalSwings(src, 3, 3);
    const breaks = detectStructureShifts(src, swings);
    const lastBos = breaks.length > 0 ? breaks[breaks.length - 1] : null;
    const recentSlice = src.slice(-50);
    const rangeHigh = Math.max.apply(null, recentSlice.map((c) => c.high));
    const rangeLow = Math.min.apply(null, recentSlice.map((c) => c.low));
    const eq = (rangeHigh + rangeLow) / 2;
    const lastPrice = src[src.length - 1].close;
    const zone = rangeHigh > rangeLow ? (lastPrice <= eq ? "DISCOUNT" : "PREMIUM") : "EQUILIBRIUM";
    const direction = lastBos
      ? lastBos.direction
      : (src.length >= 2 && lastPrice >= src[src.length - 2].close ? "BUY" : "SELL");
    return { direction, tfTag, rangeHigh, rangeLow, zone };
  }

  /**
   * Menghitung SL yang ketat di luar zona/struktur invalidasi (tidak nyangkut di dalam zona entry).
   */
  function resolveSafeStopLoss(direction, entry, structuralExtreme, zoneBound, atrNow, spreadPrice, pair) {
    const spec = PAIR_SPECS[pair] || PAIR_SPECS.XAUUSD;
    const minDist = Math.max(spec.pipSize * 4, atrNow * 0.25, spreadPrice * 1.5);
    const pad = Math.max(atrNow * 0.2, spreadPrice);

    if (direction === "BUY") {
      const anchorLow = Math.min(
        Number.isFinite(structuralExtreme) ? structuralExtreme : entry - minDist,
        Number.isFinite(zoneBound) ? zoneBound : entry - minDist
      );
      let sl = anchorLow - pad;
      if (!(sl < entry - minDist * 0.6)) {
        sl = entry - minDist;
      }
      return sl;
    }

    const anchorHigh = Math.max(
      Number.isFinite(structuralExtreme) ? structuralExtreme : entry + minDist,
      Number.isFinite(zoneBound) ? zoneBound : entry + minDist
    );
    let sl = anchorHigh + pad;
    if (!(sl > entry + minDist * 0.6)) {
      sl = entry + minDist;
    }
    return sl;
  }

  /**
   * Menyusun TP1, TP2, TP3 bertingkat yang terpisah jelas (tanpa duplikat / TP identik tanpa tanda).
   */
  function buildTieredTargets(direction, entry, sl, liquidityLevels, fvgList, obList, fallbackHigh, fallbackLow, atrNow, pair) {
    const riskDist = Math.abs(entry - sl);
    if (!Number.isFinite(riskDist) || riskDist <= 0) return { targets: [], isSingleTp: false, singleTpReason: "" };

    const rawCandidates = [];
    for (let i = 0; i < liquidityLevels.length; i += 1) {
      const lvl = liquidityLevels[i];
      if (!lvl || !Number.isFinite(lvl.price)) continue;
      if (direction === "BUY" && lvl.price > entry + riskDist * MIN_RR_TP1) {
        rawCandidates.push({ price: lvl.price, label: lvl.label });
      } else if (direction === "SELL" && lvl.price < entry - riskDist * MIN_RR_TP1) {
        rawCandidates.push({ price: lvl.price, label: lvl.label });
      }
    }

    // Tambahkan zona FVG/OB lawan sebagai target likuiditas internal tambahan bila memenuhi RR
    for (let i = 0; i < fvgList.length; i += 1) {
      const f = fvgList[i];
      if (!f || f.mitigated) continue;
      if (direction === "BUY" && f.direction === "SELL" && f.bottom > entry + riskDist * MIN_RR_TP1) {
        rawCandidates.push({ price: f.bottom, label: `Bearish FVG ${formatPrice(pair, f.bottom)}` });
      } else if (direction === "SELL" && f.direction === "BUY" && f.top < entry - riskDist * MIN_RR_TP1) {
        rawCandidates.push({ price: f.top, label: `Bullish FVG ${formatPrice(pair, f.top)}` });
      }
    }

    for (let i = 0; i < obList.length; i += 1) {
      const o = obList[i];
      if (!o || o.mitigated) continue;
      if (direction === "BUY" && o.direction === "SELL" && o.bottom > entry + riskDist * MIN_RR_TP1) {
        rawCandidates.push({ price: o.bottom, label: `Bearish OB ${formatPrice(pair, o.bottom)}` });
      } else if (direction === "SELL" && o.direction === "BUY" && o.top < entry - riskDist * MIN_RR_TP1) {
        rawCandidates.push({ price: o.top, label: `Bullish OB ${formatPrice(pair, o.top)}` });
      }
    }

    if (direction === "BUY") {
      if (Number.isFinite(fallbackHigh) && fallbackHigh > entry + riskDist * MIN_RR_TP1) {
        rawCandidates.push({ price: fallbackHigh, label: `Swing High ${formatPrice(pair, fallbackHigh)}` });
      }
      rawCandidates.sort((a, b) => a.price - b.price);
    } else {
      if (Number.isFinite(fallbackLow) && fallbackLow < entry - riskDist * MIN_RR_TP1) {
        rawCandidates.push({ price: fallbackLow, label: `Swing Low ${formatPrice(pair, fallbackLow)}` });
      }
      rawCandidates.sort((a, b) => b.price - a.price);
    }

    const minStep = Math.max(riskDist * 0.45, atrNow * 0.35);
    const uniqueTargets = [];
    for (let i = 0; i < rawCandidates.length; i += 1) {
      const c = rawCandidates[i];
      const tooClose = uniqueTargets.some((u) => Math.abs(u.price - c.price) < minStep);
      if (!tooClose) {
        const rr = Number((Math.abs(c.price - entry) / riskDist).toFixed(2));
        uniqueTargets.push({ price: c.price, label: c.label, rr });
      }
      if (uniqueTargets.length >= 3) break;
    }

    if (uniqueTargets.length === 0) {
      return { targets: [], isSingleTp: false, singleTpReason: "" };
    }

    if (uniqueTargets.length === 1) {
      const only = uniqueTargets[0];
      const t2Price = direction === "BUY" ? only.price + riskDist * 0.75 : only.price - riskDist * 0.75;
      const t3Price = direction === "BUY" ? only.price + riskDist * 1.5 : only.price - riskDist * 1.5;
      uniqueTargets.push({
        price: t2Price,
        label: `Ekstensi +0.75R di atas ${only.label}`,
        rr: Number((Math.abs(t2Price - entry) / riskDist).toFixed(2))
      });
      uniqueTargets.push({
        price: t3Price,
        label: `Ekstensi +1.50R di atas ${only.label}`,
        rr: Number((Math.abs(t3Price - entry) / riskDist).toFixed(2))
      });
      return {
        targets: uniqueTargets,
        isSingleTp: true,
        singleTpReason: `Hanya 1 level likuiditas kunci terdeteksi (${only.label}); TP2/TP3 memakai proyeksi ekstensi berjarak.`
      };
    }

    if (uniqueTargets.length === 2) {
      const second = uniqueTargets[1];
      const t3Price = direction === "BUY" ? second.price + riskDist * 0.8 : second.price - riskDist * 0.8;
      uniqueTargets.push({
        price: t3Price,
        label: `Ekstensi +0.80R di atas ${second.label}`,
        rr: Number((Math.abs(t3Price - entry) / riskDist).toFixed(2))
      });
    }

    return { targets: uniqueTargets, isSingleTp: false, singleTpReason: "" };
  }

  function finalizeSetupWithGates(params) {
    const {
      pair, timeframe, methodKey, direction, entry, sl,
      zoneMin, zoneMax, invalidation, trigger, checklist,
      liquidityLevels, fvgList, obList, swingHigh, swingLow,
      atrNow, htfBias, nyCtx
    } = params;

    if (!Number.isFinite(entry) || !Number.isFinite(sl) || entry <= 0 || sl <= 0) return null;
    if (direction === "BUY" && !(sl < entry)) return null;
    if (direction === "SELL" && !(sl > entry)) return null;

    // Pastikan SL tidak berada di dalam zona entry/POI
    if (Number.isFinite(zoneMin) && Number.isFinite(zoneMax)) {
      const zLow = Math.min(zoneMin, zoneMax);
      const zHigh = Math.max(zoneMin, zoneMax);
      if (direction === "BUY" && sl >= zLow) return null;
      if (direction === "SELL" && sl <= zHigh) return null;
    }

    const isReversalSweep = methodKey === "sweep" || methodKey === "judas";
    if (htfBias && htfBias.direction && htfBias.direction !== direction && !isReversalSweep) {
      return null;
    }

    const tpBundle = buildTieredTargets(
      direction, entry, sl, liquidityLevels, fvgList, obList,
      swingHigh, swingLow, atrNow, pair
    );
    const targets = tpBundle.targets;
    if (!targets.length || targets[0].rr < MIN_RR_TP1) return null;

    const finalChecklist = checklist.slice();
    if (htfBias && htfBias.direction === direction) {
      finalChecklist.push(`✔ Searah bias ${htfBias.tfTag} (${direction}, zona ${htfBias.zone})`);
    }
    finalChecklist.push(`✔ RR ke TP1 1:${targets[0].rr} (>= 1.5) menuju ${targets[0].label}`);

    const tp1 = targets[0].price;
    const tp2 = targets[1] ? targets[1].price : tp1;
    const tp3 = targets[2] ? targets[2].price : tp2;

    const zLow = Number.isFinite(zoneMin) ? zoneMin : entry - Math.abs(entry - sl) * 0.2;
    const zHigh = Number.isFinite(zoneMax) ? zoneMax : entry + Math.abs(entry - sl) * 0.2;

    return {
      valid: true,
      pair,
      tf: timeframe,
      methodKey,
      selectedMethodKey: methodKey,
      methodLabel: METHOD_LABELS[methodKey] || methodKey.toUpperCase(),
      direction,
      orderType: direction === "BUY" ? "BUY LIMIT" : "SELL LIMIT",
      sessionName: nyCtx.sessionName,
      trigger,
      invalidation,
      checklist: finalChecklist,
      score: Math.min(10, Number((finalChecklist.length + (targets[0].rr >= 2 ? 1.5 : 1.0)).toFixed(1))),
      entry,
      entryFmt: formatPrice(pair, entry),
      zoneLow: Math.min(zLow, zHigh),
      zoneHigh: Math.max(zLow, zHigh),
      zoneRangeFmt: `${formatPrice(pair, Math.min(zLow, zHigh))} – ${formatPrice(pair, Math.max(zLow, zHigh))}`,
      sl,
      slFmt: formatPrice(pair, sl),
      slPips: toPips(pair, entry - sl),
      tp1,
      tp1Fmt: formatPrice(pair, tp1),
      tp1Pips: toPips(pair, tp1 - entry),
      tp1Label: targets[0].label,
      tp2,
      tp2Fmt: formatPrice(pair, tp2),
      tp2Pips: toPips(pair, tp2 - entry),
      tp2Label: targets[1] ? targets[1].label : targets[0].label,
      tp3,
      tp3Fmt: formatPrice(pair, tp3),
      tp3Pips: toPips(pair, tp3 - entry),
      tp3Label: targets[2] ? targets[2].label : targets[0].label,
      rrTp1: targets[0].rr,
      isSingleTp: tpBundle.isSingleTp,
      singleTpReason: tpBundle.singleTpReason
    };
  }

  function detectNPatternSetup(ctx) {
    const { candles, swings, shifts, liquidityLevels, fvgList, obList, spreadPrice, atrNow, pair, timeframe, htfBias, nyCtx } = ctx;
    const highs = swings.swingHighs;
    const lows = swings.swingLows;
    if (highs.length < 1 || lows.length < 1) return null;

    const lastHigh = highs[highs.length - 1];
    const lastLow = lows[lows.length - 1];
    const lastCandle = candles[candles.length - 1];

    let candidate = null;
    if (lastLow.index < lastHigh.index) {
      const bullShift = shifts.slice().reverse().find((s) => s.direction === "BUY" && s.index >= lastHigh.index);
      if (bullShift) {
        const legRange = Math.max(atrNow * 0.5, lastHigh.price - lastLow.price);
        const pbLow = lastHigh.price - legRange * 0.65;
        const pbHigh = lastHigh.price - legRange * 0.35;
        const entry = Math.min(lastCandle.close, (pbLow + pbHigh) / 2);
        const sl = resolveSafeStopLoss("BUY", entry, lastLow.price, pbLow, atrNow, spreadPrice, pair);
        candidate = {
          direction: "BUY",
          entry,
          sl,
          zoneMin: pbLow,
          zoneMax: pbHigh,
          legHigh: lastHigh.price,
          legLow: lastLow.price,
          breakLevel: bullShift.level,
          reason: `Impulse naik → Pullback sehat → Break struktur ${formatPrice(pair, bullShift.level)}`
        };
      }
    } else if (lastHigh.index < lastLow.index) {
      const bearShift = shifts.slice().reverse().find((s) => s.direction === "SELL" && s.index >= lastLow.index);
      if (bearShift) {
        const legRange = Math.max(atrNow * 0.5, lastHigh.price - lastLow.price);
        const pbLow = lastLow.price + legRange * 0.35;
        const pbHigh = lastLow.price + legRange * 0.65;
        const entry = Math.max(lastCandle.close, (pbLow + pbHigh) / 2);
        const sl = resolveSafeStopLoss("SELL", entry, lastHigh.price, pbHigh, atrNow, spreadPrice, pair);
        candidate = {
          direction: "SELL",
          entry,
          sl,
          zoneMin: pbLow,
          zoneMax: pbHigh,
          legHigh: lastHigh.price,
          legLow: lastLow.price,
          breakLevel: bearShift.level,
          reason: `Impulse turun → Pullback sehat → Break struktur ${formatPrice(pair, bearShift.level)}`
        };
      }
    }
    if (!candidate) return null;

    return finalizeSetupWithGates({
      pair, timeframe, methodKey: "n_pattern", direction: candidate.direction,
      entry: candidate.entry, sl: candidate.sl,
      zoneMin: candidate.zoneMin, zoneMax: candidate.zoneMax,
      invalidation: `Tembus batas pullback Pola N di ${formatPrice(pair, candidate.sl)}`,
      trigger: `POLA_N_${candidate.direction}_BREAK @ ${formatPrice(pair, candidate.breakLevel)}`,
      checklist: [
        `✔ Pola N ${candidate.direction}: ${candidate.reason}`,
        `✔ Pullback terukur di area ${formatPrice(pair, candidate.zoneMin)}–${formatPrice(pair, candidate.zoneMax)}`
      ],
      liquidityLevels, fvgList, obList,
      swingHigh: candidate.legHigh, swingLow: candidate.legLow,
      atrNow, htfBias, nyCtx
    });
  }

  function detectLiquiditySweepSetup(ctx) {
    const { candles, swings, sweeps, shifts, fvgList, obList, liquidityLevels, spreadPrice, atrNow, pair, timeframe, htfBias, nyCtx } = ctx;
    if (!sweeps.length) return null;
    const recentSweep = sweeps[sweeps.length - 1];
    if (candles.length - 1 - recentSweep.candleIndex > 14) return null;

    const dir = recentSweep.direction;
    const mssAfter = shifts.find((s) => s.direction === dir && s.index >= recentSweep.candleIndex);
    if (!mssAfter) return null;

    const fvgAfter = fvgList.slice().reverse().find((f) => f.direction === dir && !f.mitigated && f.createdIndex >= recentSweep.candleIndex);
    const obAfter = obList.slice().reverse().find((o) => o.direction === dir && !o.mitigated && o.displacementIndex >= recentSweep.candleIndex);
    if (!fvgAfter && !obAfter) return null;

    const zoneMin = fvgAfter ? fvgAfter.bottom : obAfter.bottom;
    const zoneMax = fvgAfter ? fvgAfter.top : obAfter.top;
    const entry = fvgAfter ? fvgAfter.ce : obAfter.mid50;
    const sl = resolveSafeStopLoss(dir, entry, recentSweep.extremePrice, dir === "BUY" ? zoneMin : zoneMax, atrNow, spreadPrice, pair);

    return finalizeSetupWithGates({
      pair, timeframe, methodKey: "sweep", direction: dir, entry, sl,
      zoneMin, zoneMax,
      invalidation: `Close di luar ekstrem sweep ${formatPrice(pair, recentSweep.extremePrice)}`,
      trigger: `SWEEP_${recentSweep.side}_AND_MSS @ ${formatPrice(pair, mssAfter.level)}`,
      checklist: [
        `✔ Sweep ${recentSweep.side} (${recentSweep.levelLabel}) lalu close balik`,
        `✔ MSS terkonfirmasi di ${formatPrice(pair, mssAfter.level)}`,
        fvgAfter
          ? `✔ FVG unmitigated ${formatPrice(pair, fvgAfter.bottom)}–${formatPrice(pair, fvgAfter.top)}`
          : `✔ OB unmitigated ${formatPrice(pair, obAfter.bottom)}–${formatPrice(pair, obAfter.top)}`
      ],
      liquidityLevels, fvgList, obList,
      swingHigh: swings.swingHighs.length ? swings.swingHighs[swings.swingHighs.length - 1].price : null,
      swingLow: swings.swingLows.length ? swings.swingLows[swings.swingLows.length - 1].price : null,
      atrNow, htfBias, nyCtx
    });
  }

  function detectJudasSwingSetup(ctx) {
    const { candles, latestAsia, nyCtx, shifts, fvgList, obList, liquidityLevels, spreadPrice, atrNow, pair, timeframe, htfBias } = ctx;
    if (!latestAsia || !(latestAsia.high > latestAsia.low)) return null;

    let judasSweep = null;
    for (let i = 0; i < candles.length; i += 1) {
      const p = getNyParts(candles[i].ts);
      const inJudas = (p.nyHour >= 2 && p.nyHour < 5) || (p.nyHour >= 7 && p.nyHour < 9);
      if (!inJudas && !nyCtx.isJudasWindow) continue;
      if (candles[i].high > latestAsia.high && candles[i].close <= latestAsia.high) {
        judasSweep = { side: "HIGH", direction: "SELL", level: latestAsia.high, extreme: candles[i].high, index: i };
      } else if (candles[i].low < latestAsia.low && candles[i].close >= latestAsia.low) {
        judasSweep = { side: "LOW", direction: "BUY", level: latestAsia.low, extreme: candles[i].low, index: i };
      }
    }
    if (!judasSweep) return null;

    const dir = judasSweep.direction;
    const mssAfter = shifts.find((s) => s.direction === dir && s.index >= judasSweep.index);
    if (!mssAfter) return null;

    const retestZone =
      fvgList.slice().reverse().find((f) => f.direction === dir && !f.mitigated && f.createdIndex >= judasSweep.index) ||
      obList.slice().reverse().find((o) => o.direction === dir && !o.mitigated && o.displacementIndex >= judasSweep.index);
    if (!retestZone) return null;

    const zoneMin = retestZone.bottom;
    const zoneMax = retestZone.top;
    const entry = retestZone.ce !== undefined ? retestZone.ce : retestZone.mid50;
    const sl = resolveSafeStopLoss(dir, entry, judasSweep.extreme, dir === "BUY" ? zoneMin : zoneMax, atrNow, spreadPrice, pair);

    return finalizeSetupWithGates({
      pair, timeframe, methodKey: "judas", direction: dir, entry, sl,
      zoneMin, zoneMax,
      invalidation: `Tembus ekstrem Judas ${formatPrice(pair, judasSweep.extreme)}`,
      trigger: `JUDAS_ASIA_${judasSweep.side}_SWEEP @ ${formatPrice(pair, judasSweep.level)}`,
      checklist: [
        `✔ Range Asia (${formatPrice(pair, latestAsia.low)}–${formatPrice(pair, latestAsia.high)})`,
        `✔ Judas sweep Asia ${judasSweep.side} (${nyCtx.sessionName}) & MSS searah ${dir}`
      ],
      liquidityLevels, fvgList, obList,
      swingHigh: latestAsia.high, swingLow: latestAsia.low,
      atrNow, htfBias, nyCtx
    });
  }

  function detectSmcObSetup(ctx) {
    const { obList, shifts, fvgList, liquidityLevels, spreadPrice, atrNow, pair, timeframe, htfBias, nyCtx } = ctx;
    if (!htfBias || !htfBias.direction) return null;
    const dir = htfBias.direction;

    const validBos = shifts.slice().reverse().find((s) => s.direction === dir);
    if (!validBos) return null;

    const validOb = obList.slice().reverse().find(
      (o) => o.direction === dir && !o.mitigated && o.hasFvgOverlap && o.fvg && !o.fvg.mitigated
    );
    if (!validOb) return null;

    const overlapTop = Math.min(validOb.top, validOb.fvg.top);
    const overlapBottom = Math.max(validOb.bottom, validOb.fvg.bottom);
    const zoneMin = overlapTop >= overlapBottom ? overlapBottom : validOb.bottom;
    const zoneMax = overlapTop >= overlapBottom ? overlapTop : validOb.top;
    const entry = (zoneMin + zoneMax) / 2;
    const sl = resolveSafeStopLoss(dir, entry, dir === "BUY" ? validOb.bottom : validOb.top, dir === "BUY" ? zoneMin : zoneMax, atrNow, spreadPrice, pair);

    return finalizeSetupWithGates({
      pair, timeframe, methodKey: "smc_ob", direction: dir, entry, sl,
      zoneMin, zoneMax,
      invalidation: `Close melewati wick OB ${formatPrice(pair, dir === "BUY" ? validOb.bottom : validOb.top)}`,
      trigger: `SMC_OB_FVG_OVERLAP @ ${formatPrice(pair, entry)}`,
      checklist: [
        `✔ Bias HTF ${htfBias.tfTag} ${dir} & BOS di ${formatPrice(pair, validBos.level)}`,
        `✔ OB ${formatPrice(pair, validOb.bottom)}–${formatPrice(pair, validOb.top)} overlap FVG unmitigated`
      ],
      liquidityLevels, fvgList, obList,
      swingHigh: htfBias.rangeHigh, swingLow: htfBias.rangeLow,
      atrNow, htfBias, nyCtx
    });
  }

  function detectSilverBulletSetup(ctx) {
    const { candles, nyCtx, sweeps, shifts, fvgList, obList, liquidityLevels, spreadPrice, atrNow, pair, timeframe, htfBias } = ctx;
    const recentSweep = sweeps.slice().reverse().find((sw) => candles.length - 1 - sw.candleIndex <= 22);
    if (!recentSweep) return null;

    const dir = recentSweep.direction;
    const mssAfter = shifts.find((s) => s.direction === dir && s.index >= recentSweep.candleIndex);
    if (!mssAfter) return null;

    const windowFvg = fvgList.slice().reverse().find((f) => {
      if (f.direction !== dir || f.mitigated || f.createdIndex < mssAfter.index) return false;
      if (!nyCtx.isSilverBulletWindow) return true;
      const p = getNyParts(f.ts);
      return p.nyHour === 3 || p.nyHour === 10 || p.nyHour === 14;
    });
    if (!windowFvg) return null;

    const firstFvgCandle = candles[Math.max(0, windowFvg.createdIndex - 2)];
    const sl = resolveSafeStopLoss(
      dir,
      windowFvg.ce,
      dir === "BUY" ? firstFvgCandle.low : firstFvgCandle.high,
      dir === "BUY" ? windowFvg.bottom : windowFvg.top,
      atrNow,
      spreadPrice,
      pair
    );

    return finalizeSetupWithGates({
      pair, timeframe, methodKey: "silver_bullet", direction: dir, entry: windowFvg.ce, sl,
      zoneMin: windowFvg.bottom, zoneMax: windowFvg.top,
      invalidation: `Tembus balik candle pertama FVG di ${formatPrice(pair, sl)}`,
      trigger: `SILVER_BULLET_${nyCtx.silverBulletWindow || "ACTIVE"}`,
      checklist: [
        nyCtx.isSilverBulletWindow
          ? `✔ Jendela Silver Bullet aktif (${nyCtx.silverBulletWindow})`
          : "✔ Struktur FVG pasca-sweep & MSS tervalidasi",
        `✔ Sweep ${recentSweep.side} + MSS & FVG (${formatPrice(pair, windowFvg.bottom)}–${formatPrice(pair, windowFvg.top)})`
      ],
      liquidityLevels, fvgList, obList,
      swingHigh: Math.max.apply(null, candles.slice(-30).map((c) => c.high)),
      swingLow: Math.min.apply(null, candles.slice(-30).map((c) => c.low)),
      atrNow, htfBias, nyCtx
    });
  }

  function detectFibOteSetup(ctx) {
    const { candles, swings, shifts, fvgList, obList, liquidityLevels, spreadPrice, atrNow, pair, timeframe, htfBias, nyCtx } = ctx;
    if (!swings.swingHighs.length || !swings.swingLows.length) return null;

    const lastHigh = swings.swingHighs[swings.swingHighs.length - 1];
    const lastLow = swings.swingLows[swings.swingLows.length - 1];

    let dir = null, legLow = null, legHigh = null;
    if (lastLow.index < lastHigh.index && shifts.some((s) => s.direction === "BUY" && s.index >= lastLow.index)) {
      dir = "BUY";
      legLow = lastLow.price;
      legHigh = lastHigh.price;
    } else if (lastHigh.index < lastLow.index && shifts.some((s) => s.direction === "SELL" && s.index >= lastHigh.index)) {
      dir = "SELL";
      legHigh = lastHigh.price;
      legLow = lastLow.price;
    }
    if (!dir || !(legHigh > legLow)) return null;

    const legRange = legHigh - legLow;
    const fib062 = dir === "BUY" ? legHigh - legRange * 0.62 : legLow + legRange * 0.62;
    const fib079 = dir === "BUY" ? legHigh - legRange * 0.79 : legLow + legRange * 0.79;
    const entry0705 = dir === "BUY" ? legHigh - legRange * 0.705 : legLow + legRange * 0.705;
    const zoneMin = Math.min(fib062, fib079);
    const zoneMax = Math.max(fib062, fib079);
    const sl = resolveSafeStopLoss(dir, entry0705, dir === "BUY" ? legLow : legHigh, dir === "BUY" ? zoneMin : zoneMax, atrNow, spreadPrice, pair);

    const checklist = [
      `✔ Leg impuls ${dir} (${formatPrice(pair, legLow)}–${formatPrice(pair, legHigh)}) setelah MSS`,
      `✔ Zona Fib OTE 0.62–0.79 (${formatPrice(pair, zoneMin)}–${formatPrice(pair, zoneMax)}), entry 0.705 (${formatPrice(pair, entry0705)})`
    ];
    if (
      fvgList.some((f) => !f.mitigated && f.top >= zoneMin && f.bottom <= zoneMax) ||
      obList.some((o) => !o.mitigated && o.top >= zoneMin && o.bottom <= zoneMax)
    ) {
      checklist.push("✔ Bonus konfluensi FVG/OB di dalam zona OTE");
    }

    return finalizeSetupWithGates({
      pair, timeframe, methodKey: "ote", direction: dir, entry: entry0705, sl,
      zoneMin, zoneMax,
      invalidation: `Tembus titik 0 leg impuls di ${formatPrice(pair, sl)}`,
      trigger: `FIB_OTE_0705 @ ${formatPrice(pair, entry0705)}`,
      checklist, liquidityLevels, fvgList, obList,
      swingHigh: legHigh, swingLow: legLow,
      atrNow, htfBias, nyCtx
    });
  }

  function buildSignalSetup(input) {
    const opts = input || {};
    const pair = normalizePair(opts.pair);
    const timeframe = normalizeTf(opts.timeframe || opts.tf);
    const requestedMethod = normalizeMethod(opts.method || opts.methodKey || "auto");
    const nowMs = Number.isFinite(Number(opts.nowMs)) ? Number(opts.nowMs) : Date.now();

    const spec = PAIR_SPECS[pair];
    const tfInfo = TF_SPECS[timeframe];
    const nyCtx = getNySessionContext(nowMs);
    const candles = normalizeCandleArray(opts.candles || []);
    const h1Candles = normalizeCandleArray(opts.h1Candles || []);

    if (candles.length < 15) {
      return {
        valid: false,
        status: "NO_SETUP",
        reason: `Data candle ${pair} ${timeframe} belum mencukupi (${candles.length}/15 candle).`,
        pair,
        tf: timeframe,
        methodKey: requestedMethod,
        methodLabel: METHOD_LABELS[requestedMethod] || requestedMethod
      };
    }

    const atrSeries = calculateAtrSeries(candles, 14);
    const rawAtr = atrSeries[atrSeries.length - 1] || spec.baseAtrM15 * tfInfo.atrMult;
    const atrNow = Math.max(spec.pipSize * 2, rawAtr);
    const spreadPrice = spec.defaultSpreadPips * spec.pipSize;

    const swings = detectFractalSwings(candles, 3, 3);
    const shifts = detectStructureShifts(candles, swings);
    const fvgList = detectFVGs(candles, atrSeries, 0.25);
    const obList = detectOrderBlocks(candles, atrSeries, fvgList);
    const liqInfo = extractLiquidityLevels(candles, swings, pair);
    const sweeps = detectSweeps(candles, liqInfo.levels);
    const htfBias = computeHtfBias(h1Candles, candles);

    const ctx = {
      pair, timeframe, candles, atrNow, spreadPrice,
      swings, shifts, fvgList, obList,
      liquidityLevels: liqInfo.levels, latestAsia: liqInfo.latestAsia,
      sweeps, htfBias, nyCtx
    };

    const detectors = {
      n_pattern: function () { return detectNPatternSetup(ctx); },
      sweep: function () { return detectLiquiditySweepSetup(ctx); },
      judas: function () { return detectJudasSwingSetup(ctx); },
      smc_ob: function () { return detectSmcObSetup(ctx); },
      silver_bullet: function () { return detectSilverBulletSetup(ctx); },
      ote: function () { return detectFibOteSetup(ctx); }
    };

    const keysToRun = requestedMethod === "auto"
      ? Object.keys(detectors)
      : [requestedMethod];

    const validSetups = [];
    for (let i = 0; i < keysToRun.length; i += 1) {
      const k = keysToRun[i];
      if (!detectors[k]) continue;
      const setup = detectors[k]();
      if (setup && setup.valid) validSetups.push(setup);
    }

    if (!validSetups.length) {
      return {
        valid: false,
        status: "NO_SETUP",
        reason: `Belum ada setup ${METHOD_LABELS[requestedMethod]} yang memenuhi validasi struktur & RR >= 1:${MIN_RR_TP1} pada ${pair} ${timeframe}.`,
        pair,
        tf: timeframe,
        methodKey: requestedMethod,
        methodLabel: METHOD_LABELS[requestedMethod] || requestedMethod,
        htfBias,
        swingHigh: swings.swingHighs.length ? swings.swingHighs[swings.swingHighs.length - 1].price : null,
        swingLow: swings.swingLows.length ? swings.swingLows[swings.swingLows.length - 1].price : null
      };
    }

    const dirs = new Set(validSetups.map((s) => s.direction));
    if (dirs.size > 1) {
      return {
        valid: false,
        status: "NO_SETUP",
        reason: `Konfluensi bentrok (BUY vs SELL terdeteksi bersamaan pada ${pair} ${timeframe}) — dikunci NO_SETUP demi aturan 1 arah.`,
        pair,
        tf: timeframe,
        methodKey: requestedMethod,
        methodLabel: METHOD_LABELS[requestedMethod] || requestedMethod
      };
    }

    validSetups.sort((a, b) => b.score - a.score);
    const chosen = Object.assign({}, validSetups[0]);
    chosen.status = "VALID";
    chosen.expiresAt = nowMs + tfInfo.expiryMin * 60 * 1000;

    if (requestedMethod === "auto") {
      if (validSetups.length >= 2) {
        chosen.score = Math.min(10, Number((chosen.score + 0.8).toFixed(1)));
        chosen.checklist = chosen.checklist.concat([
          `✔ Konfluensi ${validSetups.length} metode searah (${validSetups.map((s) => s.selectedMethodKey.toUpperCase()).join(" + ")})`
        ]);
      }
      chosen.methodKey = "auto";
      chosen.methodLabel = `AUTO → ${chosen.selectedMethodKey.toUpperCase()}`;
    }

    return chosen;
  }

  const LiamMethods = {
    version: VERSION,
    PAIR_SPECS,
    TF_SPECS,
    METHOD_LABELS,
    MIN_RR_TP1,
    normalizePair,
    normalizeTf,
    normalizeMethod,
    formatPrice,
    toPips,
    getNyParts,
    getNySessionContext,
    normalizeCandleArray,
    calculateAtrSeries,
    detectFractalSwings,
    detectFVGs,
    detectOrderBlocks,
    detectStructureShifts,
    extractLiquidityLevels,
    detectSweeps,
    computeHtfBias,
    buildSignalSetup
  };

  global.LiamMethods = LiamMethods;
  if (typeof global.buildSignalSetup !== "function") {
    global.buildSignalSetup = buildSignalSetup;
  }
})(typeof window !== "undefined" ? window : globalThis);
