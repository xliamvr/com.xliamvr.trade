const DEFAULT_CONFIG = {
  enabled: true,
  pairs: ["XAUUSD", "US100", "EURUSD", "BTCUSDT"],
  timeframes: ["M5", "M15", "H1", "H4"],
  methods: ["auto"],
  minScore: 5,
  lot: 0.01,
  // Pengingat push news Sangat Tinggi: bawaan MATI, dinyalakan Liam di aplikasi.
  newsPushVeryHigh: false,
  newsPushLeadMin: 15,
  // Spread broker per pair (pip); kosong = estimasi bawaan engine.
  spreadPips: {}
};

const PAIR_SPECS = {
  XAUUSD: {
    source: "twelvedata",
    apiSymbol: "XAU/USD",
    label: "XAUUSD",
    instrumentId: "XAUUSD",
    instrumentLabel: "XAUUSD spot (TwelveData)",
    instrumentKind: "spot",
    decimals: 2,
    pipSize: 0.1,
    pipValuePerLot: 10,
    baseAtrM15: 3.2,
    defaultSpreadPips: 2.5
  },
  US100: {
    source: "yahoo",
    apiSymbol: "%5ENDX",
    label: "US100",
    instrumentId: "^NDX",
    instrumentLabel: "^NDX · indeks Nasdaq (bukan CFD US100)",
    instrumentKind: "index",
    decimals: 2,
    pipSize: 1.0,
    pipValuePerLot: 1,
    baseAtrM15: 34.0,
    defaultSpreadPips: 2.0
  },
  BTCUSDT: {
    source: "coinbase",
    apiSymbol: "BTCUSDT",
    label: "BTCUSDT",
    instrumentId: "BTC-USD",
    instrumentLabel: "BTC-USD spot (Coinbase)",
    instrumentKind: "spot",
    decimals: 2,
    pipSize: 1.0,
    pipValuePerLot: 1,
    baseAtrM15: 180.0,
    defaultSpreadPips: 15.0
  },
  EURUSD: {
    source: "twelvedata",
    apiSymbol: "EUR/USD",
    label: "EURUSD",
    instrumentId: "EURUSD",
    instrumentLabel: "EURUSD spot (TwelveData)",
    instrumentKind: "spot",
    decimals: 5,
    pipSize: 0.0001,
    pipValuePerLot: 10,
    baseAtrM15: 0.0014,
    defaultSpreadPips: 1.0
  }
};

const TF_MAP = {
  M5:  { td: "5min",  bn: "5m",  intervalMin: 2,  atrMult: 0.45, expiryMin: 25,  candleMs: 5 * 60 * 1000,   label: "M5 Scalping" },
  M15: { td: "15min", bn: "15m", intervalMin: 6,  atrMult: 0.80, expiryMin: 60,  candleMs: 15 * 60 * 1000,  label: "M15 Intraday" },
  H1:  { td: "1h",    bn: "1h",  intervalMin: 30, atrMult: 1.55, expiryMin: 180, candleMs: 60 * 60 * 1000,  label: "H1 Session Swing" },
  H4:  { td: "4h",    bn: "4h",  intervalMin: 60, atrMult: 2.75, expiryMin: 360, candleMs: 240 * 60 * 1000, label: "H4 HTF Swing" }
};

const METHOD_CATALOG = {
  auto:          { key: "auto",          name: "Auto Sniper (Multi-Confluence + Pola N)", shortTag: "AUTO" },
  n_pattern:     { key: "n_pattern",     name: "Pola N (Impulse-Pullback-Break)",        shortTag: "POLA N" },
  sweep:         { key: "sweep",         name: "Liquidity Sweep + MSS",                  shortTag: "SWEEP" },
  judas:         { key: "judas",         name: "ICT Judas Swing (Asia Range)",           shortTag: "JUDAS" },
  smc_ob:        { key: "smc_ob",        name: "SMC Order Block + FVG Confluence",       shortTag: "SMC OB" },
  silver_bullet: { key: "silver_bullet", name: "ICT Silver Bullet (Time-Window FVG)",    shortTag: "SILVER BULLET" },
  ote:           { key: "ote",           name: "FIB OTE (0.62–0.79 / Entry 0.705)",      shortTag: "FIB OTE" },
  xliamvr_v6:    { key: "xliamvr_v6",    name: "XLIAMVR V6 (Sweep Skor Konfluensi M5)",  shortTag: "XLIAMVR V6" }
};

const MIN_RR_TP1 = 1.5;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};


// Semua fetch keluar worker ber-timeout agar cron tidak menggantung.
async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(tid);
  }
}

