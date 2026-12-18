/**
 * Liamvtrade Quant Terminal v3.0 — news.js (FULL INSTITUTIONAL + LIVE CALENDAR SYNC + ENGINE BRIDGE)
 * Kalender Ekonomi Live (ff_calendar_thisweek.json) + Fallback Agenda Lengkap
 * + Live Macro Wire + Scan Peluang News Terbaik + Analisa Sementara & Fundamental
 * + Dual Zona POI (Entry/SL/TP) + News Lock Warning Detector + Engine Event Bridge
 */

(function (global) {
  'use strict';

  const CALENDAR_CACHE_KEY = 'liamvtrade_live_ff_calendar_v1';
  // Refresh adaptif hemat data: rapat hanya di sekitar rilis High impact
  // (30 mnt sebelum s.d. 30 mnt sesudah; diperpanjang sampai actual terisi
  // atau 60 mnt setelah rilis), di luar itu santai.
  const CALENDAR_TTL_RELAXED_MS = 60 * 60 * 1000;
  const CALENDAR_TTL_TIGHT_MS = 1 * 60 * 1000;
  const WIRE_TTL_RELAXED_MS = 15 * 60 * 1000;
  const WIRE_TTL_TIGHT_MS = 5 * 60 * 1000;
  // Penjaga berita mendadak: wire tetap dicek 15 mnt di luar jendela;
  // headline breaking/geopolitik berdampak tinggi memicu wire rapat
  // 2 menit selama 30 menit berikutnya.
  const WIRE_TTL_BREAKING_MS = 2 * 60 * 1000;
  const BREAKING_TIGHT_DURATION_MS = 30 * 60 * 1000;
  const BREAKING_STATE_KEY = 'liamvtrade_breaking_wire_v1';
  const BREAKING_KEYWORDS = [
    'breaking', 'war', 'perang', 'attack', 'serangan', 'missile', 'rudal',
    'invasion', 'invasi', 'sanctions', 'sanksi', 'emergency', 'darurat',
    'airstrike', 'strike on', 'explosion', 'ledakan', 'troops', 'nuclear',
    'nuklir', 'ceasefire collapse', 'martial law'
  ];
  const NEWS_WINDOW_BEFORE_MS = 30 * 60 * 1000;
  const NEWS_WINDOW_AFTER_MS = 30 * 60 * 1000;
  const NEWS_WAIT_ACTUAL_MAX_MS = 60 * 60 * 1000;
  const WIRE_CACHE_KEY = 'liamvtrade_live_wire_v1';
  const NEWS_RELEVANT_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY'];
  const FF_THIS_WEEK_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
  const FF_NEXT_WEEK_URL = 'https://nfs.faireconomy.media/ff_calendar_nextweek.json';
  // Satu sumber kebenaran URL worker untuk aplikasi (push di app.js memakai
  // LiamNews.workerBaseUrl). Worker mengambil kalender/wire server-side
  // karena fetch langsung dari browser HP sering gagal (CORS/ISP/blokir).
  const WORKER_BASE_URL = String(global.LIAM_WORKER_URL ||
    'https://liamvtrade-scanner.ilhammaulananuralrasyid.workers.dev').replace(/\/$/, '');
  const DEFAULT_LOCK_WINDOW_MINUTES = 30;
  let lastCalendarSync = { source: 'none', ok: false, stale: false, atMs: null };

  const FALLBACK_DEFAULT_PRICES = Object.freeze({
    XAUUSD: 3555.00,
    US100: 21500.00,
    BTCUSDT: 95000.00,
    EURUSD: 1.08500
  });


  // Penentu interval refresh adaptif dari daftar event mentah kalender.
  // Murni (items + nowMs) agar bisa diuji stub. Hanya event High impact
  // mata uang yang ditampilkan aplikasi (USD/EUR/GBP/JPY).
  function getAdaptiveNewsRefresh(items, nowMs = Date.now()) {
    const list = Array.isArray(items) ? items : [];
    let tight = null;
    let nextHigh = null;
    for (const e of list) {
      if (!e || String(e.impact || '').toLowerCase() !== 'high') continue;
      if (!NEWS_RELEVANT_CURRENCIES.includes(String(e.country || '').toUpperCase())) continue;
      const ts = Date.parse(e.date);
      if (!Number.isFinite(ts)) continue;
      const actualEmpty = e.actual === null || e.actual === undefined ||
        String(e.actual).trim() === '';
      let phase = null;
      if (nowMs >= ts - NEWS_WINDOW_BEFORE_MS && nowMs <= ts + NEWS_WINDOW_AFTER_MS) {
        phase = ts > nowMs ? 'before' : 'after';
      } else if (nowMs > ts + NEWS_WINDOW_AFTER_MS &&
                 nowMs <= ts + NEWS_WAIT_ACTUAL_MAX_MS && actualEmpty) {
        phase = 'waiting-actual';
      }
      if (phase) {
        const cand = { title: String(e.title || 'Event High'), currency: String(e.country || ''), ts, phase, actualEmpty };
        if (!tight || Math.abs(ts - nowMs) < Math.abs(tight.ts - nowMs)) tight = cand;
      } else if (ts > nowMs && (!nextHigh || ts < nextHigh.ts)) {
        nextHigh = { title: String(e.title || 'Event High'), currency: String(e.country || ''), ts };
      }
    }
    if (tight) {
      const diffMin = Math.round((tight.ts - nowMs) / 60000);
      let label;
      if (tight.phase === 'before') {
        label = `Refresh rapat 1 mnt: event High dalam ${Math.max(0, diffMin)} mnt (${tight.currency} ${tight.title})`;
      } else if (tight.phase === 'waiting-actual') {
        label = `Refresh rapat 1 mnt: menunggu actual ${tight.currency} ${tight.title} (${Math.abs(diffMin)} mnt setelah rilis)`;
      } else {
        label = `Refresh rapat 1 mnt: event High ${Math.abs(diffMin)} mnt lalu (${tight.currency} ${tight.title})`;
      }
      return {
        mode: 'tight', phase: tight.phase, label,
        calendarTtlMs: CALENDAR_TTL_TIGHT_MS, wireTtlMs: WIRE_TTL_TIGHT_MS,
        eventTitle: tight.title, eventCurrency: tight.currency,
        eventTs: tight.ts, minutesAway: diffMin
      };
    }
    let label = 'Refresh santai 60 mnt';
    if (nextHigh) {
      const mins = Math.round((nextHigh.ts - nowMs) / 60000);
      if (mins <= 6 * 60) label += ` · event High berikutnya dalam ${mins} mnt (${nextHigh.currency} ${nextHigh.title})`;
    }
    return {
      mode: 'relaxed', phase: 'outside', label,
      calendarTtlMs: CALENDAR_TTL_RELAXED_MS, wireTtlMs: WIRE_TTL_RELAXED_MS,
      eventTitle: nextHigh ? nextHigh.title : null,
      eventCurrency: nextHigh ? nextHigh.currency : null,
      eventTs: nextHigh ? nextHigh.ts : null,
      minutesAway: nextHigh ? Math.round((nextHigh.ts - nowMs) / 60000) : null
    };
  }

  function currentAdaptiveRefresh(nowMs = Date.now()) {
    const cached = loadLiveCalendarCache();
    return withBreakingWireMode(
      getAdaptiveNewsRefresh(cached ? cached.items : [], nowMs), nowMs);
  }

  function detectBreakingWire(items) {
    const list = Array.isArray(items) ? items : [];
    for (const item of list.slice(0, 8)) {
      const title = String((item && item.title) || '');
      const desc = String((item && item.description) || '');
      const hay = `${title} ${desc}`.toLowerCase();
      const hit = BREAKING_KEYWORDS.find((kw) => hay.includes(kw));
      if (hit) {
        return {
          title, keyword: hit,
          pubDate: item && item.pubDate ? String(item.pubDate) : '',
          key: `${title}|${item && item.pubDate ? item.pubDate : ''}`
        };
      }
    }
    return null;
  }

  function loadBreakingState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(BREAKING_STATE_KEY) || 'null');
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_) { return null; }
  }

  // Catat pemicu breaking baru; headline yang sama tidak memperpanjang
  // mode rapat berulang-ulang. Mengembalikan state aktif atau null.
  function noteBreakingWire(items, nowMs = Date.now()) {
    const found = detectBreakingWire(items);
    const prev = loadBreakingState();
    if (found && (!prev || prev.key !== found.key)) {
      const state = {
        key: found.key, title: found.title, keyword: found.keyword,
        detectedAtMs: nowMs, untilMs: nowMs + BREAKING_TIGHT_DURATION_MS
      };
      try { localStorage.setItem(BREAKING_STATE_KEY, JSON.stringify(state)); } catch (_) {}
      return state;
    }
    if (prev && Number(prev.untilMs) > nowMs) return prev;
    return null;
  }

  function activeBreakingState(nowMs = Date.now()) {
    const state = loadBreakingState();
    return state && Number(state.untilMs) > nowMs ? state : null;
  }

  // Gabungkan mode kalender terjadwal + penjaga breaking untuk wire/status.
  function withBreakingWireMode(refresh, nowMs = Date.now()) {
    const breaking = activeBreakingState(nowMs);
    if (!breaking) return { ...refresh, wireMode: refresh.mode, breaking: null };
    const untilWib = new Date(Number(breaking.untilMs) + 7 * 3600000);
    const hh = String(untilWib.getUTCHours()).padStart(2, '0');
    const mm = String(untilWib.getUTCMinutes()).padStart(2, '0');
    return {
      ...refresh,
      wireTtlMs: WIRE_TTL_BREAKING_MS,
      wireMode: 'breaking',
      breaking,
      label: `${refresh.label} · Wire rapat 2 mnt: berita mendadak (${breaking.title}) sampai ${hh}:${mm} WIB`
    };
  }

  function sanitizeActualForecast(val, placeholderFallback) {
    if (val === undefined || val === null) return placeholderFallback || null;
    if (typeof val === 'string' && val.trim() === '') return placeholderFallback || null;
    return String(val).trim();
  }

  function extractNumericActualForecast(val) {
    if (val === undefined || val === null) return null;
    if (typeof val === 'number') return Number.isFinite(val) ? val : null;
    const text = String(val).trim();
    if (!text) return null;
    // Satuan kalender: 256K, 1.25M, $1.2B, 3T; koma ribuan dan persen
    // dibaca apa adanya. Kurung akuntansi = negatif.
    const m = /([+-]?\d[\d,]*(?:\.\d+)?)\s*([KMBT])?/i.exec(text.replace(/,/g, ''));
    if (!m) return null;
    let num = Number(m[1]);
    if (!Number.isFinite(num)) return null;
    const mult = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[
      String(m[2] || '').toUpperCase()] || 1;
    num *= mult;
    if (/^\(.*\)$/.test(text)) num = -Math.abs(num);
    return num;
  }

  // Skala kejutan khas per indikator (satuan sesudah parse K/M/B):
  // z = (actual-forecast)/skala. Patokan desain transparan, bukan
  // simpangan baku statistik dari riwayat panjang.
  const NEWS_SURPRISE_SCALE = {
    core_cpi: 0.1, cpi: 0.1, core_pce: 0.1, pce: 0.1, ppi: 0.2,
    fomc_rate: 0.25, nfp: 50000, unemployment_rate: 0.1,
    jobless_claims: 10000, adp: 50000, jolts: 500000,
    avg_earnings: 0.1, employment_change: 20000, gdp: 0.5,
    retail_sales: 0.3, ism_manufacturing: 1, ism_services: 1, pmi: 1,
    consumer_confidence: 3, michigan: 2, building_permits: 50000,
    housing_starts: 50000, home_sales: 200000, durable_goods: 1,
    industrial_production: 0.3, trade_balance: 2e9,
    personal_spending: 0.2, factory_orders: 1, eci: 0.2,
    import_prices: 0.3, inflation_expectations: 0.2,
    current_account: 5e9, crude_inventories: 2e6
  };
  function standardizedSurprise(guide, actual, forecast, previous) {
    if (actual === null || forecast === null) return null;
    const surprise = actual - forecast;
    const scale = NEWS_SURPRISE_SCALE[guide && guide.key] ||
      Math.max(Math.abs(forecast), Math.abs(previous || 0), 0.0001) * 0.02;
    const z = surprise / scale;
    const az = Math.abs(z);
    const weight = az >= 2 ? 2 : az >= 1 ? 1.2 : az >= 0.5 ? 0.6 : 0.3;
    const stronger = guide && guide.inverse ? surprise < 0 : surprise > 0;
    return { surprise, scale, z, weight, stronger,
      label: az >= 2 ? 'besar' : az >= 1 ? 'sedang' : az >= 0.5 ? 'kecil-sedang' : 'kecil' };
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

  function saveLiveCalendarCache(items, source, fetchedAtMs) {
    try {
      localStorage.setItem(
        CALENDAR_CACHE_KEY,
        JSON.stringify({
          savedAtMs: Number(fetchedAtMs) > 0 ? Number(fetchedAtMs) : Date.now(),
          source: source || 'direct',
          items
        })
      );
    } catch (_) {}
  }

  async function fetchJsonWithTimeout(url, timeoutMs = 7000) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(tid);
    }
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

  // ===== Kamus indikator + analisa skenario news =====
  // Deskripsi Bahasa Indonesia: indikator ini mengukur apa dan lewat jalur
  // apa ia memengaruhi mata uang. Urutan penting (Core CPI sebelum CPI, dst).
  const INDICATOR_GUIDE = [
    { key: 'core_cpi', re: /core cpi/, label: 'Core CPI (Inflasi Inti)', category: 'inflasi',
      desc: 'Mengukur perubahan harga barang/jasa konsumen di luar makanan dan energi yang harganya bergejolak. Ini ukuran inflasi inti yang paling diawasi bank sentral.',
      channel: 'Inflasi inti lebih panas dari prakiraan membuat bank sentral cenderung hawkish (suku bunga tinggi lebih lama), sehingga mata uangnya menguat dan emas tertekan.' },
    { key: 'cpi', re: /\bcpi\b|consumer price/, label: 'CPI (Inflasi Konsumen)', category: 'inflasi',
      desc: 'Mengukur perubahan harga keranjang barang/jasa yang dibeli rumah tangga (makanan, energi, sewa, transportasi, dll). CPI naik berarti biaya hidup naik alias inflasi.',
      channel: 'CPI di atas prakiraan berarti inflasi lebih panas, pasar menaikkan ekspektasi suku bunga, mata uang menguat, emas dan aset tanpa imbal hasil cenderung tertekan.' },
    { key: 'core_pce', re: /core pce/, label: 'Core PCE (Inflasi Inti Fed)', category: 'inflasi',
      desc: 'Indeks harga pengeluaran konsumsi pribadi di luar makanan/energi. Ini ukuran inflasi favorit Federal Reserve untuk target 2%.',
      channel: 'Core PCE panas membuat Fed sulit memangkas suku bunga, USD menguat, emas tertekan; PCE dingin membuka ruang pemangkasan, USD melemah, emas terbantu.' },
    { key: 'pce', re: /\bpce\b|personal consumption expenditure/, label: 'PCE Price Index', category: 'inflasi',
      desc: 'Mengukur perubahan harga barang/jasa yang dikonsumsi rumah tangga AS; versi total dari inflasi versi Fed.',
      channel: 'PCE di atas prakiraan = tekanan inflasi lebih tinggi = ekspektasi suku bunga naik = USD kuat, emas tertekan.' },
    { key: 'ppi', re: /\bppi\b|producer price/, label: 'PPI (Inflasi Produsen)', category: 'inflasi',
      desc: 'Mengukur perubahan harga di tingkat produsen/grosir sebelum sampai ke konsumen; sering jadi petunjuk awal arah CPI berikutnya.',
      channel: 'PPI panas memberi sinyal inflasi konsumen bisa ikut naik, mendukung mata uang lewat ekspektasi suku bunga dan menekan emas.' },
    { key: 'fomc_rate', re: /federal funds rate|fomc statement|interest rate decision|rate decision|main refinancing rate|official bank rate|cash rate/, label: 'Keputusan Suku Bunga Bank Sentral', category: 'kebijakan',
      desc: 'Keputusan bank sentral menaikkan, menahan, atau memangkas suku bunga acuan. Suku bunga adalah harga uang dan penentu utama arah mata uang.',
      channel: 'Suku bunga/arah kebijakan lebih hawkish dari prakiraan membuat mata uang menguat dan emas tertekan; lebih dovish sebaliknya. Nada pernyataan (statement) sama pentingnya dengan angkanya.' },
    { key: 'fomc_minutes', re: /fomc minutes|fomc meeting minutes|monetary policy meeting minutes/, label: 'Notulen Rapat Bank Sentral (Minutes)', category: 'kebijakan',
      desc: 'Catatan diskusi rapat bank sentral: seberapa khawatir mereka soal inflasi vs pertumbuhan, dan seberapa kompak arah suku bunga ke depan.',
      channel: 'Nada notulen hawkish menguatkan mata uang dan menekan emas; nada dovish melemahkan mata uang dan membantu emas. Tidak ada angka aktual, yang dibaca adalah nada bahasanya.' },
    { key: 'speech', re: /speaks|speech|testifies|press conference|powell|lagarde|bailey|ueda/, label: 'Pidato Pejabat Bank Sentral', category: 'kebijakan',
      desc: 'Pernyataan publik pejabat bank sentral soal inflasi, pertumbuhan, dan arah suku bunga. Pasar membaca kata-kata kunci hawkish/dovish.',
      channel: 'Komentar hawkish (inflasi masih tinggi, suku bunga perlu tetap tinggi) menguatkan mata uang dan menekan emas; komentar dovish sebaliknya.' },
    { key: 'nfp', re: /non-farm|nonfarm|\bnfp\b|payroll/, label: 'NFP (Non-Farm Payrolls)', category: 'tenaga-kerja',
      desc: 'Jumlah lapangan kerja baru di AS di luar sektor pertanian dalam sebulan. Data tenaga kerja terpenting dan paling menggerakkan pasar.',
      channel: 'NFP jauh di atas prakiraan = ekonomi/tenaga kerja kuat, Fed bisa menahan suku bunga tinggi, USD menguat, emas tertekan. NFP lemah membuka peluang pemangkasan bunga, USD melemah, emas naik. Waspada revisi bulan sebelumnya.' },
    { key: 'unemployment_rate', re: /unemployment rate/, label: 'Tingkat Pengangguran', category: 'tenaga-kerja', inverse: true,
      desc: 'Persentase angkatan kerja yang tidak bekerja tapi sedang mencari kerja. Naik berarti pasar tenaga kerja melemah.',
      channel: 'Pengangguran naik di atas prakiraan melemahkan mata uang (peluang pemangkasan bunga naik) dan membantu emas; turun berarti tenaga kerja ketat dan mata uang menguat.' },
    { key: 'jobless_claims', re: /jobless claims|unemployment claims|continuing claims|initial claims/, label: 'Klaim Pengangguran (Jobless Claims)', category: 'tenaga-kerja', inverse: true,
      desc: 'Jumlah orang yang baru mengajukan tunjangan pengangguran dalam seminggu. Indikator mingguan tercepat untuk melihat PHK.',
      channel: 'Klaim naik di atas prakiraan = PHK meningkat = mata uang melemah, emas terbantu. Klaim turun = tenaga kerja masih kuat, mata uang menguat.' },
    { key: 'adp', re: /\badp\b/, label: 'ADP Employment Change', category: 'tenaga-kerja',
      desc: 'Estimasi perubahan lapangan kerja swasta AS dari perusahaan penggajian ADP; sering dipakai sebagai pemanasan sebelum NFP.',
      channel: 'ADP kuat mendukung USD dan menekan emas, tapi bobotnya lebih kecil dari NFP resmi.' },
    { key: 'jolts', re: /jolts|job openings/, label: 'JOLTS (Lowongan Kerja)', category: 'tenaga-kerja',
      desc: 'Jumlah lowongan kerja yang belum terisi. Lowongan banyak berarti perusahaan berebut pekerja dan upah bisa terdorong naik.',
      channel: 'Lowongan di atas prakiraan = tenaga kerja ketat = mata uang menguat, emas tertekan.' },
    { key: 'avg_earnings', re: /average hourly earnings|average earnings|wage/, label: 'Pertumbuhan Upah', category: 'inflasi',
      desc: 'Perubahan rata-rata upah per jam pekerja. Upah naik cepat bisa mendorong inflasi jasa tetap tinggi.',
      channel: 'Upah di atas prakiraan bersifat inflasioner: mata uang menguat lewat ekspektasi suku bunga, emas tertekan.' },
    { key: 'employment_change', re: /employment change|employment level/, label: 'Perubahan Lapangan Kerja', category: 'tenaga-kerja',
      desc: 'Perubahan jumlah orang yang bekerja dalam periode tersebut; ukuran kesehatan pasar tenaga kerja.',
      channel: 'Lapangan kerja bertambah lebih banyak dari prakiraan menguatkan mata uang dan menekan emas.' },
    { key: 'gdp', re: /\bgdp\b|gross domestic/, label: 'GDP (Pertumbuhan Ekonomi)', category: 'pertumbuhan',
      desc: 'Nilai total barang/jasa yang diproduksi ekonomi dalam satu kuartal. GDP naik berarti ekonomi tumbuh; dua kuartal negatif berturut-turut lazim disebut resesi teknikal.',
      channel: 'GDP di atas prakiraan = ekonomi lebih kuat dari dugaan, mata uang menguat dan saham terbantu, emas cenderung tertekan kecuali data ini memicu kekhawatiran inflasi.' },
    { key: 'retail_sales', re: /retail sales/, label: 'Retail Sales (Penjualan Ritel)', category: 'konsumsi',
      desc: 'Mengukur belanja konsumen di toko ritel. Konsumsi rumah tangga adalah mesin terbesar ekonomi AS (sekitar dua pertiga GDP).',
      channel: 'Penjualan ritel di atas prakiraan = konsumen masih kuat belanja, mata uang menguat, emas tertekan; di bawah prakiraan sebaliknya.' },
    { key: 'ism_manufacturing', re: /ism manufacturing|manufacturing pmi/, label: 'ISM/PMI Manufaktur', category: 'manufaktur',
      desc: 'Survei manajer pembelian pabrik: pesanan, produksi, tenaga kerja. Angka di atas 50 berarti ekspansi, di bawah 50 kontraksi.',
      channel: 'PMI di atas prakiraan dan di atas 50 menandakan pabrik berekspansi: mata uang dan saham terbantu, emas cenderung tertekan. Perhatikan sub-indeks harga untuk sinyal inflasi.' },
    { key: 'ism_services', re: /ism services|ism non-manufacturing|services pmi|non-manufacturing pmi/, label: 'ISM/PMI Jasa', category: 'manufaktur',
      desc: 'Survei aktivitas sektor jasa (bagian terbesar ekonomi). Di atas 50 ekspansi, di bawah 50 kontraksi.',
      channel: 'PMI jasa kuat mendukung mata uang dan saham; lemah melemahkan mata uang dan membantu emas sebagai aset aman.' },
    { key: 'pmi', re: /\bpmi\b|purchasing managers/, label: 'PMI (Purchasing Managers Index)', category: 'manufaktur',
      desc: 'Survei manajer pembelian soal aktivitas bisnis. Di atas 50 ekspansi, di bawah 50 kontraksi.',
      channel: 'PMI di atas prakiraan mendukung mata uang; di bawah prakiraan melemahkannya dan membantu emas.' },
    { key: 'consumer_confidence', re: /consumer confidence|cb consumer/, label: 'Consumer Confidence', category: 'sentimen',
      desc: 'Survei keyakinan konsumen soal kondisi ekonomi dan rencana belanja. Konsumen percaya diri cenderung lebih banyak belanja.',
      channel: 'Keyakinan di atas prakiraan mendukung mata uang dan saham; jauh di bawah prakiraan menandakan konsumen menahan belanja, mata uang melemah, emas terbantu.' },
    { key: 'michigan', re: /michigan|consumer sentiment/, label: 'Sentimen Konsumen Michigan', category: 'sentimen',
      desc: 'Survei Universitas Michigan soal sentimen dan ekspektasi inflasi konsumen AS.',
      channel: 'Sentimen kuat mendukung USD; ekspektasi inflasi yang naik di dalamnya bisa bersifat hawkish dan menekan emas.' },
    { key: 'building_permits', re: /building permits/, label: 'Building Permits (Izin Bangunan)', category: 'perumahan',
      desc: 'Jumlah izin pembangunan rumah baru yang diterbitkan pemerintah daerah. Ini petunjuk awal aktivitas konstruksi beberapa bulan ke depan.',
      channel: 'Izin di atas prakiraan = sektor perumahan/konstruksi lebih hidup, mendukung mata uang; jauh di bawah prakiraan melemahkan mata uang dan membantu emas.' },
    { key: 'housing_starts', re: /housing starts/, label: 'Housing Starts (Rumah Mulai Dibangun)', category: 'perumahan',
      desc: 'Jumlah rumah baru yang mulai dibangun. Perumahan sensitif terhadap suku bunga KPR, jadi data ini membaca dampak kebijakan bunga ke ekonomi riil.',
      channel: 'Starts di atas prakiraan mendukung mata uang; anjlok menandakan suku bunga tinggi mulai menggigit, mata uang melemah, emas terbantu.' },
    { key: 'home_sales', re: /existing home sales|new home sales|pending home sales/, label: 'Penjualan Rumah', category: 'perumahan',
      desc: 'Jumlah rumah yang terjual dalam sebulan; membaca permintaan perumahan dan kesehatan konsumen.',
      channel: 'Penjualan di atas prakiraan mendukung mata uang; lemah melemahkannya.' },
    { key: 'durable_goods', re: /durable goods/, label: 'Durable Goods Orders', category: 'manufaktur',
      desc: 'Pesanan barang tahan lama (mesin, kendaraan, elektronik) yang umurnya di atas 3 tahun; membaca investasi bisnis dan manufaktur.',
      channel: 'Pesanan di atas prakiraan mendukung mata uang dan saham industri; lemah sebaliknya. Angka ini bergejolak karena pesanan pesawat.' },
    { key: 'industrial_production', re: /industrial production|manufacturing production/, label: 'Produksi Industri', category: 'manufaktur',
      desc: 'Output pabrik, tambang, dan utilitas. Membaca kekuatan sektor produksi secara langsung.',
      channel: 'Produksi di atas prakiraan mendukung mata uang; turun melemahkannya dan membantu emas.' },
    { key: 'trade_balance', re: /trade balance/, label: 'Neraca Perdagangan', category: 'perdagangan',
      desc: 'Selisih nilai ekspor dan impor. Surplus berarti ekspor lebih besar; defisit berarti impor lebih besar.',
      channel: 'Neraca lebih baik dari prakiraan (surplus membesar/defisit mengecil) cenderung mendukung mata uang; lebih buruk melemahkannya.' },
    { key: 'personal_spending', re: /personal spending|personal income/, label: 'Belanja & Pendapatan Pribadi', category: 'konsumsi',
      desc: 'Perubahan belanja dan pendapatan rumah tangga AS; pasangan data PCE dalam rilis yang sama.',
      channel: 'Belanja kuat mendukung USD dan saham; belanja lemah melemahkan USD dan membantu emas.' },
    { key: 'factory_orders', re: /factory orders/, label: 'Factory Orders (Pesanan Pabrik)', category: 'manufaktur',
      desc: 'Total pesanan baru ke pabrik, termasuk barang tahan lama dan tidak tahan lama.',
      channel: 'Pesanan di atas prakiraan mendukung mata uang; lemah sebaliknya.' },
    { key: 'eci', re: /employment cost index|\beci\b/, label: 'Employment Cost Index', category: 'inflasi',
      desc: 'Perubahan biaya tenaga kerja (upah + tunjangan) bagi perusahaan; diawasi Fed sebagai tekanan inflasi dari sisi upah.',
      channel: 'ECI panas bersifat hawkish: mata uang menguat, emas tertekan.' },
    { key: 'import_prices', re: /import prices|export prices/, label: 'Harga Impor/Ekspor', category: 'inflasi',
      desc: 'Perubahan harga barang yang diimpor/diekspor; harga impor naik bisa menular ke inflasi konsumen.',
      channel: 'Harga impor di atas prakiraan menambah tekanan inflasi dan mendukung mata uang, menekan emas.' },
    { key: 'inflation_expectations', re: /inflation expectations|inflation rate/, label: 'Inflasi / Ekspektasi Inflasi', category: 'inflasi',
      desc: 'Laju inflasi tahunan atau ekspektasi inflasi menurut survei/pasar. Ekspektasi yang lepas kendali membuat bank sentral bertindak lebih keras.',
      channel: 'Inflasi/ekspektasi di atas prakiraan bersifat hawkish: mata uang menguat, emas tertekan.' },
    { key: 'current_account', re: /current account/, label: 'Neraca Transaksi Berjalan', category: 'perdagangan',
      desc: 'Arus uang negara dengan luar negeri dari perdagangan, jasa, dan pendapatan investasi.',
      channel: 'Surplus lebih besar dari prakiraan mendukung mata uang; defisit membesar melemahkannya.' },
    { key: 'crude_inventories', re: /crude oil inventories|oil inventories/, label: 'Stok Minyak Mentah', category: 'komoditas', inverse: true,
      desc: 'Perubahan stok minyak mentah AS. Stok turun lebih dari prakiraan biasanya mengangkat harga minyak.',
      channel: 'Stok turun tajam mengangkat minyak dan ekspektasi inflasi energi, bisa menekan emas lewat USD/yield; stok naik menekan minyak.' }
  ];

  function getIndicatorGuide(title) {
    const t = String(title || '').toLowerCase();
    for (const g of INDICATOR_GUIDE) {
      if (g.re.test(t)) {
        return { key: g.key, label: g.label, category: g.category, inverse: Boolean(g.inverse),
          known: true, description: g.desc, channel: g.channel };
      }
    }
    return { key: 'lainnya', label: String(title || 'Indikator Ekonomi'), category: 'lainnya',
      inverse: false, known: false,
      description: 'Indikator ekonomi terjadwal dari kalender ForexFactory. Deskripsi khusus indikator ini belum ada di kamus LiamvTrade, jadi arah pasarnya tidak ditebak dari judul.',
      channel: 'Tanpa memahami isi indikatornya, jangan menebak arah: tunggu reaksi harga dan konfirmasi struktur candle.' };
  }

  // Kecenderungan pair bila mata uang event menguat/melemah. Ini kecenderungan
  // ekonomi umum, bukan kepastian: reaksi nyata tergantung seberapa besar
  // kejutan vs yang sudah dihargai pasar (pricing-in) dan positioning.
  function pairTendencies(ccy, currencyStronger, category) {
    const t = (dir, note) => ({ dir, note });
    const riskCat = ['pertumbuhan', 'tenaga-kerja', 'konsumsi', 'manufaktur', 'perumahan', 'sentimen'].includes(category);
    const rateCat = ['inflasi', 'kebijakan'].includes(category);
    if (ccy === 'USD') {
      if (currencyStronger) {
        return {
          XAUUSD: t('turun', 'USD kuat + yield naik menekan emas'),
          EURUSD: t('turun', 'USD menguat melawan EUR'),
          US100: rateCat ? t('turun', 'suku bunga tinggi lebih lama menekan valuasi saham')
            : riskCat ? t('naik', 'ekonomi kuat = sentimen risk-on, waspadai yield')
            : t('netral', 'dua gaya berlawanan: ekonomi vs suku bunga'),
          BTCUSDT: rateCat ? t('turun', 'likuiditas ketat menekan aset risiko')
            : riskCat ? t('naik', 'sentimen risk-on membantu kripto')
            : t('turun', 'USD kuat cenderung menekan BTC')
        };
      }
      return {
        XAUUSD: t('naik', 'USD lemah + peluang bunga turun mengangkat emas'),
        EURUSD: t('naik', 'USD melemah melawan EUR'),
        US100: rateCat ? t('naik', 'inflasi dingin = ruang pemangkasan bunga')
          : riskCat ? t('turun', 'ekonomi lemah = kekhawatiran laba/resesi')
          : t('netral', 'dua gaya berlawanan: bunga vs pertumbuhan'),
        BTCUSDT: rateCat ? t('naik', 'likuiditas lebih longgar membantu kripto')
          : riskCat ? t('turun', 'risk-off menekan aset risiko')
          : t('naik', 'USD lemah cenderung membantu BTC')
      };
    }
    if (ccy === 'EUR') {
      return currencyStronger
        ? { XAUUSD: t('naik', 'EUR kuat biasanya berarti USD relatif lemah'),
            EURUSD: t('naik', 'EUR menguat melawan USD'),
            US100: t('netral', 'dampak tidak langsung lewat USD'),
            BTCUSDT: t('netral', 'dampak tidak langsung lewat USD') }
        : { XAUUSD: t('turun', 'EUR lemah biasanya berarti USD relatif kuat'),
            EURUSD: t('turun', 'EUR melemah melawan USD'),
            US100: t('netral', 'dampak tidak langsung lewat USD'),
            BTCUSDT: t('netral', 'dampak tidak langsung lewat USD') };
    }
    if (ccy === 'JPY') {
      // JPY menguat sering berarti risk-off (carry trade ditutup).
      return currencyStronger
        ? { XAUUSD: t('naik', 'JPY kuat = risk-off, emas dicari sebagai aset aman'),
            EURUSD: t('netral', 'dampak tidak langsung'),
            US100: t('turun', 'risk-off menekan saham'),
            BTCUSDT: t('turun', 'risk-off menekan aset risiko') }
        : { XAUUSD: t('turun', 'JPY lemah = risk-on, emas kurang dicari'),
            EURUSD: t('netral', 'dampak tidak langsung'),
            US100: t('naik', 'risk-on membantu saham'),
            BTCUSDT: t('naik', 'risk-on membantu kripto') };
    }
    return {
      XAUUSD: t('netral', `dampak ${ccy} ke emas tidak langsung`),
      EURUSD: t('netral', `dampak ${ccy} ke EURUSD tidak langsung`),
      US100: t('netral', 'dampak tidak langsung'),
      BTCUSDT: t('netral', 'dampak tidak langsung')
    };
  }

  function scenarioFor(ccy, guide, aboveForecast) {
    const currencyStronger = guide.inverse ? !aboveForecast : aboveForecast;
    const arahData = aboveForecast ? 'di atas prakiraan' : 'di bawah prakiraan';
    const arahCcy = currencyStronger ? 'menguat' : 'melemah';
    return {
      case: aboveForecast ? 'above' : 'below',
      title: `Jika aktual ${arahData}`,
      currencyEffect: `${ccy} cenderung ${arahCcy}`,
      reason: guide.known
        ? guide.channel
        : 'Arah ekonominya tidak cukup jelas untuk ditebak dari judul indikator ini.',
      pairs: guide.known ? pairTendencies(ccy, currencyStronger, guide.category) : null
    };
  }

  // Analisa lengkap satu event: pra-rilis (skenario + bias sementara) atau
  // pasca-rilis (kejutan + arah menurut aturan + kesesuaian skenario).
  function analyzeNewsEvent(evt) {
    if (!evt) return null;
    const guide = getIndicatorGuide(evt.title);
    const ccy = String(evt.currency || 'USD').toUpperCase();
    const actualNum = evt.actualNum != null ? evt.actualNum : extractNumericActualForecast(evt.actual);
    const forecastNum = evt.forecastNum != null ? evt.forecastNum : extractNumericActualForecast(evt.forecast);
    const previousNum = evt.previousNum != null ? evt.previousNum : extractNumericActualForecast(evt.previous);
    const released = actualNum !== null;
    const disclaimer = 'Prediksi sementara berbasis aturan ekonomi umum, bukan kepastian dan bukan sinyal entry. Reaksi nyata tergantung besar kejutan vs yang sudah dihargai pasar.';

    const out = {
      guide, currency: ccy, released, disclaimer,
      description: guide.description,
      source: 'ForexFactory (kalender ekonomi) — angka aktual/prakiraan/sebelumnya dari feed kalender yang sama',
      scenarios: [scenarioFor(ccy, guide, true), scenarioFor(ccy, guide, false)],
      preBias: null, post: null
    };

    if (!released) {
      // Bias sementara LEMAH dari tren previous -> forecast: hanya menunjukkan
      // arah yang sedang diharapkan pasar, bukan kejutan.
      if (guide.known && forecastNum !== null && previousNum !== null && forecastNum !== previousNum) {
        const naik = forecastNum > previousNum;
        const currencyStronger = guide.inverse ? !naik : naik;
        out.preBias = {
          label: 'Bias sementara (lemah)',
          text: `Prakiraan (${evt.forecast}) ${naik ? 'lebih tinggi' : 'lebih rendah'} dari sebelumnya (${evt.previous}). Bila hasil sesuai prakiraan, ${ccy} cenderung ${currencyStronger ? 'menguat' : 'melemah'} dibanding periode lalu — tetapi pasar biasanya sudah menghargai prakiraan ini, jadi penggerak harga saat rilis adalah selisih aktual vs prakiraan, bukan vs sebelumnya.`,
          pairs: pairTendencies(ccy, currencyStronger, guide.category)
        };
      } else {
        out.preBias = {
          label: 'Bias sementara (lemah)',
          text: guide.known
            ? 'Prakiraan sama dengan sebelumnya atau tidak tersedia, jadi tidak ada bias arah sementara. Penggerak harga saat rilis adalah selisih aktual vs prakiraan.'
            : 'Indikator ini belum ada di kamus, jadi tidak ada bias arah yang ditebak. Tunggu rilis dan reaksi harga.',
          pairs: null
        };
      }
      return out;
    }

    // Pasca-rilis
    if (forecastNum !== null && guide.known) {
      const surprise = actualNum - forecastNum;
      const above = surprise > 0;
      const currencyStronger = guide.inverse ? !above : above;
      const relPct = forecastNum !== 0 ? Math.abs(surprise / forecastNum) * 100 : null;
      out.post = {
        surpriseText: surprise === 0
          ? `Aktual (${evt.actual}) persis sesuai prakiraan (${evt.forecast}) — tidak ada kejutan, arah biasanya ditentukan faktor lain.`
          : `Aktual (${evt.actual}) ${above ? 'di atas' : 'di bawah'} prakiraan (${evt.forecast}) sebesar ${Math.abs(surprise).toLocaleString('id-ID', { maximumFractionDigits: 3 })}${relPct !== null && relPct < 1000 ? ` (sekitar ${relPct.toFixed(1).replace('.', ',')}% dari prakiraan)` : ''}, sebelumnya ${evt.previous}. Ini skenario "${above ? 'di atas' : 'di bawah'} prakiraan" yang terjadi.`,
        currencyEffect: surprise === 0 ? `${ccy} netral dari data ini` : `${ccy} cenderung ${currencyStronger ? 'menguat' : 'melemah'} menurut aturan`,
        reason: guide.channel,
        pairs: surprise === 0 ? null : pairTendencies(ccy, currencyStronger, guide.category),
        note: 'Harga bisa bergerak berlawanan sesaat karena positioning dan pricing-in; konfirmasi tetap dari struktur candle, bukan dari angka ini saja.'
      };
    } else {
      out.post = {
        surpriseText: `Aktual sudah rilis (${evt.actual}), prakiraan ${evt.forecast}, sebelumnya ${evt.previous}.`,
        currencyEffect: guide.known ? 'Prakiraan numerik tidak tersedia untuk menghitung kejutan' : 'Arah ekonominya tidak cukup jelas untuk ditebak',
        reason: guide.channel,
        pairs: null,
        note: 'Tunggu reaksi harga dan konfirmasi struktur candle.'
      };
    }
    return out;
  }

  // ===== Analisa konteks multi-faktor berbasis data sebelumnya =====
  // Hanya memakai data asli kalender (previous/forecast/actual event yang
  // sudah rilis). Skor faktor transparan: tiap indikator terkait yang sudah
  // rilis dinilai dari tanda kejutan aktual-prakiraan (dibalik untuk
  // indikator inverse), bobot 0,5/1/1,5 menurut besar kejutan relatif.
  // Positif = condong mata uang menguat / hawkish, negatif = melemah/dovish.
  const CONTEXT_FAMILIES = {
    inflasi: { label: 'Inflasi', hot: 'panas', cold: 'dingin',
      keys: ['core_cpi', 'cpi', 'core_pce', 'pce', 'ppi', 'avg_earnings', 'eci', 'import_prices', 'inflation_expectations'] },
    'tenaga-kerja': { label: 'Tenaga kerja', hot: 'ketat/kuat', cold: 'longgar/lemah',
      keys: ['nfp', 'unemployment_rate', 'jobless_claims', 'adp', 'jolts', 'employment_change'] },
    pertumbuhan: { label: 'Pertumbuhan & aktivitas', hot: 'kuat', cold: 'lemah',
      keys: ['gdp', 'retail_sales', 'ism_manufacturing', 'ism_services', 'pmi', 'consumer_confidence',
        'michigan', 'building_permits', 'housing_starts', 'home_sales', 'durable_goods',
        'industrial_production', 'personal_spending', 'factory_orders'] },
    kebijakan: { label: 'Kebijakan bank sentral', hot: 'hawkish', cold: 'dovish',
      keys: ['fomc_rate', 'fomc_minutes', 'speech'] }
  };
  // Keluarga yang relevan dibaca sebelum tiap kategori event.
  const CONTEXT_RELATED = {
    inflasi: ['inflasi', 'tenaga-kerja', 'kebijakan'],
    'tenaga-kerja': ['tenaga-kerja', 'inflasi', 'kebijakan'],
    kebijakan: ['inflasi', 'tenaga-kerja', 'pertumbuhan', 'kebijakan'],
    pertumbuhan: ['pertumbuhan', 'tenaga-kerja', 'inflasi'],
    konsumsi: ['pertumbuhan', 'tenaga-kerja', 'inflasi'],
    manufaktur: ['pertumbuhan', 'inflasi'],
    perumahan: ['pertumbuhan', 'kebijakan'],
    sentimen: ['pertumbuhan', 'inflasi'],
    perdagangan: ['pertumbuhan'],
    komoditas: ['inflasi'],
    lainnya: ['inflasi', 'tenaga-kerja', 'pertumbuhan']
  };

  function eventTsMs(e) {
    if (!e) return null;
    if (Number.isFinite(e.timestampMs)) return e.timestampMs;
    return parseWibDateTimeMs(e.dateStr, e.timeWib);
  }
  function evtNums(e) {
    const raw = (v, cached) => {
      const parsed = extractNumericActualForecast(v);
      return parsed !== null ? parsed : (cached != null ? cached : null);
    };
    return {
      actual: raw(e.actual, e.actualNum),
      forecast: raw(e.forecast, e.forecastNum),
      previous: raw(e.previous, e.previousNum)
    };
  }
  function familyOfKey(key) {
    for (const [fam, def] of Object.entries(CONTEXT_FAMILIES)) {
      if (def.keys.includes(key)) return fam;
    }
    return null;
  }

  // Skor satu faktor: null bila belum rilis / angka tidak lengkap / sesuai
  // prakiraan persis (tidak ada kejutan = tidak memberi arah).
  function factorScore(e) {
    const guide = getIndicatorGuide(e.title);
    const { actual, forecast, previous } = evtNums(e);
    if (!guide.known || actual === null || forecast === null || actual === forecast) return null;
    const std = standardizedSurprise(guide, actual, forecast, previous);
    const weight = std.weight >= 2 ? 1.5 : std.weight >= 1.2 ? 1 : 0.5;
    return { guide, actual, forecast, previous, surprise: std.surprise,
      rel: Math.abs(std.z), z: std.z, stronger: std.stronger,
      score: (std.stronger ? 1 : -1) * weight };
  }

  function analyzeNewsContext(evt, allEvents) {
    if (!evt) return null;
    const guide = getIndicatorGuide(evt.title);
    const ccy = String(evt.currency || 'USD').toUpperCase();
    const events = Array.isArray(allEvents) ? allEvents : buildDynamicEconomicEvents();
    const evtTs = eventTsMs(evt);
    const nums = evtNums(evt);
    const disclaimer = 'Analisa konteks berbasis data sebelumnya dari kalender ForexFactory — bukan kepastian dan bukan sinyal entry. Faktor yang datanya tidak ada dinyatakan tidak tersedia, tidak dikarang.';

    // 1) Tren data sebelumnya + riwayat indikator yang sama di data 2 minggu.
    let trendText;
    if (nums.forecast !== null && nums.previous !== null && nums.forecast !== nums.previous) {
      const naik = nums.forecast > nums.previous;
      const stronger = guide.inverse ? !naik : naik;
      trendText = `Prakiraan (${evt.forecast}) ${naik ? 'lebih tinggi' : 'lebih rendah'} dari sebelumnya (${evt.previous}): pasar mengharapkan data ${guide.inverse ? (naik ? 'melemah' : 'menguat') : (naik ? 'menguat' : 'melemah')} dibanding periode lalu, yang bila terwujud cenderung ${stronger ? 'menguatkan' : 'melemahkan'} ${ccy}. Ekspektasi ini biasanya sudah dihargai pasar; penggerak saat rilis adalah selisih aktual vs prakiraan.`;
    } else if (nums.forecast !== null && nums.previous !== null) {
      trendText = `Prakiraan (${evt.forecast}) sama dengan sebelumnya (${evt.previous}): pasar mengharapkan data stabil. Penggerak saat rilis adalah selisih aktual vs prakiraan.`;
    } else {
      trendText = 'Prakiraan/sebelumnya tidak lengkap di kalender, jadi tren ekspektasi tidak bisa dibaca. Tidak ditebak.';
    }
    const history = events
      .filter((e) => e !== evt && e.id !== evt.id
        && String(e.currency || '').toUpperCase() === ccy
        && getIndicatorGuide(e.title).key === guide.key && guide.key !== 'lainnya')
      .sort((a, b) => (eventTsMs(a) || 0) - (eventTsMs(b) || 0))
      .map((e) => ({ dateStr: e.dateStr, timeWib: e.timeWib, actual: e.actual,
        forecast: e.forecast, previous: e.previous, released: evtNums(e).actual !== null }));

    // 2) Faktor terkait yang sudah rilis sebelum event ini (maks 14 hari).
    const relatedFams = CONTEXT_RELATED[guide.category] || CONTEXT_RELATED.lainnya;
    const windowStart = evtTs ? evtTs - 14 * 24 * 3600 * 1000 : null;
    const factors = [];
    const familyScores = {};
    for (const fam of relatedFams) familyScores[fam] = { score: 0, count: 0, items: [] };
    for (const e of events) {
      if (e === evt || e.id === evt.id) continue;
      if (String(e.currency || '').toUpperCase() !== ccy) continue;
      const eGuide = getIndicatorGuide(e.title);
      if (eGuide.key === guide.key) continue; // indikator sama = riwayat, bukan faktor
      const fam = familyOfKey(eGuide.key);
      if (!fam || !relatedFams.includes(fam)) continue;
      const ts = eventTsMs(e);
      if (evtTs && ts && (ts >= evtTs || (windowStart && ts < windowStart))) continue;
      const fs = factorScore(e);
      if (!fs) continue;
      const def = CONTEXT_FAMILIES[fam];
      const item = {
        title: e.title, label: fs.guide.label, family: fam, familyLabel: def.label,
        dateStr: e.dateStr, timeWib: e.timeWib,
        actual: e.actual, forecast: e.forecast, previous: e.previous,
        score: fs.score, stronger: fs.stronger,
        reading: fs.stronger ? def.hot : def.cold,
        reason: `${fs.guide.label} aktual ${e.actual} vs prakiraan ${e.forecast} (${fs.surprise > 0 ? 'di atas' : 'di bawah'} prakiraan${fs.guide.inverse ? ', indikator terbalik' : ''}) → ${def.label.toLowerCase()} terbaca ${fs.stronger ? def.hot : def.cold}, condong ${fs.stronger ? 'menguatkan' : 'melemahkan'} ${ccy}. Skor faktor ${fs.score > 0 ? '+' : ''}${String(fs.score).replace('.', ',')}.`
      };
      factors.push(item);
      familyScores[fam].score += fs.score;
      familyScores[fam].count += 1;
      familyScores[fam].items.push(item);
    }
    factors.sort((a, b) => Math.abs(b.score) - Math.abs(a.score));
    const families = relatedFams.map((fam) => {
      const def = CONTEXT_FAMILIES[fam];
      const fs = familyScores[fam];
      return { family: fam, label: def.label, count: fs.count, score: fs.score,
        reading: fs.count === 0 ? 'tidak tersedia'
          : fs.score > 0.25 ? def.hot : fs.score < -0.25 ? def.cold : 'campuran/netral' };
    });

    // 3) Konteks suku bunga dari keputusan terakhir & berikutnya di kalender.
    const rateEvents = events
      .filter((e) => String(e.currency || '').toUpperCase() === ccy
        && getIndicatorGuide(e.title).key === 'fomc_rate')
      .sort((a, b) => (eventTsMs(a) || 0) - (eventTsMs(b) || 0));
    const lastRate = [...rateEvents].reverse().find((e) => evtNums(e).actual !== null
      && (!evtTs || !eventTsMs(e) || eventTsMs(e) <= evtTs));
    const nextRate = rateEvents.find((e) => evtNums(e).actual === null
      && (!evtTs || !eventTsMs(e) || eventTsMs(e) >= evtTs));
    const inflScore = familyScores.inflasi ? familyScores.inflasi.score : 0;
    const laborScore = familyScores['tenaga-kerja'] ? familyScores['tenaga-kerja'].score : 0;
    const pathScore = inflScore + laborScore;
    const ratePath = (familyScores.inflasi?.count || 0) + (familyScores['tenaga-kerja']?.count || 0) === 0
      ? 'Jalur suku bunga tidak bisa disimpulkan: belum ada data inflasi/tenaga kerja terkait yang rilis di kalender ini.'
      : pathScore > 0.5
        ? `Inferensi jalur bunga: data inflasi/tenaga kerja terakhir condong panas/ketat, jadi bank sentral ${ccy} cenderung menahan suku bunga tinggi lebih lama (peluang naik/tetap lebih besar dari turun) — mendukung ${ccy}, menekan emas.`
        : pathScore < -0.5
          ? `Inferensi jalur bunga: data inflasi/tenaga kerja terakhir condong dingin/longgar, jadi peluang pemangkasan suku bunga ${ccy} membesar — melemahkan ${ccy}, membantu emas.`
          : 'Inferensi jalur bunga: data inflasi/tenaga kerja terakhir campuran, jalur suku bunga belum condong jelas ke satu arah.';
    const rateContext = {
      available: Boolean(lastRate || nextRate),
      lastText: lastRate
        ? `Keputusan suku bunga terakhir di kalender: aktual ${lastRate.actual} (prakiraan ${lastRate.forecast}, sebelumnya ${lastRate.previous}) pada ${lastRate.dateStr} ${lastRate.timeWib}.`
        : 'Keputusan suku bunga terakhir tidak ada di data kalender 2 minggu ini — tidak dikarang.',
      nextText: nextRate
        ? `Keputusan berikutnya terjadwal ${nextRate.dateStr} ${nextRate.timeWib}: prakiraan ${nextRate.forecast}, sebelumnya ${nextRate.previous}.`
        : 'Jadwal keputusan suku bunga berikutnya tidak ada di data kalender 2 minggu ini.',
      pathText: ratePath
    };

    // 4) Kesimpulan bias konteks + syarat entry aman.
    const totalScore = factors.reduce((s, f) => s + f.score, 0);
    const agree = factors.length
      ? factors.filter((f) => Math.sign(f.score) === Math.sign(totalScore)).length / factors.length
      : 0;
    let bias = null;
    if (factors.length >= 2 && Math.abs(totalScore) >= 1) {
      const stronger = totalScore > 0;
      const confidence = factors.length >= 3 && agree >= 0.75 && Math.abs(totalScore) >= 2.5
        ? 'sedang' : 'rendah';
      const xau = pairTendencies(ccy, stronger, guide.category).XAUUSD;
      bias = {
        stronger, confidence, totalScore, factorCount: factors.length,
        currencyText: `Konteks: ${ccy} condong ${stronger ? 'kuat' : 'lemah'}`,
        xauText: `Untuk XAUUSD, konteks data sebelumnya condong ${xau.dir === 'naik' ? 'mendukung kenaikan' : xau.dir === 'turun' ? 'menekan' : 'netral'} (${xau.note}). Ini bias latar sebelum rilis, bukan alasan entry sendirian.`,
        reason: `${factors.length} faktor terkait yang sudah rilis memberi skor gabungan ${totalScore > 0 ? '+' : ''}${String(Math.round(totalScore * 10) / 10).replace('.', ',')} (${Math.round(agree * 100)}% faktor searah). Keyakinan ${confidence}: konteks bisa dibalik oleh satu kejutan besar pada rilis ini sendiri.`
      };
    }
    const entryRules = [
      'News lock ±30 menit dari rilis: jangan entry agresif di jendela ini (spread melebar, slippage besar).',
      'Jangan entry sebelum rilis hanya dari bias konteks ini; bias adalah latar, bukan sinyal.',
      'Setelah rilis, tunggu candle konfirmasi (mis. M5/M15 tutup) searah struktur sebelum mempertimbangkan entry.',
      `Invalidasi: bila aktual ${guide.label} berlawanan arah kejutan dari bias konteks (mis. bias ${ccy} kuat tapi aktual jauh di bawah prakiraan untuk indikator normal), buang bias lama dan baca ulang dari angka rilisnya.`,
      'Sesuaikan ukuran posisi dengan volatilitas news; SL di luar struktur, bukan di tengah zona.'
    ];

    return {
      disclaimer, trendText, history,
      historyText: history.length
        ? `Indikator yang sama muncul ${history.length}× lagi di data kalender 2 minggu ini (lihat daftar). Riwayat lebih panjang dari itu tidak tersedia di feed ini.`
        : 'Riwayat indikator yang sama tidak ada di data kalender 2 minggu ini — hanya previous vs forecast di atas yang bisa dibaca.',
      factors, families, rateContext, bias,
      insufficientText: bias ? null
        : `Faktor terkait yang sudah rilis belum cukup (${factors.length} faktor terbaca) untuk menyimpulkan bias konteks. Tidak ditebak — tunggu data terkait rilis atau baca skenario pra-rilisnya saja.`,
      entryRules
    };
  }

  // Badge singkat untuk daftar event berdampak tinggi.
  function newsContextBadge(evt, allEvents) {
    if (!evt || evt.impact !== 'high') return null;
    const ctx = analyzeNewsContext(evt, allEvents);
    if (!ctx || !ctx.bias) return null;
    return { text: ctx.bias.currencyText, stronger: ctx.bias.stronger,
      confidence: ctx.bias.confidence };
  }


  // ===== Potensi spike + rantai keterkaitan + reaksi harga =====
  // Riset volatilitas rilis (range jam pertama vs jam normal, emas):
  // FOMC ~4,8x, NFP ~2,9-3,7x, CPI ~2,2-2,9x, PPI ~1,8x, claims ~1,6x,
  // retail sales ~1,5x, GDP ~1,2x (studi xauusdglobal, xaucloud, keelcharts,
  // kairotick 2024-2026). Angka persen di bawah adalah estimasi mentah
  // peluang range 30 menit setelah rilis melewati 1x ATR M15 — patokan
  // kasar untuk kewaspadaan, BUKAN probabilitas terkalibrasi dan bukan arah.
  const SPIKE_BASE = {
    fomc_rate: 85, nfp: 82, unemployment_rate: 80, core_cpi: 78, cpi: 76,
    core_pce: 68, pce: 62, fomc_minutes: 58, speech: 52, ppi: 50,
    avg_earnings: 55, jolts: 48, ism_manufacturing: 48, ism_services: 48,
    retail_sales: 46, adp: 44, jobless_claims: 44, gdp: 42, michigan: 42,
    consumer_confidence: 40, eci: 40, durable_goods: 38, employment_change: 55,
    personal_spending: 40, building_permits: 32, housing_starts: 32,
    home_sales: 30, industrial_production: 32, factory_orders: 30,
    trade_balance: 28, import_prices: 30, inflation_expectations: 45,
    current_account: 25, crude_inventories: 35, pmi: 45
  };
  const SPIKE_TYPICAL = {
    fomc_rate: 'studi: range jam pertama emas median ~4,8x jam normal',
    nfp: 'studi: range jam pertama emas median ~2,9-3,7x jam normal',
    unemployment_rate: 'rilis bersamaan NFP; reaksi mirip laporan tenaga kerja',
    core_cpi: 'studi: range jam pertama emas median ~2,2-2,9x jam normal',
    cpi: 'studi: range jam pertama emas median ~2,2-2,9x jam normal',
    ppi: 'studi: volatilitas emas ~1,8x jam sebelum rilis, jauh di bawah CPI/NFP',
    fomc_minutes: 'studi: range jam pertama ~2,1x jam normal',
    jobless_claims: 'studi: range jam pertama ~1,6x jam normal',
    retail_sales: 'studi: range jam pertama ~1,5x jam normal',
    gdp: 'studi: range jam pertama ~1,2x jam normal, sering berbalik arah'
  };

  function estimateSpikePotential(evt, allEvents, opts) {
    if (!evt) return null;
    const o = opts || {};
    const guide = getIndicatorGuide(evt.title);
    const nums = evtNums(evt);
    const drivers = [];
    let pct = SPIKE_BASE[guide.key];
    if (pct === undefined) {
      pct = evt.impact === 'high' ? 45 : 25;
      drivers.push('Indikator tidak ada di tabel kelas volatilitas: memakai patokan umum menurut tingkat dampaknya.');
    } else {
      drivers.push(`Kelas indikator ${guide.label}: patokan awal sekitar ${pct}% (${SPIKE_TYPICAL[guide.key] || 'kelas volatilitas menurut riset rilis sejenis'}).`);
    }
    if (evt.impact !== 'high') { pct -= 12; drivers.push('Dampak medium: dikurangi 12 poin dari patokan kelasnya.'); }
    // Selisih forecast-previous besar = pasar mengharapkan perubahan besar,
    // ruang kejutan dan reposisi lebih lebar.
    if (nums.forecast !== null && nums.previous !== null && nums.forecast !== nums.previous) {
      const scale = Math.max(Math.abs(nums.previous), Math.abs(nums.forecast), 0.0001);
      const rel = Math.abs(nums.forecast - nums.previous) / scale;
      if (rel >= 0.25) { pct += 6; drivers.push('Prakiraan jauh dari sebelumnya: pasar mengharapkan perubahan besar, ruang reposisi lebar (+6).'); }
      else if (rel >= 0.08) { pct += 3; drivers.push('Prakiraan cukup jauh dari sebelumnya (+3).'); }
    } else if (nums.forecast === null) {
      pct -= 4; drivers.push('Tidak ada prakiraan numerik: patokan diturunkan karena kejutan sulit diukur (-4).');
    }
    // Sesi rilis (WIB): tumpang tindih London-New York paling likuid.
    const ts = eventTsMs(evt);
    if (ts) {
      const wibHour = new Date(ts + 7 * 3600 * 1000).getUTCHours();
      if (wibHour >= 19 && wibHour <= 23) { pct += 4; drivers.push('Rilis di jam tumpang tindih London-New York yang likuid (+4).'); }
      else if (wibHour >= 2 && wibHour <= 6) { pct -= 6; drivers.push('Rilis di jam sepi dini hari WIB: gerakan awal bisa lebih tipis/berisik (-6).'); }
    }
    // Konteks faktor: faktor searah yang menumpuk membuat pasar sensitif.
    if (evt.impact === 'high' && Array.isArray(allEvents)) {
      const ctx = analyzeNewsContext(evt, allEvents);
      if (ctx && ctx.bias) { pct += 3; drivers.push('Konteks data sebelumnya condong satu arah: pasar sensitif terhadap kejutan yang membalik bias (+3).'); }
    }
    // Sudah rilis: kejutan nyata menggantikan estimasi.
    let realized = null;
    if (nums.actual !== null && nums.forecast !== null && nums.actual !== nums.forecast) {
      const scale = Math.max(Math.abs(nums.forecast), Math.abs(nums.previous || 0), 0.0001);
      const rel = Math.abs(nums.actual - nums.forecast) / scale;
      realized = rel >= 0.1 ? 'kejutan besar' : rel >= 0.02 ? 'kejutan sedang' : 'kejutan kecil';
      drivers.push(`Sudah rilis dengan ${realized} vs prakiraan: angka persen di bawah adalah patokan sebelum rilis, reaksi nyatanya diukur terpisah dari candle.`);
    }
    pct = Math.max(5, Math.min(95, Math.round(pct)));
    const lo = Math.max(0, pct - 10), hi = Math.min(100, pct + 10);
    const category = pct >= 75 ? 'Sangat Tinggi' : pct >= 55 ? 'Tinggi' : pct >= 35 ? 'Sedang' : 'Rendah';
    return {
      pct, rangeText: `±${lo}-${hi}%`, category, drivers, realized,
      atrM15: Number.isFinite(o.atrM15) && o.atrM15 > 0 ? o.atrM15 : null,
      definition: 'Potensi spike = estimasi mentah peluang range harga 30 menit setelah rilis melewati 1x ATR M15 (gerakan besar dua arah). Ini patokan kewaspadaan dari kelas indikator + konteks, bukan probabilitas terkalibrasi, bukan arah buy/sell, dan bukan sinyal entry. Arah tetap dibaca dari skenario aktual vs prakiraan + konfirmasi candle.'
    };
  }

  // Rantai sebab antar-rilis: upstream memengaruhi event ini, downstream
  // dipengaruhi event ini. Penjelasan satu kalimat tiap kaitan.
  const NEWS_CHAINS = {
    ppi: { up: [['import_prices', 'Harga impor naik menekan biaya produsen.'], ['crude_inventories', 'Harga energi menggerakkan biaya produksi.']],
      down: [['cpi', 'Biaya produsen yang naik sering menular ke harga konsumen.'], ['core_pce', 'Tekanan harga di hulu bisa sampai ke inflasi favorit Fed.'], ['fomc_rate', 'Inflasi hulu yang panas membuat Fed sulit memangkas bunga.']] },
    cpi: { up: [['ppi', 'PPI adalah petunjuk awal tekanan harga sebelum ke konsumen.'], ['avg_earnings', 'Upah naik mendorong inflasi jasa.'], ['import_prices', 'Harga impor menular ke harga barang konsumen.']],
      down: [['core_pce', 'CPI memberi gambaran awal PCE yang dirilis sesudahnya.'], ['fomc_rate', 'CPI adalah masukan utama keputusan suku bunga Fed.'], ['michigan', 'Inflasi nyata memengaruhi ekspektasi inflasi konsumen.']] },
    core_cpi: { up: [['ppi', 'Tekanan harga produsen mendahului inflasi inti konsumen.'], ['avg_earnings', 'Upah adalah pendorong inflasi jasa inti.']],
      down: [['core_pce', 'Core CPI memberi gambaran awal Core PCE.'], ['fomc_rate', 'Inflasi inti menentukan seberapa lama bunga ditahan tinggi.']] },
    pce: { up: [['cpi', 'CPI rilis lebih dulu dan berkorelasi dengan PCE.'], ['personal_spending', 'Belanja pribadi dirilis bersamaan dan membaca konsumsi.']],
      down: [['fomc_rate', 'PCE adalah ukuran inflasi target Fed 2%.']] },
    core_pce: { up: [['core_cpi', 'Core CPI memberi gambaran awal Core PCE.'], ['ppi', 'Tekanan hulu bisa menular ke inflasi inti.']],
      down: [['fomc_rate', 'Core PCE adalah patokan utama jalur suku bunga Fed.']] },
    jobless_claims: { up: [['jolts', 'Lowongan menyusut biasanya mendahului PHK naik.'], ['adp', 'ADP memberi gambaran awal tenaga kerja swasta.']],
      down: [['nfp', 'Klaim mingguan adalah petunjuk tercepat sebelum NFP bulanan.'], ['unemployment_rate', 'PHK naik akhirnya mengangkat tingkat pengangguran.'], ['fomc_rate', 'Tenaga kerja melemah membuka peluang pemangkasan bunga.']] },
    nfp: { up: [['jobless_claims', 'Klaim mingguan membaca PHK sebelum NFP.'], ['adp', 'ADP adalah pemanasan swasta sebelum NFP resmi.'], ['jolts', 'Lowongan banyak biasanya berarti perekrutan kuat.']],
      down: [['unemployment_rate', 'Dirilis bersamaan; keduanya membaca pasar kerja yang sama.'], ['avg_earnings', 'Upah dalam laporan yang sama membaca tekanan inflasi.'], ['fomc_rate', 'NFP adalah masukan terbesar Fed selain inflasi.'], ['retail_sales', 'Pekerjaan kuat menopang belanja konsumen.']] },
    unemployment_rate: { up: [['nfp', 'Perekrutan lemah mengangkat pengangguran.'], ['jobless_claims', 'PHK mingguan mendahului pengangguran bulanan.']],
      down: [['fomc_rate', 'Pengangguran naik membuka peluang pemangkasan bunga.'], ['consumer_confidence', 'Pasar kerja lemah menekan keyakinan konsumen.']] },
    retail_sales: { up: [['nfp', 'Pekerjaan dan upah menentukan daya beli.'], ['consumer_confidence', 'Keyakinan konsumen mendahului belanja nyata.'], ['michigan', 'Sentimen Michigan membaca rencana belanja.']],
      down: [['gdp', 'Konsumsi adalah sekitar dua pertiga GDP.'], ['pce', 'Belanja ritel sejalan dengan konsumsi PCE.'], ['fomc_rate', 'Konsumsi kuat membuat Fed tidak buru-buru memangkas bunga.']] },
    gdp: { up: [['retail_sales', 'Konsumsi adalah komponen terbesar GDP.'], ['industrial_production', 'Produksi membaca sisi penawaran ekonomi.'], ['trade_balance', 'Ekspor-impor masuk hitungan GDP.'], ['durable_goods', 'Pesanan barang modal membaca investasi.']],
      down: [['fomc_rate', 'Pertumbuhan menentukan ruang gerak kebijakan bunga.'], ['consumer_confidence', 'Pertumbuhan lemah menekan keyakinan.']] },
    fomc_rate: { up: [['core_pce', 'Inflasi favorit Fed adalah masukan utama keputusan.'], ['cpi', 'CPI membaca inflasi konsumen terkini.'], ['nfp', 'Tenaga kerja adalah mandat kedua Fed.'], ['unemployment_rate', 'Pengangguran membaca kelonggaran pasar kerja.']],
      down: [['speech', 'Pidato sesudah keputusan menjelaskan jalur berikutnya.'], ['fomc_minutes', 'Notulen membuka perdebatan di balik keputusan.'], ['building_permits', 'Suku bunga memengaruhi perumahan lebih dulu.'], ['housing_starts', 'KPR mahal menekan pembangunan rumah.']] },
    fomc_minutes: { up: [['fomc_rate', 'Notulen adalah catatan keputusan sebelumnya.']],
      down: [['speech', 'Pidato pejabat menegaskan atau melunakkan nada notulen.'], ['fomc_rate', 'Nada notulen membentuk ekspektasi keputusan berikutnya.']] },
    ism_manufacturing: { up: [['durable_goods', 'Pesanan barang tahan lama mendahului aktivitas pabrik.'], ['factory_orders', 'Pesanan pabrik membaca permintaan manufaktur.']],
      down: [['industrial_production', 'PMI survei mendahului output produksi nyata.'], ['gdp', 'Manufaktur menyumbang pertumbuhan kuartalan.'], ['ppi', 'Sub-indeks harga PMI memberi sinyal inflasi produsen.']] },
    ism_services: { up: [['consumer_confidence', 'Keyakinan konsumen menopang sektor jasa.'], ['retail_sales', 'Belanja membaca permintaan jasa/konsumen.']],
      down: [['gdp', 'Jasa adalah bagian terbesar ekonomi.'], ['nfp', 'Jasa adalah penyerap tenaga kerja terbesar.']] },
    building_permits: { up: [['fomc_rate', 'Suku bunga KPR menentukan permintaan rumah.'], ['michigan', 'Sentimen konsumen memengaruhi pembelian rumah.']],
      down: [['housing_starts', 'Izin yang terbit menjadi rumah yang mulai dibangun.'], ['home_sales', 'Pasokan rumah baru memengaruhi penjualan.'], ['gdp', 'Konstruksi perumahan masuk investasi GDP.']] },
    housing_starts: { up: [['building_permits', 'Izin mendahului pembangunan.'], ['fomc_rate', 'Bunga KPR menentukan kelayakan proyek.']],
      down: [['gdp', 'Konstruksi menyumbang investasi.'], ['retail_sales', 'Rumah baru mendorong belanja perabot.']] },
    adp: { up: [['jobless_claims', 'PHK mingguan membaca arah tenaga kerja.'], ['jolts', 'Lowongan membaca permintaan pekerja.']],
      down: [['nfp', 'ADP adalah pemanasan sebelum NFP resmi.']] },
    jolts: { up: [['ism_services', 'Aktivitas jasa menentukan kebutuhan pekerja.']],
      down: [['nfp', 'Lowongan banyak biasanya berarti perekrutan kuat.'], ['avg_earnings', 'Perusahaan berebut pekerja mendorong upah.'], ['jobless_claims', 'Lowongan menyusut mendahului PHK.']] },
    avg_earnings: { up: [['nfp', 'Perekrutan ketat mendorong upah.'], ['jolts', 'Lowongan banyak membuat perusahaan menaikkan tawaran.']],
      down: [['cpi', 'Upah naik mendorong inflasi jasa.'], ['core_pce', 'Biaya tenaga kerja menular ke inflasi inti.'], ['fomc_rate', 'Upah panas membuat Fed waspada.']] },
    consumer_confidence: { up: [['nfp', 'Pekerjaan aman membuat konsumen percaya diri.'], ['cpi', 'Inflasi tinggi menggerus keyakinan.']],
      down: [['retail_sales', 'Keyakinan mendahului belanja nyata.'], ['gdp', 'Konsumsi adalah mesin GDP.']] },
    michigan: { up: [['cpi', 'Inflasi nyata membentuk ekspektasi konsumen.'], ['crude_inventories', 'Harga bensin sangat memengaruhi sentimen.']],
      down: [['retail_sales', 'Sentimen mendahului belanja.'], ['fomc_rate', 'Ekspektasi inflasi Michigan diawasi Fed.']] },
    durable_goods: { up: [['ism_manufacturing', 'Aktivitas pabrik menentukan pesanan.']],
      down: [['factory_orders', 'Pesanan tahan lama adalah bagian factory orders.'], ['gdp', 'Investasi peralatan masuk GDP.'], ['industrial_production', 'Pesanan menjadi produksi.']] },
    personal_spending: { up: [['retail_sales', 'Belanja ritel adalah bagian konsumsi.'], ['avg_earnings', 'Upah menentukan daya beli.']],
      down: [['pce', 'Dirilis bersamaan dengan PCE.'], ['gdp', 'Konsumsi adalah komponen terbesar GDP.']] },
    speech: { up: [['fomc_rate', 'Pidato menjelaskan keputusan dan jalur bunga.'], ['cpi', 'Data inflasi terakhir membentuk nada pidato.'], ['nfp', 'Data tenaga kerja terakhir membentuk nada pidato.']],
      down: [['fomc_rate', 'Nada pidato membentuk ekspektasi keputusan berikutnya.']] }
  };
  const GUIDE_LABEL_BY_KEY = {};
  for (const g of INDICATOR_GUIDE) GUIDE_LABEL_BY_KEY[g.key] = g.label;

  function analyzeNewsChain(evt, allEvents) {
    if (!evt) return null;
    const guide = getIndicatorGuide(evt.title);
    const chain = NEWS_CHAINS[guide.key];
    const ccy = String(evt.currency || 'USD').toUpperCase();
    const events = Array.isArray(allEvents) ? allEvents : buildDynamicEconomicEvents();
    const evtTs = eventTsMs(evt);
    const findEvent = (key, before) => {
      const matches = events.filter((e) => e.id !== evt.id
        && String(e.currency || '').toUpperCase() === ccy
        && getIndicatorGuide(e.title).key === key
        && eventTsMs(e) !== null && evtTs !== null
        && (before ? eventTsMs(e) < evtTs : eventTsMs(e) > evtTs))
        .sort((a, b) => before ? eventTsMs(b) - eventTsMs(a) : eventTsMs(a) - eventTsMs(b));
      return matches[0] || null;
    };
    const build = (list, before) => (list || []).map(([key, why]) => {
      const found = findEvent(key, before);
      return { key, label: GUIDE_LABEL_BY_KEY[key] || key, why,
        event: found ? { id: found.id, title: found.title, dateStr: found.dateStr,
          timeWib: found.timeWib, actual: found.actual, forecast: found.forecast,
          previous: found.previous, released: evtNums(found).actual !== null } : null,
        note: found ? null : 'Tidak ada di kalender 2 minggu ini — disebut sebagai kaitan saja, tanggal/nilainya tidak dikarang.' };
    });
    if (!chain) {
      return { known: false, upstream: [], downstream: [],
        text: 'Rantai keterkaitan indikator ini belum dipetakan di LiamvTrade, jadi tidak ditebak. Baca konteks faktornya saja.' };
    }
    return { known: true, upstream: build(chain.up, true), downstream: build(chain.down, false),
      text: 'News saling terikat: data sebelumnya membentuk ekspektasi untuk rilis ini, dan hasil rilis ini membentuk ekspektasi rilis berikutnya. Tanggal/nilai hanya ditampilkan bila event-nya ada di kalender 2 minggu.' };
  }

  // Hitung mundur rilis (teks jujur dari timestamp event).
  function newsCountdownText(evt, nowMs) {
    const ts = eventTsMs(evt);
    if (!ts) return 'Waktu rilis tentatif — hitung mundur tidak tersedia.';
    const diffMin = Math.round((ts - (nowMs || Date.now())) / 60000);
    if (diffMin > 0) {
      const d = Math.floor(diffMin / 1440), h = Math.floor((diffMin % 1440) / 60), m = diffMin % 60;
      return `Rilis dalam ${d ? d + ' hari ' : ''}${h ? h + ' jam ' : ''}${m} menit. News lock mulai 30 menit sebelum rilis.`;
    }
    if (diffMin >= -30) return `Sedang di jendela rilis (${Math.abs(diffMin)} menit lalu) — news lock aktif, spread bisa melebar.`;
    return `Sudah rilis ${Math.abs(diffMin) >= 1440 ? Math.floor(Math.abs(diffMin) / 1440) + ' hari' : Math.abs(diffMin) >= 60 ? Math.floor(Math.abs(diffMin) / 60) + ' jam' : Math.abs(diffMin) + ' menit'} lalu.`;
  }

  // Reaksi harga nyata setelah rilis, diukur dari candle aplikasi (M15).
  // Jujur null bila candle tidak menutupi jendela rilis.
  function measureNewsReaction(evt, candles) {
    const ts = eventTsMs(evt);
    if (!ts) return { available: false, reason: 'Waktu rilis tentatif, reaksi tidak bisa diukur.' };
    const list = (Array.isArray(candles) ? candles : [])
      .map((c) => ({ ts: Number(c.ts != null ? c.ts : (c.timestampMs != null ? c.timestampMs : c.time)),
        open: Number(c.open), high: Number(c.high), low: Number(c.low), close: Number(c.close) }))
      .filter((c) => Number.isFinite(c.ts) && c.ts > 1e12 && Number.isFinite(c.close))
      .sort((a, b) => a.ts - b.ts);
    const pre = [...list].reverse().find((c) => c.ts < ts);
    if (!pre) return { available: false, reason: 'Candle sebelum rilis tidak tersedia di aplikasi — reaksi tidak dikarang.' };
    // ATR M15 sebelum rilis (14 candle).
    const before = list.filter((c) => c.ts < ts).slice(-15);
    let atr = null;
    if (before.length >= 5) {
      const trs = [];
      for (let i = 1; i < before.length; i++) {
        trs.push(Math.max(before[i].high - before[i].low,
          Math.abs(before[i].high - before[i - 1].close),
          Math.abs(before[i].low - before[i - 1].close)));
      }
      atr = trs.reduce((a, b) => a + b, 0) / trs.length;
    }
    const windowStats = (minutes) => {
      const win = list.filter((c) => c.ts >= ts - 15 * 60000 && c.ts < ts + minutes * 60000);
      const after = list.filter((c) => c.ts >= ts && c.ts < ts + minutes * 60000);
      if (!after.length) return null;
      const hi = Math.max(...win.map((c) => c.high)), lo = Math.min(...win.map((c) => c.low));
      const endClose = after[after.length - 1].close;
      return { range: hi - lo, move: endClose - pre.close,
        rangeAtr: atr ? (hi - lo) / atr : null, moveAtr: atr ? (endClose - pre.close) / atr : null };
    };
    const m15 = windowStats(15), m30 = windowStats(30);
    if (!m15 && !m30) return { available: false, reason: 'Candle sesudah rilis belum tersedia di aplikasi — reaksi belum bisa diukur.' };
    const fmt = (x) => x === null || x === undefined ? '--' : String(Math.round(x * 100) / 100).replace('.', ',');
    const describe = (label, st) => st
      ? `${label}: range ${fmt(st.range)}${st.rangeAtr !== null ? ` (${fmt(st.rangeAtr)}x ATR M15)` : ''}, harga ${st.move >= 0 ? 'naik' : 'turun'} ${fmt(Math.abs(st.move))} dari sebelum rilis${st.moveAtr !== null ? ` (${fmt(Math.abs(st.moveAtr))}x ATR)` : ''}.`
      : `${label}: data candle belum menutupi jendela ini.`;
    return { available: true, atr, preClose: pre.close, m15, m30,
      text: `${describe('15 menit pertama', m15)} ${describe('30 menit pertama', m30)} Diukur dari candle M15 aplikasi; gerakan pertama sering berbalik, ini catatan reaksi, bukan sinyal.` };
  }

  // ===== Analisa headline wire (kata kunci, indikasi bukan sinyal) =====
  const WIRE_RULES = [
    { re: /(japanese yen|yen|jpy).{0,60}(outperform|gains?|rises?|strengthens?|surges?|jumps?|higher|stronger)|(boj|bank of japan).{0,60}(rate hike|hikes?|raise|tighten|hawkish)|rate hike.{0,40}(boj|bank of japan|japan)/, tag: 'JPY KUAT',
      label: 'Yen menguat / BoJ condong ketat',
      text: 'Yen menguat (sering karena ekspektasi kenaikan suku bunga BoJ dan yield Jepang naik) menekan USD terhadap JPY. Untuk emas dua arah: USD yang lebih lemah membantu, tetapi yield global yang naik menekan — tunggu arah USD secara luas.',
      pairs: 'USD tertekan vs JPY · XAU dua arah · EURUSD terbantu bila USD melemah luas' },
    { re: /(japanese yen|yen|jpy).{0,60}(weakens?|falls?|slides?|drops?|lower|softer)|(boj|bank of japan).{0,60}(dovish|holds?|pause|easing|no hike)/, tag: 'JPY LEMAH',
      label: 'Yen melemah / BoJ condong longgar',
      text: 'Yen melemah biasanya berarti selera risiko membaik dan USD lebih perkasa terhadap JPY; emas kehilangan sebagian dukungan aset aman.',
      pairs: 'USD menguat vs JPY · XAU cenderung tertekan' },
    { re: /(korean won|won|krw|yuan|renminbi|asian currencies).{0,70}(respite|gains?|rises?|strengthens?|rebounds?|higher|relief)/, tag: 'USD LEMAH (ASIA)',
      label: 'Mata uang Asia menguat vs dolar',
      text: 'Won/yuan yang menguat menandakan tekanan USD mereda di Asia dan sentimen risiko membaik; emas terbantu lewat USD yang lebih lemah, saham Asia/risiko ikut terbantu.',
      pairs: 'XAU cenderung naik · EURUSD cenderung naik · US100 terbantu' },
    { re: /(korean won|won|krw|yuan|renminbi|asian currencies).{0,70}(falls?|slides?|weakens?|drops?|lower|pressure)/, tag: 'USD KUAT (ASIA)',
      label: 'Mata uang Asia tertekan vs dolar',
      text: 'Mata uang Asia yang melemah menandakan USD perkasa dan/atau sentimen risiko memburuk; emas tertekan oleh USD, kecuali ketakutan pasar justru mendorong aset aman.',
      pairs: 'XAU cenderung turun · EURUSD cenderung turun' },
    { re: /(euro|eur).{0,60}(gains?|rises?|strengthens?|jumps?|higher)|(ecb|european central bank).{0,60}(hawkish|rate hike|raise|tighten)/, tag: 'EUR KUAT',
      label: 'Euro menguat / ECB condong ketat',
      text: 'Euro menguat mengangkat EURUSD dan secara mekanis menekan indeks dolar, yang biasanya membantu emas.',
      pairs: 'EURUSD cenderung naik · XAU cenderung naik' },
    { re: /(euro|eur).{0,60}(falls?|slides?|weakens?|drops?|lower)|(ecb|european central bank).{0,60}(dovish|rate cut|cut|easing)/, tag: 'EUR LEMAH',
      label: 'Euro melemah / ECB condong longgar',
      text: 'Euro melemah menekan EURUSD dan mengangkat indeks dolar, yang biasanya menekan emas.',
      pairs: 'EURUSD cenderung turun · XAU cenderung turun' },
    { re: /(pound|sterling|gbp).{0,60}(gains?|rises?|strengthens?|jumps?|higher)|(boe|bank of england).{0,60}(hawkish|rate hike|raise)/, tag: 'GBP KUAT',
      label: 'Pound menguat / BoE condong ketat',
      text: 'Pound menguat menekan indeks dolar secara mekanis; dampak langsung ke emas kecil, biasanya sedikit membantu.',
      pairs: 'XAU sedikit terbantu · EURUSD netral-positif' },
    { re: /(pound|sterling|gbp).{0,60}(falls?|slides?|weakens?|drops?|lower)|(boe|bank of england).{0,60}(dovish|rate cut|cut|easing)/, tag: 'GBP LEMAH',
      label: 'Pound melemah / BoE condong longgar',
      text: 'Pound melemah mengangkat indeks dolar secara mekanis; dampak langsung ke emas kecil, biasanya sedikit menekan.',
      pairs: 'XAU sedikit tertekan · EURUSD netral-negatif' },
    { re: /(bond yields?|treasury yields?|us yields?|yields?).{0,40}(surge|jump|spike|rise|climb|higher|soar)/, tag: 'YIELD NAIK',
      label: 'Yield obligasi naik',
      text: 'Yield yang naik membuat aset tanpa imbal hasil seperti emas kurang menarik dan sering menguatkan USD; valuasi saham juga tertekan.',
      pairs: 'XAU cenderung turun · US100 cenderung turun' },
    { re: /(bond yields?|treasury yields?|us yields?|yields?).{0,40}(fall|drop|slide|ease|lower|decline)/, tag: 'YIELD TURUN',
      label: 'Yield obligasi turun',
      text: 'Yield yang turun mengurangi biaya peluang memegang emas dan sering melemahkan USD; saham terbantu.',
      pairs: 'XAU cenderung naik · US100 cenderung naik' },
    { re: /(dxy|dollar index).{0,40}(rises?|gains?|jumps?|higher|strengthens?)/, tag: 'USD KUAT',
      label: 'Indeks dolar (DXY) naik',
      text: 'DXY naik secara mekanis menekan emas dan EURUSD yang berdenominasi dolar.',
      pairs: 'XAU cenderung turun · EURUSD cenderung turun' },
    { re: /(dxy|dollar index).{0,40}(falls?|drops?|slides?|lower|weakens?)/, tag: 'USD LEMAH',
      label: 'Indeks dolar (DXY) turun',
      text: 'DXY turun secara mekanis mengangkat emas dan EURUSD.',
      pairs: 'XAU cenderung naik · EURUSD cenderung naik' },
    { re: /(stocks?|wall street|s&p|nasdaq|equities|shares).{0,50}(rally|surge|jump|gain|rise|higher|record)|(risk appetite|risk-on)/, tag: 'RISK-ON',
      label: 'Saham / selera risiko naik',
      text: 'Selera risiko yang membaik mengangkat saham dan kripto; emas kehilangan dukungan aset aman, kecuali USD ikut melemah.',
      pairs: 'US100/BTC cenderung naik · XAU cenderung tertekan' },
    { re: /(stocks?|wall street|s&p|nasdaq|equities|shares).{0,50}(fall|drop|slide|selloff|sell-off|lower|tumble)|(risk aversion|risk-off|flight to safety)/, tag: 'RISK-OFF',
      label: 'Saham / selera risiko turun',
      text: 'Selera risiko yang memburuk mendorong aset aman: emas terbantu, saham dan kripto tertekan.',
      pairs: 'XAU cenderung naik · US100/BTC cenderung turun' },
    { re: /(central bank|pboc).{0,50}(gold buying|buys gold|gold purchases|gold reserves)|(gold demand).{0,40}(rises?|surge|strong|record)/, tag: 'EMAS',
      label: 'Permintaan emas bank sentral',
      text: 'Pembelian emas bank sentral adalah permintaan struktural yang menopang harga emas dalam jangka menengah.',
      pairs: 'XAU cenderung naik (jangka menengah)' },
    { re: /(gdp|retail sales|consumer spending).{0,50}(beats?|stronger|surge|jumps?|above)/, tag: 'DATA KUAT',
      label: 'Data pertumbuhan di atas prakiraan',
      text: 'Data pertumbuhan kuat mendukung USD dan menahan pemangkasan bunga: emas tertekan, saham terbantu kecuali yield melonjak.',
      pairs: 'XAU cenderung turun · US100 cenderung naik' },
    { re: /(gdp|retail sales|consumer spending).{0,50}(misses?|weaker|falls?|drops?|below)/, tag: 'DATA LEMAH',
      label: 'Data pertumbuhan di bawah prakiraan',
      text: 'Data pertumbuhan lemah membuka peluang pemangkasan bunga dan melemahkan USD: emas terbantu, saham waspada.',
      pairs: 'XAU cenderung naik · US100 waspada turun' },
    { re: /ceasefire|gencatan senjata|peace deal|de-?escalat|truce/, tag: 'RISK-ON',
      label: 'De-eskalasi geopolitik',
      text: 'Ketegangan mereda membuat permintaan aset aman turun: emas cenderung tertekan, saham dan kripto terbantu.',
      pairs: 'XAU cenderung turun · US100/BTC cenderung naik' },
    { re: /\bwar\b|perang|attack|serangan|missile|rudal|invasion|invasi|airstrike|strike on|sanction|sanksi|geopolitical|escalat/, tag: 'RISK-OFF',
      label: 'Geopolitik memanas',
      text: 'Konflik/sanksi mendorong investor ke aset aman: emas cenderung naik, saham dan kripto tertekan, USD juga sering ikut menguat.',
      pairs: 'XAU cenderung naik · US100/BTC cenderung turun' },
    { re: /hawkish|higher for longer|rate hike|raise rates|kenaikan suku bunga/, tag: 'HAWKISH',
      label: 'Nada hawkish bank sentral',
      text: 'Suku bunga tinggi lebih lama menguatkan mata uang terkait dan menekan emas serta valuasi saham.',
      pairs: 'XAU cenderung turun · EURUSD mengikuti mata uangnya' },
    { re: /dovish|rate cut|cut rates|pemangkasan suku bunga|easing/, tag: 'DOVISH',
      label: 'Nada dovish bank sentral',
      text: 'Peluang pemangkasan suku bunga melemahkan mata uang terkait dan membantu emas serta aset risiko.',
      pairs: 'XAU cenderung naik · US100/BTC cenderung naik' },
    { re: /inflation (rises|surges|hot|higher|accelerat)|inflasi (naik|memanas|tinggi)/, tag: 'INFLASI PANAS',
      label: 'Inflasi lebih panas',
      text: 'Inflasi panas membuat bank sentral sulit memangkas bunga: mata uang menguat, emas tertekan, kecuali inflasi lepas kendali dan emas dicari sebagai lindung nilai.',
      pairs: 'XAU cenderung turun (jangka pendek)' },
    { re: /inflation (cools|eases|falls|slows|lower)|inflasi (turun|melandai|dingin)/, tag: 'INFLASI DINGIN',
      label: 'Inflasi melandai',
      text: 'Inflasi dingin membuka ruang pemangkasan bunga: mata uang melemah, emas dan saham terbantu.',
      pairs: 'XAU cenderung naik · US100 cenderung naik' },
    { re: /strong jobs|jobs report beats|payrolls (beat|surge|strong)|unemployment falls/, tag: 'TENAGA KERJA KUAT',
      label: 'Tenaga kerja kuat',
      text: 'Pasar kerja kuat mendukung USD dan menahan pemangkasan bunga: emas tertekan.',
      pairs: 'XAU cenderung turun · EURUSD cenderung turun' },
    { re: /weak jobs|payrolls (miss|weak|fall)|unemployment (rises|jumps)|jobless claims (rise|jump)/, tag: 'TENAGA KERJA LEMAH',
      label: 'Tenaga kerja melemah',
      text: 'Pasar kerja melemah membuka peluang pemangkasan bunga: USD melemah, emas naik, saham waspada resesi.',
      pairs: 'XAU cenderung naik · EURUSD cenderung naik' },
    { re: /dollar (rises|surges|strengthens|gains)|dolar (menguat|naik)/, tag: 'USD KUAT',
      label: 'Dolar menguat',
      text: 'USD kuat secara mekanis menekan harga emas dan EURUSD yang berdenominasi dolar.',
      pairs: 'XAU cenderung turun · EURUSD cenderung turun' },
    { re: /dollar (falls|weakens|slides|drops)|dolar (melemah|turun)/, tag: 'USD LEMAH',
      label: 'Dolar melemah',
      text: 'USD lemah secara mekanis mengangkat emas dan EURUSD.',
      pairs: 'XAU cenderung naik · EURUSD cenderung naik' },
    { re: /oil (surges|jumps|spikes)|minyak (naik|melonjak)|opec/, tag: 'MINYAK NAIK',
      label: 'Harga minyak naik',
      text: 'Minyak naik menambah tekanan inflasi energi; dampak ke emas dua arah (lindung nilai inflasi vs yield/USD naik), jadi tunggu konfirmasi.',
      pairs: 'XAU dua arah · waspadai inflasi energi' },
    { re: /recession|resesi|slowdown|perlambatan/, tag: 'KEKHAWATIRAN RESESI',
      label: 'Kekhawatiran pertumbuhan',
      text: 'Kekhawatiran resesi mendorong aset aman dan peluang pemangkasan bunga: emas terbantu, saham tertekan.',
      pairs: 'XAU cenderung naik · US100 cenderung turun' },
    { re: /tariff|tarif|trade war|perang dagang/, tag: 'PERANG DAGANG',
      label: 'Tarif / perang dagang',
      text: 'Tarif menaikkan harga impor dan ketidakpastian: emas cenderung dicari, saham tertekan, USD bisa menguat sebagai aset aman.',
      pairs: 'XAU cenderung naik · US100 cenderung turun' },
    { re: /bitcoin etf|btc etf|crypto (regulation|ban|approval)|sec approves/, tag: 'KRIPTO',
      label: 'Katalis kripto',
      text: 'Berita regulasi/ETF memengaruhi arus dana kripto secara langsung; dampak ke emas biasanya tidak langsung.',
      pairs: 'BTC mengikuti isi beritanya · XAU netral' },
    { re: /gold (rises|surges|hits|jumps|falls|drops|slides)|emas (naik|turun|melonjak)/, tag: 'EMAS',
      label: 'Pergerakan emas dilaporkan',
      text: 'Headline ini melaporkan pergerakan emas yang sudah terjadi, bukan prediksi. Baca isinya untuk tahu pemicunya (USD, yield, atau geopolitik).',
      pairs: 'Ikuti pemicu di isi berita, bukan judulnya' }
  ];

  function cleanWireDescription(raw) {
    const text = String(raw || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#0?39;|&apos;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) return '';
    // Ringkasan 2-3 kalimat pertama, maks ~340 karakter, utuh per kalimat.
    const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
    let out = '';
    for (const sentence of sentences) {
      const piece = sentence.trim();
      if (!piece) continue;
      if (out && (out.length + piece.length + 1 > 340)) break;
      out = out ? `${out} ${piece}` : piece;
      if (out.split(/[.!?]+/).filter(Boolean).length >= 3) break;
    }
    if (!out) out = text.slice(0, 340).trim();
    return out.length > 360 ? `${out.slice(0, 357).trim()}…` : out;
  }

  function analyzeWireHeadline(title, description) {
    const t = `${String(title || '')} ${String(description || '')}`.toLowerCase();
    for (const rule of WIRE_RULES) {
      if (rule.re.test(t)) {
        return { tag: rule.tag, label: rule.label, explanation: rule.text, pairs: rule.pairs };
      }
    }
    return { tag: 'PANTAU', label: 'Belum ada indikasi arah jelas',
      explanation: 'Judul dan deskripsi singkat ini tidak memuat kata kunci makro/geopolitik yang jelas, jadi arahnya tidak ditebak. Baca deskripsi singkat di kartu ini untuk konteksnya.',
      pairs: 'Tidak ada kecenderungan yang ditebak' };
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
    }

    const forecastStr = sanitizeActualForecast(raw.forecast, '-');
    const prevStr = sanitizeActualForecast(raw.previous, '-');
    const actualDisplay = sanitizeActualForecast(raw.actual, 'Menunggu Rilis');
    const actualNum = extractNumericActualForecast(raw.actual);
    const forecastNum = extractNumericActualForecast(raw.forecast);
    const previousNum = extractNumericActualForecast(raw.previous);
    const guide = getIndicatorGuide(title);

    // Arah HANYA dari actual vs forecast numerik yang sama-sama ada dan
    // arah ekonominya jelas. Kata kunci judul tidak pernah menentukan arah.
    const inverseIndicator = guide.inverse;
    const knownIndicator = guide.known;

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
      fundamentalReasoning: guide.description + ' ' + guide.channel,
      description: guide.description,
      indicatorKey: guide.key,
      indicatorLabel: guide.label,
      category: guide.category,
      previousNum,
      source: 'ForexFactory (kalender ekonomi)',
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
    const refresh = getAdaptiveNewsRefresh(cached ? cached.items : []);
    if (!force && cached && cached.items.length > 0 &&
        Date.now() - Number(cached.savedAtMs || 0) < refresh.calendarTtlMs) {
      lastCalendarSync = {
        source: cached.source || 'cache', ok: true,
        stale: false, atMs: Number(cached.savedAtMs) || null
      };
      dispatchNewsEventsToEngine(buildDynamicEconomicEvents());
      return cached.items;
    }

    const accept = (items, source, fetchedAtMs, stale) => {
      saveLiveCalendarCache(items, source, fetchedAtMs);
      lastCalendarSync = {
        source, ok: true, stale: Boolean(stale),
        atMs: Number(fetchedAtMs) > 0 ? Number(fetchedAtMs) : Date.now()
      };
      dispatchNewsEventsToEngine(buildDynamicEconomicEvents());
      return items;
    };

    // 1) Jalur utama: worker mengambil ForexFactory server-side.
    try {
      const data = await fetchJsonWithTimeout(`${WORKER_BASE_URL}/news/calendar`, 9000);
      if (data && Array.isArray(data.items) && data.items.length > 0) {
        return accept(data.items, 'worker', data.fetchedAtMs, data.stale);
      }
    } catch (_) {}

    // 2) Cadangan: langsung dari browser (minggu ini + depan, dedupe).
    const fetchWeek = async (weekUrl) => {
      for (const url of [weekUrl, `https://api.allorigins.win/raw?url=${encodeURIComponent(weekUrl)}`]) {
        try {
          const data = await fetchJsonWithTimeout(url, 6000);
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
      if (!e || !e.title || !e.date) return false;
      const key = `${e.date}|${e.country}|${e.title}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (merged.length > 0) return accept(merged, 'direct', Date.now(), false);

    // 3) Terakhir: cache lokal terakhir, berapa pun umurnya — ditampilkan
    // dengan umur datanya, bukan kosong total dan bukan karangan.
    if (cached && cached.items.length > 0) {
      lastCalendarSync = {
        source: 'cache', ok: false, stale: true,
        atMs: Number(cached.savedAtMs) || null
      };
      dispatchNewsEventsToEngine(buildDynamicEconomicEvents());
      return cached.items;
    }
    lastCalendarSync = { source: 'none', ok: false, stale: false, atMs: null };
    dispatchNewsEventsToEngine(buildDynamicEconomicEvents());
    return [];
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

  function formatWireTimeWib(pubDate) {
    const raw = String(pubDate || '').trim();
    if (!raw) return 'Live';
    // rss2json memberi "YYYY-MM-DD HH:MM:SS" UTC tanpa penanda zona.
    const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw)
      ? `${raw.replace(' ', 'T')}Z`
      : raw;
    const dt = new Date(iso);
    if (!Number.isFinite(dt.getTime())) return 'Live';
    const wib = new Date(dt.getTime() + 7 * 3600000);
    const hh = String(wib.getUTCHours()).padStart(2, '0');
    const mm = String(wib.getUTCMinutes()).padStart(2, '0');
    return `${hh}:${mm} WIB`;
  }

  function normalizeWireItems(items) {
    return (Array.isArray(items) ? items : []).slice(0, 8).map((item) => {
      const title = cleanWireDescription(item && item.title) || 'Update Pasar Global';
      const description = cleanWireDescription(item && item.description);
      const link = item && typeof item.link === 'string' && /^https?:\/\//i.test(item.link)
        ? item.link : null;
      const analysis = analyzeWireHeadline(title, description);
      return {
        title,
        description,
        link,
        pubDate: item && item.pubDate ? String(item.pubDate) : '',
        source: 'FXSTREET LIVE WIRE',
        time: formatWireTimeWib(item && item.pubDate),
        impactTag: analysis.tag,
        impactLabel: analysis.label,
        impactExplanation: analysis.explanation,
        impactPairs: analysis.pairs
      };
    }).filter((item) => item.title);
  }

  function loadWireCache() {
    try {
      const parsed = JSON.parse(localStorage.getItem(WIRE_CACHE_KEY) || 'null');
      return parsed && Array.isArray(parsed.items) ? parsed : null;
    } catch (_) { return null; }
  }

  function saveWireCache(items) {
    try {
      localStorage.setItem(WIRE_CACHE_KEY, JSON.stringify({ savedAtMs: Date.now(), items }));
    } catch (_) {}
  }

  async function fetchLiveMacroWire(force = false) {
    await syncLiveEconomicCalendar(force);
    const refresh = currentAdaptiveRefresh();
    const wireCached = loadWireCache();
    if (!force && wireCached && wireCached.items.length > 0 &&
        Date.now() - Number(wireCached.savedAtMs || 0) < refresh.wireTtlMs) {
      noteBreakingWire(wireCached.items);
      return normalizeWireItems(wireCached.items);
    }

    // 1) Jalur utama: worker mengambil RSS FXStreet server-side dan
    // mengembalikan deskripsi bersih, jadi terbaca di dalam aplikasi
    // tanpa membuka situs yang terblokir di Indonesia.
    try {
      const data = await fetchJsonWithTimeout(`${WORKER_BASE_URL}/news/wire`, 9000);
      const items = normalizeWireItems(data && data.items);
      if (items.length > 0) { saveWireCache(data.items); noteBreakingWire(data.items); return items; }
    } catch (_) {}

    // 2) Cadangan: rss2json langsung dari browser.
    try {
      const data = await fetchJsonWithTimeout(
        'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.fxstreet.com%2Frss%2Fnews',
        6000
      );
      const items = normalizeWireItems(data && data.items);
      if (items.length > 0) { saveWireCache(data.items); noteBreakingWire(data.items); return items; }
    } catch (_) {}

    if (wireCached && wireCached.items.length > 0) {
      return normalizeWireItems(wireCached.items);
    }
    return getStaticFallbackWire();
  }


  // ===== Arah spekulasi BUY/SELL/WAIT dari data yang sedang berjalan =====
  // Menggabungkan: tren previous->forecast (pra-rilis, lemah karena sudah
  // dihargai pasar), konteks faktor terkait + jalur suku bunga (skor
  // analyzeNewsContext), kejutan actual vs forecast (pasca-rilis, bobot
  // terbesar), dan reaksi harga candle bila tersedia. Hasilnya BIAS
  // spekulasi patokan, BUKAN sinyal pasti/entry.
  function analyzeNewsDirection(evt, allEvents, opts) {
    if (!evt) return null;
    const o = opts || {};
    const guide = getIndicatorGuide(evt.title);
    const ccy = String(evt.currency || 'USD').toUpperCase();
    const pair = String(o.pair || evt.primaryPair || evt.verdictPair || 'XAUUSD').toUpperCase();
    const nums = evtNums(evt);
    const released = nums.actual !== null;
    const reasons = [];
    let ccyScore = 0; // + mata uang event condong kuat, - condong lemah

    const ctx = analyzeNewsContext(evt, allEvents);
    const ctxScore = ctx && ctx.bias ? Number(ctx.bias.totalScore) || 0 : 0;

    if (released && nums.forecast !== null && guide.known && nums.actual !== nums.forecast) {
      const std = standardizedSurprise(guide, nums.actual, nums.forecast, nums.previous);
      const stronger = std.stronger;
      ccyScore += (stronger ? 1 : -1) * std.weight;
      reasons.push(`Aktual ${evt.actual} vs prakiraan ${evt.forecast}: kejutan terstandardisasi ${std.label} (z ${String(Math.round(std.z * 100) / 100).replace('.', ',')}) condong ${stronger ? 'menguatkan' : 'melemahkan'} ${ccy}.`);
      // Rilis simultan mata uang & menit yang sama digabung, bukan
      // dibaca satu-satu (mis. NFP + unemployment rate + earnings).
      const evtTs = eventTsMs(evt);
      const simultaneous = (Array.isArray(allEvents) ? allEvents : []).filter((e) =>
        e && e !== evt && e.id !== evt.id &&
        String(e.currency || '').toUpperCase() === ccy && evtTs &&
        Math.abs((eventTsMs(e) || 0) - evtTs) <= 60000);
      let simScore = 0, simCount = 0;
      for (const e of simultaneous) {
        const g = getIndicatorGuide(e.title), n = evtNums(e);
        if (!g.known || n.actual === null || n.forecast === null ||
            n.actual === n.forecast) continue;
        const ss = standardizedSurprise(g, n.actual, n.forecast, n.previous);
        simScore += (ss.stronger ? 1 : -1) * ss.weight;
        simCount += 1;
      }
      if (simCount > 0) {
        const capped = Math.max(-1.5, Math.min(1.5, simScore * 0.6));
        ccyScore += capped;
        reasons.push(`${simCount} rilis simultan ${ccy} digabung (skor kejutan ${simScore > 0 ? '+' : ''}${String(Math.round(simScore * 100) / 100).replace('.', ',')}, dibatasi agar tidak dobel) condong ${simScore >= 0 ? 'menguatkan' : 'melemahkan'} ${ccy}.`);
      }
      if (ctxScore) {
        ccyScore += Math.max(-0.7, Math.min(0.7, ctxScore * 0.25));
        reasons.push(`Konteks data sebelumnya (skor ${ctxScore > 0 ? '+' : ''}${String(Math.round(ctxScore * 10) / 10).replace('.', ',')}) ${Math.sign(ctxScore) === (stronger ? 1 : -1) ? 'searah dengan kejutan' : 'berlawanan dengan kejutan — waspadai pembalikan'}.`);
      }
    } else if (!released) {
      if (guide.known && nums.forecast !== null && nums.previous !== null && nums.forecast !== nums.previous) {
        const naik = nums.forecast > nums.previous;
        const stronger = guide.inverse ? !naik : naik;
        ccyScore += (stronger ? 1 : -1) * 0.6;
        reasons.push(`Tren data: prakiraan ${evt.forecast} vs sebelumnya ${evt.previous} condong ${stronger ? 'menguatkan' : 'melemahkan'} ${ccy} bila terwujud (lemah, biasanya sudah dihargai pasar).`);
      } else {
        reasons.push('Tren previous ke forecast datar/tidak lengkap: tidak memberi arah.');
      }
      if (ctxScore) {
        ccyScore += Math.max(-1.2, Math.min(1.2, ctxScore * 0.45));
        reasons.push(`Faktor terkait yang sudah rilis: ${ctx.bias.factorCount} faktor, skor gabungan ${ctxScore > 0 ? '+' : ''}${String(Math.round(ctxScore * 10) / 10).replace('.', ',')} condong ${ccy} ${ctxScore > 0 ? 'kuat' : 'lemah'} (termasuk inferensi jalur suku bunga).`);
      } else {
        reasons.push('Faktor terkait yang rilis belum cukup untuk bias konteks yang jujur.');
      }
      const evtTsPre = eventTsMs(evt);
      const simultaneousPre = (Array.isArray(allEvents) ? allEvents : []).filter((e) =>
        e && e !== evt && e.id !== evt.id &&
        String(e.currency || '').toUpperCase() === ccy && evtTsPre &&
        Math.abs((eventTsMs(e) || 0) - evtTsPre) <= 60000);
      if (simultaneousPre.length > 0) {
        reasons.push(`${simultaneousPre.length} rilis simultan ${ccy} pada menit yang sama: arah akhir ditentukan gabungan kejutannya, bukan event ini sendirian — alasan lain untuk WAIT sebelum rilis.`);
      }
    } else {
      reasons.push(nums.actual === nums.forecast
        ? 'Aktual persis sesuai prakiraan: tidak ada kejutan arah dari data ini.'
        : 'Arah ekonomi indikator ini tidak cukup jelas untuk ditebak.');
      if (ctxScore) ccyScore += Math.max(-0.7, Math.min(0.7, ctxScore * 0.25));
    }

    // Terjemahkan skor mata uang ke arah pair.
    let pairScore = 0;
    let tendencyNote = '';
    if (ccyScore !== 0 && guide.known) {
      const tend = pairTendencies(ccy, ccyScore > 0, guide.category)[pair];
      if (tend && tend.dir !== 'netral') {
        pairScore = (tend.dir === 'naik' ? 1 : -1) * Math.abs(ccyScore);
        tendencyNote = tend.note;
      } else {
        reasons.push(`Dampak ${ccy} ke ${pair} netral/tidak langsung menurut aturan.`);
      }
    }

    // Reaksi harga nyata (candle aplikasi) menggeser bias pair.
    const reaction = o.reaction || null;
    if (reaction && reaction.available) {
      const st = reaction.m30 || reaction.m15;
      const moveAtr = st && Number.isFinite(st.moveAtr) ? st.moveAtr : null;
      if (moveAtr !== null && Math.abs(moveAtr) >= 0.3) {
        pairScore += Math.sign(moveAtr) * Math.min(0.6, Math.abs(moveAtr) * 0.4);
        reasons.push(`Reaksi harga ${pair} sesudah rilis ${moveAtr > 0 ? 'naik' : 'turun'} ${String(Math.abs(Math.round(moveAtr * 100) / 100)).replace('.', ',')}x ATR M15 — pasar sejauh ini memilih arah ${moveAtr > 0 ? 'naik' : 'turun'} (gerakan pertama bisa berbalik).`);
      }
    }

    const biasThreshold = released ? 0.45 : 1.0; // pra-rilis diperketat: tren saja tidak cukup
    const bias = pairScore >= biasThreshold ? 'BUY' : pairScore <= -biasThreshold ? 'SELL' : 'WAIT';
    const confidence = bias === 'WAIT' ? 'rendah'
      : Math.abs(pairScore) >= 1.4 ? 'sedang' : 'rendah';
    return {
      pair, bias, confidence,
      phase: released ? 'pasca-rilis' : 'pra-rilis',
      score: Math.round(pairScore * 100) / 100, biasThreshold,
      currencyScore: Math.round(ccyScore * 100) / 100,
      tendencyNote,
      reasons,
      confirmation: bias === 'WAIT'
        ? 'Konfirmasi: tunggu rilis/kejutan yang jelas lalu candle M5/M15 tutup searah struktur; selama WAIT jangan memaksa arah.'
        : `Konfirmasi: bias ${bias} hanya dipakai bila candle M5/M15 tutup searah dan struktur (BOS/MSS/zona) mendukung di luar news lock ±30 menit.`,
      invalidation: bias === 'WAIT'
        ? 'Invalidasi WAIT: kejutan aktual vs prakiraan yang besar + reaksi harga searah akan mengubah bias; baca ulang saat itu.'
        : `Invalidasi: aktual berlawanan kejutan dari bias ini, atau harga menembus struktur berlawanan dan bertahan — buang bias ${bias} ini.`,
      disclaimer: 'Arah spekulasi patokan dari data yang sedang berjalan — bukan sinyal pasti dan bukan alasan entry sendirian.'
    };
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
      const savedAtMs = Number(cached.savedAtMs) || null;
      const ageMs = savedAtMs ? Math.max(0, Date.now() - savedAtMs) : null;
      const ageMinutes = ageMs === null ? null : Math.floor(ageMs / 60000);
      const refresh = withBreakingWireMode(getAdaptiveNewsRefresh(cached.items));
      const stale = ageMs === null || ageMs > refresh.calendarTtlMs + 5 * 60 * 1000 ||
        (lastCalendarSync.source === 'cache' && !lastCalendarSync.ok);
      return {
        isLive: !stale,
        hasCache: true,
        stale,
        count: cached.items.length,
        ageMinutes,
        savedAtMs,
        source: lastCalendarSync.source !== 'none'
          ? lastCalendarSync.source
          : (cached.source || 'cache'),
        lastSyncOk: lastCalendarSync.ok,
        refresh
      };
    }
    return {
      isLive: false, hasCache: false, stale: false, count: 0,
      ageMinutes: null, savedAtMs: null,
      source: lastCalendarSync.source, lastSyncOk: false,
      refresh: withBreakingWireMode(getAdaptiveNewsRefresh([]))
    };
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
    getCalendarStatusMeta,
    getAdaptiveNewsRefresh,
    currentAdaptiveRefresh,
    detectBreakingWire,
    noteBreakingWire,
    activeBreakingState,
    withBreakingWireMode,
    getIndicatorGuide,
    analyzeNewsEvent,
    analyzeNewsContext,
    newsContextBadge,
    analyzeWireHeadline,
    cleanWireDescription,
    normalizeWireItems,
    workerBaseUrl: WORKER_BASE_URL,
    pairTendencies,
    estimateSpikePotential,
    analyzeNewsChain,
    newsCountdownText,
    measureNewsReaction,
    analyzeNewsDirection,
    extractNumericActualForecast,
    standardizedSurprise
  };
})(window);
