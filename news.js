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
    return {
      actual: e.actualNum != null ? e.actualNum : extractNumericActualForecast(e.actual),
      forecast: e.forecastNum != null ? e.forecastNum : extractNumericActualForecast(e.forecast),
      previous: e.previousNum != null ? e.previousNum : extractNumericActualForecast(e.previous)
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
    const surprise = actual - forecast;
    const stronger = guide.inverse ? surprise < 0 : surprise > 0;
    const scale = Math.max(Math.abs(forecast), Math.abs(previous || 0), 0.0001);
    const rel = Math.abs(surprise) / scale;
    const weight = rel >= 0.1 ? 1.5 : rel >= 0.02 ? 1 : 0.5;
    return { guide, actual, forecast, previous, surprise, rel, stronger,
      score: (stronger ? 1 : -1) * weight };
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

  // ===== Analisa headline wire (kata kunci, indikasi bukan sinyal) =====
  const WIRE_RULES = [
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

  function analyzeWireHeadline(title) {
    const t = String(title || '').toLowerCase();
    for (const rule of WIRE_RULES) {
      if (rule.re.test(t)) {
        return { tag: rule.tag, label: rule.label, explanation: rule.text, pairs: rule.pairs };
      }
    }
    return { tag: 'PANTAU', label: 'Belum ada indikasi arah jelas',
      explanation: 'Judul ini tidak memuat kata kunci makro/geopolitik yang jelas, jadi arahnya tidak ditebak. Buka sumbernya untuk membaca konteksnya.',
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
        return data.items.slice(0, 8).map((item) => {
          const title = item.title || 'Update Pasar Global';
          const link = typeof item.link === 'string' && /^https?:\/\//i.test(item.link) ? item.link : null;
          const analysis = analyzeWireHeadline(title);
          return {
            title,
            link,
            source: 'FXSTREET LIVE WIRE',
            time: item.pubDate ? item.pubDate.slice(11, 16) + ' UTC' : 'Live',
            impactTag: analysis.tag,
            impactLabel: analysis.label,
            impactExplanation: analysis.explanation,
            impactPairs: analysis.pairs
          };
        });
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
    getCalendarStatusMeta,
    getIndicatorGuide,
    analyzeNewsEvent,
    analyzeNewsContext,
    newsContextBadge,
    analyzeWireHeadline,
    pairTendencies
  };
})(window);