// P0: fail-closed. Tanpa ADMIN_SECRET terpasang, endpoint sensitif ditolak.
function requireAdmin(request, env) {
  if (!env.ADMIN_SECRET) {
    return jsonResponse({ error: "ADMIN_SECRET belum dipasang di Worker" }, 503);
  }
  const auth = request.headers.get("Authorization");
  if (auth !== `Bearer ${env.ADMIN_SECRET}`) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }
  return null;
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    // News publik baca-saja: sumber TETAP server-side (bukan proxy terbuka).
    // Browser HP sering gagal fetch ForexFactory/FXStreet langsung
    // (CORS/ISP/situs terblokir), jadi worker yang mengambilkannya.
    if (url.pathname === "/news/calendar" || url.pathname === "/news/wire") {
      if (request.method !== "GET") {
        return newsJsonResponse(request, { error: "Method not allowed" }, 405);
      }
      return url.pathname === "/news/calendar"
        ? handleNewsCalendar(request, env)
        : handleNewsWire(request, env);
    }

    // Snapshot latar belakang publik baca-saja: hasil scan terakhir worker
    // agar aplikasi langsung menampilkan data saat dibuka. Tanpa rahasia,
    // CORS sama ketatnya dengan /news/* (github.io + localhost).
    if (url.pathname === "/snapshot") {
      if (request.method !== "GET") {
        return newsJsonResponse(request, { error: "Method not allowed" }, 405);
      }
      return handleSnapshot(request, env);
    }

    if (url.pathname === "/config" && request.method === "GET") {
      const cfg = await getConfig(env);
      return jsonResponse(cfg);
    }

    if (url.pathname === "/config" && request.method === "POST") {
      const denied = requireAdmin(request, env);
      if (denied) return denied;
      const body = await request.json();
      const current = await getConfig(env);
      const updated = normalizeConfig({ ...current, ...body });
      await env.LIAM_KV.put("config", JSON.stringify(updated));
      return jsonResponse({ ok: true, config: updated });
    }

    if (url.pathname === "/status" && request.method === "GET") {
      const denied = requireAdmin(request, env);
      if (denied) return denied;
      const cfg = await getConfig(env);
      const snap = await env.LIAM_KV.get(SNAPSHOT_KEY, "json").catch(() => null);
      const lastScan = snap
        ? { time: snap.updatedAt, summary: snap.lastScanSummary || [] }
        : await env.LIAM_KV.get("last_scan", "json");
      return jsonResponse({ ok: true, enabled: cfg.enabled, config: cfg, lastScan });
    }

    if (url.pathname === "/push/subscribe" && request.method === "POST") {
      return handlePushSubscribe(request, env);
    }

    if (url.pathname === "/push/test" && request.method === "POST") {
      const denied = requireAdmin(request, env);
      if (denied) return denied;
      const sent = await sendPushToAll(env, {
        title: "LiamvTrade — Tes Push",
        body: "Push latar belakang aktif. Sinyal valid akan masuk ke sini.",
        tag: "liamvtrade-test"
      });
      return jsonResponse({ ok: true, sent });
    }

    if (url.pathname === "/telegram/test" && request.method === "POST") {
      const denied = requireAdmin(request, env);
      if (denied) return denied;
      if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
        return jsonResponse({
          ok: false,
          error: "TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID belum dipasang di Worker"
        }, 503);
      }
      const body = await request.json().catch(() => ({}));
      const example = ["entry", "tp", "sl"].includes(body?.example) ? body.example : null;
      let text = "✅ LiamvTrade — tes Telegram dari worker berhasil. Sinyal berikutnya akan masuk ke sini.";
      if (example) {
        const sig = {
          pair: "EURUSD", tf: "M15", timeframe: "M15", orderType: "BUY LIMIT",
          methodKey: "auto", selectedMethodKey: "ote",
          sessionName: "Off-Session / NY Close",
          entryFmt: "1.06987", slFmt: "1.06887", slPips: "10",
          tp1Fmt: "1.07181", tp1Pips: "19.4",
          tp2Fmt: "1.07181", tp2Pips: "19.4",
          tp3Fmt: "1.07181", tp3Pips: "19.4",
          rrTp1: "1.68", score: 6.7,
          tp1Label: "Swing High 1.07191",
          checklist: [
            "Leg impuls BUY (1.06956–1.07060) setelah MSS",
            "Zona Fib OTE 0.62–0.79, entry 0.705",
            "Parsial 50% di TP1, lalu SL ke BE"
          ]
        };
        const label = "<b>TES CONTOH — JANGAN DIAMBIL</b>";
        if (example === "entry") {
          text = `${label}\n${buildTelegramSignalText(sig, "0.01")}`;
        } else {
          const stage = example === "tp" ? "TP1 KENA" : "SL KENA";
          const table = [
            tgRow("Entry", sig.entryFmt),
            tgRow("SL", sig.slFmt),
            tgRow("TP1", sig.tp1Fmt),
            tgRow("TP2", sig.tp2Fmt),
            tgRow("TP3", sig.tp3Fmt)
          ].join("\n");
          text = [label, `<b>${stage} — EURUSD M15</b>`, "BUY LIMIT", `<pre>${tgEsc(table)}</pre>`].join("\n");
        }
      }
      try {
        const res = await fetchWithTimeout(
          `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: env.TELEGRAM_CHAT_ID,
              text,
              parse_mode: "HTML"
            })
          }
        );
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          return jsonResponse({
            ok: false,
            error: "Telegram menolak pesan tes",
            telegramStatus: res.status
          }, 502);
        }
        return jsonResponse({ ok: true, sent: true, example });
      } catch (_) {
        return jsonResponse({ ok: false, error: "Gagal menghubungi Telegram" }, 502);
      }
    }

    if (url.pathname === "/scan") {
      const denied = requireAdmin(request, env);
      if (denied) return denied;
      const logs = await runScanner(env, true);
      return jsonResponse({ ok: true, logs });
    }

    return jsonResponse({ status: "Liamvtrade Quant Cloud Engine Active (v4.1 ICT/SMC)" });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(Promise.allSettled([
      runScanner(env, false),
      maybeNewsPushReminder(env)
    ]));
  }
};

// Validasi langganan push: endpoint hanya layanan push browser dikenal,
// kunci base64url ukuran wajar, body kecil, origin aplikasi, rate-limit IP.
// Tanpa ini endpoint terbuka bisa dibanjiri langganan palsu ke KV.
const PUSH_ENDPOINT_HOSTS = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com"
];
function isAllowedPushEndpoint(raw) {
  let u;
  try { u = new URL(String(raw || "")); } catch (_) { return false; }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  if (u.port && u.port !== "443") return false;
  if (String(raw).length > 1024) return false;
  const host = u.hostname.toLowerCase();
  return PUSH_ENDPOINT_HOSTS.includes(host) ||
    host.endsWith(".notify.windows.com") ||
    host.endsWith(".push.services.mozilla.com");
}
function isBase64UrlKey(value, minLen, maxLen) {
  const v = String(value || "");
  return v.length >= minLen && v.length <= maxLen && /^[A-Za-z0-9_-]+={0,2}$/.test(v);
}
async function handlePushSubscribe(request, env) {
  const origin = request.headers.get("Origin") || "";
  const originOk = !origin || origin === "https://xliamvr.github.io" ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (!originOk) return jsonResponse({ error: "Origin tidak diizinkan" }, 403);
  const ctype = request.headers.get("Content-Type") || "";
  if (!ctype.includes("application/json")) {
    return jsonResponse({ error: "Content-Type harus application/json" }, 415);
  }
  const rawText = await request.text().catch(() => "");
  if (!rawText || rawText.length > 8192) {
    return jsonResponse({ error: "Body tidak valid/terlalu besar" }, 400);
  }
  let body = null;
  try { body = JSON.parse(rawText); } catch (_) {}
  const sub = body && body.subscription;
  if (!sub || !isAllowedPushEndpoint(sub.endpoint) || !sub.keys ||
      !isBase64UrlKey(sub.keys.p256dh, 80, 120) ||
      !isBase64UrlKey(sub.keys.auth, 16, 40)) {
    return jsonResponse({ error: "Subscription tidak valid" }, 400);
  }
  if (sub.expirationTime !== null && sub.expirationTime !== undefined &&
      !(Number(sub.expirationTime) > Date.now())) {
    return jsonResponse({ error: "Subscription sudah kedaluwarsa" }, 400);
  }
  // Rate-limit kasar per IP: maks 10 subscribe/jam (KV TTL 1 jam).
  try {
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const rateKey = "push_rate:" + await sha256Hex(ip);
    const count = Number(await env.LIAM_KV.get(rateKey)) || 0;
    if (count >= 10) return jsonResponse({ error: "Terlalu sering, coba lagi nanti" }, 429);
    await env.LIAM_KV.put(rateKey, String(count + 1), { expirationTtl: 3600 });
  } catch (_) {}
  const clean = {
    endpoint: String(sub.endpoint),
    expirationTime: sub.expirationTime || null,
    keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) },
    createdAtMs: Date.now()
  };
  const id = await sha256Hex(clean.endpoint);
  await env.LIAM_KV.put(`push_sub:${id}`, JSON.stringify(clean));
  return jsonResponse({ ok: true });
}

function normalizePair(pair) {
  const clean = String(pair || "XAUUSD").trim().toUpperCase();
  if (clean === "BTC" || clean === "BTCUSD" || clean === "BTCUSDT") return "BTCUSDT";
  if (clean === "NDX" || clean === "NASDAQ" || clean === "NAS100" || clean === "US100") return "US100";
  if (clean === "GOLD" || clean === "XAU" || clean === "XAUUSD") return "XAUUSD";
  if (clean === "EUR" || clean === "EURUSD") return "EURUSD";
  return PAIR_SPECS[clean] ? clean : null;
}

function normalizeMethodKey(m) {
  const clean = String(m || "").trim().toLowerCase();
  if (clean === "auto" || clean === "auto_sniper" || clean === "all_method") return "auto";
  if (clean === "n_pattern" || clean === "pola_n" || clean === "npattern") return "n_pattern";
  if (clean === "sweep" || clean === "liq_sweep") return "sweep";
  if (clean === "judas" || clean === "judas_swing") return "judas";
  if (clean === "smc_ob" || clean === "fvg" || clean === "ob") return "smc_ob";
  if (clean === "silver_bullet" || clean === "sb") return "silver_bullet";
  if (clean === "ote" || clean === "fib_ote") return "ote";
  if (clean === "xliamvr" || clean === "xliamvr_v6" || clean === "v6") return "xliamvr_v6";
  return METHOD_CATALOG[clean] ? clean : null;
}

// Label kelompok skor jujur dari uji awal BTC: skor belum terkalibrasi
// sebagai keyakinan; 7+ tidak diklaim paling yakin.
function scoreGroupLabel(score) {
  const s = Number(score);
  if (!Number.isFinite(s)) return "Tanpa skor";
  if (s < 5) return "Di bawah 5 (belum terbukti)";
  if (s < 6) return "Sedang";
  if (s < 7) return "Kuat (terbaik di uji awal)";
  return "Skor tinggi (belum terbukti di uji awal)";
}

function normalizeConfig(rawCfg) {
  const merged = { ...DEFAULT_CONFIG, ...(rawCfg || {}) };
  const pairs = Array.isArray(merged.pairs)
    ? Array.from(new Set(merged.pairs.map(normalizePair).filter(Boolean)))
    : DEFAULT_CONFIG.pairs;
  const timeframes = Array.isArray(merged.timeframes)
    ? Array.from(new Set(merged.timeframes.map((t) => String(t).toUpperCase()).filter((t) => TF_MAP[t])))
    : DEFAULT_CONFIG.timeframes;
  const methods = Array.isArray(merged.methods)
    ? Array.from(new Set(merged.methods.map(normalizeMethodKey).filter(Boolean)))
    : DEFAULT_CONFIG.methods;

  return {
    enabled: Boolean(merged.enabled),
    pairs: pairs.length ? pairs : [],
    timeframes: timeframes.length ? timeframes : [],
    methods: methods.length ? methods : ["auto"],
    minScore: Math.min(10, Math.max(4, Number.isFinite(Number(merged.minScore)) ? Number(merged.minScore) : 5)),
    lot: Number.isFinite(Number(merged.lot)) && Number(merged.lot) > 0 ? Number(merged.lot) : 0.01,
    newsPushVeryHigh: Boolean(merged.newsPushVeryHigh),
    newsPushLeadMin: Math.max(5, Math.min(60,
      Number.isFinite(Number(merged.newsPushLeadMin)) ? Number(merged.newsPushLeadMin) : 15)),
    spreadPips: normalizeSpreadPipsConfig(merged.spreadPips)
  };
}

function normalizeSpreadPipsConfig(raw) {
  const out = {};
  for (const pair of ["XAUUSD", "US100", "BTCUSDT", "EURUSD"]) {
    const v = raw ? Number(raw[pair]) : NaN;
    const cap = { XAUUSD: 10, US100: 12, BTCUSDT: 60, EURUSD: 5 }[pair] || 500;
    if (Number.isFinite(v) && v >= 0) out[pair] = Math.min(cap, v);
  }
  return out;
}

async function getConfig(env) {
  const raw = await env.LIAM_KV.get("config");
  return normalizeConfig(raw ? JSON.parse(raw) : DEFAULT_CONFIG);
}

// ===== Snapshot latar belakang (KV snapshot_v1) =====
// Ditulis tiap scan yang benar-benar jalan, digabung dengan snapshot
// sebelumnya agar hasil semua pair/TF tetap lengkap walau cron hanya
// men-scan TF yang jatuh tempo. Isi publik: tanpa secret/config sensitif.
const SNAPSHOT_KEY = "snapshot_v1";
const SNAPSHOT_ACTIVE_TTL_MS = {
  M5: 25 * 60000, M15: 60 * 60000, H1: 180 * 60000, H4: 360 * 60000
};
const SNAPSHOT_HISTORY_MAX = 30;
const SNAPSHOT_HISTORY_RETENTION_MS = 7 * 24 * 3600000;
const SNAPSHOT_TRADE_MAX_BARS = { M5: 48, M15: 96, H1: 48, H4: 24 };
function snapshotActiveTtlMs(tf) {
  return SNAPSHOT_ACTIVE_TTL_MS[tf] || 60 * 60000;
}
function snapshotSignalKey(sig) {
  if (!sig) return "";
  return String(sig.key || [sig.pair, sig.timeframe, sig.direction,
    sig.entryFmt, sig.slFmt, sig.methodKey || sig.selectedMethodKey].join("|"));
}
function snapshotSignalIsTerminal(sig) {
  if (!sig || sig.outcome === "UNKNOWN") return false;
  return Boolean(sig.closedAtMs || /^(TP[123](\+(BE|EXPIRED))?|SL|MISSED|EXPIRED_NO_FILL|EXPIRED)$/
    .test(String(sig.outcome || "")));
}
function snapshotSignalStatusLabel(sig) {
  const status = String((sig && sig.status) || "ACTIVE").toUpperCase();
  if (status === "ACTIVE") return "AKTIF";
  if (status === "RUNNING") return "RUNNING";
  if (status === "EXPIRED") return "KEDALUWARSA";
  if (/^TP[123]$/.test(status)) return status + " KENA";
  if (status === "SL") return "SL KENA";
  if (status === "MISSED") return "TERLEWAT";
  return status;
}
function snapshotStageLabel(stage) {
  return stage === "ACTIVE" ? "AKTIF"
    : stage === "ENTRY" ? "ENTRY TERISI"
    : stage === "RUNNING" ? "RUNNING"
    : /^TP[123]$/.test(stage) ? stage + " KENA"
    : stage === "SL" ? "SL KENA"
    : stage === "MISSED" ? "TERLEWAT"
    : stage === "EXPIRED" ? "KEDALUWARSA" : stage;
}
function appendSnapshotStage(sig, stage, atMs) {
  if (!sig || !stage) return sig;
  const history = Array.isArray(sig.statusHistory) ? sig.statusHistory.slice() : [];
  const at = Number.isFinite(Number(atMs)) ? Number(atMs) : Date.now();
  if (!history.some((e) => e && e.stage === stage)) {
    history.push({ stage, label: snapshotStageLabel(stage), atMs: at });
  }
  sig.statusHistory = history
    .sort((a, b) => Number(a.atMs) - Number(b.atMs))
    .slice(-12);
  return sig;
}
function normalizeSnapshotSignal(rawSig, nowMs) {
  if (!rawSig || !rawSig.pair || !rawSig.timeframe) return null;
  const sig = { ...rawSig };
  sig.key = snapshotSignalKey(sig);
  if (!sig.key) return null;
  sig.foundAtMs = Number(sig.foundAtMs) || Number(sig.lastSeenAtMs) || nowMs;
  sig.lastSeenAtMs = Number(sig.lastSeenAtMs) || sig.foundAtMs;
  sig.updatedAtMs = Number(sig.updatedAtMs) || sig.lastSeenAtMs;
  const ttlExpiry = sig.foundAtMs + snapshotActiveTtlMs(sig.timeframe);
  sig.expiresAtMs = Math.min(Number(sig.expiresAtMs) || ttlExpiry, ttlExpiry);
  sig.maxTpReached = Math.max(0, Math.min(3, Number(sig.maxTpReached) || 0));
  sig.entered = Boolean(sig.entered || sig.triggeredAtMs);
  sig.outcome = sig.outcome || null;
  sig.closedAtMs = Number(sig.closedAtMs) || null;
  if (!sig.status) {
    sig.status = sig.outcome && /^TP[123]/.test(sig.outcome) ? sig.outcome.slice(0, 3)
      : sig.outcome === "SL" ? "SL"
      : sig.outcome ? "EXPIRED"
      : sig.maxTpReached > 0 ? "TP" + sig.maxTpReached
      : sig.entered ? "RUNNING"
      : sig.expiresAtMs <= nowMs ? "EXPIRED" : "ACTIVE";
  }
  sig.status = String(sig.status).toUpperCase();
  if (sig.status === "ACTIVE" && sig.expiresAtMs <= nowMs) sig.status = "EXPIRED";
  sig.statusHistory = Array.isArray(sig.statusHistory) ? sig.statusHistory : [];
  if (!sig.statusHistory.length) {
    appendSnapshotStage(sig, "ACTIVE", sig.foundAtMs);
    if (sig.entered) appendSnapshotStage(sig, "ENTRY", sig.triggeredAtMs || sig.foundAtMs);
    for (let n = 1; n <= sig.maxTpReached; n++) {
      appendSnapshotStage(sig, "TP" + n, sig.updatedAtMs || sig.foundAtMs);
    }
    if (sig.outcome === "SL") appendSnapshotStage(sig, "SL", sig.closedAtMs || sig.updatedAtMs);
  }
  sig.statusLabel = snapshotSignalStatusLabel(sig);
  return sig;
}

// Nilai riwayat dari candle sesudah sinyal ditemukan. Hanya hasil yang
// benar-benar tersentuh candle yang diklaim TP/SL; celah data tidak
// dikarang menjadi hasil. Urutan konservatif sama jurnal/backtest:
// SL/BE dulu bila TP tersentuh pada candle yang sama.
function evaluateSnapshotSignal(rawSig, rawCandles, nowMs) {
  const sig = normalizeSnapshotSignal(rawSig, nowMs);
  if (!sig || snapshotSignalIsTerminal(sig)) return sig;
  // Nilai ulang dari nol: entered/maxTp lama (termasuk sisa bug candle
  // berjalan) tidak boleh bertahan bila candle sesudah sinyal tidak
  // membuktikannya lagi.
  sig.entered = false;
  sig.maxTpReached = 0;
  sig.triggeredAtMs = null;
  const tfMs = (TF_MAP[sig.timeframe] || {}).candleMs || 900000;
  const entry = Number(sig.entry), sl = Number(sig.sl);
  const isBuy = String(sig.direction || "").toUpperCase() === "BUY";
  const tps = [Number(sig.tp1), Number(sig.tp2), Number(sig.tp3)]
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => Math.abs(a - entry) - Math.abs(b - entry));
  if (!(entry > 0) || !(sl > 0) || !tps.length) return sig;
  const candles = (Array.isArray(rawCandles) ? rawCandles : [])
    .map((c) => ({ ts: Number(c && c.ts), high: Number(c && c.high),
      low: Number(c && c.low), close: Number(c && c.close) }))
    // Hanya candle yang MULAI sesudah sinyal lahir. Candle berjalan yang
    // mulai sebelum sinyal tidak boleh dinilai dari high/low utuhnya:
    // pergerakan sebelum foundAtMs bukan fill/TP sinyal ini (bug TP1/TP2
    // tercatat di menit yang sama dengan sinyal, 2026-12-27).
    .filter((c) => Number.isFinite(c.ts) && c.ts >= sig.foundAtMs &&
      c.ts <= nowMs && Number.isFinite(c.high) && Number.isFinite(c.low) &&
      Number.isFinite(c.close))
    .sort((a, b) => a.ts - b.ts)
    .filter((c, i, arr) => i === 0 || c.ts !== arr[i - 1].ts);
  // Celah candle: hanya nilai sampai sebelum celah; sesudahnya UNKNOWN,
  // bukan EXPIRED_NO_FILL/TP/SL karangan.
  let firstGapIndex = -1;
  for (let gi = 1; gi < candles.length; gi++) {
    if (candles[gi].ts - candles[gi - 1].ts > tfMs * 1.5) { firstGapIndex = gi; break; }
  }
  const hasCandleGap = firstGapIndex >= 0;
  if (hasCandleGap) candles.length = firstGapIndex;
  if (!candles.length) {
    if (sig.status === "ACTIVE" && sig.expiresAtMs <= nowMs) sig.status = "EXPIRED";
    sig.statusLabel = snapshotSignalStatusLabel(sig);
    return sig;
  }
  const touchEntry = (c) => isBuy ? c.low <= entry : c.high >= entry;
  const touchSlSide = (c, price) => isBuy ? c.low <= price : c.high >= price;
  const touchTp = (c, price) => isBuy ? c.high >= price : c.low <= price;
  const entryExpiryBars = Math.max(1, Math.ceil((sig.expiresAtMs - sig.foundAtMs) / tfMs));
  const tradeMaxBars = SNAPSHOT_TRADE_MAX_BARS[sig.timeframe] || 96;
  // Evaluasi ulang kronologis dari awal bila candle menutupi waktu sinyal;
  // status parsial lama tidak boleh membuat candle sebelum TP terbaca BE.
  let filledBar = -1;
  let maxTp = 0;
  const finish = (status, outcome, candle, exitPrice) => {
    sig.status = status;
    sig.outcome = outcome;
    sig.maxTpReached = maxTp;
    sig.entered = filledBar >= 0;
    if (filledBar >= 0 && candles[filledBar]) {
      sig.triggeredAtMs = sig.triggeredAtMs || candles[filledBar].ts;
    }
    sig.closedAtMs = candle ? Math.min(nowMs, candle.ts + tfMs) : nowMs;
    if (filledBar >= 0) appendSnapshotStage(sig, "ENTRY", sig.triggeredAtMs || (candles[filledBar] && candles[filledBar].ts));
    for (let n = 1; n <= maxTp; n++) appendSnapshotStage(sig, "TP" + n, sig.closedAtMs);
    if (outcome === "SL" || outcome === "MISSED" || /^EXPIRED/.test(outcome)) {
      appendSnapshotStage(sig, outcome === "SL" ? "SL" : outcome === "MISSED" ? "MISSED" : "EXPIRED", sig.closedAtMs);
    }
    sig.exitPrice = Number.isFinite(Number(exitPrice)) ? Number(exitPrice) : null;
    sig.updatedAtMs = nowMs;
    sig.statusLabel = snapshotSignalStatusLabel(sig);
    return sig;
  };

  if (filledBar < 0) {
    const entryCandles = candles.filter((c) => c.ts < sig.expiresAtMs);
    // Candle pertama yang bisa dinilai mulai paling lambat satu TF
    // sesudah sinyal (batas candle berikutnya); lebih telat = celah data.
    const entryCoverageOk = entryCandles.length > 0 &&
      entryCandles[0].ts <= sig.foundAtMs + tfMs;
    if (!entryCoverageOk) {
      if (sig.entered || sig.maxTpReached > 0) {
        const deadline = (Number(sig.triggeredAtMs) || sig.foundAtMs) +
          tradeMaxBars * tfMs;
        sig.status = nowMs >= deadline
          ? (sig.maxTpReached > 0 ? "TP" + sig.maxTpReached : "EXPIRED")
          : (sig.maxTpReached > 0 ? "TP" + sig.maxTpReached : "RUNNING");
        if (nowMs >= deadline) {
          sig.outcome = sig.outcome || "UNKNOWN";
          sig.closedAtMs = sig.closedAtMs || deadline;
          sig.statusReason = "Hasil akhir tidak terdeteksi: candle sesudah entry tidak lengkap";
        }
      } else {
        sig.status = sig.expiresAtMs <= nowMs ? "EXPIRED" : "ACTIVE";
        if (sig.status === "EXPIRED") {
          sig.outcome = sig.outcome || "UNKNOWN";
          sig.closedAtMs = sig.closedAtMs || sig.expiresAtMs;
          sig.statusReason = "Hasil tidak terdeteksi: candle sesudah sinyal tidak lengkap";
        }
      }
      sig.updatedAtMs = nowMs;
      sig.statusLabel = snapshotSignalStatusLabel(sig);
      return sig;
    }
    const entryLimit = Math.min(entryCandles.length, entryExpiryBars);
    for (let i = 0; i < entryLimit; i++) {
      const c = entryCandles[i];
      if (!touchEntry(c)) {
        if (touchTp(c, tps[0]) || touchSlSide(c, sl)) {
          return finish("EXPIRED", "MISSED", c, c.close);
        }
        continue;
      }
      filledBar = i;
      sig.triggeredAtMs = sig.triggeredAtMs || c.ts;
      appendSnapshotStage(sig, "ENTRY", c.ts);
      if (touchSlSide(c, sl)) return finish("SL", "SL", c, sl);
      while (maxTp < 3 && touchTp(c, tps[maxTp])) {
        maxTp += 1;
        appendSnapshotStage(sig, "TP" + maxTp, c.ts + tfMs);
      }
      if (maxTp >= 3) return finish("TP3", "TP3", c, tps[2]);
      break;
    }
    if (filledBar < 0) {
      const coveredToExpiry = entryCandles.length > 0 &&
        entryCandles[entryCandles.length - 1].ts >= sig.expiresAtMs - tfMs;
      if (nowMs >= sig.expiresAtMs && coveredToExpiry && !hasCandleGap) {
        return finish("EXPIRED", "EXPIRED_NO_FILL",
          entryCandles[entryLimit - 1], entryCandles[entryLimit - 1].close);
      }
      if (nowMs >= sig.expiresAtMs && hasCandleGap) {
        sig.status = "EXPIRED";
        sig.outcome = sig.outcome || "UNKNOWN";
        sig.closedAtMs = sig.closedAtMs || sig.expiresAtMs;
        sig.statusReason = "Hasil tidak terdeteksi: celah candle sesudah sinyal";
        appendSnapshotStage(sig, "EXPIRED", sig.closedAtMs);
        sig.updatedAtMs = nowMs;
        sig.statusLabel = snapshotSignalStatusLabel(sig);
        return sig;
      }
      sig.status = sig.expiresAtMs <= nowMs ? "EXPIRED" : "ACTIVE";
      sig.updatedAtMs = nowMs;
      sig.statusLabel = snapshotSignalStatusLabel(sig);
      return sig;
    }
  }

  const knownTriggeredAt = Number(sig.triggeredAtMs) ||
    (candles[filledBar] && candles[filledBar].ts) || sig.foundAtMs;
  const tradeDeadline0 = knownTriggeredAt + tradeMaxBars * tfMs;
  const tradeCandles = candles.filter((c) => c.ts < tradeDeadline0);
  const tradeCoverageOk = tradeCandles.length > 0 &&
    tradeCandles[0].ts <= knownTriggeredAt + tfMs;
  if (!tradeCoverageOk) {
    sig.entered = true;
    sig.triggeredAtMs = knownTriggeredAt;
    sig.maxTpReached = maxTp;
    if (nowMs >= tradeDeadline0) {
      sig.status = maxTp > 0 ? "TP" + maxTp : "EXPIRED";
      sig.outcome = sig.outcome || "UNKNOWN";
      sig.closedAtMs = sig.closedAtMs || tradeDeadline0;
      sig.statusReason = "Hasil akhir tidak terdeteksi: candle sesudah entry tidak lengkap";
    } else {
      sig.status = maxTp > 0 ? "TP" + maxTp : "RUNNING";
    }
    sig.updatedAtMs = nowMs;
    sig.statusLabel = snapshotSignalStatusLabel(sig);
    return sig;
  }
  const tradeLimit = Math.min(tradeCandles.length, filledBar + tradeMaxBars);
  for (let j = filledBar + 1; j < tradeLimit; j++) {
    const c = tradeCandles[j];
    const protective = maxTp >= 1 ? entry : sl;
    if (touchSlSide(c, protective)) {
      return maxTp >= 1
        ? finish("TP" + maxTp, "TP" + maxTp + "+BE", c, protective)
        : finish("SL", "SL", c, sl);
    }
    while (maxTp < 3 && touchTp(c, tps[maxTp])) {
      maxTp += 1;
      appendSnapshotStage(sig, "TP" + maxTp, c.ts + tfMs);
    }
    if (maxTp >= 3) return finish("TP3", "TP3", c, tps[2]);
  }
  sig.entered = true;
  sig.triggeredAtMs = sig.triggeredAtMs || (candles[filledBar] && candles[filledBar].ts) || sig.foundAtMs;
  sig.maxTpReached = maxTp;
  const tradeDeadline = sig.triggeredAtMs + tradeMaxBars * tfMs;
  if (nowMs >= tradeDeadline && !hasCandleGap && tradeCandles.length && tradeCandles[tradeCandles.length - 1].ts >= tradeDeadline - tfMs) {
    const last = tradeCandles[tradeLimit - 1];
    return finish(maxTp >= 1 ? "TP" + maxTp : "EXPIRED",
      maxTp >= 1 ? "TP" + maxTp + "+EXPIRED" : "EXPIRED", last, last.close);
  }
  if (nowMs >= tradeDeadline && hasCandleGap) {
    sig.status = maxTp > 0 ? "TP" + maxTp : "EXPIRED";
    sig.outcome = sig.outcome || "UNKNOWN";
    sig.closedAtMs = sig.closedAtMs || tradeDeadline;
    sig.statusReason = "Hasil akhir tidak terdeteksi: celah candle sesudah entry";
    appendSnapshotStage(sig, "EXPIRED", sig.closedAtMs);
  } else {
    sig.status = maxTp > 0 ? "TP" + maxTp : "RUNNING";
  }
  sig.updatedAtMs = nowMs;
  sig.statusLabel = snapshotSignalStatusLabel(sig);
  return sig;
}

function snapshotSignalSummary(sig, pair, tf, foundAtMs) {
  // Defensif untuk sinyal dari engine versi lama: TP selalu urut jarak.
  const entryNum = Number(sig.entry);
  const slNum = Number(sig.sl);
  const tpLevels = [1, 2, 3].map((n) => ({
    price: Number(sig["tp" + n]), fmt: sig["tp" + n + "Fmt"],
    pips: sig["tp" + n + "Pips"], label: sig["tp" + n + "Label"] || null
  })).filter((t) => Number.isFinite(t.price) && t.price > 0 &&
    (sig.direction === "SELL" ? t.price < entryNum : t.price > entryNum))
    .sort((a, b) => Math.abs(a.price - entryNum) - Math.abs(b.price - entryNum));
  while (tpLevels.length && tpLevels.length < 3) tpLevels.push(tpLevels[tpLevels.length - 1]);
  const riskDist = Math.abs(entryNum - slNum);
  const rrTp1 = tpLevels.length && riskDist > 0
    ? Number((Math.abs(tpLevels[0].price - entryNum) / riskDist).toFixed(2)) : null;
  return {
    key: [pair, tf, sig.direction, sig.entryFmt, sig.slFmt,
      sig.selectedMethodKey || sig.methodKey].join("|"),
    pair, timeframe: tf,
    instrumentId: (PAIR_SPECS[pair] || {}).instrumentId || pair,
    instrumentLabel: (PAIR_SPECS[pair] || {}).instrumentLabel || pair,
    instrumentKind: (PAIR_SPECS[pair] || {}).instrumentKind || "spot",
    direction: sig.direction,
    orderType: sig.orderType || null,
    methodKey: sig.selectedMethodKey || sig.methodKey || "auto",
    methodLabel: sig.methodLabel || null,
    score: Number(sig.score) || null,
    scoreGroup: scoreGroupLabel(sig.score),
    entry: sig.entry, entryFmt: sig.entryFmt,
    sl: sig.sl, slFmt: sig.slFmt, slPips: sig.slPips,
    tp1: tpLevels[0] ? tpLevels[0].price : sig.tp1,
    tp1Fmt: tpLevels[0] ? tpLevels[0].fmt : sig.tp1Fmt,
    tp1Pips: tpLevels[0] ? tpLevels[0].pips : sig.tp1Pips,
    tp1Label: tpLevels[0] ? tpLevels[0].label : null,
    tp2: tpLevels[1] ? tpLevels[1].price : sig.tp2,
    tp2Fmt: tpLevels[1] ? tpLevels[1].fmt : sig.tp2Fmt,
    tp2Pips: tpLevels[1] ? tpLevels[1].pips : sig.tp2Pips,
    tp2Label: tpLevels[1] ? tpLevels[1].label : null,
    tp3: tpLevels[2] ? tpLevels[2].price : sig.tp3,
    tp3Fmt: tpLevels[2] ? tpLevels[2].fmt : sig.tp3Fmt,
    tp3Pips: tpLevels[2] ? tpLevels[2].pips : sig.tp3Pips,
    tp3Label: tpLevels[2] ? tpLevels[2].label : null,
    rrTp1,
    foundAtMs,
    lastSeenAtMs: foundAtMs,
    updatedAtMs: foundAtMs,
    expiresAtMs: foundAtMs + snapshotActiveTtlMs(tf),
    status: "ACTIVE",
    statusLabel: "AKTIF",
    outcome: null,
    entered: false,
    triggeredAtMs: null,
    maxTpReached: 0,
    closedAtMs: null,
    exitPrice: null,
    statusHistory: [{ stage: "ACTIVE", label: "AKTIF", atMs: foundAtMs }]
  };
}

async function saveBackgroundSnapshot(env, partial) {
  let prev = null;
  try { prev = await env.LIAM_KV.get(SNAPSHOT_KEY, "json"); } catch (_) {}
  const nowMs = partial.updatedAtMs || Date.now();
  const prevHistoryByKey = {};
  for (const rawSig of [
    ...((prev && Array.isArray(prev.signalHistory)) ? prev.signalHistory : []),
    ...((prev && Array.isArray(prev.activeSignals)) ? prev.activeSignals : [])
  ]) {
    const normalized = normalizeSnapshotSignal(rawSig, nowMs);
    if (normalized) prevHistoryByKey[normalized.key] = normalized;
  }

  const resultsByKey = {};
  for (const r of (prev && Array.isArray(prev.results) ? prev.results : [])) {
    if (r && r.pair && r.timeframe) resultsByKey[`${r.pair}|${r.timeframe}`] = r;
  }
  for (const r of partial.results || []) {
    resultsByKey[`${r.pair}|${r.timeframe}`] = r;
  }

  const prices = { ...((prev && prev.prices) || {}) };
  for (const [pair, px] of Object.entries(partial.prices || {})) {
    if (!prices[pair] || Number(px.atMs) >= Number(prices[pair].atMs || 0)) {
      prices[pair] = px;
    }
  }

  // Riwayat sinyal persisten: sinyal push tidak boleh hilang hanya karena
  // TTL aktif habis atau scan berikutnya tidak menemukan setup yang sama.
  // Dedup per key, simpan 30 terakhir selama 7 hari. activeSignals adalah
  // turunan riwayat yang masih aktif/running/TP parsial.
  const scannedKeys = new Set((partial.results || []).map((r) => `${r.pair}|${r.timeframe}`));
  const partialSignals = [
    ...(Array.isArray(partial.signalHistory) ? partial.signalHistory : []),
    ...(Array.isArray(partial.activeSignals) ? partial.activeSignals : [])
  ];
  const partialKeys = new Set(partialSignals.map((sig) => snapshotSignalKey(sig)).filter(Boolean));
  const historyByKey = {};
  const mergeHistorySignal = (rawSig, isPartial) => {
    const incoming = normalizeSnapshotSignal(rawSig, nowMs);
    if (!incoming) return;
    const existing = historyByKey[incoming.key];
    if (!existing) {
      historyByKey[incoming.key] = incoming;
      return;
    }
    const existingTerminal = snapshotSignalIsTerminal(existing);
    const incomingSeen = Number(incoming.lastSeenAtMs || incoming.foundAtMs || 0);
    const existingSeen = Number(existing.lastSeenAtMs || existing.foundAtMs || 0);
    if (isPartial && existingTerminal && incomingSeen > Number(existing.closedAtMs || 0)) {
      // Setup persis sama muncul lagi sesudah hasil akhir: kejadian baru
      // pada key yang sama, jangan tampilkan hasil lama sebagai aktif.
      historyByKey[incoming.key] = {
        ...incoming,
        occurrenceCount: (Number(existing.occurrenceCount) || 1) + 1
      };
      return;
    }
    if (existingTerminal && !snapshotSignalIsTerminal(incoming)) return;
    const newer = incomingSeen >= existingSeen ? incoming : existing;
    const older = newer === incoming ? existing : incoming;
    historyByKey[incoming.key] = {
      ...older,
      ...newer,
      foundAtMs: Math.min(Number(older.foundAtMs) || nowMs,
        Number(newer.foundAtMs) || nowMs),
      lastSeenAtMs: Math.max(existingSeen, incomingSeen),
      expiresAtMs: Math.min(Number(older.expiresAtMs) || Infinity,
        Number(newer.expiresAtMs) || Infinity),
      maxTpReached: Math.max(Number(older.maxTpReached) || 0,
        Number(newer.maxTpReached) || 0),
      entered: Boolean(older.entered || newer.entered),
      triggeredAtMs: older.triggeredAtMs || newer.triggeredAtMs || null,
      occurrenceCount: Math.max(Number(older.occurrenceCount) || 1,
        Number(newer.occurrenceCount) || 1),
      statusHistory: [...(older.statusHistory || []), ...(newer.statusHistory || [])]
        .filter((e, i, arr) => e && arr.findIndex((x) => x && x.stage === e.stage) === i)
        .sort((a, b) => Number(a.atMs) - Number(b.atMs)).slice(-12)
    };
  };
  // Migrasi snapshot lama: activeSignals lama menjadi benih riwayat.
  for (const sig of (prev && Array.isArray(prev.signalHistory) ? prev.signalHistory : [])) {
    mergeHistorySignal(sig, false);
  }
  for (const sig of (prev && Array.isArray(prev.activeSignals) ? prev.activeSignals : [])) {
    mergeHistorySignal(sig, false);
  }
  for (const sig of partialSignals) mergeHistorySignal(sig, true);

  const signalCandles = partial.signalCandles || {};
  let signalHistory = Object.values(historyByKey)
    .map((sig) => evaluateSnapshotSignal(sig,
      signalCandles[`${sig.pair}|${sig.timeframe}`], nowMs))
    .filter(Boolean)
    .map((sig) => {
      const stillScannedAway = scannedKeys.has(`${sig.pair}|${sig.timeframe}`) &&
        !partialKeys.has(sig.key);
      if (stillScannedAway && sig.status === "ACTIVE") {
        // Setup tidak ditemukan lagi pada scan pair/TF yang sama. Riwayat
        // tetap disimpan, tetapi jangan diklaim aktif atau hasil tertentu.
        sig.status = "EXPIRED";
        sig.outcome = sig.outcome || "UNKNOWN";
        sig.closedAtMs = sig.closedAtMs || nowMs;
        sig.statusReason = "Setup tidak ditemukan lagi pada scan berikutnya";
        appendSnapshotStage(sig, "EXPIRED", sig.closedAtMs);
        sig.updatedAtMs = nowMs;
        sig.statusLabel = snapshotSignalStatusLabel(sig);
      }
      return sig;
    })
    .filter((sig) => nowMs - Number(sig.foundAtMs || 0) <= SNAPSHOT_HISTORY_RETENTION_MS)
    .sort((a, b) => {
      const aActive = ["ACTIVE", "RUNNING", "TP1", "TP2"].includes(a.status) ? 1 : 0;
      const bActive = ["ACTIVE", "RUNNING", "TP1", "TP2"].includes(b.status) ? 1 : 0;
      return bActive - aActive || Number(b.foundAtMs) - Number(a.foundAtMs);
    })
    .slice(0, SNAPSHOT_HISTORY_MAX)
    .sort((a, b) => Number(b.foundAtMs) - Number(a.foundAtMs));
  const activeSignals = signalHistory
    .filter((sig) => ["ACTIVE", "RUNNING", "TP1", "TP2"].includes(sig.status) &&
      (sig.status !== "ACTIVE" || Number(sig.expiresAtMs) > nowMs))
    .slice(0, 12);

  const snapshot = {
    version: 2,
    updatedAtMs: nowMs,
    updatedAt: new Date(nowMs).toISOString(),
    workerStatus: partial.workerStatus || "scan",
    lastScanSummary: (partial.lastScanSummary || []).slice(0, 12),
    prices,
    results: Object.values(resultsByKey)
      .sort((a, b) => `${a.pair}${a.timeframe}`.localeCompare(`${b.pair}${b.timeframe}`)),
    activeSignals,
    signalHistory,
    newsNearest: Array.isArray(partial.newsNearest) && partial.newsNearest.length
      ? partial.newsNearest
      : ((prev && prev.newsNearest) || [])
  };
  try {
    await env.LIAM_KV.put(SNAPSHOT_KEY, JSON.stringify(snapshot), {
      // Snapshot memuat riwayat 7 hari; beri margin satu hari agar
      // riwayat tidak hilang sebelum retensinya sendiri selesai.
      expirationTtl: 8 * 86400
    });
  } catch (_) {}
  // Transisi tahap untuk push: hanya sinyal yang sudah ada sebelumnya
  // (sinyal baru sudah di-push saat ditemukan, jangan dobel).
  const statusEvents = [];
  for (const sig of signalHistory) {
    const before = prevHistoryByKey[sig.key];
    if (!before || Number(before.foundAtMs) !== Number(sig.foundAtMs)) continue;
    if (!before.entered && sig.entered) statusEvents.push({ sig, stage: "ENTRY" });
    for (let n = (Number(before.maxTpReached) || 0) + 1;
      n <= (Number(sig.maxTpReached) || 0); n++) {
      statusEvents.push({ sig, stage: "TP" + n });
    }
    if (before.outcome !== "SL" && sig.outcome === "SL") {
      statusEvents.push({ sig, stage: "SL" });
    }
  }
  snapshot._statusEvents = statusEvents;
  return snapshot;
}

function snapshotWithSignalHistory(snapshot, nowMs) {
  if (!snapshot) return null;
  const byKey = {};
  for (const rawSig of [
    ...(Array.isArray(snapshot.signalHistory) ? snapshot.signalHistory : []),
    ...(Array.isArray(snapshot.activeSignals) ? snapshot.activeSignals : [])
  ]) {
    const sig = normalizeSnapshotSignal(rawSig, nowMs);
    if (!sig) continue;
    const existing = byKey[sig.key];
    if (!existing || Number(sig.lastSeenAtMs || 0) >= Number(existing.lastSeenAtMs || 0)) {
      byKey[sig.key] = existing && snapshotSignalIsTerminal(existing) &&
        !snapshotSignalIsTerminal(sig) ? existing : sig;
    }
  }
  const signalHistory = Object.values(byKey)
    .filter((sig) => nowMs - Number(sig.foundAtMs || 0) <= SNAPSHOT_HISTORY_RETENTION_MS)
    .sort((a, b) => {
      const aActive = ["ACTIVE", "RUNNING", "TP1", "TP2"].includes(a.status) ? 1 : 0;
      const bActive = ["ACTIVE", "RUNNING", "TP1", "TP2"].includes(b.status) ? 1 : 0;
      return bActive - aActive || Number(b.foundAtMs) - Number(a.foundAtMs);
    })
    .slice(0, SNAPSHOT_HISTORY_MAX)
    .sort((a, b) => Number(b.foundAtMs) - Number(a.foundAtMs));
  return {
    ...snapshot,
    version: Math.max(2, Number(snapshot.version) || 0),
    activeSignals: signalHistory.filter((sig) =>
      ["ACTIVE", "RUNNING", "TP1", "TP2"].includes(sig.status) &&
      (sig.status !== "ACTIVE" || Number(sig.expiresAtMs) > nowMs)).slice(0, 12),
    signalHistory
  };
}

async function handleSnapshot(request, env) {
  let snapshot = null;
  try { snapshot = await env.LIAM_KV.get(SNAPSHOT_KEY, "json"); } catch (_) {}
  const nowMs = Date.now();
  snapshot = snapshotWithSignalHistory(snapshot, nowMs);
  return newsJsonResponse(request, {
    ok: Boolean(snapshot),
    snapshot: snapshot || null,
    serverTimeMs: nowMs
  });
}

async function runScanner(env, forceAll = false) {
  const cfg = await getConfig(env);
  if (!cfg.enabled) return ["Scanner sedang OFF"];
  if (cfg.pairs.length === 0 || cfg.timeframes.length === 0 || cfg.methods.length === 0) {
    return ["Tidak ada Pair / TF / Method yang diaktifkan"];
  }

  const nowMs = Date.now();
  const now = new Date(nowMs);
  const wibHour = (now.getUTCHours() + 7) % 24;
  const nyCtx = globalThis.LiamMethods.getNySessionContext(nowMs);
  const currentMinute = now.getUTCMinutes();
  const currentHourUtc = now.getUTCHours();
  // P1: scan sejajar batas candle (+1 menit agar candle tertutup tersedia).
  const tfDue = (tf) => {
    if (forceAll) return true;
    if (tf === "M5") return currentMinute % 5 === 1;
    if (tf === "M15") return currentMinute % 15 === 1;
    if (tf === "H1") return currentMinute === 1;
    if (tf === "H4") return currentHourUtc % 4 === 0 && currentMinute === 1;
    return false;
  };
  if (!forceAll && !cfg.timeframes.some(tfDue)) {
    return ["Menunggu batas candle berikutnya"];
  }
  // Scan semua jam: gerbang jam sepi lama (04-11 WIB) membuat sinyal pagi
  // tidak pernah terkirim saat aplikasi ditutup. Kuota TwelveData dijaga
  // throttle/cache + pair TD hanya M15/H1/H4 (M5 dilewati di bawah).
  const isMorningWib = wibHour >= 4 && wibHour <= 11;

  const logs = [];
  const snapResults = [];
  const snapPrices = {};
  const snapActive = [];
  const snapSignalCandles = {};
  const rateState = { tdCalls: 0, windowStartMs: Date.now() };
  const highImpactEvents = await fetchHighImpactEvents(env).catch(() => []);

  for (const pair of cfg.pairs) {
    const spec = PAIR_SPECS[pair];
    if (!spec) continue;

    if (spec.source === "twelvedata" && nyCtx.isWeekend) {
      logs.push(`Skip ${pair} (Market weekend tutup)`);
      for (const tf of cfg.timeframes) {
        snapResults.push({ pair, timeframe: tf, instrumentId: spec.instrumentId, instrumentLabel: spec.instrumentLabel, status: "SKIP",
          reason: "Market weekend tutup", atMs: nowMs });
      }
      continue;
    }
    if (spec.source === "twelvedata" && isMorningWib && !forceAll) {
      logs.push(`${pair}: jam pagi WIB ${String(wibHour).padStart(2, "0")}.xx tetap scan (TF TwelveData M15/H1/H4, hemat kuota)`);
    }

    // Ambil H1 dari cache KV (25 menit) agar hemat kuota TwelveData 50%
    let h1Candles = [];
    const h1CacheKey = `cache_h1:${pair}`;
    try {
      const cachedH1 = await env.LIAM_KV.get(h1CacheKey, "json");
      if (Array.isArray(cachedH1) && cachedH1.length >= 30 && !forceAll) {
        h1Candles = cachedH1;
      } else {
        h1Candles = await fetchCandlesRateSafe(spec, TF_MAP.H1, env, 160, rateState);
        if (h1Candles.length >= 30) {
          await env.LIAM_KV.put(h1CacheKey, JSON.stringify(h1Candles), { expirationTtl: 1500 });
        }
      }
    } catch (_) {}

    for (const tf of cfg.timeframes) {
      const tfInfo = TF_MAP[tf];
      if (!tfInfo) continue;

      if (!tfDue(tf)) {
        continue;
      }
      // Hemat kuota TwelveData 800/hari: pair TD discan M15/H1/H4.
      // Pengecualian adil: XAUUSD M5 hanya jendela killzone (London 02-05 &
      // NY 07-11 NY, ~108 call/hari) agar peluangnya tidak jauh di bawah BTC
      // yang M5 24 jam. EURUSD M5 tetap dilewati demi kuota.
      if (spec.source === "twelvedata" && tf === "M5" && !forceAll) {
        const inKillzone = nyCtx.isJudasWindow ||
          nyCtx.sessionName === "New York AM Killzone";
        if (!(pair === "XAUUSD" && inKillzone)) continue;
      }
      // US100 = indeks ^NDX Yahoo, hanya sesi reguler NY 09:30-16:00 hari
      // kerja. Di luar itu candle basi/gap semalam membuat gerbang stale &
      // PD tidak adil; nyatakan tutup, jangan pura-pura NO_TRADE.
      if (pair === "US100" && !forceAll) {
        const nyMin = nyCtx.nyHour * 60 + nyCtx.nyMinute;
        const rth = !nyCtx.isWeekend && nyMin >= 570 && nyMin < 960;
        if (!rth) {
          snapResults.push({ pair, timeframe: tf, instrumentId: spec.instrumentId, instrumentLabel: spec.instrumentLabel, status: "SKIP",
            reason: "Bursa AS tutup (di luar 09:30-16:00 NY)", atMs: nowMs });
          continue;
        }
      }

      try {
        const candles = tf === "H1" && h1Candles.length >= 30
          ? h1Candles
          : await fetchCandlesRateSafe(spec, tfInfo, env,
              pair === "XAUUSD" && tf === "M5" ? 260 : 100, rateState);

        if (!candles || candles.length < 20) {
          logs.push(`Skip ${pair} ${tf}: Data candle kurang (${candles ? candles.length : 0})`);
          snapResults.push({ pair, timeframe: tf, instrumentId: spec.instrumentId, instrumentLabel: spec.instrumentLabel, status: "SKIP",
            reason: `Data candle kurang (${candles ? candles.length : 0})`, atMs: nowMs });
          continue;
        }
        snapSignalCandles[`${pair}|${tf}`] = candles.map((c) => ({
          ts: Number(c.ts), high: Number(c.high), low: Number(c.low),
          close: Number(c.close)
        }));
        const lastCandle = candles[candles.length - 1];
        if (Number.isFinite(Number(lastCandle.close)) && Number(lastCandle.close) > 0) {
          const prevPx = snapPrices[pair];
          if (!prevPx || Number(lastCandle.ts) >= Number(prevPx.candleTsMs || 0)) {
            snapPrices[pair] = {
              price: Number(lastCandle.close),
              priceFmt: Number(lastCandle.close).toFixed(spec.decimals),
              source: spec.source,
              instrumentId: spec.instrumentId,
              instrumentLabel: spec.instrumentLabel,
              instrumentKind: spec.instrumentKind,
              candleTsMs: Number(lastCandle.ts) || nowMs,
              atMs: nowMs
            };
          }
        }

        const signals = evaluateConfiguredMethods(pair, tf, candles, h1Candles, cfg, nowMs, highImpactEvents);

        if (signals.length === 0) {
          const diag = signals.diag || {};
          const topGate = Object.entries(diag.gateStats || {})
            .sort((a, b) => b[1] - a[1])[0];
          const diagText = diag.reasonCode && diag.reasonCode !== "NO_SETUP"
            ? diag.reasonCode
            : topGate ? `gerbang ${topGate[0]} x${topGate[1]}` : "tanpa kandidat";
          logs.push(`${pair} ${tf}: NO_TRADE (${diagText}, spread ${diag.spreadPipsUsed ?? "-"} pip)`);
          snapResults.push({ pair, timeframe: tf, instrumentId: spec.instrumentId, instrumentLabel: spec.instrumentLabel, status: "NO_TRADE",
            reason: `Belum ada setup valid (${diagText})`, gateStats: diag.gateStats || {},
            spreadPipsUsed: diag.spreadPipsUsed ?? null, atMs: nowMs });
        } else {
          const best = signals.slice().sort((a, b) => Number(b.score) - Number(a.score))[0];
          const valid = signals.filter((x) => x.score >= cfg.minScore);
          snapResults.push({
            pair, timeframe: tf,
            instrumentId: spec.instrumentId, instrumentLabel: spec.instrumentLabel,
            status: valid.length ? "VALID" : "BELOW_SCORE",
            direction: best.direction,
            methodKey: best.selectedMethodKey || best.methodKey,
            score: Number(best.score) || null,
            scoreGroup: scoreGroupLabel(best.score),
            entryFmt: best.entryFmt,
            reason: valid.length
              ? `Sinyal valid skor ${best.score}`
              : `Setup ada tapi skor ${best.score} di bawah ambang ${cfg.minScore}`,
            atMs: nowMs
          });
          for (const sig of valid) {
            snapActive.push(snapshotSignalSummary(sig, pair, tf, nowMs));
          }
        }

        for (const sig of signals) {
          if (sig.score < cfg.minScore) continue;

          const dedupKey = `dedup:${pair}:${tf}:${sig.selectedMethodKey}:${sig.direction}:${sig.dedupKey || sig.entryFmt}`;
          const alreadySent = await env.LIAM_KV.get(dedupKey);
          if (alreadySent) {
            logs.push(`Duplikat diabaikan: ${pair} ${tf} ${sig.selectedMethodKey}`);
            continue;
          }

          const signalSummary = snapshotSignalSummary(sig, pair, tf, nowMs);
          const signalKey = signalSummary.key;
          await sendTelegram(env, sig, cfg.lot);
          await sendPushToAll(env, {
            title: `Sinyal ${sig.direction} ${pair} ${tf}`,
            body: `${spec.instrumentLabel} | Entry ${sig.entryFmt} | SL ${sig.slFmt} | TP1 ${signalSummary.tp1Fmt} | TP2 ${signalSummary.tp2Fmt} | TP3 ${signalSummary.tp3Fmt} | Skor ${sig.score} (${scoreGroupLabel(sig.score)})`,
            tag: `signal-${signalKey}`,
            key: signalKey,
            signalKey,
            pair,
            timeframe: tf,
            url: `./index.html?signalKey=${encodeURIComponent(signalKey)}`,
            data: {
              key: signalKey,
              signalKey,
              pair,
              timeframe: tf,
              url: `./index.html?signalKey=${encodeURIComponent(signalKey)}`
            }
          }).catch(() => {});
          await env.LIAM_KV.put(dedupKey, "1", { expirationTtl: 14400 });
          logs.push(`TERKIRIM: ${pair} ${tf} ${sig.direction} (${sig.selectedMethodKey.toUpperCase()}) @ ${sig.entryFmt} | RR 1:${sig.rrTp1}`);
        }
      } catch (err) {
        logs.push(`Error ${pair} ${tf}: ${err.message}`);
        snapResults.push({ pair, timeframe: tf, instrumentId: spec.instrumentId, instrumentLabel: spec.instrumentLabel, status: "ERROR",
          reason: String(err && err.message || err).slice(0, 160), atMs: nowMs });
      }
    }
  }

  // last_scan lama digabung ke snapshot (hemat 1 tulisan KV per scan).
  const newsNearest = (highImpactEvents || [])
    .filter((e) => Number.isFinite(Number(e.timestampMs)))
    .sort((a, b) => Math.abs(a.timestampMs - nowMs) - Math.abs(b.timestampMs - nowMs))
    .slice(0, 3)
    .map((e) => ({
      title: String(e.title || "High Impact Event"),
      currency: String(e.currency || ""),
      timestampMs: Number(e.timestampMs),
      affectedPairs: Array.isArray(e.affectedPairs) ? e.affectedPairs : []
    }));
  const savedSnapshot = await saveBackgroundSnapshot(env, {
    updatedAtMs: nowMs,
    workerStatus: "scan",
    lastScanSummary: logs.slice(0, 12),
    results: snapResults,
    prices: snapPrices,
    activeSignals: snapActive,
    signalHistory: snapActive,
    signalCandles: snapSignalCandles,
    newsNearest
  });
  for (const event of savedSnapshot._statusEvents || []) {
    const sig = event.sig;
    const dedupeKey = `signal_status_push:${sig.key}:${sig.foundAtMs}:${event.stage}`;
    try {
      if (await env.LIAM_KV.get(dedupeKey)) continue;
      const stageLabel = snapshotStageLabel(event.stage);
      await sendPushToAll(env, {
        title: `${event.stage === "SL" ? "🛑" : "✅"} ${stageLabel} — ${sig.pair} ${sig.timeframe}`,
        body: `${sig.orderType || sig.direction} @ Entry ${sig.entryFmt} | SL ${sig.slFmt} | TP1 ${sig.tp1Fmt} | TP2 ${sig.tp2Fmt} | TP3 ${sig.tp3Fmt} | Tahap ${stageLabel}`,
        tag: `signal-${sig.key}-${event.stage}`,
        key: sig.key,
        signalKey: sig.key,
        pair: sig.pair,
        timeframe: sig.timeframe,
        stage: event.stage,
        url: `./index.html?signalKey=${encodeURIComponent(sig.key)}`,
        data: { key: sig.key, signalKey: sig.key, pair: sig.pair,
          timeframe: sig.timeframe, stage: event.stage,
          url: `./index.html?signalKey=${encodeURIComponent(sig.key)}` }
      });
      await sendTelegramStage(env, sig, event.stage, stageLabel).catch(() => {});
      await env.LIAM_KV.put(dedupeKey, "1", { expirationTtl: 7 * 86400 });
      logs.push(`Push+Telegram tahap ${stageLabel}: ${sig.pair} ${sig.timeframe}`);
    } catch (_) {}
  }

  return logs;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Penjaga batas aman 8 req/menit TwelveData (otomatis tunggu pergantian menit jika mencapai 7 req)
async function fetchCandlesRateSafe(spec, tfInfo, env, limit, rateState) {
  if (spec.source === "twelvedata") {
    const elapsed = Date.now() - rateState.windowStartMs;
    if (elapsed >= 60000) {
      rateState.tdCalls = 0;
      rateState.windowStartMs = Date.now();
    } else if (rateState.tdCalls >= 7) {
      const waitMs = 61000 - elapsed;
      await sleep(waitMs);
      rateState.tdCalls = 0;
      rateState.windowStartMs = Date.now();
    } else if (rateState.tdCalls > 0) {
      await sleep(1200);
    }
    rateState.tdCalls += 1;
  }
  return fetchCandles(spec, tfInfo, env, limit);
}

async function fetchCandles(spec, tfInfo, env, limit = 100) {
  if (spec.source === "coinbase") {
    const gran = { "5m": 300, "15m": 900, "1h": 3600, "4h": 3600 }[tfInfo.bn] || 900;
    const res = await fetchWithTimeout(
      `https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=${gran}`,
      { headers: { "Accept": "application/json", "User-Agent": "Liamvtrade-Quant-Worker/4.2" } }
    );
    if (!res.ok) throw new Error(`Coinbase HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error("Respons Coinbase tidak valid");
    let candles = data.slice().reverse().map((c) => ({
      ts: c[0] * 1000, open: c[3], high: c[2], low: c[1], close: c[4]
    }));
    if (tfInfo.bn === "4h") candles = aggregateCandles(candles, 4);
    return globalThis.LiamMethods.normalizeCandleArray(candles.slice(-limit));
  }

  if (spec.source === "yahoo") {
    const interval = { "5min": "5m", "15min": "15m", "1h": "60m", "4h": "60m" }[tfInfo.td] || "15m";
    const res = await fetchWithTimeout(
      `https://query1.finance.yahoo.com/v8/finance/chart/${spec.apiSymbol}?interval=${interval}&range=1mo`,
      { headers: { "Accept": "application/json", "User-Agent": "Mozilla/5.0" } }
    );
    if (!res.ok) throw new Error(`Yahoo HTTP ${res.status}`);
    const data = await res.json();
    const result = data && data.chart && data.chart.result && data.chart.result[0];
    if (!result || !Array.isArray(result.timestamp)) throw new Error("Respons Yahoo tidak valid");
    const q = result.indicators.quote[0];
    let candles = result.timestamp.map((t, i) => ({
      ts: t * 1000, open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i]
    })).filter((c) => [c.open, c.high, c.low, c.close].every(Number.isFinite));
    if (tfInfo.td === "4h") candles = aggregateCandles(candles, 4);
    return globalThis.LiamMethods.normalizeCandleArray(candles.slice(-limit));
  }

  const res = await fetchWithTimeout(
    `https://api.twelvedata.com/time_series?symbol=${spec.apiSymbol}&interval=${tfInfo.td}&outputsize=${limit}&timezone=UTC&apikey=${env.TWELVEDATA_API_KEY || ""}`
  );
  if (!res.ok) throw new Error(`TwelveData HTTP ${res.status}`);
  const data = await res.json();
  if (data.status === "error") throw new Error(data.message || "TwelveData API error");
  if (!Array.isArray(data.values)) return [];
  const formatted = data.values.slice().reverse().map((c) => {
    const parsedTs = Date.parse(String(c.datetime || "").replace(" ", "T") + "Z");
    return {
      ts: Number.isFinite(parsedTs) ? parsedTs : Date.now(),
      open: parseFloat(c.open), high: parseFloat(c.high),
      low: parseFloat(c.low), close: parseFloat(c.close)
    };
  });
  return globalThis.LiamMethods.normalizeCandleArray(formatted);
}

