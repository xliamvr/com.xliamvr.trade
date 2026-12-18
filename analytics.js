/* ============================================================================
 * LiamvTrade — analytics.js
 * Backtest walk-forward jujur, statistik jurnal mendalam, kalkulator posisi,
 * pengaturan spread, dan seleksi pengingat news. Murni logika (tanpa DOM)
 * agar bisa diuji stub di Node. Tidak menciptakan data: backtest hanya
 * memakai candle asli yang diberikan pemanggil.
 *
 * MODEL BACKTEST (dinyatakan apa adanya di UI):
 * - Sinyal hanya dari candle tertutup sampai bar i (engine yang sama,
 *   methods.js buildSignalSetup). Hasil dinilai dari candle SESUDAH i.
 * - Satu posisi pada satu waktu; scan berikutnya mulai setelah posisi
 *   selesai/kedaluwarsa (tidak ada tumpukan sinyal duplikat).
 * - Entry limit harus terjemput; TP/SL tersentuh sebelum entry = terlewat.
 * - SL & TP dalam candle yang sama = SL dulu (konservatif).
 * - Manajemen bertahap sesuai guidance engine: 50% di TP1 lalu SL sisa ke
 *   break-even; 25% di TP2; 25% runner ke TP3.
 * - Horizon TERPISAH: expiry entry (menunggu limit terjemput) tidak sama
 *   dengan umur trade sesudah terisi. Umur trade maks per TF: M5 48 bar,
 *   M15 96, H1 48, H4 24, atau sampai TP/SL; lewat itu keluar di close
 *   candle terakhir umur trade (EXPIRED).
 * - Biaya spread (pengaturan per pair) dikurangkan sekali per trade dalam R.
 * - News lock historis TIDAK disimulasikan (kalender historis tidak ada);
 *   hasil masa lalu bukan jaminan hasil ke depan.
 * ============================================================================ */