function aggregateCandles(candles, factor) {
  // Agregasi sejajar batas waktu (bucket 4 jam UTC), bukan potongan urutan.
  const bucketMs = factor * 3600000;
  const buckets = new Map();
  for (const c of candles) {
    const key = Math.floor(c.ts / bucketMs) * bucketMs;
    if (!buckets.has(key)) {
      buckets.set(key, { ts: key, open: c.open, high: c.high, low: c.low, close: c.close });
    } else {
      const b = buckets.get(key);
      b.high = Math.max(b.high, c.high);
      b.low = Math.min(b.low, c.low);
      b.close = c.close;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.ts - b.ts);
}


// ============================================================================
// NEWS PUBLIK BACA-SAJA (/news/calendar, /news/wire)
// Hanya dua sumber tetap di bawah ini; URL tidak pernah diambil dari user.
// Refresh adaptif hemat data: rapat (kalender 1 mnt, wire 5 mnt) hanya di
// jendela event High impact USD/EUR/GBP/JPY (30 mnt sebelum s.d. 30 mnt
// sesudah, diperpanjang sampai actual terisi atau 60 mnt setelah rilis);
// di luar jendela santai (kalender 60 mnt, wire penjaga 15 mnt; headline
// breaking/geopolitik memicu wire rapat 2 mnt selama 30 mnt). Salinan lama tetap
// disimpan 24 jam sebagai fallback jujur bila sumber sedang gagal.
// ============================================================================
const NEWS_CALENDAR_URLS = [
  "https://nfs.faireconomy.media/ff_calendar_thisweek.json",
  "https://nfs.faireconomy.media/ff_calendar_nextweek.json"
];
const NEWS_WIRE_RSS_URL = "https://www.fxstreet.com/rss/news";
const NEWS_CALENDAR_TTL_RELAXED_MS = 60 * 60 * 1000;
const NEWS_CALENDAR_TTL_TIGHT_MS = 1 * 60 * 1000;
const NEWS_WIRE_TTL_RELAXED_MS = 15 * 60 * 1000;
const NEWS_WIRE_TTL_TIGHT_MS = 5 * 60 * 1000;
const NEWS_WIRE_TTL_BREAKING_MS = 2 * 60 * 1000;
const NEWS_BREAKING_TIGHT_DURATION_MS = 30 * 60 * 1000;
const NEWS_BREAKING_KEYWORDS = [
  "breaking", "war", "perang", "attack", "serangan", "missile", "rudal",
  "invasion", "invasi", "sanctions", "sanksi", "emergency", "darurat",
  "airstrike", "strike on", "explosion", "ledakan", "troops", "nuclear",
  "nuklir", "ceasefire collapse", "martial law"
];

function detectBreakingWire(items) {
  const list = Array.isArray(items) ? items : [];
  for (const item of list.slice(0, 8)) {
    const title = String((item && item.title) || "");
    const hay = `${title} ${String((item && item.description) || "")}`.toLowerCase();
    const hit = NEWS_BREAKING_KEYWORDS.find((kw) => hay.includes(kw));
    if (hit) {
      return {
        title, keyword: hit,
        pubDate: item && item.pubDate ? String(item.pubDate) : "",
        key: `${title}|${item && item.pubDate ? item.pubDate : ""}`
      };
    }
  }
  return null;
}

async function readBreakingState(env) {
  try {
    const state = await env.LIAM_KV.get("state_breaking_wire_v1", "json");
    return state && Number(state.untilMs) > Date.now() ? state : null;
  } catch (_) { return null; }
}

async function noteBreakingWire(env, items, nowMs = Date.now()) {
  const found = detectBreakingWire(items);
  let prev = null;
  try { prev = await env.LIAM_KV.get("state_breaking_wire_v1", "json"); } catch (_) {}
  if (found && (!prev || prev.key !== found.key)) {
    const state = {
      key: found.key, title: found.title, keyword: found.keyword,
      detectedAtMs: nowMs, untilMs: nowMs + NEWS_BREAKING_TIGHT_DURATION_MS
    };
    try {
      await env.LIAM_KV.put("state_breaking_wire_v1", JSON.stringify(state), {
        expirationTtl: 3600
      });
    } catch (_) {}
    return state;
  }
  return prev && Number(prev.untilMs) > nowMs ? prev : null;
}

function withBreakingWireMode(refresh, breaking) {
  if (!breaking) return { ...refresh, wireMode: refresh.mode, breaking: null };
  const untilWib = new Date(Number(breaking.untilMs) + 7 * 3600000);
  const hh = String(untilWib.getUTCHours()).padStart(2, "0");
  const mm = String(untilWib.getUTCMinutes()).padStart(2, "0");
  return {
    ...refresh,
    wireTtlMs: NEWS_WIRE_TTL_BREAKING_MS,
    wireMode: "breaking",
    breaking,
    label: `${refresh.label} · Wire rapat 2 mnt: berita mendadak (${breaking.title}) sampai ${hh}:${mm} WIB`
  };
}
const NEWS_WINDOW_BEFORE_MS = 30 * 60 * 1000;
const NEWS_WINDOW_AFTER_MS = 30 * 60 * 1000;
const NEWS_WAIT_ACTUAL_MAX_MS = 60 * 60 * 1000;
const NEWS_RELEVANT_CURRENCIES = ["USD", "EUR", "GBP", "JPY"];

// Sama persis logikanya dengan getAdaptiveNewsRefresh di news.js aplikasi.
function getAdaptiveNewsRefresh(items, nowMs = Date.now()) {
  const list = Array.isArray(items) ? items : [];
  let tight = null;
  let nextHigh = null;
  for (const e of list) {
    if (!e || String(e.impact || "").toLowerCase() !== "high") continue;
    if (!NEWS_RELEVANT_CURRENCIES.includes(String(e.country || "").toUpperCase())) continue;
    const ts = Date.parse(e.date);
    if (!Number.isFinite(ts)) continue;
    const actualEmpty = e.actual === null || e.actual === undefined ||
      String(e.actual).trim() === "";
    let phase = null;
    if (nowMs >= ts - NEWS_WINDOW_BEFORE_MS && nowMs <= ts + NEWS_WINDOW_AFTER_MS) {
      phase = ts > nowMs ? "before" : "after";
    } else if (nowMs > ts + NEWS_WINDOW_AFTER_MS &&
               nowMs <= ts + NEWS_WAIT_ACTUAL_MAX_MS && actualEmpty) {
      phase = "waiting-actual";
    }
    if (phase) {
      const cand = { title: String(e.title || "Event High"), currency: String(e.country || ""), ts, phase, actualEmpty };
      if (!tight || Math.abs(ts - nowMs) < Math.abs(tight.ts - nowMs)) tight = cand;
    } else if (ts > nowMs && (!nextHigh || ts < nextHigh.ts)) {
      nextHigh = { title: String(e.title || "Event High"), currency: String(e.country || ""), ts };
    }
  }
  if (tight) {
    const diffMin = Math.round((tight.ts - nowMs) / 60000);
    let label;
    if (tight.phase === "before") {
      label = `Refresh rapat 1 mnt: event High dalam ${Math.max(0, diffMin)} mnt (${tight.currency} ${tight.title})`;
    } else if (tight.phase === "waiting-actual") {
      label = `Refresh rapat 1 mnt: menunggu actual ${tight.currency} ${tight.title} (${Math.abs(diffMin)} mnt setelah rilis)`;
    } else {
      label = `Refresh rapat 1 mnt: event High ${Math.abs(diffMin)} mnt lalu (${tight.currency} ${tight.title})`;
    }
    return {
      mode: "tight", phase: tight.phase, label,
      calendarTtlMs: NEWS_CALENDAR_TTL_TIGHT_MS, wireTtlMs: NEWS_WIRE_TTL_TIGHT_MS,
      eventTitle: tight.title, eventCurrency: tight.currency,
      eventTs: tight.ts, minutesAway: diffMin
    };
  }
  let label = "Refresh santai 60 mnt";
  if (nextHigh) {
    const mins = Math.round((nextHigh.ts - nowMs) / 60000);
    if (mins <= 6 * 60) label += ` · event High berikutnya dalam ${mins} mnt (${nextHigh.currency} ${nextHigh.title})`;
  }
  return {
    mode: "relaxed", phase: "outside", label,
    calendarTtlMs: NEWS_CALENDAR_TTL_RELAXED_MS, wireTtlMs: NEWS_WIRE_TTL_RELAXED_MS,
    eventTitle: nextHigh ? nextHigh.title : null,
    eventCurrency: nextHigh ? nextHigh.currency : null,
    eventTs: nextHigh ? nextHigh.ts : null,
    minutesAway: nextHigh ? Math.round((nextHigh.ts - nowMs) / 60000) : null
  };
}
const NEWS_CACHE_KEEP_TTL_S = 24 * 3600;

function newsCorsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allowed =
    origin === "https://xliamvr.github.io" ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "public, max-age=60",
    "Vary": "Origin"
  };
  if (allowed) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, OPTIONS";
  }
  return headers;
}