(function (global) {
  "use strict";

  var PAIRS = ["XAUUSD", "US100", "BTCUSDT", "EURUSD"];
  var DEFAULT_SPREAD_PIPS = { XAUUSD: 2.5, US100: 2.0, BTCUSDT: 15.0, EURUSD: 1.0 };
  var PIP_SIZE = { XAUUSD: 0.1, US100: 1.0, BTCUSDT: 1.0, EURUSD: 0.0001 };
  // Nilai USD per 1.0 gerakan harga per 1 lot (asumsi kontrak umum broker):
  // XAU 100 oz/lot, EUR 100.000 unit/lot, US100 1 kontrak ($1/poin),
  // BTC 1 unit. Broker bisa berbeda — dilabeli di UI.
  var CONTRACT_PER_LOT = { XAUUSD: 100, EURUSD: 100000, US100: 1, BTCUSDT: 1 };
  var UNIT_LABEL = { XAUUSD: "oz", EURUSD: "unit EUR", US100: "kontrak", BTCUSDT: "BTC" };
  var TF_MS = { M5: 300000, M15: 900000, H1: 3600000, H4: 14400000 };
  var TF_EXPIRY_MIN = { M5: 25, M15: 60, H1: 180, H4: 360 }; // expiry ENTRY saja
  var TF_TRADE_MAX_BARS = { M5: 48, M15: 96, H1: 48, H4: 24 }; // umur trade sesudah terisi

  function num(v) { var n = Number(v); return Number.isFinite(n) ? n : null; }
  function round(v, d) { var f = Math.pow(10, d || 2); return Math.round(v * f) / f; }

  function normalizeSpreadPips(raw) {
    var out = {};
    PAIRS.forEach(function (p) {
      var v = raw ? num(raw[p]) : null;
      out[p] = v !== null && v >= 0 && v <= 500 ? v : DEFAULT_SPREAD_PIPS[p];
    });
    return out;
  }

  // ---------- Kalkulator posisi ----------
  function positionSize(input) {
    var o = input || {};
    var pair = PAIRS.indexOf(String(o.pair || "").toUpperCase()) >= 0
      ? String(o.pair).toUpperCase() : "XAUUSD";
    var balance = num(o.balance);
    var entry = num(o.entry);
    var sl = num(o.sl);
    var leverage = num(o.leverage);
    var lotStep = num(o.lotStep) > 0 ? num(o.lotStep) : 0.01;
    var minLot = num(o.minLot) > 0 ? num(o.minLot) : 0.01;
    var maxLot = num(o.maxLot) > 0 ? num(o.maxLot) : null;
    var riskAmount = num(o.riskAmount);
    var riskPct = num(o.riskPct);
    if (riskAmount === null && balance !== null && riskPct !== null) {
      riskAmount = balance * riskPct / 100;
    }
    if (entry === null || sl === null || entry <= 0 || sl <= 0 || entry === sl) {
      return { ok: false, pair: pair, error: "Entry dan SL harus terisi dan berbeda." };
    }
    if (riskAmount === null || riskAmount <= 0) {
      return { ok: false, pair: pair, error: "Isi modal + risiko % atau nominal risiko." };
    }
    var contract = CONTRACT_PER_LOT[pair];
    var slDistance = Math.abs(entry - sl);
    var lossPerLot = slDistance * contract;
    var rawLot = riskAmount / lossPerLot;
    var lot = Math.floor(rawLot / lotStep) * lotStep;
    lot = round(lot, 4);
    var capped = false;
    if (maxLot !== null && lot > maxLot) { lot = maxLot; capped = true; }
    var belowMin = lot < minLot;
    var shownLot = belowMin ? minLot : lot;
    var actualRisk = shownLot * lossPerLot;
    var pipValue = PIP_SIZE[pair] * contract * shownLot;
    var margin = leverage !== null && leverage > 0
      ? shownLot * contract * entry / leverage : null;
    return {
      ok: true,
      pair: pair,
      direction: sl < entry ? "BUY" : "SELL",
      entry: entry,
      sl: sl,
      slDistance: round(slDistance, 5),
      slPips: round(slDistance / PIP_SIZE[pair], 1),
      balance: balance,
      riskPct: balance ? round(riskAmount / balance * 100, 3) : riskPct,
      riskTarget: round(riskAmount, 2),
      rawLot: round(rawLot, 4),
      lot: round(shownLot, 4),
      lotStep: lotStep,
      belowMinLot: belowMin,
      cappedByMaxLot: capped,
      units: round(shownLot * contract, 4),
      unitLabel: UNIT_LABEL[pair],
      contractPerLot: contract,
      pipValuePerLot: round(PIP_SIZE[pair] * contract, 4),
      pipValue: round(pipValue, 4),
      valuePerPoint: round(contract * shownLot, 4),
      actualRisk: round(actualRisk, 2),
      actualRiskPct: balance ? round(actualRisk / balance * 100, 3) : null,
      leverage: leverage,
      marginEstimate: margin === null ? null : round(margin, 2),
      assumptionNote: "Asumsi kontrak umum: XAU 100 oz/lot, EUR 100.000 unit/lot, " +
        "US100 $1/poin/lot, BTC 1 unit/lot. Kontrak broker bisa berbeda — cek spesifikasi broker."
    };
  }

  // ---------- Statistik jurnal ----------
  function sessionOf(ts) {
    var h = new Date(Number(ts) + 7 * 3600000).getUTCHours(); // jam WIB
    if (h >= 6 && h < 14) return "Asia";
    if (h >= 14 && h < 20) return "London";
    if (h >= 20 || h < 3) return "New York";
    return "Sepi (03-06 WIB)";
  }

  // Label kelompok skor jujur dari uji awal BTC: skor belum terkalibrasi
  // sebagai keyakinan; 7+ tidak diklaim paling yakin.
  function scoreGroupLabel(score) {
    var s = num(score);
    if (s === null) return "Tanpa skor";
    if (s < 5) return "Di bawah 5 (belum terbukti)";
    if (s < 6) return "Sedang";
    if (s < 7) return "Kuat (terbaik di uji awal)";
    return "Skor tinggi (belum terbukti di uji awal)";
  }
  function scoreBand(score) {
    var s = num(score);
    if (s === null) return "Tanpa skor";
    if (s < 5) return "4,0-4,9 · " + scoreGroupLabel(s);
    if (s < 6) return "5,0-5,9 · " + scoreGroupLabel(s);
    if (s < 7) return "6,0-6,9 · " + scoreGroupLabel(s);
    return "7,0+ · " + scoreGroupLabel(s);
  }

  function journalR(item) {
    if (!item || item.status !== "done" || !item.outcome || item.outcome === "UNKNOWN") return null;
    var r = num(item.rMultiple);
    if (r !== null) return r;
    var entry = num(item.entry), sl = num(item.sl);
    if (entry === null || sl === null || entry === sl) return null;
    if (item.outcome === "SL") return -1;
    if (item.outcome === "BE" || item.outcome === "EXPIRED" || item.outcome === "CANCEL") return 0;
    var tp = { TP1: num(item.tp1), TP2: num(item.tp2), TP3: num(item.tp3) }[item.outcome];
    if (tp !== null) return round(Math.abs(tp - entry) / Math.abs(entry - sl), 2);
    return null;
  }

  function summarizeTrades(trades) {
    // trades: [{r}] hanya yang selesai & diketahui.
    var wins = trades.filter(function (t) { return t.r > 0; });
    var losses = trades.filter(function (t) { return t.r < 0; });
    var grossWin = wins.reduce(function (a, t) { return a + t.r; }, 0);
    var grossLoss = Math.abs(losses.reduce(function (a, t) { return a + t.r; }, 0));
    var totalR = trades.reduce(function (a, t) { return a + t.r; }, 0);
    var cum = 0, peak = 0, maxDd = 0;
    trades.forEach(function (t) {
      cum += t.r; if (cum > peak) peak = cum;
      if (peak - cum > maxDd) maxDd = peak - cum;
    });
    var decided = wins.length + losses.length;
    return {
      count: trades.length,
      wins: wins.length,
      losses: losses.length,
      flats: trades.length - decided,
      winRate: decided ? round(wins.length / decided * 100, 1) : null,
      totalR: round(totalR, 2),
      avgR: trades.length ? round(totalR / trades.length, 3) : null,
      profitFactor: grossLoss > 0 ? round(grossWin / grossLoss, 2)
        : grossWin > 0 ? null : 0,
      profitFactorNote: grossLoss === 0 && grossWin > 0 ? "tanpa loss" : null,
      maxDrawdownR: round(maxDd, 2),
      smallSample: trades.length < 20
    };
  }

  function groupStats(items, keyFn) {
    var groups = {};
    items.forEach(function (it) {
      var k = keyFn(it) || "-";
      if (!groups[k]) groups[k] = [];
      groups[k].push(it);
    });
    return Object.keys(groups).sort().map(function (k) {
      var s = summarizeTrades(groups[k]);
      s.key = k;
      return s;
    });
  }

  function journalStats(logs) {
    var all = Array.isArray(logs) ? logs : [];
    function doneTrades(list) {
      return list
        .map(function (item) {
          var r = journalR(item);
          return r === null ? null : { item: item, r: r, ts: Number(item.timestamp) || 0 };
        })
        .filter(Boolean)
        .sort(function (a, b) { return a.ts - b.ts; });
    }
    function breakdown(list) {
      var trades = doneTrades(list);
      var flat = trades.map(function (t) {
        return {
          r: t.r,
          method: t.item.methodKey || t.item.methodLabel || "-",
          pair: t.item.pair || "-",
          timeframe: t.item.timeframe || "-",
          session: sessionOf(t.ts),
          scoreBand: scoreBand(t.item.score)
        };
      });
      var cum = 0;
      var curve = trades.map(function (t) {
        cum = round(cum + t.r, 3);
        return { ts: t.ts, r: t.r, cumR: cum };
      });
      return {
        total: list.length,
        done: trades.length,
        unknown: list.filter(function (i) { return i.outcome === "UNKNOWN"; }).length,
        summary: summarizeTrades(flat),
        byMethod: groupStats(flat, function (x) { return x.method; }),
        byPair: groupStats(flat, function (x) { return x.pair; }),
        byTimeframe: groupStats(flat, function (x) { return x.timeframe; }),
        bySession: groupStats(flat, function (x) { return x.session; }),
        byScore: groupStats(flat, function (x) { return x.scoreBand; }),
        curve: curve
      };
    }
    return {
      taken: breakdown(all.filter(function (i) { return i.taken !== false; })),
      notTaken: breakdown(all.filter(function (i) { return i.taken === false; })),
      all: breakdown(all)
    };
  }

  // ---------- Backtest walk-forward ----------
  function cleanCandles(raw) {
    return (Array.isArray(raw) ? raw : [])
      .map(function (c) {
        return {
          ts: num(c && (c.ts !== undefined ? c.ts : c.timestampMs)),
          open: num(c && (c.open !== undefined ? c.open : c.o)),
          high: num(c && (c.high !== undefined ? c.high : c.h)),
          low: num(c && (c.low !== undefined ? c.low : c.l)),
          close: num(c && (c.close !== undefined ? c.close : c.c))
        };
      })
      .filter(function (c) {
        return c.ts > 0 && c.open > 0 && c.high > 0 && c.low > 0 && c.close > 0;
      })
      .sort(function (a, b) { return a.ts - b.ts; })
      .filter(function (c, i, arr) { return i === 0 || c.ts !== arr[i - 1].ts; });
  }

  function simulateTrade(sig, future, entryExpiryBars, spreadPrice, tradeMaxBars) {
    // future: candle sesudah bar sinyal. Mengembalikan hasil + bar keluar.
    var isBuy = sig.direction === "BUY";
    var entry = num(sig.entry), sl = num(sig.sl);
    var tps = [num(sig.tp1), num(sig.tp2), num(sig.tp3)];
    var risk = Math.abs(entry - sl);
    var weights = [0.5, 0.25, 0.25];
    var touch = function (c, price) { return isBuy ? c.low <= price : c.high >= price; };
    var touchTp = function (c, price) { return isBuy ? c.high >= price : c.low <= price; };
    var entryLimit = Math.min(future.length, entryExpiryBars);
    var filledAt = -1;
    for (var i = 0; i < entryLimit; i++) {
      var c = future[i];
      if (filledAt < 0) {
        var tpBefore = tps[0] !== null && touchTp(c, tps[0]);
        var slBefore = touch(c, sl);
        if (!touch(c, entry)) {
          if (tpBefore || slBefore) {
            return { filled: false, outcome: "MISSED", r: 0, exitBar: i, maxTp: 0 };
          }
          continue;
        }
        filledAt = i;
        // Candle pengisi entry: SL & TP sama-sama tersentuh = SL dulu.
        if (slBefore) {
          return { filled: true, outcome: "SL", r: -1 - spreadPrice / risk, exitBar: i, maxTp: 0 };
        }
        if (tpBefore) {
          // TP1 kena di candle yang sama sesudah entry terjemput: bagian
          // TP1 terealisasi, sisa dilindungi BE; lanjutkan penilaian sisa.
          return finishAfterTp1(1, i);
        }
        continue;
      }
    }
    if (filledAt < 0) {
      return { filled: false, outcome: "EXPIRED_NO_FILL", r: 0, exitBar: entryLimit - 1, maxTp: 0 };
    }
    return finishAfterTp1(0, filledAt);

    function finishAfterTp1(startTp, fromBar) {
      // Umur trade dihitung dari bar terisi, terpisah dari expiry entry.
      var tradeLimit = Math.min(future.length,
        filledAt + Math.max(1, Math.round(tradeMaxBars || 96)));
      var maxTp = startTp;
      var realized = 0;
      var remaining = 1;
      for (var k = 0; k < maxTp; k++) {
        realized += weights[k] * Math.abs(tps[k] - entry) / risk;
        remaining -= weights[k];
      }
      var be = entry; // SL sisa pindah ke break-even setelah TP1
      for (var j = fromBar + 1; j < tradeLimit; j++) {
        var bar = future[j];
        var slPrice = maxTp >= 1 ? be : sl;
        var hitSl = touch(bar, slPrice);
        var nextTp = maxTp < 3 ? tps[maxTp] : null;
        var hitTp = nextTp !== null && touchTp(bar, nextTp);
        if (hitSl && hitTp) hitTp = false; // SL dulu, konservatif
        if (hitSl) {
          var exitR = Math.abs(slPrice - entry) / risk * (maxTp >= 1 ? 0 : -1);
          if (maxTp === 0) exitR = -1;
          realized += remaining * exitR;
          return {
            filled: true,
            outcome: maxTp >= 1 ? "TP" + maxTp + "+BE" : "SL",
            r: realized - spreadPrice / risk,
            exitBar: j, maxTp: maxTp
          };
        }
        if (hitTp) {
          realized += weights[maxTp] * Math.abs(nextTp - entry) / risk;
          remaining -= weights[maxTp];
          maxTp += 1;
          if (maxTp >= 3) {
            return {
              filled: true, outcome: "TP3",
              r: realized - spreadPrice / risk, exitBar: j, maxTp: 3
            };
          }
          // TP2 & TP3 dalam candle yang sama tidak diasumsikan.
        }
      }
      var lastClose = future[tradeLimit - 1] ? future[tradeLimit - 1].close : entry;
      var signed = isBuy ? lastClose - entry : entry - lastClose;
      realized += remaining * signed / risk;
      return {
        filled: true,
        outcome: maxTp >= 1 ? "TP" + maxTp + "+EXPIRED" : "EXPIRED",
        r: realized - spreadPrice / risk,
        exitBar: tradeLimit - 1, maxTp: maxTp
      };
    }
  }

  function* backtestGen(opts) {
    var o = opts || {};
    var pair = PAIRS.indexOf(String(o.pair || "").toUpperCase()) >= 0
      ? String(o.pair).toUpperCase() : "XAUUSD";
    var tf = TF_MS[o.timeframe] ? o.timeframe : "M15";
    var candles = cleanCandles(o.candles);
    var h1All = cleanCandles(o.h1Candles);
    var h4All = cleanCandles(o.h4Candles);
    var build = o.buildSignalSetup;
    var minScore = Math.min(10, Math.max(4, num(o.minScore) !== null ? num(o.minScore) : 5));
    var spreadPips = num(o.spreadPips) !== null && num(o.spreadPips) >= 0
      ? num(o.spreadPips) : DEFAULT_SPREAD_PIPS[pair];
    var spreadPrice = spreadPips * PIP_SIZE[pair];
    var warmup = Math.max(60, num(o.warmup) || 80);
    var windowBars = Math.max(80, num(o.windowBars) || 150);
    var entryExpiryBars = Math.max(4, Math.round(TF_EXPIRY_MIN[tf] * 60000 / TF_MS[tf]));
    var tradeMaxBars = TF_TRADE_MAX_BARS[tf];
    var trades = [];
    var signals = 0, missed = 0, noFill = 0, scanned = 0;
    var lastKey = "";

    if (typeof build !== "function") {
      return { ok: false, error: "Engine buildSignalSetup tidak tersedia." };
    }
    if (candles.length < warmup + 10) {
      return {
        ok: false, pair: pair, timeframe: tf, candleCount: candles.length,
        error: "Candle historis belum cukup untuk backtest (" + candles.length +
          ", perlu >" + (warmup + 10) + "). Ambil riwayat lebih panjang atau pilih TF lebih besar."
      };
    }

    var i = warmup;
    while (i < candles.length - 1) {
      scanned += 1;
      if (scanned % 15 === 0) yield { index: i, total: candles.length };
      var bar = candles[i];
      var nowMs = bar.ts + TF_MS[tf]; // waktu tutup candle i
      var slice = candles.slice(Math.max(0, i - windowBars + 1), i + 1);
      var h1 = (tf === "H1" ? slice : h1All.filter(function (c) {
        return c.ts + TF_MS.H1 <= nowMs;
      }).slice(-120));
      var h4 = (tf === "H4" ? slice : h4All.filter(function (c) {
        return c.ts + TF_MS.H4 <= nowMs;
      }).slice(-120));
      var sig = null;
      try {
        sig = build({
          pair: pair, timeframe: tf, method: o.method || "auto",
          candles: slice, h1Candles: h1, h4Candles: h4,
          livePrice: bar.close, nowMs: nowMs,
          feedVerifiedLive: true, lastUpdateTs: nowMs,
          highImpactEvents: [], spreadPips: spreadPips
        });
      } catch (_) { sig = null; }

      var valid = sig && (sig.valid === true || sig.status === "VALID") &&
        num(sig.entry) > 0 && num(sig.sl) > 0 && Number(sig.score) >= minScore;
      if (!valid) { i += 1; continue; }

      var key = [sig.direction, sig.entryFmt || sig.entry, sig.slFmt || sig.sl].join("|");
      if (key === lastKey) { i += 1; continue; }
      lastKey = key;
      signals += 1;
      var future = candles.slice(i + 1);
      var sim = simulateTrade(sig, future, entryExpiryBars, spreadPrice, tradeMaxBars);
      var exitIndex = i + 1 + Math.max(0, sim.exitBar);
      if (!sim.filled) {
        if (sim.outcome === "MISSED") missed += 1; else noFill += 1;
      } else {
        trades.push({
          ts: bar.ts,
          exitTs: candles[Math.min(exitIndex, candles.length - 1)].ts,
          pair: pair, timeframe: tf,
          method: sig.selectedMethodKey || sig.methodKey || "auto",
          direction: sig.direction,
          score: Number(sig.score),
          session: sessionOf(bar.ts),
          entry: num(sig.entry), sl: num(sig.sl),
          tp1: num(sig.tp1), tp2: num(sig.tp2), tp3: num(sig.tp3),
          outcome: sim.outcome, maxTp: sim.maxTp,
          r: round(sim.r, 3)
        });
      }
      // Satu posisi pada satu waktu: lompat melewati bar keluar.
      i = Math.max(i + 1, exitIndex + 1);
    }

    var flat = trades.map(function (t) {
      return {
        r: t.r, method: t.method, pair: t.pair, timeframe: t.timeframe,
        session: t.session, scoreBand: scoreBand(t.score)
      };
    });
    var cum = 0;
    var curve = trades.map(function (t) {
      cum = round(cum + t.r, 3);
      return { ts: t.ts, r: t.r, cumR: cum };
    });
    return {
      ok: true,
      pair: pair, timeframe: tf, method: o.method || "auto",
      minScore: minScore, spreadPips: spreadPips,
      entryExpiryBars: entryExpiryBars, tradeMaxBars: tradeMaxBars,
      candleCount: candles.length,
      fromTs: candles[0].ts, toTs: candles[candles.length - 1].ts,
      scannedBars: scanned,
      signals: signals, filled: trades.length, missed: missed, noFill: noFill,
      summary: summarizeTrades(flat),
      byMethod: groupStats(flat, function (x) { return x.method; }),
      byPair: groupStats(flat, function (x) { return x.pair; }),
      byTimeframe: groupStats(flat, function (x) { return x.timeframe; }),
      bySession: groupStats(flat, function (x) { return x.session; }),
      byScore: groupStats(flat, function (x) { return x.scoreBand; }),
      curve: curve,
      trades: trades,
      honestyNote: "Hasil masa lalu bukan jaminan hasil ke depan. News lock historis " +
        "tidak disimulasikan, slippage di luar spread tidak dihitung, dan sampel " +
        "kecil (<20 trade) belum bisa disimpulkan. Kalibrasi skor masih diuji " +
        "dari jurnal: di uji awal BTC kelompok 6,0-6,9 paling menghasilkan dan " +
        "7+ belum terbukti paling yakin. Horizon: expiry entry " + entryExpiryBars +
        " bar, umur trade maks " + tradeMaxBars + " bar sesudah terisi atau sampai TP/SL."
    };
  }

  function backtestCore(opts) {
    var gen = backtestGen(opts);
    var step = gen.next();
    while (!step.done) step = gen.next();
    return step.value;
  }

  // Versi async berchunk agar UI HP tidak membeku; progres dilaporkan.
  function runBacktest(opts, onProgress) {
    return new Promise(function (resolve) {
      var gen = backtestGen(opts);
      var pump = function () {
        var step = gen.next();
        if (step.done) {
          if (onProgress) onProgress(100);
          resolve(step.value);
          return;
        }
        if (onProgress && step.value) {
          onProgress(Math.min(99, Math.round(step.value.index / step.value.total * 100)));
        }
        if (typeof setTimeout === "function") setTimeout(pump, 0);
        else pump();
      };
      if (typeof setTimeout === "function") setTimeout(pump, 30);
      else pump();
    });
  }

  // ---------- Pengingat news Sangat Tinggi ----------
  var VERY_HIGH_RE = /(fomc|federal funds|interest rate decision|non-?farm|nfp|consumer price|cpi|core pce|pce price)/i;
  function selectNewsReminders(events, nowMs, leadMin) {
    var lead = (num(leadMin) || 15) * 60000;
    return (Array.isArray(events) ? events : []).filter(function (e) {
      if (!e) return false;
      var ts = num(e.timestampMs !== undefined ? e.timestampMs : e.ts);
      if (ts === null) return false;
      var impact = String(e.impact || "").toLowerCase();
      var spikeCat = e.spike && e.spike.category ? String(e.spike.category) : "";
      var veryHigh = spikeCat === "Sangat Tinggi" ||
        (impact === "high" && VERY_HIGH_RE.test(String(e.title || "")));
      if (!veryHigh) return false;
      var diff = ts - nowMs;
      return diff > 0 && diff <= lead;
    });
  }

  global.LiamAnalytics = {
    PAIRS: PAIRS,
    DEFAULT_SPREAD_PIPS: DEFAULT_SPREAD_PIPS,
    PIP_SIZE: PIP_SIZE,
    CONTRACT_PER_LOT: CONTRACT_PER_LOT,
    normalizeSpreadPips: normalizeSpreadPips,
    positionSize: positionSize,
    sessionOf: sessionOf,
    scoreBand: scoreBand,
    scoreGroupLabel: scoreGroupLabel,
    TF_TRADE_MAX_BARS: TF_TRADE_MAX_BARS,
    journalR: journalR,
    summarizeTrades: summarizeTrades,
    journalStats: journalStats,
    cleanCandles: cleanCandles,
    simulateTrade: simulateTrade,
    backtestCore: backtestCore,
    runBacktest: runBacktest,
    selectNewsReminders: selectNewsReminders
  };
})(typeof window !== "undefined" ? window : globalThis);