function newsJsonResponse(request, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: newsCorsHeaders(request)
  });
}

async function readNewsKvCache(env, key) {
  try {
    const cached = await env.LIAM_KV.get(key, "json");
    if (cached && Array.isArray(cached.items) && cached.items.length > 0) return cached;
  } catch (_) {}
  return null;
}

async function writeNewsKvCache(env, key, payload) {
  try {
    await env.LIAM_KV.put(key, JSON.stringify(payload), {
      expirationTtl: NEWS_CACHE_KEEP_TTL_S
    });
  } catch (_) {}
}

async function fetchUpstream(url, accept) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), 8000);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "Accept": accept,
        "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36",
        "Origin": "https://www.tradingview.com",
        "Referer": "https://www.tradingview.com/"
      }
    });
  } finally {
    clearTimeout(tid);
  }
}

async function handleNewsCalendar(request, env) {
  const cacheKey = "cache_news_calendar_v1";
  const cached = await readNewsKvCache(env, cacheKey);
  const now = Date.now();
  const refresh = getAdaptiveNewsRefresh(cached ? cached.items : [], now);
  if (cached && now - Number(cached.fetchedAtMs || 0) < refresh.calendarTtlMs) {
    return newsJsonResponse(request, { ...cached, stale: false, fromCache: true, refresh });
  }
  try {
    // Sumber utama: kalender ekonomi TradingView (terbuka, ada actual/forecast).
    try {
      const from = new Date(now - 7 * 86400000).toISOString();
      const to = new Date(now + 14 * 86400000).toISOString();
      const tvUrl = `https://economic-calendar.tradingview.com/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&countries=US,EU,GB,JP,AU,CA,CH,NZ,CN`;
      const tvRes = await fetchUpstream(tvUrl, "application/json");
      if (tvRes.ok) {
        const tv = await tvRes.json();
        const rows = Array.isArray(tv.result) ? tv.result : [];
        const curByCountry = { US: "USD", EU: "EUR", GB: "GBP", JP: "JPY", AU: "AUD", CA: "CAD", CH: "CHF", NZ: "NZD", CN: "CNY" };
        const fmtVal = (v, unit) => v == null ? "" : `${v}${unit || ""}`;
        const tvItems = rows.filter((e) => e && e.title && e.date).map((e) => ({
          title: String(e.title),
          country: e.currency || curByCountry[e.country] || String(e.country || ""),
          date: String(e.date),
          impact: e.importance >= 1 ? "High" : (e.importance === 0 ? "Medium" : "Low"),
          forecast: fmtVal(e.forecast, e.unit),
          previous: fmtVal(e.previous, e.unit),
          actual: fmtVal(e.actual, e.unit)
        }));
        if (tvItems.length > 0) {
          const payload = { ok: true, source: "TradingView Economic Calendar via worker", fetchedAtMs: now, count: tvItems.length, items: tvItems, refresh: getAdaptiveNewsRefresh(tvItems, now) };
          await writeNewsKvCache(env, cacheKey, payload);
          return newsJsonResponse(request, { ...payload, stale: false, fromCache: false });
        }
      }
    } catch (_) {}
    const weeks = await Promise.all(NEWS_CALENDAR_URLS.map(async (weekUrl) => {
      const attempts = [
        weekUrl,
        `https://api.allorigins.win/raw?url=${encodeURIComponent(weekUrl)}`,
        `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(weekUrl)}`
      ];
      for (const attemptUrl of attempts) {
        try {
          const res = await fetchUpstream(attemptUrl, "application/json");
          if (!res.ok) continue;
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) return data;
        } catch (_) {}
      }
      return [];
    }));
    const seen = new Set();
    const items = weeks.flat().filter((e) => {
      if (!e || !e.title || !e.date) return false;
      const key = `${e.date}|${e.country || ""}|${e.title}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map((e) => ({
      title: String(e.title),
      country: String(e.country || ""),
      date: String(e.date),
      impact: String(e.impact || ""),
      forecast: e.forecast == null ? "" : String(e.forecast),
      previous: e.previous == null ? "" : String(e.previous),
      actual: e.actual == null ? "" : String(e.actual)
    }));
    if (items.length === 0) throw new Error("kalender upstream kosong");
    const payload = {
      ok: true,
      refresh: getAdaptiveNewsRefresh(items, now),
      source: "ForexFactory via worker",
      fetchedAtMs: now,
      count: items.length,
      items
    };
    await writeNewsKvCache(env, cacheKey, payload);
    return newsJsonResponse(request, { ...payload, stale: false, fromCache: false });
  } catch (_) {
    if (cached) {
      return newsJsonResponse(request, { ...cached, stale: true, fromCache: true, refresh });
    }
    return newsJsonResponse(request, {
      ok: false,
      refresh,
      error: "Kalender ForexFactory sedang tidak bisa diambil worker",
      source: "ForexFactory via worker",
      fetchedAtMs: null,
      count: 0,
      items: []
    }, 502);
  }
}

function decodeXmlEntities(text) {
  return String(text || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function cleanRssText(raw, maxLen = 900) {
  const text = decodeXmlEntities(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > maxLen ? `${text.slice(0, maxLen).trim()}…` : text;
}

function rssTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? m[1] : "";
}

function parseFxStreetRss(xml) {
  const blocks = String(xml || "").match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || [];
  const items = [];
  for (const block of blocks.slice(0, 12)) {
    const title = cleanRssText(rssTag(block, "title"), 300);
    if (!title) continue;
    let link = decodeXmlEntities(rssTag(block, "link")).trim();
    try {
      const u = new URL(link);
      if (u.protocol !== "https:" || !/(^|\.)fxstreet\.com$/i.test(u.hostname)) link = "";
    } catch (_) {
      link = "";
    }
    items.push({
      title,
      link: link || null,
      pubDate: cleanRssText(rssTag(block, "pubDate"), 80),
      description: cleanRssText(
        rssTag(block, "description") || rssTag(block, "content:encoded")
      )
    });
  }
  return items;
}

async function handleNewsWire(request, env) {
  const cacheKey = "cache_news_wire_v1";
  const cached = await readNewsKvCache(env, cacheKey);
  const now = Date.now();
  const calendarCached = await readNewsKvCache(env, "cache_news_calendar_v1");
  const breakingBefore = await readBreakingState(env);
  const refresh = withBreakingWireMode(
    getAdaptiveNewsRefresh(calendarCached ? calendarCached.items : [], now),
    breakingBefore);
  if (cached && now - Number(cached.fetchedAtMs || 0) < refresh.wireTtlMs) {
    return newsJsonResponse(request, { ...cached, stale: false, fromCache: true, refresh });
  }
  try {
    let items = [];
    try {
      const invRes = await fetchUpstream("https://feeds.finance.yahoo.com/rss/2.0/headline?s=GC%3DF%2CEURUSD%3DX%2C%5ENDX&region=US&lang=en-US", "application/rss+xml, application/xml, text/xml");
      if (invRes.ok) items = parseFxStreetRss(await invRes.text()).map((it) => ({ ...it, link: it.link && /investing\.com/.test(it.link) ? it.link : it.link }));
    } catch (_) {}
    if (items.length === 0) try {
      const res = await fetchUpstream(
        NEWS_WIRE_RSS_URL,
        "application/rss+xml, application/xml, text/xml"
      );
      if (res.ok) items = parseFxStreetRss(await res.text());
    } catch (_) {}
    if (items.length === 0) {
      const res2 = await fetchUpstream(
        `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(NEWS_WIRE_RSS_URL)}`,
        "application/json"
      );
      if (!res2.ok) throw new Error(`RSS HTTP ${res2.status}`);
      const data2 = await res2.json();
      items = (Array.isArray(data2.items) ? data2.items : []).slice(0, 12).map((it) => ({
        title: cleanRssText(it.title || "", 300),
        link: /^https:\/\/([^/]+\.)?fxstreet\.com\//i.test(it.link || "") ? it.link : null,
        pubDate: cleanRssText(it.pubDate || "", 80),
        description: cleanRssText(it.description || it.content || "")
      })).filter((it) => it.title);
    }
    if (items.length === 0) throw new Error("RSS upstream kosong");
    const breakingNow = await noteBreakingWire(env, items, now);
    const payload = {
      ok: true,
      refresh: withBreakingWireMode(refresh, breakingNow),
      source: "Yahoo Finance/FXStreet RSS via worker",
      fetchedAtMs: now,
      count: items.length,
      items
    };
    await writeNewsKvCache(env, cacheKey, payload);
    return newsJsonResponse(request, { ...payload, stale: false, fromCache: false });
  } catch (_) {
    if (cached) {
      return newsJsonResponse(request, { ...cached, stale: true, fromCache: true, refresh });
    }
    return newsJsonResponse(request, {
      ok: false,
      refresh,
      error: "Wire FXStreet sedang tidak bisa diambil worker",
      source: "FXStreet RSS via worker",
      fetchedAtMs: null,
      count: 0,
      items: []
    }, 502);
  }
}

// Pengingat push news Sangat Tinggi (FOMC/NFP/CPI/PCE/suku bunga) sebelum
// rilis. Bawaan mati; hanya jalan bila Liam menyalakan di aplikasi dan
// worker versi ini sudah ter-deploy. Dedupe per event di KV.
const NEWS_VERY_HIGH_RE = /(fomc|federal funds|interest rate decision|non-?farm|nfp|consumer price|cpi|core pce|pce price)/i;
async function maybeNewsPushReminder(env) {
  const cfg = await getConfig(env);
  if (!cfg.newsPushVeryHigh) return ["News push Sangat Tinggi: OFF"];
  const nowMs = Date.now();
  const leadMs = cfg.newsPushLeadMin * 60000;
  let events = await fetchHighImpactEvents(env).catch(() => []);
  if (!events.length) {
    // Cadangan: kalender TradingView yang sudah di-cache endpoint /news/calendar.
    try {
      const cached = await env.LIAM_KV.get("cache_news_calendar_v1", "json");
      const items = cached && Array.isArray(cached.items) ? cached.items : [];
      events = items
        .filter((e) => String(e.impact || "").toLowerCase() === "high")
        .map((e) => ({
          title: String(e.title || "High Impact Event"),
          timestampMs: Date.parse(e.date),
          currency: String(e.country || "")
        }))
        .filter((e) => Number.isFinite(e.timestampMs));
    } catch (_) {}
  }
  const due = events.filter((e) =>
    NEWS_VERY_HIGH_RE.test(String(e.title || "")) &&
    e.timestampMs - nowMs > 0 && e.timestampMs - nowMs <= leadMs);
  const logs = [];
  for (const e of due) {
    const dedupeKey = `news_push:${e.timestampMs}:${String(e.title).slice(0, 60)}`;
    if (await env.LIAM_KV.get(dedupeKey)) continue;
    const wib = new Date(e.timestampMs + 7 * 3600000);
    const hh = String(wib.getUTCHours()).padStart(2, "0");
    const mm = String(wib.getUTCMinutes()).padStart(2, "0");
    await sendPushToAll(env, {
      title: `News Sangat Tinggi ${hh}:${mm} WIB`,
      body: `${e.title} rilis dalam ${Math.max(1, Math.round((e.timestampMs - nowMs) / 60000))} menit. News lock aktif, hindari entry agresif.`,
      tag: `news-very-high-${e.timestampMs}`
    }).catch(() => {});
    await env.LIAM_KV.put(dedupeKey, "1", { expirationTtl: 21600 });
    logs.push(`News push terkirim: ${e.title}`);
  }
  return logs;
}

async function fetchHighImpactEvents(env) {
  // Kalender ForexFactory asli untuk news lock worker (cache KV 15 menit).
  try {
    const cached = await env.LIAM_KV.get("cache_ff_calendar", "json");
    if (Array.isArray(cached)) return cached;
  } catch (_) {}
  const res = await fetchWithTimeout("https://nfs.faireconomy.media/ff_calendar_thisweek.json", {}, 8000);
  if (!res.ok) return [];
  const data = await res.json();
  if (!Array.isArray(data)) return [];
  const pairByCurrency = {
    USD: ["XAUUSD", "US100", "EURUSD", "BTCUSDT"],
    EUR: ["EURUSD"]
  };
  const events = data
    .filter((e) => String(e.impact || "").toLowerCase() === "high" && pairByCurrency[e.country])
    .map((e) => ({
      title: e.title || "High Impact Event",
      timestampMs: Date.parse(e.date),
      impact: "high",
      currency: e.country,
      affectedPairs: pairByCurrency[e.country]
    }))
    .filter((e) => Number.isFinite(e.timestampMs));
  try {
    await env.LIAM_KV.put("cache_ff_calendar", JSON.stringify(events), { expirationTtl: 900 });
  } catch (_) {}
  return events;
}

// ============================================================================
// ENGINE-CORE-START — salinan IDENTIK methods.js (engine inti bersama v4.0.0).
// Jangan edit di sini; ubah methods.js lalu salin ulang blok ini.
// ============================================================================
/* ============================================================================
 * Liamvtrade Quant Terminal — methods.js (ENGINE INTI BERSAMA v4.0.0)
 * File ini adalah SATU-SATUNYA logika sinyal: dipakai aplikasi (HP) dan
 * disalin IDENTIK ke worker.js (Cloudflare) di antara penanda
 * ENGINE-CORE-START/END. Jangan ubah salinan di worker secara terpisah.
 *
 * SKOR BOBOT KONFLUENSI 0-10 (ambang bawaan 5.0, dapat diatur pengguna, lantai 4.0):
 *   Metode & struktur inti ............ 2.5
 *   Sweep likuiditas .................. 1.3
 *   MSS/CHoCH + displacement .......... 1.3  (BOS biasa 0.8)
 *   Zona FVG/OB segar unmitigated ..... 1.1
 *   Bias HTF (H4/H1) searah ........... 1.0  (melawan: -0.8, hanya reversal)
 *   Premium/discount benar ............ 0.8  (tengah range 0.3)
 *   Killzone/sesi aktif ............... 0.5
 *   RR NET setelah spread ............. 0.5 (>=1.5) / 0.8 (>=2) / 1.0 (>=2.5)
 *   Konfluensi metode lain searah ..... +0.4/metode, maks +0.8 (mode auto)
 *   Penalti: entry jauh >1 ATR -0.5; zona tua >25 bar -0.4.
 * Sinyal bagus satu metode (sweep+MSS+zona+HTF+PD) ~7.5-8.5 tanpa tumpukan
 * bonus mustahil; sinyal lemah (tanpa sweep/HTF/killzone) tetap <7.
 *
 * SPREAD ESTIMASI (untuk RR net, konservatif, bukan data broker live):
 *   XAUUSD 2.5 pip ($0.25) | EURUSD 1.0 pip | US100 2.0 poin | BTCUSDT $15.
 * RR net = (jarak TP - spread) / (jarak SL + spread). SL tidak pernah
 * dipersempit demi RR; SL selalu di luar struktur + buffer.
 *
 * ENTRY/SL/TP PER METODE (riset 2026-12-17, lihat laporan RISET-entry-sl-tp):
 *   Entry limit CE FVG / Mean Threshold OB (50% body) / OTE 0.705 / tengah
 *   pullback Pola N. SL di luar anchor invalidasi metode (ekstrem sweep,
 *   wick OB, asal leg OTE 1.0, titik C Pola N) + buffer 0.25 ATR/1.5 spread;
 *   lantai total 0.8 ATR M5 / 0.9 M15 / 1.0 H1-H4 & 10x spread; plafon
 *   2.5 ATR M5 / 2.2 M15. TP khas metode didahulukan (Judas ujung Asia
 *   seberang, OTE ekstrem leg + ekstensi -0.27/-0.62, Pola N B & D=C+AB,
 *   sweep/Silver Bullet/OB DOL eksternal PDH/PDL/EQH/EQL/Asia), di-front-run
 *   max(0.1 ATR, spread); RR net >=1.5 adalah filter, bukan pemilih TP.
 *   Guidance: parsial 50% di likuiditas internal >=0.8R/TP1, BE+biaya
 *   sesudahnya (tidak sebelum +0.75R), trailing swing terkonfirmasi.
 *
 * GERBANG KERAS: candle tertutup saja (anti-repaint), feed terverifikasi,
 * umur candle, news lock +-30 mnt, weekend (non-BTC), premium/discount arah
 * (BUY hanya posisi range <=55%, SELL >=45% — toleransi 5% di sekitar EQ),
 * entry belum terlewat & jarak entry ke harga live <=1.5 ATR, zona segar.
 * ============================================================================ */
(function (global) {
  "use strict";

  const VERSION = "4.0.0";
  const MIN_VALID_SCORE = 5.0; // bawaan; gerbang akhir mengikuti config pengguna (lantai 4)
  const MIN_RR_TP1 = 1.5;

  const PAIR_SPECS = {
    XAUUSD: {
      symbol: "XAUUSD",
      label: "XAUUSD",
      decimals: 2,
      pipSize: 0.1,
      pipValuePerLot: 10,
      baseAtrM15: 3.2,
      defaultSpreadPips: 2.5,
      maxSpreadPips: 10
    },
    US100: {
      symbol: "US100",
      label: "US100",
      decimals: 2,
      pipSize: 1.0,
      pipValuePerLot: 1,
      baseAtrM15: 34.0,
      defaultSpreadPips: 2.0,
      maxSpreadPips: 12
    },
    BTCUSDT: {
      symbol: "BTCUSDT",
      label: "BTCUSDT",
      decimals: 2,
      pipSize: 1.0,
      pipValuePerLot: 1,
      baseAtrM15: 180.0,
      defaultSpreadPips: 15.0,
      maxSpreadPips: 60
    },
    EURUSD: {
      symbol: "EURUSD",
      label: "EURUSD",
      decimals: 5,
      pipSize: 0.0001,
      pipValuePerLot: 10,
      baseAtrM15: 0.0014,
      defaultSpreadPips: 1.0,
      maxSpreadPips: 5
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
    ote: "FIB OTE (0.62–0.79 / Entry 0.705)",
    xliamvr_v6: "XLIAMVR V6 (Sweep Skor Konfluensi M5)"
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
    if (m === "xliamvr" || m === "xliamvr_v6" || m === "v6") return "xliamvr_v6";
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
    // Displacement: body besar DAN wick penolakan kecil (<=35% range).
    if (c.body >= 1.45 * atr && c.body >= c.range * 0.65) {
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
          if (candles[j].high >= c1.low - gapSize * 0.25) {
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
          bodyTop: Math.max(obCandle.open, obCandle.close),
          bodyBottom: Math.min(obCandle.open, obCandle.close),
          // Mean Threshold ICT = 50% BODY (open-close), bukan high-low.
          meanThreshold: (obCandle.open + obCandle.close) / 2,
          mid50: (obCandle.open + obCandle.close) / 2,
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
          bodyTop: Math.max(obCandle.open, obCandle.close),
          bodyBottom: Math.min(obCandle.open, obCandle.close),
          meanThreshold: (obCandle.open + obCandle.close) / 2,
          mid50: (obCandle.open + obCandle.close) / 2,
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

  function detectStructureShifts(candles, swings, atrSeries) {
    // BOS = break searah tren struktur sebelumnya.
    // CHoCH = break melawan tren sebelumnya (perubahan karakter).
    // MSS = CHoCH yang disertai displacement (body >=1.2 ATR, wick kecil).
    const events = [];
    let trendDir = null;
    for (let i = 1; i < candles.length; i += 1) {
      const c = candles[i];
      const prev = candles[i - 1];
      const atr = atrSeries && atrSeries[i] ? atrSeries[i] : c.range;
      const isDisp = c.body >= 1.2 * atr && c.body >= c.range * 0.6;
      const lastHigh = swings.swingHighs.filter((h) => h.index < i - 2).pop();
      const lastLow = swings.swingLows.filter((l) => l.index < i - 2).pop();
      let ev = null;
      if (lastHigh && c.close > lastHigh.price && prev.close <= lastHigh.price) {
        ev = { direction: "BUY", level: lastHigh.price };
      } else if (lastLow && c.close < lastLow.price && prev.close >= lastLow.price) {
        ev = { direction: "SELL", level: lastLow.price };
      }
      if (ev) {
        const isChoch = trendDir !== null && trendDir !== ev.direction;
        const kind = isChoch ? (isDisp ? "MSS" : "CHoCH") : "BOS";
        events.push({
          type: kind + "_" + (ev.direction === "BUY" ? "BULL" : "BEAR"),
          kind,
          direction: ev.direction,
          level: ev.level,
          index: i,
          ts: c.ts,
          displacement: isDisp
        });
        trendDir = ev.direction;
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
        byDate.set(ny.dateKey, { high: c.high, low: c.low, ts: c.ts, endIndex: i });
      } else {
        const d = byDate.get(ny.dateKey);
        if (c.high > d.high) d.high = c.high;
        if (c.low < d.low) d.low = c.low;
        d.endIndex = i;
      }
      // Sesi Asia 19:00-02:00 NY; jam 00-02 masuk tanggal sesi malam sebelumnya.
      let asiaKey = null;
      if (ny.nyHour >= 19) asiaKey = ny.dateKey;
      else if (ny.nyHour < 2) {
        const prev = new Date(c.ts - 86400000);
        asiaKey = getNyParts(prev.getTime()).dateKey;
      }
      if (asiaKey) {
        if (!asiaByDate.has(asiaKey)) {
          asiaByDate.set(asiaKey, { high: c.high, low: c.low, ts: c.ts, endTs: c.ts, endIndex: i });
        } else {
          const a = asiaByDate.get(asiaKey);
          if (c.high > a.high) a.high = c.high;
          if (c.low < a.low) a.low = c.low;
          a.endTs = c.ts;
          a.endIndex = i;
        }
      }
    }

    const dateKeys = Array.from(byDate.keys()).sort();
    if (dateKeys.length >= 2) {
      const prevDay = byDate.get(dateKeys[dateKeys.length - 2]);
      levels.push({ kind: "PDH", side: "HIGH", price: prevDay.high, index: prevDay.endIndex, ts: prevDay.ts, label: `PDH ${formatPrice(pair, prevDay.high)}` });
      levels.push({ kind: "PDL", side: "LOW", price: prevDay.low, index: prevDay.endIndex, ts: prevDay.ts, label: `PDL ${formatPrice(pair, prevDay.low)}` });
    }

    const asiaKeys = Array.from(asiaByDate.keys()).sort();
    let latestAsia = null;
    if (asiaKeys.length > 0) {
      let lastAsiaKey = asiaKeys[asiaKeys.length - 1];
      // Bila sesi Asia terakhir masih berjalan (belum ada candle sesudahnya)
      // dan ada sesi sebelumnya, pakai sesi sebelumnya yang sudah selesai.
      if (asiaByDate.get(lastAsiaKey).endIndex >= candles.length - 1 && asiaKeys.length > 1) {
        lastAsiaKey = asiaKeys[asiaKeys.length - 2];
      }
      latestAsia = Object.assign({ dateKey: lastAsiaKey }, asiaByDate.get(lastAsiaKey));
      levels.push({ kind: "ASIA_HIGH", side: "HIGH", price: latestAsia.high, index: latestAsia.endIndex, ts: latestAsia.endTs, label: `Asia High ${formatPrice(pair, latestAsia.high)}` });
      levels.push({ kind: "ASIA_LOW", side: "LOW", price: latestAsia.low, index: latestAsia.endIndex, ts: latestAsia.endTs, label: `Asia Low ${formatPrice(pair, latestAsia.low)}` });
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

  function dealingRange(candles, lookback = 60) {
    const slice = candles.slice(-lookback);
    if (!slice.length) return null;
    const high = Math.max.apply(null, slice.map((c) => c.high));
    const low = Math.min.apply(null, slice.map((c) => c.low));
    if (!(high > low)) return null;
    return { high, low, eq: (high + low) / 2 };
  }

  function biasFromCandles(src, tfTag) {
    if (!Array.isArray(src) || src.length < 20) return null;
    const swings = detectFractalSwings(src, 3, 3);
    const atr = calculateAtrSeries(src, 14);
    const breaks = detectStructureShifts(src, swings, atr);
    let votes = 0;
    const reasons = [];
    // 1) Struktur HH/HL vs LH/LL dari 2 swing terakhir.
    const sh = swings.swingHighs.slice(-2);
    const sl = swings.swingLows.slice(-2);
    if (sh.length === 2 && sl.length === 2) {
      if (sh[1].price > sh[0].price && sl[1].price > sl[0].price) { votes += 2; reasons.push("HH/HL"); }
      else if (sh[1].price < sh[0].price && sl[1].price < sl[0].price) { votes -= 2; reasons.push("LH/LL"); }
    }
    // 2) Break struktur terakhir yang masih segar (<=30 bar).
    const lastBreak = breaks.length ? breaks[breaks.length - 1] : null;
    if (lastBreak && src.length - 1 - lastBreak.index <= 30) {
      votes += lastBreak.direction === "BUY" ? 2 : -2;
      reasons.push(lastBreak.kind + " segar");
    }
    // 3) Kemiringan SMA20 (bukan 1 candle noise).
    if (src.length >= 30) {
      const sma = (arr) => arr.reduce((a, c) => a + c.close, 0) / arr.length;
      const now20 = sma(src.slice(-20));
      const prev20 = sma(src.slice(-30, -10));
      const atrNow = atr[atr.length - 1] || 0;
      if (atrNow > 0 && Math.abs(now20 - prev20) > atrNow * 0.15) {
        votes += now20 > prev20 ? 1 : -1;
        reasons.push("SMA20 miring");
      }
    }
    const range = dealingRange(src, 50);
    const lastPrice = src[src.length - 1].close;
    const zone = range ? (lastPrice <= range.eq ? "DISCOUNT" : "PREMIUM") : "EQUILIBRIUM";
    const direction = votes >= 2 ? "BUY" : votes <= -2 ? "SELL" : null;
    return {
      direction,
      votes,
      tfTag,
      rangeHigh: range ? range.high : lastPrice,
      rangeLow: range ? range.low : lastPrice,
      zone,
      reasons
    };
  }

  function computeHtfBias(h1Candles, entryCandles, h4Candles) {
    // Gabungan H4 (bobot lebih) + H1; fallback TF entry hanya bila keduanya kosong.
    const h4 = biasFromCandles(h4Candles, "H4");
    const h1 = biasFromCandles(h1Candles, "H1");
    const parts = [];
    let votes = 0;
    if (h4) { votes += h4.votes * 1.5; parts.push("H4"); }
    if (h1) { votes += h1.votes; parts.push("H1"); }
    if (!parts.length) {
      const fb = biasFromCandles(entryCandles, "TF");
      if (fb) return fb;
      const last = entryCandles[entryCandles.length - 1];
      const range = dealingRange(entryCandles, 50);
      return {
        direction: null, votes: 0, tfTag: "TF",
        rangeHigh: range ? range.high : last.close,
        rangeLow: range ? range.low : last.close,
        zone: range && last.close > range.eq ? "PREMIUM" : "DISCOUNT",
        reasons: ["data HTF kurang"]
      };
    }
    const ref = h1 || h4;
    return {
      direction: votes >= 2 ? "BUY" : votes <= -2 ? "SELL" : null,
      votes,
      tfTag: parts.join("+"),
      rangeHigh: ref.rangeHigh,
      rangeLow: ref.rangeLow,
      zone: ref.zone,
      reasons: [].concat(h4 ? h4.reasons : [], h1 ? h1.reasons : [])
    };
  }

  /**
   * Menghitung SL yang ketat di luar zona/struktur invalidasi (tidak nyangkut di dalam zona entry).
   */
  function resolveSafeStopLoss(direction, entry, structuralExtreme, zoneBound, atrNow, spreadPrice, pair, timeframe) {
    const spec = PAIR_SPECS[pair] || PAIR_SPECS.XAUUSD;
    // Lantai jarak SL (riset 2026-12-17): total jarak entry->SL minimal
    // 0.8 ATR (M5) / 0.9 ATR (M15) / 1.0 ATR (H1/H4) dan 10x biaya spread,
    // agar tidak kena noise & biaya tidak memakan >0.1R. Buffer di luar
    // anchor struktur 0.25 ATR / 1.5x spread (maks 0.5 ATR). SL hanya boleh
    // DIPERLEBAR dari anchor, tidak pernah dipersempit demi RR.
    const floorAtr = timeframe === "M5" ? 0.8 : timeframe === "M15" ? 0.9 : 1.0;
    const minDist = Math.max(atrNow * floorAtr, spreadPrice * 10);
    const pad = Math.min(atrNow * 0.5, Math.max(atrNow * 0.25, spreadPrice * 1.5));

    if (direction === "BUY") {
      const anchorLow = Math.min(
        Number.isFinite(structuralExtreme) ? structuralExtreme : entry - minDist,
        Number.isFinite(zoneBound) ? zoneBound : entry - minDist
      );
      let sl = anchorLow - pad;
      if (!(sl <= entry - minDist)) {
        sl = entry - minDist;
      }
      return sl;
    }

    const anchorHigh = Math.max(
      Number.isFinite(structuralExtreme) ? structuralExtreme : entry + minDist,
      Number.isFinite(zoneBound) ? zoneBound : entry + minDist
    );
    let sl = anchorHigh + pad;
    if (!(sl >= entry + minDist)) {
      sl = entry + minDist;
    }
    return sl;
  }

  /**
   * Menyusun TP1, TP2, TP3 bertingkat yang terpisah jelas (tanpa duplikat / TP identik tanpa tanda).
   */
  function buildTieredTargets(direction, entry, sl, liquidityLevels, fvgList, obList, fallbackHigh, fallbackLow, atrNow, pair, spreadPrice, preferredTargets) {
    const riskDist = Math.abs(entry - sl);
    if (!Number.isFinite(riskDist) || riskDist <= 0) return { targets: [], isSingleTp: false, singleTpReason: "", partialTarget: null };
    const spread = Number.isFinite(spreadPrice) ? spreadPrice : 0;
    // RR NET: reward dikurangi spread, risiko ditambah spread.
    const netRr = (price) => {
      const reward = Math.abs(price - entry) - spread;
      const risk = riskDist + spread;
      return reward > 0 ? Number((reward / risk).toFixed(2)) : 0;
    };
    const grossRr = (price) => Number((Math.abs(price - entry) / riskDist).toFixed(2));
    const minRewardDist = MIN_RR_TP1 * (riskDist + spread) + spread;

    const rawCandidates = [];
    // Target khas metode (Judas: ujung Asia seberang; OTE: ekstrem leg &
    // ekstensi fib; Pola N: B & measured move D; Silver Bullet/sweep/OB:
    // DOL eksternal) didahulukan. RR net tetap jadi FILTER (>=1.5), bukan
    // pemilih level terdekat. Level internal terdekat >=0.8R yang terlewati
    // dicatat sebagai target parsial + pemicu break-even.
    const frontRun = Math.max(atrNow * 0.1, spread);
    const pref = Array.isArray(preferredTargets) ? preferredTargets : [];
    for (const t of pref) {
      if (!t || !Number.isFinite(t.price)) continue;
      const px = t.noFrontRun ? t.price : (direction === "BUY" ? t.price - frontRun : t.price + frontRun);
      if (direction === "BUY" && px > entry + minRewardDist) rawCandidates.push({ price: px, label: t.label, preferred: true });
      else if (direction === "SELL" && px < entry - minRewardDist) rawCandidates.push({ price: px, label: t.label, preferred: true });
    }
    for (let i = 0; i < liquidityLevels.length; i += 1) {
      const lvl = liquidityLevels[i];
      if (!lvl || !Number.isFinite(lvl.price)) continue;
      if (direction === "BUY" && lvl.price > entry + minRewardDist) {
        rawCandidates.push({ price: direction === "BUY" ? lvl.price - frontRun : lvl.price + frontRun, label: lvl.label, kind: lvl.kind });
      } else if (direction === "SELL" && lvl.price < entry - minRewardDist) {
        rawCandidates.push({ price: direction === "BUY" ? lvl.price - frontRun : lvl.price + frontRun, label: lvl.label, kind: lvl.kind });
      }
    }
    for (let i = 0; i < fvgList.length; i += 1) {
      const f = fvgList[i];
      if (!f || f.mitigated) continue;
      if (direction === "BUY" && f.direction === "SELL" && f.bottom > entry + minRewardDist) {
        rawCandidates.push({ price: f.bottom, label: `Bearish FVG ${formatPrice(pair, f.bottom)}` });
      } else if (direction === "SELL" && f.direction === "BUY" && f.top < entry - minRewardDist) {
        rawCandidates.push({ price: f.top, label: `Bullish FVG ${formatPrice(pair, f.top)}` });
      }
    }
    for (let i = 0; i < obList.length; i += 1) {
      const o = obList[i];
      if (!o || o.mitigated) continue;
      if (direction === "BUY" && o.direction === "SELL" && o.bottom > entry + minRewardDist) {
        rawCandidates.push({ price: o.bottom, label: `Bearish OB ${formatPrice(pair, o.bottom)}` });
      } else if (direction === "SELL" && o.direction === "BUY" && o.top < entry - minRewardDist) {
        rawCandidates.push({ price: o.top, label: `Bullish OB ${formatPrice(pair, o.top)}` });
      }
    }
    if (direction === "BUY") {
      if (Number.isFinite(fallbackHigh) && fallbackHigh > entry + minRewardDist) {
        rawCandidates.push({ price: fallbackHigh - frontRun, label: `Swing High ${formatPrice(pair, fallbackHigh)}` });
      }
      rawCandidates.sort((a, b) => (b.preferred ? 1 : 0) - (a.preferred ? 1 : 0) || a.price - b.price);
    } else {
      if (Number.isFinite(fallbackLow) && fallbackLow < entry - minRewardDist) {
        rawCandidates.push({ price: fallbackLow + frontRun, label: `Swing Low ${formatPrice(pair, fallbackLow)}` });
      }
      rawCandidates.sort((a, b) => (b.preferred ? 1 : 0) - (a.preferred ? 1 : 0) || b.price - a.price);
    }
    // Target parsial: likuiditas internal terdekat >=0.8R sebelum TP1.
    let partialTarget = null;
    const partialMin = 0.8 * (riskDist + spread) + spread;
    const internal = liquidityLevels
      .filter((l) => l && Number.isFinite(l.price) &&
        (direction === "BUY" ? l.price > entry + partialMin : l.price < entry - partialMin))
      .sort((a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry));
    if (internal.length) {
      const px = direction === "BUY" ? internal[0].price - frontRun : internal[0].price + frontRun;
      partialTarget = { price: px, label: internal[0].label, rr: netRr(px) };
    }

    const minStep = Math.max(riskDist * 0.5, atrNow * 0.5);
    const uniqueTargets = [];
    for (let i = 0; i < rawCandidates.length; i += 1) {
      const c = rawCandidates[i];
      if (uniqueTargets.some((u) => Math.abs(u.price - c.price) < minStep)) continue;
      uniqueTargets.push({ price: c.price, label: c.label, rr: netRr(c.price), rrGross: grossRr(c.price) });
      if (uniqueTargets.length >= 3) break;
    }

    if (uniqueTargets.length === 0) {
      return { targets: [], isSingleTp: false, singleTpReason: "", partialTarget: null };
    }
    // Preferred/DOL hanya memengaruhi target mana yang DIPILIH. Label
    // TP1/TP2/TP3 selalu urut jarak dari entry (BUY naik, SELL turun),
    // agar TP terdekat tidak pernah tampil sebagai TP3.
    uniqueTargets.sort((a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry));
    // Hanya level nyata. Bila <3 level, TP berikutnya = TP terakhir dengan
    // label jujur (bukan ekstensi karangan, bukan duplikat tanpa tanda).
    const realCount = uniqueTargets.length;
    while (uniqueTargets.length < 3) {
      const last = uniqueTargets[uniqueTargets.length - 1];
      uniqueTargets.push({
        price: last.price,
        label: `Tidak ada level nyata TP${uniqueTargets.length + 1} — sama dengan TP${realCount} (${last.label})`,
        rr: last.rr,
        rrGross: last.rrGross,
        isPlaceholder: true
      });
    }
    return {
      targets: uniqueTargets,
      partialTarget: partialTarget && Math.abs(partialTarget.price - entry) < Math.abs(uniqueTargets[0].price - entry) - minStep * 0.5 ? partialTarget : null,
      isSingleTp: realCount === 1,
      singleTpReason: realCount === 1
        ? `Hanya 1 level likuiditas nyata terdeteksi (${uniqueTargets[0].label}); TP2/TP3 tidak dikarang.`
        : ""
    };
  }

  function gateHit(ctx, code) {
    if (ctx && ctx.gateStats) ctx.gateStats[code] = (ctx.gateStats[code] || 0) + 1;
  }

  function finalizeSetupWithGates(params) {
    const {
      pair, timeframe, methodKey, direction, entry, sl,
      zoneMin, zoneMax, invalidation, trigger, checklist,
      liquidityLevels, fvgList, obList, swingHigh, swingLow,
      atrNow, htfBias, nyCtx, features, ctx, preferredTargets, subType
    } = params;
    const f = features || {};
    const spreadPrice = ctx && Number.isFinite(ctx.spreadPrice) ? ctx.spreadPrice : 0;
    const livePrice = ctx && Number.isFinite(ctx.livePrice) ? ctx.livePrice : null;

    if (!Number.isFinite(entry) || !Number.isFinite(sl) || entry <= 0 || sl <= 0) return null;
    if (direction === "BUY" && !(sl < entry)) return null;
    if (direction === "SELL" && !(sl > entry)) return null;
    // Plafon jarak SL: struktur terlalu jauh untuk TF ini -> bukan setup TF ini.
    const slDistAtr = atrNow > 0 ? Math.abs(entry - sl) / atrNow : 0;
    const slCeilingAtr = timeframe === "M5" ? 2.5 : timeframe === "M15" ? 2.2 : 2.5;
    if (slDistAtr > slCeilingAtr) { gateHit(ctx, "SL_CEILING"); return null; }

    if (Number.isFinite(zoneMin) && Number.isFinite(zoneMax)) {
      const zLow0 = Math.min(zoneMin, zoneMax);
      const zHigh0 = Math.max(zoneMin, zoneMax);
      if (direction === "BUY" && sl >= zLow0) return null;
      if (direction === "SELL" && sl <= zHigh0) return null;
    }

    const isReversalSweep = methodKey === "sweep" || methodKey === "judas" || methodKey === "silver_bullet";
    const htfAligned = Boolean(htfBias && htfBias.direction === direction);
    const htfOpposite = Boolean(htfBias && htfBias.direction && htfBias.direction !== direction);
    if (htfOpposite && !isReversalSweep) { gateHit(ctx, "HTF_OPPOSITE"); return null; }

    // GERBANG PREMIUM/DISCOUNT: BUY hanya di discount, SELL hanya di premium
    // dealing range 60 candle tertutup; toleransi 5% di sekitar equilibrium.
    let pdPct = null;
    let pdPoints = 0.3;
    if (ctx && ctx.range60) {
      const { high, low } = ctx.range60;
      pdPct = Math.round(((entry - low) / (high - low)) * 100);
      if (direction === "BUY" && pdPct > 55) { gateHit(ctx, "PD_GATE"); return null; }
      if (direction === "SELL" && pdPct < 45) { gateHit(ctx, "PD_GATE"); return null; }
      pdPoints = (direction === "BUY" && pdPct <= 45) || (direction === "SELL" && pdPct >= 55) ? 0.8 : 0.3;
    }

    const tpBundle = buildTieredTargets(
      direction, entry, sl, liquidityLevels, fvgList, obList,
      swingHigh, swingLow, atrNow, pair, spreadPrice, preferredTargets
    );
    const targets = tpBundle.targets;
    if (!targets.length || targets[0].rr < MIN_RR_TP1) { gateHit(ctx, "RR_TP"); return null; }

    // VALIDASI ENTRY vs HARGA LIVE: setup terlewat / invalid / terlalu jauh
    // tidak boleh VALID. Entry limit BUY harus belum ditembus ke bawah zona,
    // SL/TP1 belum kena, dan jarak live->entry <= 1.5 ATR.
    let entryDistanceAtr = null;
    if (livePrice !== null && livePrice > 0) {
      const tp1 = targets[0].price;
      const tol = Math.max(atrNow * 0.1, spreadPrice);
      if (direction === "BUY") {
        if (livePrice <= sl + tol) return null;
        if (livePrice >= tp1 - tol) return null;
        if (Number.isFinite(zoneMin) && livePrice < Math.min(zoneMin, zoneMax) - tol) return null;
      } else {
        if (livePrice >= sl - tol) return null;
        if (livePrice <= tp1 + tol) return null;
        if (Number.isFinite(zoneMax) && livePrice > Math.max(zoneMin, zoneMax) + tol) return null;
      }
      entryDistanceAtr = atrNow > 0 ? Math.abs(livePrice - entry) / atrNow : 0;
      if (entryDistanceAtr > 1.5) { gateHit(ctx, "ENTRY_DIST"); return null; }
    }

    // SKOR BOBOT KONFLUENSI (lihat dokumentasi header file).
    const scoreParts = [];
    const add = (label, pts) => { if (pts) scoreParts.push({ label, points: Number(pts.toFixed(2)) }); };
    add("Metode & struktur inti", 2.5);
    if (f.sweep) add("Sweep likuiditas", 1.3);
    if (f.mss) add("MSS/CHoCH + displacement", 1.3);
    else if (f.bos) add("BOS struktur", 0.8);
    if (f.freshZone) add("Zona FVG/OB segar unmitigated", 1.1);
    if (htfAligned) add(`Bias HTF ${htfBias.tfTag} searah`, 1.0);
    if (htfOpposite) add("Melawan bias HTF (reversal)", -0.8);
    add(pdPct === null ? "Premium/discount (range tipis)" : `Premium/discount benar (${pdPct}% range)`, pdPoints);
    const inKillzone = Boolean(nyCtx && (nyCtx.isJudasWindow || nyCtx.isSilverBulletWindow ||
      nyCtx.sessionName === "London Killzone" || nyCtx.sessionName === "New York AM Killzone"));
    if (inKillzone) add(`Killzone aktif (${nyCtx.sessionName})`, 0.5);
    const rrNet = targets[0].rr;
    add(`RR net 1:${rrNet} setelah spread`, rrNet >= 2.5 ? 1.0 : rrNet >= 2 ? 0.8 : 0.5);
    if (entryDistanceAtr !== null && entryDistanceAtr > 1) add("Entry jauh dari harga live (>1 ATR)", -0.5);
    if (Number.isFinite(f.zoneAgeBars) && f.zoneAgeBars > 25) add("Zona tua (>25 bar)", -0.4);
    const rawScore = scoreParts.reduce((a, x) => a + x.points, 0);
    const score = Number(Math.max(0, Math.min(10, rawScore)).toFixed(1));

    const finalChecklist = checklist.slice();
    if (htfAligned) {
      finalChecklist.push(`✔ Searah bias ${htfBias.tfTag} (${direction}, zona ${htfBias.zone})`);
    }
    if (pdPct !== null) {
      finalChecklist.push(`✔ Entry di ${pdPct}% dealing range (${direction === "BUY" ? "discount" : "premium"})`);
    }
    finalChecklist.push(`✔ RR net ke TP1 1:${rrNet} (>= 1.5, setelah spread) menuju ${targets[0].label}`);
    const partial = tpBundle.partialTarget || null;
    const bePrice = direction === "BUY" ? entry + spreadPrice : entry - spreadPrice;
    if (partial) {
      finalChecklist.push(`◐ Parsial 50% di ${formatPrice(pair, partial.price)} (${partial.label}, 1:${partial.rr}) lalu SL ke break-even+biaya ${formatPrice(pair, bePrice)}`);
    } else {
      finalChecklist.push(`◐ Parsial 50% di TP1, lalu SL ke break-even+biaya ${formatPrice(pair, bePrice)}; jangan BE sebelum +0.75R`);
    }
    finalChecklist.push(`◐ Runner: trailing di belakang swing terkonfirmasi (HL/LH) - buffer 0.2 ATR setelah BOS baru, atau 1R di belakang harga terbaik setelah +1R`);

    const tp1 = targets[0].price;
    const tp2 = targets[1] ? targets[1].price : tp1;
    const tp3 = targets[2] ? targets[2].price : tp2;
    const zLow = Number.isFinite(zoneMin) ? zoneMin : entry - Math.abs(entry - sl) * 0.2;
    const zHigh = Number.isFinite(zoneMax) ? zoneMax : entry + Math.abs(entry - sl) * 0.2;

    return {
      valid: true,
      status: "VALID",
      pair,
      tf: timeframe,
      timeframe,
      methodKey,
      selectedMethodKey: methodKey,
      methodLabel: METHOD_LABELS[methodKey] || methodKey.toUpperCase(),
      direction,
      orderType: direction === "BUY" ? "BUY LIMIT" : "SELL LIMIT",
      sessionName: nyCtx.sessionName,
      trigger,
      invalidation,
      checklist: finalChecklist,
      score,
      scoreParts,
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
      rrTp1: rrNet,
      rrTp1Gross: targets[0].rrGross,
      pdPct,
      entryDistanceAtr: entryDistanceAtr === null ? null : Number(entryDistanceAtr.toFixed(2)),
      subType: subType || methodKey,
      slDistAtr: Number(slDistAtr.toFixed(2)),
      partialTarget: partial ? { price: partial.price, priceFmt: formatPrice(pair, partial.price), label: partial.label, rr: partial.rr } : null,
      managementPlan: {
        partialPct: 50,
        partialAt: partial ? partial.price : tp1,
        breakEvenPrice: bePrice,
        breakEvenRule: "Setelah parsial/TP1 atau +1R dan BOS searah; tidak sebelum +0.75R",
        trailingRule: "Swing terkonfirmasi HL/LH - 0.2 ATR setelah BOS baru, atau 1R di belakang harga terbaik setelah +1R"
      },
      isSingleTp: tpBundle.isSingleTp,
      singleTpReason: tpBundle.singleTpReason
    };
  }

  // DOL eksternal: PDH/PDL, equal highs/lows, Asia high/low — target utama
  // metode sweep/Silver Bullet/OB, mendahului likuiditas internal/swing kecil.
  function externalDolTargets(liquidityLevels, direction) {
    const kinds = { PDH: 1, PDL: 1, EQH: 1, EQL: 1, ASIA_HIGH: 1, ASIA_LOW: 1 };
    return (liquidityLevels || [])
      .filter((l) => l && kinds[l.kind] && (direction === "BUY" ? l.side === "HIGH" : l.side === "LOW"))
      .map((l) => ({ price: l.price, label: `DOL ${l.label}` }));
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
        const entry = (pbLow + pbHigh) / 2;
        const sl = resolveSafeStopLoss("BUY", entry, lastLow.price, pbLow, atrNow, spreadPrice, pair, timeframe);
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
        const entry = (pbLow + pbHigh) / 2;
        const sl = resolveSafeStopLoss("SELL", entry, lastHigh.price, pbHigh, atrNow, spreadPrice, pair, timeframe);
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
    // Recency: break struktur maks 30 bar lalu, zona pullback segar.
    const nZone = (ctx.fvgList || []).slice().reverse().find((x) => x.direction === candidate.direction && !x.mitigated && candles.length - 1 - x.createdIndex <= 40) ||
      (ctx.obList || []).slice().reverse().find((x) => x.direction === candidate.direction && !x.mitigated && candles.length - 1 - x.displacementIndex <= 40);

    const abLeg = Math.abs(candidate.legHigh - candidate.legLow);
    const cPoint = candidate.direction === "BUY" ? candidate.zoneMin : candidate.zoneMax;
    const dTarget = candidate.direction === "BUY" ? cPoint + abLeg : cPoint - abLeg;
    return finalizeSetupWithGates({
      preferredTargets: [
        { price: candidate.direction === "BUY" ? candidate.legHigh : candidate.legLow, label: `Pola N titik B ${formatPrice(pair, candidate.direction === "BUY" ? candidate.legHigh : candidate.legLow)}` },
        { price: dTarget, label: `Pola N measured move D=C+AB ${formatPrice(pair, dTarget)}`, noFrontRun: true }
      ],
      features: { bos: true, freshZone: Boolean(nZone), zoneAgeBars: nZone ? candles.length - 1 - (nZone.createdIndex ?? nZone.displacementIndex) : 99 },
      ctx,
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
    const mssAfter = shifts.find((s) => s.direction === dir && s.index >= recentSweep.candleIndex && (s.kind === "MSS" || s.kind === "CHoCH"));
    if (!mssAfter) return null;

    const fvgAfter = fvgList.slice().reverse().find((f) => f.direction === dir && !f.mitigated && f.createdIndex >= recentSweep.candleIndex);
    const obAfter = obList.slice().reverse().find((o) => o.direction === dir && !o.mitigated && o.displacementIndex >= recentSweep.candleIndex);
    if (!fvgAfter && !obAfter) return null;

    const zoneMin = fvgAfter ? fvgAfter.bottom : obAfter.bottom;
    const zoneMax = fvgAfter ? fvgAfter.top : obAfter.top;
    const entry = fvgAfter ? fvgAfter.ce : obAfter.mid50;
    const sl = resolveSafeStopLoss(dir, entry, recentSweep.extremePrice, dir === "BUY" ? zoneMin : zoneMax, atrNow, spreadPrice, pair, timeframe);

    return finalizeSetupWithGates({
      preferredTargets: externalDolTargets(liquidityLevels, dir),
      features: { sweep: true, mss: mssAfter.kind === "MSS", bos: mssAfter.kind !== "MSS", freshZone: true, zoneAgeBars: candles.length - 1 - (fvgAfter ? fvgAfter.createdIndex : obAfter.displacementIndex) },
      ctx,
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
    if (!nyCtx.isJudasWindow) return null; // tidak bocor di luar jendela Judas
    if (!latestAsia || !(latestAsia.high > latestAsia.low)) return null;

    let judasSweep = null;
    for (let i = 0; i < candles.length; i += 1) {
      const p = getNyParts(candles[i].ts);
      const inJudas = (p.nyHour >= 2 && p.nyHour < 5) || (p.nyHour >= 7 && p.nyHour < 9);
      if (!inJudas) continue;
      if (i <= latestAsia.endIndex) continue; // sweep harus sesudah range Asia selesai
      if (candles[i].high > latestAsia.high && candles[i].close <= latestAsia.high) {
        judasSweep = { side: "HIGH", direction: "SELL", level: latestAsia.high, extreme: candles[i].high, index: i };
      } else if (candles[i].low < latestAsia.low && candles[i].close >= latestAsia.low) {
        judasSweep = { side: "LOW", direction: "BUY", level: latestAsia.low, extreme: candles[i].low, index: i };
      }
    }
    if (!judasSweep) return null;
    if (candles.length - 1 - judasSweep.index > 24) return null; // recency

    const dir = judasSweep.direction;
    const mssAfter = shifts.find((s) => s.direction === dir && s.index >= judasSweep.index && (s.kind === "MSS" || s.kind === "CHoCH"));
    if (!mssAfter) return null;

    const retestZone =
      fvgList.slice().reverse().find((f) => f.direction === dir && !f.mitigated && f.createdIndex >= judasSweep.index) ||
      obList.slice().reverse().find((o) => o.direction === dir && !o.mitigated && o.displacementIndex >= judasSweep.index);
    if (!retestZone) return null;

    const zoneMin = retestZone.bottom;
    const zoneMax = retestZone.top;
    const entry = retestZone.ce !== undefined ? retestZone.ce : retestZone.mid50;
    const sl = resolveSafeStopLoss(dir, entry, judasSweep.extreme, dir === "BUY" ? zoneMin : zoneMax, atrNow, spreadPrice, pair, timeframe);

    const judasHour = getNyParts(candles[judasSweep.index].ts).nyHour;
    return finalizeSetupWithGates({
      subType: judasHour >= 7 ? "NY_LIQUIDITY_SWEEP" : "JUDAS_CLASSIC",
      preferredTargets: [
        { price: dir === "BUY" ? latestAsia.high : latestAsia.low, label: `Judas ujung Asia seberang ${formatPrice(pair, dir === "BUY" ? latestAsia.high : latestAsia.low)}` }
      ].concat(externalDolTargets(liquidityLevels, dir)),
      features: { sweep: true, mss: mssAfter.kind === "MSS", bos: mssAfter.kind !== "MSS", freshZone: true, zoneAgeBars: candles.length - 1 - (retestZone.createdIndex ?? retestZone.displacementIndex) },
      ctx,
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
    const { candles, obList, shifts, sweeps, fvgList, liquidityLevels, spreadPrice, atrNow, pair, timeframe, htfBias, nyCtx } = ctx;
    // Arah: bias HTF; bila netral, arah break struktur segar terakhir.
    let dir = htfBias && htfBias.direction ? htfBias.direction : null;
    if (!dir) {
      const lastShift = shifts.slice().reverse().find((x) => candles.length - 1 - x.index <= 30);
      if (!lastShift) return null;
      dir = lastShift.direction;
    }
    // OB valid: displacement (sudah syarat detektor) + FVG overlap unmitigated
    // + BOS/MSS searah SESUDAH displacement (terkait, maks 12 bar)
    // + (sweep searah sebelum displacement maks 24 bar ATAU MSS terkait)
    // + segar (displacement maks 40 bar lalu).
    const candidates = obList.slice().reverse().filter(
      (o) => o.direction === dir && !o.mitigated && o.hasFvgOverlap && o.fvg && !o.fvg.mitigated &&
        candles.length - 1 - o.displacementIndex <= 40
    );
    let validOb = null;
    let relatedShift = null;
    let relatedSweep = null;
    for (const o of candidates) {
      const shift = shifts.find((x) => x.direction === dir && x.index >= o.displacementIndex && x.index <= o.displacementIndex + 12);
      if (!shift) continue;
      const sweep = sweeps.slice().reverse().find(
        (sw) => sw.direction === dir && sw.candleIndex <= o.displacementIndex && o.displacementIndex - sw.candleIndex <= 24
      );
      if (!sweep && shift.kind !== "MSS") continue;
      validOb = o; relatedShift = shift; relatedSweep = sweep || null;
      break;
    }
    if (!validOb) return null;

    const overlapTop = Math.min(validOb.top, validOb.fvg.top);
    const overlapBottom = Math.max(validOb.bottom, validOb.fvg.bottom);
    const zoneMin = overlapTop >= overlapBottom ? overlapBottom : validOb.bottom;
    const zoneMax = overlapTop >= overlapBottom ? overlapTop : validOb.top;
    // Entry di Mean Threshold OB (50% body) bila di dalam zona overlap.
    const entry = Math.min(zoneMax, Math.max(zoneMin, validOb.meanThreshold));
    const sl = resolveSafeStopLoss(dir, entry, dir === "BUY" ? validOb.bottom : validOb.top, dir === "BUY" ? zoneMin : zoneMax, atrNow, spreadPrice, pair, timeframe);

    return finalizeSetupWithGates({
      preferredTargets: externalDolTargets(liquidityLevels, dir),
      features: {
        sweep: Boolean(relatedSweep),
        mss: relatedShift.kind === "MSS",
        bos: relatedShift.kind !== "MSS",
        freshZone: true,
        zoneAgeBars: candles.length - 1 - validOb.displacementIndex
      },
      ctx,
      pair, timeframe, methodKey: "smc_ob", direction: dir, entry, sl,
      zoneMin, zoneMax,
      invalidation: `Close melewati wick OB ${formatPrice(pair, dir === "BUY" ? validOb.bottom : validOb.top)}`,
      trigger: `SMC_OB_FVG_OVERLAP @ ${formatPrice(pair, entry)}`,
      checklist: [
        `✔ OB displacement + ${relatedShift.kind} terkait di ${formatPrice(pair, relatedShift.level)}${relatedSweep ? ` + sweep ${relatedSweep.side} sebelumnya` : ""}`,
        `✔ OB ${formatPrice(pair, validOb.bottom)}–${formatPrice(pair, validOb.top)} overlap FVG unmitigated`
      ],
      liquidityLevels, fvgList, obList,
      swingHigh: htfBias.rangeHigh, swingLow: htfBias.rangeLow,
      atrNow, htfBias, nyCtx
    });
  }

  function detectSilverBulletSetup(ctx) {
    const { candles, nyCtx, sweeps, shifts, fvgList, obList, liquidityLevels, spreadPrice, atrNow, pair, timeframe, htfBias } = ctx;
    if (!nyCtx.isSilverBulletWindow) return null; // tidak bocor di luar jendela
    const recentSweep = sweeps.slice().reverse().find((sw) => candles.length - 1 - sw.candleIndex <= 22);
    if (!recentSweep) return null;

    const dir = recentSweep.direction;
    const mssAfter = shifts.find((s) => s.direction === dir && s.index >= recentSweep.candleIndex && (s.kind === "MSS" || s.kind === "CHoCH"));
    if (!mssAfter) return null;

    const windowFvg = fvgList.slice().reverse().find((f) => {
      if (f.direction !== dir || f.mitigated || f.createdIndex < mssAfter.index) return false;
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
      pair,
      timeframe
    );

    return finalizeSetupWithGates({
      preferredTargets: externalDolTargets(liquidityLevels, dir),
      features: { sweep: true, mss: mssAfter.kind === "MSS", bos: mssAfter.kind !== "MSS", freshZone: true, zoneAgeBars: candles.length - 1 - windowFvg.createdIndex },
      ctx,
      pair, timeframe, methodKey: "silver_bullet", direction: dir, entry: windowFvg.ce, sl,
      zoneMin: windowFvg.bottom, zoneMax: windowFvg.top,
      invalidation: `Tembus balik candle pertama FVG di ${formatPrice(pair, sl)}`,
      trigger: `SILVER_BULLET_${nyCtx.silverBulletWindow || "ACTIVE"}`,
      checklist: [
        `✔ Jendela Silver Bullet aktif (${nyCtx.silverBulletWindow})`,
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
    const sl = resolveSafeStopLoss(dir, entry0705, dir === "BUY" ? legLow : legHigh, dir === "BUY" ? zoneMin : zoneMax, atrNow, spreadPrice, pair, timeframe);

    const checklist = [
      `✔ Leg impuls ${dir} (${formatPrice(pair, legLow)}–${formatPrice(pair, legHigh)}) setelah MSS`,
      `✔ Zona Fib OTE 0.62–0.79 (${formatPrice(pair, zoneMin)}–${formatPrice(pair, zoneMax)}), entry 0.705 (${formatPrice(pair, entry0705)})`
    ];
    const otePdArray =
      fvgList.some((f) => f.direction === dir && !f.mitigated && f.top >= zoneMin && f.bottom <= zoneMax && candles.length - 1 - f.createdIndex <= 40) ||
      obList.some((o) => o.direction === dir && !o.mitigated && o.top >= zoneMin && o.bottom <= zoneMax && candles.length - 1 - o.displacementIndex <= 40);
    if (otePdArray) {
      checklist.push(`✔ PD array ${dir} (FVG/OB searah) di dalam zona OTE`);
    }

    const ext027 = dir === "BUY" ? legHigh + legRange * 0.27 : legLow - legRange * 0.27;
    const ext062 = dir === "BUY" ? legHigh + legRange * 0.62 : legLow - legRange * 0.62;
    return finalizeSetupWithGates({
      preferredTargets: [
        { price: dir === "BUY" ? legHigh : legLow, label: `OTE ekstrem leg ${formatPrice(pair, dir === "BUY" ? legHigh : legLow)}` },
        { price: ext027, label: `OTE ekstensi -0.27 ${formatPrice(pair, ext027)}`, noFrontRun: true },
        { price: ext062, label: `OTE ekstensi -0.62 (runner) ${formatPrice(pair, ext062)}`, noFrontRun: true }
      ],
      features: { bos: true, freshZone: otePdArray, zoneAgeBars: candles.length - 1 - Math.max(lastHigh.index, lastLow.index) },
      ctx,
      pair, timeframe, methodKey: "ote", direction: dir, entry: entry0705, sl,
      zoneMin, zoneMax,
      invalidation: `Tembus titik 0 leg impuls di ${formatPrice(pair, sl)}`,
      trigger: `FIB_OTE_0705 @ ${formatPrice(pair, entry0705)}`,
      checklist, liquidityLevels, fvgList, obList,
      swingHigh: legHigh, swingLow: legLow,
      atrNow, htfBias, nyCtx
    });
  }


  // XLIAMVR V6 — khusus XAUUSD M5. Sweep swing (len 5, lookback 80) pada
  // candle tertutup terakhir + skor konfluensi /9 (sweep 2; EMA20/50,
  // close vs EMA200, RSI14, Stochastic 14-3-3, MACD 12-26-9, Bollinger
  // 20-2, zona Fib range 50 bar masing-masing 1). Ambang skor >= 3.
  // Entry market di close candle sweep, SL ekstrem sweep +- 0,5 ATR14,
  // TP 1,5R — persis modul yang sama di cBot. Tanpa filter bias HTF dan
  // tanpa gerbang premium/discount/RR-net metode lain: mengubahnya
  // mengubah hasil backtest modul ini. Skor engine 0-10 dipetakan dari
  // skor mentah: 3 -> 5,0 (lolos ambang bawaan), +0,5 per poin, maks 8,0.
  // Butuh >= 211 candle tertutup (EMA200); pemanggil mengambil 260.
  function detectXliamvrV6Setup(ctx) {
    const { pair, timeframe, candles, atrNow, nyCtx } = ctx;
    if (pair !== "XAUUSD" || timeframe !== "M5") { gateHit(ctx, "V6_ONLY_XAUUSD_M5"); return null; }
    const i = candles.length - 1;
    if (i < 210) { gateHit(ctx, "V6_INSUFFICIENT_CANDLES"); return null; }
    if (!(atrNow > 0)) return null;
    const closes = candles.map((c) => c.close);
    const ema = (period) => {
      const k = 2 / (period + 1);
      let v = closes.slice(0, period).reduce((a, b) => a + b, 0) / period;
      for (let j = period; j <= i; j += 1) v = closes[j] * k + v * (1 - k);
      return v;
    };
    const emaSeries = (period) => {
      const k = 2 / (period + 1);
      const out = new Array(closes.length).fill(null);
      let v = closes.slice(0, period).reduce((a, b) => a + b, 0) / period;
      out[period - 1] = v;
      for (let j = period; j < closes.length; j += 1) { v = closes[j] * k + v * (1 - k); out[j] = v; }
      return out;
    };
    const ema20 = ema(20), ema50 = ema(50), ema200 = ema(200);
    // RSI14 Wilder.
    let gain = 0, loss = 0;
    for (let j = 1; j <= 14; j += 1) {
      const d = closes[j] - closes[j - 1];
      if (d > 0) gain += d; else loss -= d;
    }
    gain /= 14; loss /= 14;
    for (let j = 15; j <= i; j += 1) {
      const d = closes[j] - closes[j - 1];
      gain = (gain * 13 + Math.max(d, 0)) / 14;
      loss = (loss * 13 + Math.max(-d, 0)) / 14;
    }
    const rsi = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    // Stochastic 14-3-3: %K = SMA3 rawK, %D = SMA3 %K.
    const rawK = (j) => {
      let hi = -Infinity, lo = Infinity;
      for (let k = j - 13; k <= j; k += 1) { hi = Math.max(hi, candles[k].high); lo = Math.min(lo, candles[k].low); }
      return hi > lo ? ((closes[j] - lo) / (hi - lo)) * 100 : 50;
    };
    const smoothK = (j) => (rawK(j) + rawK(j - 1) + rawK(j - 2)) / 3;
    const stochK = smoothK(i);
    const stochD = (smoothK(i) + smoothK(i - 1) + smoothK(i - 2)) / 3;
    // MACD 12-26-9 histogram.
    const ema12s = emaSeries(12), ema26s = emaSeries(26);
    const macdLine = closes.map((_, j) => (ema12s[j] !== null && ema26s[j] !== null ? ema12s[j] - ema26s[j] : null));
    let macdSignal = null;
    const kSig = 2 / 10;
    for (let j = 25; j <= i; j += 1) {
      macdSignal = macdSignal === null ? macdLine[j] : macdLine[j] * kSig + macdSignal * (1 - kSig);
    }
    const macdHist = macdLine[i] - macdSignal;
    // Bollinger 20-2 (SMA +- 2 deviasi standar populasi).
    const bbWindow = closes.slice(i - 19, i + 1);
    const bbMid = bbWindow.reduce((a, b) => a + b, 0) / 20;
    const bbSd = Math.sqrt(bbWindow.reduce((a, b) => a + (b - bbMid) * (b - bbMid), 0) / 20);
    const bbTop = bbMid + 2 * bbSd, bbBottom = bbMid - 2 * bbSd;
    // Swing terakhir len 5 lookback 80, ketat seperti cBot.
    const swingPrice = (highSide) => {
      for (let j = i - 5; j > Math.max(5, i - 80); j -= 1) {
        const v = highSide ? candles[j].high : candles[j].low;
        let ok = true;
        for (let k = j - 5; k <= j + 5; k += 1) {
          if (k === j) continue;
          if (highSide ? candles[k].high >= v : candles[k].low <= v) { ok = false; break; }
        }
        if (ok) return v;
      }
      return null;
    };
    const swingHigh = swingPrice(true), swingLow = swingPrice(false);
    const c = candles[i];
    const sweepBuy = swingLow !== null && c.low < swingLow && c.close > swingLow;
    const sweepSell = swingHigh !== null && c.high > swingHigh && c.close < swingHigh;
    if (!sweepBuy && !sweepSell) { gateHit(ctx, "V6_NO_SWEEP"); return null; }
    let fibHi = -Infinity, fibLo = Infinity;
    for (let j = i - 49; j <= i; j += 1) { fibHi = Math.max(fibHi, candles[j].high); fibLo = Math.min(fibLo, candles[j].low); }
    const rng = fibHi - fibLo;
    const parts = {
      buy: [
        ["Sweep swing low, close kembali di atasnya", sweepBuy ? 2 : 0],
        ["EMA20 di atas EMA50", ema20 > ema50 ? 1 : 0],
        ["Close di atas EMA200", c.close > ema200 ? 1 : 0],
        ["RSI14 50-70", rsi > 50 && rsi < 70 ? 1 : 0],
        ["Stochastic %K < 20 dan naik melewati %D", stochK < 20 && stochK > stochD ? 1 : 0],
        ["MACD histogram positif", macdHist > 0 ? 1 : 0],
        ["Close di/di bawah Bollinger bawah", c.close <= bbBottom ? 1 : 0],
        ["Zona Fib 0,5-0,618 range 50 bar", rng > 0 && c.close >= fibHi - 0.618 * rng && c.close <= fibHi - 0.5 * rng ? 1 : 0]
      ],
      sell: [
        ["Sweep swing high, close kembali di bawahnya", sweepSell ? 2 : 0],
        ["EMA20 di bawah EMA50", ema20 < ema50 ? 1 : 0],
        ["Close di bawah EMA200", c.close < ema200 ? 1 : 0],
        ["RSI14 30-50", rsi < 50 && rsi > 30 ? 1 : 0],
        ["Stochastic %K > 80 dan turun melewati %D", stochK > 80 && stochK < stochD ? 1 : 0],
        ["MACD histogram negatif", macdHist < 0 ? 1 : 0],
        ["Close di/di atas Bollinger atas", c.close >= bbTop ? 1 : 0],
        ["Zona Fib 0,236-0,382 range 50 bar", rng > 0 && c.close <= fibHi - 0.382 * rng && c.close >= fibHi - 0.236 * rng ? 1 : 0]
      ]
    };
    const direction = sweepBuy ? "BUY" : "SELL";
    const scored = parts[direction === "BUY" ? "buy" : "sell"];
    const rawScore = scored.reduce((a, x) => a + x[1], 0);
    if (rawScore < 3) { gateHit(ctx, "V6_SCORE_LT3"); return null; }
    const entry = c.close;
    const sl = direction === "BUY" ? c.low - 0.5 * atrNow : c.high + 0.5 * atrNow;
    const dist = Math.abs(entry - sl);
    if (!(dist > 0)) return null;
    const tp = direction === "BUY" ? entry + 1.5 * dist : entry - 1.5 * dist;
    const spreadPrice = Number.isFinite(ctx.spreadPrice) ? ctx.spreadPrice : 0;
    const livePrice = Number.isFinite(ctx.livePrice) ? ctx.livePrice : null;
    let entryDistanceAtr = null;
    if (livePrice !== null && livePrice > 0) {
      const tol = Math.max(atrNow * 0.1, spreadPrice);
      if (direction === "BUY" && (livePrice <= sl + tol || livePrice >= tp - tol)) return null;
      if (direction === "SELL" && (livePrice >= sl - tol || livePrice <= tp + tol)) return null;
      entryDistanceAtr = Math.abs(livePrice - entry) / atrNow;
      if (entryDistanceAtr > 1.5) { gateHit(ctx, "ENTRY_DIST"); return null; }
    }
    const score = Number((5 + (rawScore - 3) * 0.5).toFixed(1));
    const rrNet = Number(((1.5 * dist - spreadPrice) / (dist + spreadPrice)).toFixed(2));
    const bePrice = direction === "BUY" ? entry + spreadPrice : entry - spreadPrice;
    const checklist = scored.filter((x) => x[1] > 0).map((x) => `✔ ${x[0]} (+${x[1]})`);
    checklist.push(`✔ Skor konfluensi XLIAMVR V6 ${rawScore}/9 (ambang >= 3)`);
    checklist.push(`◐ Entry market di close candle sweep; TP 1,5R, SL ekstrem sweep ${direction === "BUY" ? "-" : "+"} 0,5 ATR`);
    checklist.push(`◐ Parsial 50% di TP1, lalu SL ke break-even+biaya ${formatPrice(pair, bePrice)}; jangan BE sebelum +0.75R`);
    const sweptLevel = direction === "BUY" ? swingLow : swingHigh;
    return {
      valid: true,
      status: "VALID",
      pair,
      tf: timeframe,
      timeframe,
      methodKey: "xliamvr_v6",
      selectedMethodKey: "xliamvr_v6",
      methodLabel: METHOD_LABELS.xliamvr_v6,
      direction,
      orderType: direction === "BUY" ? "BUY MARKET" : "SELL MARKET",
      sessionName: nyCtx.sessionName,
      trigger: `Sweep ${direction === "BUY" ? "swing low" : "swing high"} ${formatPrice(pair, sweptLevel)} skor ${rawScore}/9`,
      invalidation: `Close M5 menembus SL ${formatPrice(pair, sl)}`,
      checklist,
      score,
      scoreParts: scored.filter((x) => x[1] > 0).map((x) => ({ label: x[0], points: x[1] })),
      rawScore,
      entry,
      entryFmt: formatPrice(pair, entry),
      zoneLow: Math.min(entry, sweptLevel),
      zoneHigh: Math.max(entry, sweptLevel),
      zoneRangeFmt: `${formatPrice(pair, Math.min(entry, sweptLevel))} – ${formatPrice(pair, Math.max(entry, sweptLevel))}`,
      sl,
      slFmt: formatPrice(pair, sl),
      slPips: toPips(pair, entry - sl),
      tp1: tp,
      tp1Fmt: formatPrice(pair, tp),
      tp1Pips: toPips(pair, tp - entry),
      tp1Label: "TP 1,5R XLIAMVR V6",
      tp2: tp,
      tp2Fmt: formatPrice(pair, tp),
      tp2Pips: toPips(pair, tp - entry),
      tp2Label: "TP 1,5R XLIAMVR V6",
      tp3: tp,
      tp3Fmt: formatPrice(pair, tp),
      tp3Pips: toPips(pair, tp - entry),
      tp3Label: "TP 1,5R XLIAMVR V6",
      rrTp1: rrNet,
      rrTp1Gross: 1.5,
      pdPct: null,
      entryDistanceAtr: entryDistanceAtr === null ? null : Number(entryDistanceAtr.toFixed(2)),
      subType: "xliamvr_v6",
      slDistAtr: Number((dist / atrNow).toFixed(2)),
      partialTarget: null,
      managementPlan: {
        partialPct: 50,
        partialAt: tp,
        breakEvenPrice: bePrice,
        breakEvenRule: "Setelah parsial/TP1 atau +1R; tidak sebelum +0.75R",
        trailingRule: "TP tunggal 1,5R; tanpa runner"
      },
      isSingleTp: true,
      singleTpReason: "XLIAMVR V6 TP tunggal 1,5R",
      dedupKey: `v6:${direction === "BUY" ? "B" : "S"}${sweptLevel.toFixed(2)}`
    };
  }

  function closedCandlesOnly(candles, candleMs, nowMs) {
    // Anti-repaint: hanya candle yang periodenya sudah selesai.
    return candles.filter((c) => c.ts > 0 && c.ts + candleMs <= nowMs);
  }

  function blockedResult(pair, timeframe, methodKey, status, reasonCode, reason) {
    return {
      valid: false,
      status,
      reasonCode,
      reason,
      reasonText: reason,
      pair,
      tf: timeframe,
      timeframe,
      methodKey,
      methodLabel: METHOD_LABELS[methodKey] || methodKey,
      score: 0
    };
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

    // GERBANG DATA: feed, weekend, news lock, umur update.
    if (opts.feedVerifiedLive === false) {
      return blockedResult(pair, timeframe, requestedMethod, "NO_TRADE", "UNVERIFIED_PRICE_FEED",
        "Feed harga live belum terverifikasi — sinyal dikunci NO_TRADE.");
    }
    if (nyCtx.isWeekend && pair !== "BTCUSDT") {
      return blockedResult(pair, timeframe, requestedMethod, "NO_TRADE", "WEEKEND_CLOSED",
        `Market ${pair} tutup akhir pekan — tidak ada sinyal.`);
    }
    const maxDataAgeMs = Number.isFinite(Number(opts.maxDataAgeMs)) ? Number(opts.maxDataAgeMs) : 120000;
    if (Number.isFinite(Number(opts.lastUpdateTs)) && Number(opts.lastUpdateTs) > 0 &&
        nowMs - Number(opts.lastUpdateTs) > maxDataAgeMs) {
      return blockedResult(pair, timeframe, requestedMethod, "NO_TRADE", "STALE_FEED",
        `Update harga terakhir ${Math.round((nowMs - Number(opts.lastUpdateTs)) / 1000)} dtk lalu (batas ${Math.round(maxDataAgeMs / 1000)} dtk) — data basi.`);
    }
    const newsWindowMs = (Number.isFinite(Number(opts.newsLockWindowMin)) ? Number(opts.newsLockWindowMin) : 30) * 60000;
    const events = Array.isArray(opts.highImpactEvents) ? opts.highImpactEvents : [];
    for (const evt of events) {
      const ts = Number(evt && (evt.timestampMs || evt.ts));
      if (!Number.isFinite(ts) || ts <= 0) continue;
      const affected = Array.isArray(evt.affectedPairs) ? evt.affectedPairs.map((x) => String(x).toUpperCase()) : [];
      if (affected.length && !affected.includes(pair)) continue;
      if (Math.abs(nowMs - ts) <= newsWindowMs) {
        return blockedResult(pair, timeframe, requestedMethod, "NO_TRADE", "NEWS_LOCK",
          `News lock: ${evt.title || "event high-impact"} dalam ±${Math.round(newsWindowMs / 60000)} menit — sinyal diblokir.`);
      }
    }

    const rawCandles = normalizeCandleArray(opts.candles || []);
    const candles = closedCandlesOnly(rawCandles, tfInfo.candleMs, nowMs);
    const h1Candles = closedCandlesOnly(normalizeCandleArray(opts.h1Candles || []), TF_SPECS.H1.candleMs, nowMs);
    const h4Candles = closedCandlesOnly(normalizeCandleArray(opts.h4Candles || []), TF_SPECS.H4.candleMs, nowMs);

    if (candles.length < 30) {
      return blockedResult(pair, timeframe, requestedMethod, "NO_SETUP", "INSUFFICIENT_CANDLES",
        `Data candle tertutup ${pair} ${timeframe} belum mencukupi (${candles.length}/30 candle).`);
    }
    // Umur candle tertutup terakhir: tidak boleh lebih tua dari 2x TF (+15 mnt toleransi fetch).
    const lastClosed = candles[candles.length - 1];
    const candleAgeMs = nowMs - (lastClosed.ts + tfInfo.candleMs);
    if (candleAgeMs > tfInfo.candleMs * 2 + 15 * 60000) {
      return blockedResult(pair, timeframe, requestedMethod, "NO_TRADE", "STALE_CANDLES",
        `Candle tertutup terakhir ${pair} ${timeframe} berumur ${Math.round(candleAgeMs / 60000)} menit — data basi, sinyal diblokir.`);
    }

    const livePrice = Number.isFinite(Number(opts.livePrice)) && Number(opts.livePrice) > 0
      ? Number(opts.livePrice)
      : lastClosed.close;

    const atrSeries = calculateAtrSeries(candles, 14);
    const rawAtr = atrSeries[atrSeries.length - 1] || spec.baseAtrM15 * tfInfo.atrMult;
    const atrNow = Math.max(spec.pipSize * 2, rawAtr);
    // Spread bisa diatur pengguna (broker masing-masing); bawaan estimasi lama.
    const spreadPipsUsed = Number.isFinite(Number(opts.spreadPips)) && Number(opts.spreadPips) >= 0
      ? Math.min(spec.maxSpreadPips || 500, Number(opts.spreadPips)) : spec.defaultSpreadPips;
    const spreadPrice = spreadPipsUsed * spec.pipSize;

    const swings = detectFractalSwings(candles, 3, 3);
    const shifts = detectStructureShifts(candles, swings, atrSeries);
    const fvgList = detectFVGs(candles, atrSeries, 0.25);
    const obList = detectOrderBlocks(candles, atrSeries, fvgList);
    const liqInfo = extractLiquidityLevels(candles, swings, pair);
    const sweeps = detectSweeps(candles, liqInfo.levels);
    const htfBias = computeHtfBias(h1Candles, candles, h4Candles);

    const ctx = {
      pair, timeframe, candles, atrNow, spreadPrice, livePrice, nowMs,
      swings, shifts, fvgList, obList,
      liquidityLevels: liqInfo.levels, latestAsia: liqInfo.latestAsia,
      sweeps, htfBias, nyCtx,
      gateStats: {},
      range60: dealingRange(candles, { M5: 60, M15: 32, H1: 24, H4: 16 }[timeframe] || 32)
    };

    const detectors = {
      n_pattern: function () { return detectNPatternSetup(ctx); },
      sweep: function () { return detectLiquiditySweepSetup(ctx); },
      judas: function () { return detectJudasSwingSetup(ctx); },
      smc_ob: function () { return detectSmcObSetup(ctx); },
      silver_bullet: function () { return detectSilverBulletSetup(ctx); },
      ote: function () { return detectFibOteSetup(ctx); },
      xliamvr_v6: function () { return detectXliamvrV6Setup(ctx); }
    };

    const keysToRun = requestedMethod === "auto"
      ? Object.keys(detectors).filter((k) => k !== "xliamvr_v6")
      : [requestedMethod];
    const validSetups = [];
    for (const k of keysToRun) {
      if (!detectors[k]) continue;
      const setup = detectors[k]();
      if (setup && setup.valid) validSetups.push(setup);
    }

    if (!validSetups.length) {
      const res = blockedResult(pair, timeframe, requestedMethod, "NO_SETUP", "NO_SETUP",
        `Belum ada setup ${METHOD_LABELS[requestedMethod]} yang memenuhi gerbang struktur, premium/discount, entry live & RR net >= 1:${MIN_RR_TP1} pada ${pair} ${timeframe}.`);
      res.gateStats = ctx.gateStats;
      res.spreadPipsUsed = spreadPipsUsed;
      res.htfBias = htfBias;
      res.swingHigh = swings.swingHighs.length ? swings.swingHighs[swings.swingHighs.length - 1].price : null;
      res.swingLow = swings.swingLows.length ? swings.swingLows[swings.swingLows.length - 1].price : null;
      return res;
    }

    const dirs = new Set(validSetups.map((x) => x.direction));
    if (dirs.size > 1) {
      return blockedResult(pair, timeframe, requestedMethod, "NO_SETUP", "CONFLICTING_DIRECTIONS",
        `Konfluensi bentrok (BUY vs SELL terdeteksi bersamaan pada ${pair} ${timeframe}) — dikunci NO_SETUP demi aturan 1 arah.`);
    }

    validSetups.sort((a, b) => b.score - a.score);
    const chosen = Object.assign({}, validSetups[0]);
    chosen.status = "VALID";
    chosen.expiresAt = nowMs + tfInfo.expiryMin * 60 * 1000;
    chosen.engineVersion = VERSION;
    chosen.minValidScore = MIN_VALID_SCORE;

    if (requestedMethod === "auto" && validSetups.length >= 2) {
      // Konfluensi metode lain searah (termasuk Pola N): +0.4/metode, maks +0.8.
      const bonus = Math.min(0.8, 0.4 * (validSetups.length - 1));
      chosen.score = Number(Math.min(10, chosen.score + bonus).toFixed(1));
      chosen.scoreParts = (chosen.scoreParts || []).concat([
        { label: `Konfluensi ${validSetups.length} metode searah`, points: bonus }
      ]);
      chosen.checklist = chosen.checklist.concat([
        `✔ Konfluensi ${validSetups.length} metode searah (${validSetups.map((x) => x.selectedMethodKey.toUpperCase()).join(" + ")})`
      ]);
    }
    if (requestedMethod === "auto") {
      chosen.methodKey = "auto";
      chosen.methodLabel = `AUTO → ${chosen.selectedMethodKey.toUpperCase()}`;
    }
    chosen.spreadPipsUsed = spreadPipsUsed;
    chosen.meetsMinScore = chosen.score >= MIN_VALID_SCORE;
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
    dealingRange,
    MIN_VALID_SCORE,
    buildSignalSetup
  };

  global.LiamMethods = LiamMethods;
  if (typeof global.buildSignalSetup !== "function") {
    global.buildSignalSetup = buildSignalSetup;
  }
})(typeof window !== "undefined" ? window : globalThis);
// ENGINE-CORE-END
// ============================================================================

function evaluateConfiguredMethods(pair, timeframe, candles, h1Candles, cfg, nowMs, highImpactEvents) {
  const core = globalThis.LiamMethods;
  const last = candles[candles.length - 1];
  const baseInput = {
    pair,
    timeframe,
    candles,
    h1Candles,
    h4Candles: aggregateCandles(h1Candles || [], 4),
    livePrice: last ? last.close : null,
    feedVerifiedLive: true,
    lastUpdateTs: nowMs,
    maxDataAgeMs: 120000,
    highImpactEvents: highImpactEvents || [],
    spreadPips: cfg.spreadPips ? cfg.spreadPips[pair] : undefined,
    nowMs
  };
  if (cfg.methods.includes("auto")) {
    const res = core.buildSignalSetup({ ...baseInput, method: "auto" });
    if (res && res.valid) return [res];
    const empty = [];
    empty.diag = res ? { reasonCode: res.reasonCode, gateStats: res.gateStats || {},
      spreadPipsUsed: res.spreadPipsUsed } : null;
    return empty;
  }
  const setups = [];
  for (const m of cfg.methods) {
    const res = core.buildSignalSetup({ ...baseInput, method: m });
    if (res && res.valid) setups.push(res);
  }
  const dirs = new Set(setups.map((x) => x.direction));
  if (dirs.size > 1) return [];
  return setups;
}

function tgEsc(v) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function tgRow(label, value, note) {
  return `${label.padEnd(6)}${String(value).padEnd(12)}${note || ""}`.trimEnd();
}
function buildTelegramSignalText(s, lot) {
  const methodTitle = s.selectedMethodKey === "xliamvr_v6"
    ? "XLIAMVR V6"
    : s.methodKey === "auto"
    ? `AUTO \u2192 ${String(s.selectedMethodKey).toUpperCase()}`
    : String(s.selectedMethodKey).toUpperCase();
  const table = [
    tgRow("Entry", s.entryFmt),
    tgRow("SL", s.slFmt, `-${s.slPips} pip`),
    tgRow("TP1", s.tp1Fmt, `+${s.tp1Pips} pip`),
    tgRow("TP2", s.tp2Fmt, `+${s.tp2Pips} pip`),
    tgRow("TP3", s.tp3Fmt, `+${s.tp3Pips} pip`),
    tgRow("RR", `1:${s.rrTp1}`, `Skor ${s.score} (${scoreGroupLabel(s.score)})`),
    tgRow("Lot", lot)
  ].join("\n");
  const confirm = (s.checklist || [])
    .map((c) => `\u2022 ${tgEsc(String(c).replace(/^[\u2714\u25d0]\s*/, ""))}`)
    .join("\n");
  return [
    `<b>${tgEsc(s.pair)} ${tgEsc(s.tf)} \u2014 ${tgEsc(s.orderType)}</b>`,
    `${tgEsc(methodTitle)} \u00b7 ${tgEsc(s.sessionName)}`,
    `<pre>${tgEsc(table)}</pre>`,
    s.tp1Label ? `TP1: ${tgEsc(s.tp1Label)}` : "",
    confirm ? `<b>Konfirmasi</b>\n${confirm}` : "",
    `<i>Kalibrasi skor masih diuji dari jurnal.</i>`
  ].filter(Boolean).join("\n");
}

async function sendTelegramStage(env, sig, stage, stageLabel) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  const table = [
    tgRow("Entry", sig.entryFmt),
    tgRow("SL", sig.slFmt),
    tgRow("TP1", sig.tp1Fmt),
    tgRow("TP2", sig.tp2Fmt),
    tgRow("TP3", sig.tp3Fmt)
  ].join("\n");
  const text = [
    `<b>${tgEsc(stageLabel)} \u2014 ${tgEsc(sig.pair)} ${tgEsc(sig.timeframe)}</b>`,
    tgEsc(sig.orderType || sig.direction || ""),
    `<pre>${tgEsc(table)}</pre>`
  ].filter(Boolean).join("\n");
  await fetchWithTimeout(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: "HTML" })
  });
}

async function sendTelegram(env, s, lot) {
  const text = buildTelegramSignalText(s, lot);
  await fetchWithTimeout(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: env.TELEGRAM_CHAT_ID,
      text,
      parse_mode: "HTML"
    })
  });
}


// ===== Web Push (RFC 8291 + VAPID RFC 8292) =====
function b64urlToBytes(str) {
  const pad = "=".repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
function bytesToB64url(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8);
  return new Uint8Array(bits);
}
async function vapidJwt(env, audience) {
  const header = bytesToB64url(new TextEncoder().encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = bytesToB64url(new TextEncoder().encode(JSON.stringify({
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: "mailto:liamvtrade@olympusforge.local"
  })));
  const signingInput = `${header}.${payload}`;
  const privBytes = b64urlToBytes(env.VAPID_PRIVATE_KEY);
  const pubBytes = b64urlToBytes(env.VAPID_PUBLIC_KEY);
  const jwk = {
    kty: "EC", crv: "P-256",
    x: bytesToB64url(pubBytes.slice(1, 33)),
    y: bytesToB64url(pubBytes.slice(33, 65)),
    d: bytesToB64url(privBytes)
  };
  const key = await crypto.subtle.importKey("jwk", jwk,
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(signingInput));
  return `${signingInput}.${bytesToB64url(new Uint8Array(sig))}`;
}
async function sendWebPush(env, subscription, payloadObj) {
  const endpoint = subscription.endpoint;
  const audience = new URL(endpoint).origin;
  const uaPublic = b64urlToBytes(subscription.keys.p256dh);
  const authSecret = b64urlToBytes(subscription.keys.auth);
  const serverKeys = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const serverPublicRaw = new Uint8Array(
    await crypto.subtle.exportKey("raw", serverKeys.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic,
    { name: "ECDH", namedCurve: "P-256" }, false, []);
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "ECDH", public: uaKey }, serverKeys.privateKey, 256));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyInfo = new Uint8Array([
    ...new TextEncoder().encode("WebPush: info\0"), ...uaPublic, ...serverPublicRaw]);
  const ikm = await hkdf(authSecret, sharedSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm,
    new TextEncoder().encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm,
    new TextEncoder().encode("Content-Encoding: nonce\0"), 12);
  const plaintext = new Uint8Array([
    ...new TextEncoder().encode(JSON.stringify(payloadObj)), 2]);
  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce }, aesKey, plaintext));
  const header = new Uint8Array(16 + 4 + 1 + serverPublicRaw.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = serverPublicRaw.length;
  header.set(serverPublicRaw, 21);
  const body = new Uint8Array([...header, ...ciphertext]);
  const jwt = await vapidJwt(env, audience);
  const res = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      "TTL": "3600",
      "Urgency": "high",
      "Authorization": `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`
    },
    body
  });
  return res.status;
}
async function sendPushToAll(env, payloadObj) {
  if (!env.VAPID_PRIVATE_KEY || !env.VAPID_PUBLIC_KEY) return 0;
  const list = await env.LIAM_KV.list({ prefix: "push_sub:" });
  let sent = 0;
  for (const entry of list.keys) {
    try {
      const sub = await env.LIAM_KV.get(entry.name, "json");
      if (!sub) continue;
      const status = await sendWebPush(env, sub, payloadObj);
      if (status === 404 || status === 410) {
        await env.LIAM_KV.delete(entry.name);
      } else if (status >= 200 && status < 300) {
        sent += 1;
      }
    } catch (_) {}
  }
  return sent;
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS }
  });
}
