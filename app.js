/**
 * Liamvtrade Quant Terminal v3.2 — app.js (CONNECTED + POLA N UPGRADE)
 * - Kompatibel dengan index.html v3.0, candles.js, candles-adapter.js & methods.js
 * - Terhubung ke detektor Pola N (n_pattern) & auto-sniper
 * - Gerbang Ketat NO SETUP / WAIT + 1 Arah Bias Terkunci (Zero Fake Signal Fallback)
 * - Data Integrity Timestamp, Live Feed Verification & Source Badge
 * - Hard Risk Lock saat Max SL Harian tercapai + Anti-Revenge Cooldown 20m
 * - Live Running Tracker (SL -> TP3 -> TP2 -> TP1, Manual BE), Manual TP Input/Hit, Cut Now
 * - AI Trade Review & Strategy Performance Lab Audit
 * - Supabase 2-Way Sync, Native Push Alert & Telegram VIP Dispatcher
 */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'liamvtrade_quant_v30_state';
  const NOTIF_QUEUE_KEY = 'liamvtrade_notif_queue_v2';
  const DEFAULT_SB_URL = 'https://zslntgghkdvhtfofnzxq.supabase.co';
  const DEFAULT_SB_KEY = 'sb_publishable_q5L3wJ7V78z0jN52V2uL9A_V2s5r0_p';

  const DEFAULT_SOP_ITEMS = [
    { id: 'sop-1', text: 'Struktur HTF (H1/H4) jelas & searah bias POI', checked: false },
    { id: 'sop-2', text: 'Likuiditas (EQH/EQL/Session High-Low) sudah tersapu / terpetakan', checked: false },
    { id: 'sop-3', text: 'Berada dalam Killzone aktif atau Zona Discount/Premium valid', checked: false },
    { id: 'sop-4', text: 'Tidak ada rilis News High Impact ±30 menit (News Shield aman)', checked: false },
    { id: 'sop-5', text: 'Risiko per trade sesuai batas akun & tidak sedang revenge trade', checked: false }
  ];

  const DEFAULT_ACCOUNTS = [
    {
      id: 'acc-bf-4',
      name: 'BrightFunded #4',
      firm: 'BrightFunded',
      balance: 1000,
      equity: 984.94,
      riskPct: 0.4,
      maxLot: 0.15,
      dailyDdPct: 4,
      maxDdPct: 8,
      targetPct: 8,
      minBuffer: 25,
      maxEntry: 2,
      maxSl: 2,
      curEntry: 0,
      curSl: 0,
      winrate: 74,
      myfxbookId: '',
      notes: 'Jaga daily loss di bawah 4% dan hindari overtrade saat sesi sepi.'
    },
    {
      id: 'acc-5ers-1',
      name: 'The5ers #1',
      firm: 'The5ers',
      balance: 5000,
      equity: 5185.40,
      riskPct: 0.5,
      maxLot: 0.50,
      dailyDdPct: 4,
      maxDdPct: 8,
      targetPct: 8,
      minBuffer: 100,
      maxEntry: 2,
      maxSl: 2,
      curEntry: 0,
      curSl: 0,
      winrate: 76,
      myfxbookId: '',
      notes: 'Fokus setup High Confluence dengan RR minimal 1:2.'
    },
    {
      id: 'acc-prop-2',
      name: 'Propanium #2',
      firm: 'Propanium',
      balance: 10000,
      equity: 10279.30,
      riskPct: 0.5,
      maxLot: 1.00,
      dailyDdPct: 4,
      maxDdPct: 8,
      targetPct: 10,
      minBuffer: 200,
      maxEntry: 2,
      maxSl: 2,
      curEntry: 0,
      curSl: 0,
      winrate: 72,
      myfxbookId: '',
      notes: 'Disiplin maksimal 2 entry per hari pada Killzone London/NY.'
    }
  ];

  function getTfConfig(tf) {
    const methods = global.LiamMethods || {};
    const table = methods.TF_SPECS || methods.TF_CONFIG || methods.TF_MULTIPLIERS || {};
    return table[tf] || table.M15 || { atrMult: 0.8, expiryMin: 45, label: tf || 'M15' };
  }

  function getPairSpecSafe(pair) {
    const sym = String(pair || 'XAUUSD').toUpperCase();
    const methods = global.LiamMethods || {};
    if (methods.PAIR_SPECS && methods.PAIR_SPECS[sym]) {
      return methods.PAIR_SPECS[sym];
    }
    if (typeof methods.getPairSpec === 'function') {
      const spec = methods.getPairSpec(sym);
      if (spec) return spec;
    }
    const fallback = {
      XAUUSD: { decimals: 2, pipSize: 0.1, pipValuePerLot: 10 },
      US100: { decimals: 2, pipSize: 1.0, pipValuePerLot: 1 },
      BTCUSDT: { decimals: 2, pipSize: 1.0, pipValuePerLot: 1 },
      EURUSD: { decimals: 5, pipSize: 0.0001, pipValuePerLot: 10 }
    };
    return fallback[sym] || fallback.XAUUSD;
  }

  function formatPriceSafe(pair, val) {
    const sym = String(pair || 'XAUUSD').toUpperCase();
    const methods = global.LiamMethods || {};
    if (typeof methods.formatPrice === 'function') {
      const out = methods.formatPrice(sym, val);
      if (out && out !== '--') return out;
    }
    const spec = getPairSpecSafe(sym);
    if (!Number.isFinite(Number(val))) return '--';
    return Number(val).toFixed(spec.decimals);
  }

  function getWibDateKey() {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    const wib = new Date(utcMs + 7 * 3600000);
    const y = wib.getFullYear();
    const m = String(wib.getMonth() + 1).padStart(2, '0');
    const d = String(wib.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function sanitizeOffsets(rawOffsets, baseOffsets) {
    const merged = { ...baseOffsets, ...(rawOffsets || {}) };
    return {
      XAUUSD: Number.isFinite(Number(merged.XAUUSD)) ? Number(merged.XAUUSD) : 0,
      US100: Number.isFinite(Number(merged.US100)) ? Number(merged.US100) : 0,
      BTCUSDT: Number.isFinite(Number(merged.BTCUSDT)) ? Number(merged.BTCUSDT) : 0,
      EURUSD: Number.isFinite(Number(merged.EURUSD)) ? Number(merged.EURUSD) : 0
    };
  }

  function createInitialState() {
    const nowTs = Date.now();
    return {
      theme: 'dark',
      activeTab: 'beranda',
      activeAccountId: 'acc-bf-4',
      weekendBtcMode: false,
      cooldownUntilMs: 0,
      lastResetDateWib: getWibDateKey(),

      flags: {
        newsShield: true,
        newsLockWarning: true,
        mondayFilter: false,
        morningFilter: false,
        signalAlert: true,
        newsSniper: false,
        requireSop100: false,
        blockOnCooldown: true,
        strictNoSetup: true
      },

      broadcastMessage: '',
      broadcastDismissed: false,
      memberCodes: [],

      config: {
        engineMasterActive: true,
        tdApiKey: '',
        sbUrl: DEFAULT_SB_URL,
        sbKey: DEFAULT_SB_KEY,
        tgToken: '',
        tgChatId: '',
        tgAutoSignal: true,
        tgAutoNews: true,
        tgAutoResult: true,
        spreadPips: {},
        minScore: 5,
        newsPushVeryHigh: false,
        newsPushLeadMin: 15,
        dataSaver: false
      },
      positionCalc: {},
      lastJournalReminderWeek: '',

      prices: {
        XAUUSD: null,
        US100: null,
        BTCUSDT: null,
        EURUSD: null
      },
      priceOffsets: {
        XAUUSD: 0,
        US100: 0,
        BTCUSDT: 0,
        EURUSD: 0
      },
      priceSourceLabel: 'Belum Ada Feed Live',
      feedVerifiedLive: false,
      lastPriceSyncMs: 0,
      tdQuotaUsed: 0,

      signal: {
        pair: 'XAUUSD',
        timeframe: 'M15',
        method: 'auto',
        scanSeed: 1,
        expiryEndMs: nowTs + 45 * 60000,
        showStandardFormat: false,
        showPoiEducation: false,
        manualRunningTpInput: ''
      },

      chart: {
        pair: 'XAUUSD',
        interval: '15',
        lastScanText: ''
      },

      news: {
        period: 'today',
        impact: 'all',
        pair: 'ALL',
        currency: 'ALL',
        wire: []
      },

      sopItems: JSON.parse(JSON.stringify(DEFAULT_SOP_ITEMS)),
      accounts: JSON.parse(JSON.stringify(DEFAULT_ACCOUNTS)),

      recapPeriod: 'today',
      logSubTab: 'signals',
      logStatusFilter: 'all',
      logPairFilter: 'ALL',
      tradeLogs: [],
      notifiedEventKeys: {}
    };
  }

  let state = loadState();
  let currentSignalObj = null;
  let lastAutoSentSignalKey = '';
  let lastAutoSentSignalTimeMs = 0;
  let lastAutoSentNewsKey = '';
  let isFlushingNotifQueue = false;
  const AUTO_TELEGRAM_COOLDOWN_MS = 10 * 60000;

  // Gerbang skor mengikuti config pengguna, lantai 4, bawaan 5.
  // Label kelompok jujur dari uji awal BTC: skor belum terkalibrasi
  // sebagai keyakinan; 7+ tidak diklaim paling yakin.
  const SCORE_CALIBRATION_NOTE =
    'Kalibrasi skor masih diuji dari jurnal; skor tinggi belum tentu paling yakin.';
  function scoreGateValue() {
    const v = Number(typeof state !== 'undefined' && state && state.config && state.config.minScore);
    return Math.min(10, Math.max(4, Number.isFinite(v) ? v : 5));
  }
  function scoreGroupLabel(score) {
    const s = Number(score);
    if (!Number.isFinite(s)) return 'Tanpa skor';
    if (s < 5) return 'Di bawah 5 (belum terbukti)';
    if (s < 6) return 'Sedang';
    if (s < 7) return 'Kuat (terbaik di uji awal)';
    return 'Skor tinggi (belum terbukti di uji awal)';
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('liamvtrade_quant_v29_state');
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      const base = createInitialState();

      const rawPrices = parsed.prices || {};
      const cleanPrices = {
        XAUUSD: Number.isFinite(Number(rawPrices.XAUUSD)) && Number(rawPrices.XAUUSD) > 0 ? Number(rawPrices.XAUUSD) : null,
        US100: Number.isFinite(Number(rawPrices.US100)) && Number(rawPrices.US100) > 0 ? Number(rawPrices.US100) : null,
        BTCUSDT: Number.isFinite(Number(rawPrices.BTCUSDT)) && Number(rawPrices.BTCUSDT) > 0 ? Number(rawPrices.BTCUSDT) : null,
        EURUSD: Number.isFinite(Number(rawPrices.EURUSD)) && Number(rawPrices.EURUSD) > 0 ? Number(rawPrices.EURUSD) : null
      };

      const lastSync = Number(parsed.lastPriceSyncMs);
      const safeSyncMs = Number.isFinite(lastSync) && lastSync > 0 ? lastSync : 0;
      const verifiedLive = Boolean(parsed.feedVerifiedLive) && safeSyncMs > 0;

      const mergedFlags = { ...base.flags, ...(parsed.flags || {}) };
      delete mergedFlags.engineMasterActive;

      const parsedConfig = parsed.config || {};
      const masterActive =
        typeof parsedConfig.engineMasterActive === 'boolean'
          ? parsedConfig.engineMasterActive
          : typeof parsed.flags?.engineMasterActive === 'boolean'
          ? parsed.flags.engineMasterActive
          : true;

      const mergedConfig = {
        ...base.config,
        ...parsedConfig,
        engineMasterActive: masterActive,
        minScore: Math.min(10, Math.max(4,
          Number.isFinite(Number(parsedConfig.minScore)) ? Number(parsedConfig.minScore) : 5))
      };

      return {
        ...base,
        ...parsed,
        weekendBtcMode: false,
        lastPriceSyncMs: safeSyncMs,
        feedVerifiedLive: verifiedLive,
        priceSourceLabel: verifiedLive
          ? (parsed.priceSourceLabel || 'Live Feed')
          : (safeSyncMs > 0 ? (parsed.priceSourceLabel || 'Cached Feed') : 'Belum Ada Feed Live'),
        flags: mergedFlags,
        config: mergedConfig,
        prices: cleanPrices,
        priceOffsets: sanitizeOffsets(parsed.priceOffsets, base.priceOffsets),
        signal: { ...base.signal, ...(parsed.signal || {}) },
        chart: { ...base.chart, ...(parsed.chart || {}) },
        news: { ...base.news, ...(parsed.news || {}) },
        sopItems: Array.isArray(parsed.sopItems) && parsed.sopItems.length > 0 ? parsed.sopItems : base.sopItems,
        accounts: Array.isArray(parsed.accounts) && parsed.accounts.length > 0 ? parsed.accounts : base.accounts,
        tradeLogs: Array.isArray(parsed.tradeLogs)
          ? parsed.tradeLogs.map((t) => ({ taken: true, ...t }))
          : [],
        positionCalc: parsed.positionCalc && typeof parsed.positionCalc === 'object' ? parsed.positionCalc : {},
        lastJournalReminderWeek: parsed.lastJournalReminderWeek || '',
        notifiedEventKeys: parsed.notifiedEventKeys && typeof parsed.notifiedEventKeys === 'object' ? parsed.notifiedEventKeys : {}
      };
    } catch (_) {
      return createInitialState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function loadNotifQueue() {
    try {
      const raw = localStorage.getItem(NOTIF_QUEUE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveNotifQueue(queue) {
    try {
      localStorage.setItem(NOTIF_QUEUE_KEY, JSON.stringify(queue.slice(-40)));
    } catch (_) {}
  }

  function stripHtmlToPlain(htmlText) {
    return String(htmlText || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function triggerNativePushAlert(title, body, dedupeKey = '') {
    if (!state.flags.signalAlert) return;
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    if (dedupeKey) {
      const prevTs = Number(state.notifiedEventKeys[dedupeKey]) || 0;
      if (Date.now() - prevTs < 3 * 60 * 1000) return;
      state.notifiedEventKeys[dedupeKey] = Date.now();
      saveState();
    }

    try {
      new Notification(title, {
        body: String(body || '').slice(0, 180),
        icon: './icon-192.png',
        tag: dedupeKey || undefined
      });
    } catch (_) {}
  }

  function enqueueNotificationJob({ dedupeKey = '', cooldownMs = 5 * 60 * 1000, tgHtml = '', pushTitle = '', pushBody = '' }) {
    const now = Date.now();
    if (dedupeKey) {
      const lastSent = Number(state.notifiedEventKeys[dedupeKey]) || 0;
      if (now - lastSent < cooldownMs) return;
    }

    if (pushTitle && pushBody) {
      triggerNativePushAlert(pushTitle, pushBody, dedupeKey);
    }

    if (tgHtml) {
      const q = loadNotifQueue();
      const exists = q.some((item) => item.dedupeKey && dedupeKey && item.dedupeKey === dedupeKey);
      if (!exists) {
        q.push({
          id: 'nq-' + now + '-' + Math.random().toString(36).slice(2, 6),
          dedupeKey,
          tgHtml,
          createdAt: now,
          attempts: 0
        });
        saveNotifQueue(q);
      }
      flushNotificationQueue(false);
    }
  }

  async function flushNotificationQueue(showFeedback = false) {
    if (isFlushingNotifQueue) return;
    isFlushingNotifQueue = true;

    try {
      const queue = loadNotifQueue();
      if (queue.length === 0) return;

      const remaining = [];
      let sentCount = 0;

      for (const job of queue) {
        if (Date.now() - Number(job.createdAt || 0) > 24 * 3600 * 1000) {
          continue;
        }
        const ok = await dispatchTelegramMessage(job.tgHtml, false, true);
        if (ok) {
          sentCount += 1;
          if (job.dedupeKey) {
            state.notifiedEventKeys[job.dedupeKey] = Date.now();
          }
        } else {
          job.attempts = (Number(job.attempts) || 0) + 1;
          remaining.push(job);
        }
      }

      saveNotifQueue(remaining);
      if (sentCount > 0) {
        saveState();
        if (showFeedback) {
          showToast(`📨 ${sentCount} notifikasi antrean terkirim ke Telegram!`, 'success');
        }
      }
    } finally {
      isFlushingNotifQueue = false;
    }
  }

  function emptyState(title, body, icon) {
    return global.olfEmpty ? global.olfEmpty(title, body, icon)
      : '<div class="olf-empty"><div class="olf-empty-title">' + title + '</div><p class="olf-empty-body">' + (body || '') + '</p></div>';
  }
  function skeletonState(rows, label) {
    return global.olfSkeleton ? global.olfSkeleton(rows, label) : '<div class="olf-skel-wrap">' + (label || 'Memuat…') + '</div>';
  }

  function showToast(message, tone = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const palette = {
      info: 'bg-slate-900/95 border-sky-400/50 text-sky-200',
      success: 'bg-emerald-950/95 border-emerald-400/50 text-emerald-200',
      warn: 'bg-amber-950/95 border-amber-400/50 text-amber-200',
      error: 'bg-rose-950/95 border-rose-400/50 text-rose-200'
    };

    // Batasi tumpukan toast agar tidak menutupi header/konten; yang tertua
    // dibuang, toast bisa diketuk untuk ditutup, error tampil lebih lama.
    while (container.children.length >= 3) container.firstElementChild.remove();
    const el = document.createElement('div');
    el.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    el.title = 'Ketuk untuk menutup';
    el.style.pointerEvents = 'auto';
    el.style.cursor = 'pointer';
    el.className = `px-3.5 py-2.5 rounded-xl border text-xs font-semibold shadow-xl backdrop-blur-md transition-all flex items-center gap-2 ${palette[tone] || palette.info}`;
    const cleanMsg = String(message).replace(/^[\s\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]+/u, '');
    const toneIcon = { success: 'check', warn: 'warn', error: 'stop', info: 'info' }[tone] || 'info';
    el.innerHTML = (global.olfIcon ? global.olfIcon(toneIcon) : '') + '<span></span>';
    el.querySelector('span').textContent = cleanMsg;
    container.appendChild(el);

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return; dismissed = true;
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      setTimeout(() => el.remove(), 220);
    };
    el.addEventListener('click', dismiss);
    setTimeout(dismiss, tone === 'error' ? 5200 : 3000);
  }

  let modalReturnFocus = null;
  function syncModalScrollLock() {
    // Hanya modal yang benar-benar terlihat yang boleh mengunci scroll;
    // sisa lock dari sesi/modal lama tidak boleh membuat halaman macet.
    const anyOpen = Array.from(document.querySelectorAll('[id^="modal-"], #news-detail-modal, #custom-option-sheet'))
      .some((m) => !m.classList.contains('hidden') && getComputedStyle(m).display !== 'none');
    document.documentElement.style.overflow = anyOpen ? 'hidden' : '';
    document.body.style.overflow = anyOpen ? 'hidden' : '';
  }
  // Bersihkan lock tertinggal saat aplikasi dibuka/kembali terlihat.
  document.addEventListener('DOMContentLoaded', syncModalScrollLock);
  window.addEventListener('pageshow', syncModalScrollLock);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncModalScrollLock(); });
  function openModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    modalReturnFocus = document.activeElement;
    m.classList.remove('hidden');
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    syncModalScrollLock();
    const first = m.querySelector('button'); // fokus tombol tutup, bukan input (hindari keyboard langsung naik)
    if (first) setTimeout(() => { try { first.focus({ preventScroll: true }); } catch (_) {} }, 60);
  }

  function closeModal(id) {
    const m = document.getElementById(id);
    if (m) m.classList.add('hidden');
    syncModalScrollLock();
    if (modalReturnFocus && modalReturnFocus.focus) {
      try { modalReturnFocus.focus({ preventScroll: true }); } catch (_) {}
      modalReturnFocus = null;
    }
  }
  // Ketuk latar / Escape menutup modal teratas; halaman di belakang terkunci.
  document.addEventListener('click', (e) => {
    const m = e.target && e.target.id && /^modal-/.test(e.target.id) ? e.target : null;
    if (m && !m.classList.contains('hidden')) closeModal(m.id);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = document.querySelectorAll('[id^="modal-"]:not(.hidden)');
    if (open.length) closeModal(open[open.length - 1].id);
    else if (typeof closeNewsEventDetail === 'function') closeNewsEventDetail();
  });

  function fallbackCopy(text, label) {
    try {
      const ta = document.createElement('textarea');
      ta.value = String(text);
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '0';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) {
        showToast(`${label} disalin: ${text}`, 'success');
      } else {
        showToast('Gagal menyalin otomatis', 'error');
      }
    } catch (_) {
      showToast('Gagal menyalin otomatis', 'error');
    }
  }

  function copyTextValue(text, label = 'Nilai') {
    const safeText = text === undefined || text === null ? '' : String(text).trim();
    if (!safeText || safeText === '--') {
      showToast(`${label} belum tersedia untuk disalin`, 'warn');
      return;
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(safeText).then(
        () => showToast(`${label} disalin: ${safeText}`, 'success'),
        () => fallbackCopy(safeText, label)
      );
    } else {
      fallbackCopy(safeText, label);
    }
  }

  function applyTheme() {
    const htmlEl = document.documentElement;
    const btn = document.getElementById('btn-theme-toggle');
    if (state.theme === 'light') {
      htmlEl.classList.remove('dark');
      if (btn) btn.innerHTML = global.olfIcon ? global.olfIcon('moon') : 'Gelap';
    } else {
      htmlEl.classList.add('dark');
      if (btn) btn.innerHTML = global.olfIcon ? global.olfIcon('sun') : 'Terang';
    }
  }

  function toggleThemeMode() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    saveState();
    if (state.activeTab === 'chart') {
      renderTradingViewChart(state.chart.pair);
      scanChartStructure(false);
    }
    showToast(`Mode tampilan diubah ke ${state.theme === 'dark' ? 'Dark Mode' : 'Light Mode'}`, 'info');
  }

  const tabScrollMemory = {};
  function switchMainTab(tabName) {
    const prevTab = state.activeTab;
    if (prevTab && prevTab !== tabName) tabScrollMemory[prevTab] = window.scrollY || 0;
    state.activeTab = tabName;
    saveState();
    loadBackgroundSnapshot(false);

    document.querySelectorAll('.tab-pane').forEach((pane) => {
      pane.classList.toggle('active', pane.id === `tab-${tabName}`);
    });

    document.querySelectorAll('.nav-item-btn').forEach((btn) => {
      const target = btn.getAttribute('data-nav');
      const isCenter = target === 'signals';
      if (isCenter) {
        btn.classList.toggle('ring-2', tabName === 'signals');
        btn.classList.toggle('ring-white', tabName === 'signals');
      } else {
        btn.classList.toggle('text-sky-400', target === tabName);
        btn.classList.toggle('text-slate-400', target !== tabName);
      }
    });

    if (tabName === 'chart') {
      const sel = document.getElementById('chart-pair-select');
      if (sel) sel.value = state.chart.pair;
      renderTfFavorites();
      renderTradingViewChart(state.chart.pair);
      if (typeof renderMultiChart === 'function') renderMultiChart();
      scanChartStructure(false);
    } else if (tabName === 'news') {
      // TTL adaptif di news.js yang menentukan perlu fetch atau cukup cache.
      syncNewsEngine(false);
    } else if (tabName === 'signals') {
      renderSignalHistory();
      renderWorkerActiveSignals();
      recalculateAndRenderSignal(false);
      renderWorkerActiveSignals();
      renderPerformanceAndLogs();
    } else if (tabName === 'beranda') {
      renderHomeSection();
    } else if (tabName === 'profil') {
      populateProfileInputs();
    }

    if (global.LiamIntelligence && typeof global.LiamIntelligence.animateActiveTab === 'function') {
      global.LiamIntelligence.animateActiveTab(tabName);
    }
    // Kembali ke posisi terakhir tab itu; tab yang belum pernah dibuka
    // mulai dari atas (bukan sisa scroll tab sebelumnya di tengah halaman).
    if (prevTab !== tabName) {
      const y = tabScrollMemory[tabName] || 0;
      requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'auto' }));
    }
  }
  // Ketuk tab yang sedang aktif = kembali ke atas halaman tab itu.
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-rd-nav]') : null;
    if (b && b.getAttribute('data-rd-nav') === state.activeTab) {
      tabScrollMemory[state.activeTab] = 0;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  function getWibContextSafe() {
    if (global.LiamMethods && typeof global.LiamMethods.getWibContext === 'function') {
      return global.LiamMethods.getWibContext();
    }
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    const wib = new Date(utcMs + 7 * 3600000);
    return {
      wib,
      hour: wib.getHours(),
      minute: wib.getMinutes(),
      day: wib.getDay(),
      isWeekend: wib.getDay() === 0 || wib.getDay() === 6
    };
  }

  function updateClockAndSessions() {
    const ctx = getWibContextSafe();
    const wib = ctx.wib;

    const daysId = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const dayName = daysId[wib.getDay()];
    const hh = String(wib.getHours()).padStart(2, '0');
    const mm = String(wib.getMinutes()).padStart(2, '0');
    const ss = String(wib.getSeconds()).padStart(2, '0');

    const clockEl = document.getElementById('header-wib-clock');
    if (clockEl) clockEl.textContent = `${dayName}, ${hh}:${mm}:${ss} WIB`;

    const dateKey = getWibDateKey();
    if (ctx.hour === 5 && ctx.minute === 0 && state.lastResetDateWib !== dateKey) {
      state.lastResetDateWib = dateKey;
      resetAllAccountsDailyTrackers(true);
    }

    const weekendBtn = document.getElementById('btn-weekend-btc');
    if (weekendBtn) {
      weekendBtn.textContent = state.weekendBtcMode ? 'Weekend BTC: ON' : 'Weekend BTC: OFF';
      weekendBtn.className = state.weekendBtcMode
        ? 'px-2.5 py-1 rounded-full text-[10px] font-bold border border-amber-400/50 bg-amber-500/20 text-amber-200 transition'
        : 'px-2.5 py-1 rounded-full text-[10px] font-bold border border-slate-700 bg-slate-800/80 text-slate-300 transition';
    }

    // P1: jam sesi dari zona asli London/New York (ikut DST), bukan hardcode WIB.
    const tzHour = (tz) => {
      try {
        return Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hour12: false }).format(new Date())) % 24;
      } catch (_) { return -1; }
    };
    const londonHour = tzHour('Europe/London');
    const nyHour = tzHour('America/New_York');

    const badgeEl = document.getElementById('session-badge');
    const titleEl = document.getElementById('session-title');
    const descEl = document.getElementById('session-desc');
    const tipEl = document.getElementById('session-action-tip');
    const nextKzEl = document.getElementById('next-kz-countdown');

    if (ctx.isWeekend && state.weekendBtcMode) {
      if (badgeEl) badgeEl.textContent = 'WEEKEND BTC';
      if (titleEl) titleEl.textContent = 'Crypto Weekend Liquidity Session';
      if (descEl) descEl.textContent = 'Pasar forex & indeks tutup akhir pekan; fokus pada likuiditas BTCUSDT, Equal High/Low, dan Order Block H1/M15.';
      if (tipEl) tipEl.textContent = 'Pantau sweep range weekend pada BTCUSDT';
      if (nextKzEl) nextKzEl.textContent = 'Senin 05:00 WIB';
    } else if (londonHour >= 7 && londonHour < 11) {
      if (badgeEl) badgeEl.textContent = 'LONDON KZ';
      if (titleEl) titleEl.textContent = 'London Killzone & Judas Swing';
      if (descEl) descEl.textContent = 'Sesi pembukaan Eropa dengan potensi manipulasi awal (Judas Swing) menyapu High/Low Asia sebelum ekspansi tren.';
      if (tipEl) tipEl.textContent = 'Waspadai fakeout Asia High/Low & cari MSS M15';
      if (nextKzEl) nextKzEl.textContent = formatCountdownToHour(wib, 19);
    } else if (nyHour >= 7 && nyHour < 11) {
      if (badgeEl) badgeEl.textContent = 'NEW YORK KZ';
      if (titleEl) titleEl.textContent = 'New York AM Killzone (Prime)';
      if (descEl) descEl.textContent = 'Volatilitas tertinggi XAUUSD, US100, dan EURUSD. Likuiditas institusional aktif penuh dan sering mengejar target harian.';
      if (tipEl) tipEl.textContent = 'Eksekusi POI diskon/premium terbaik (Max 2 setup)';
      if (nextKzEl) nextKzEl.textContent = 'Killzone Aktif';
    } else if (nyHour >= 13 && nyHour < 17) {
      if (badgeEl) badgeEl.textContent = 'NY PM / CLOSE';
      if (titleEl) titleEl.textContent = 'New York PM Re-Distribution';
      if (descEl) descEl.textContent = 'Fase konsolidasi atau kelanjutan tren akhir sesi Amerika. Hindari entry terburu-buru menjelang penutupan harian.';
      if (tipEl) tipEl.textContent = 'Amankan profit / trailing ke breakeven';
      if (nextKzEl) nextKzEl.textContent = formatCountdownToHour(wib, 13);
    } else if (ctx.hour >= 5 && ctx.hour < 13) {
      if (badgeEl) badgeEl.textContent = 'ASIA RANGE';
      if (titleEl) titleEl.textContent = 'Asia Accumulation Range';
      if (descEl) descEl.textContent = 'Pembentukan Asia High & Asia Low sebagai kolam likuiditas (liquidity pool) untuk sesi London.';
      if (tipEl) tipEl.textContent = 'Tandai High/Low Asia untuk Judas Swing';
      if (nextKzEl) nextKzEl.textContent = formatCountdownToHour(wib, 13);
    } else {
      if (badgeEl) badgeEl.textContent = 'TRANSITION';
      if (titleEl) titleEl.textContent = 'Pre-Killzone Consolidation';
      if (descEl) descEl.textContent = 'Masa transisi antar sesi global. Tunggu struktur yang jelas dan hindari entry di tengah range sempit.';
      if (tipEl) tipEl.textContent = 'Siapkan watchlist POI & cek jadwal News';
      if (nextKzEl) nextKzEl.textContent = formatCountdownToHour(wib, ctx.hour < 13 ? 13 : 19);
    }

    updateCooldownTicker();
    updateSignalExpiryTicker();
    renderNewsLockWarning();
    updateFeedIntegrityStrip();
  }

  function formatCountdownToHour(wibNow, targetHour) {
    const target = new Date(wibNow.getTime());
    target.setHours(targetHour, 0, 0, 0);
    if (target.getTime() <= wibNow.getTime()) {
      target.setDate(target.getDate() + 1);
    }
    const diffMin = Math.max(1, Math.round((target.getTime() - wibNow.getTime()) / 60000));
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    return `Next KZ: ${h}j ${m}m`;
  }

  function toggleWeekendBtcMode() {
    state.weekendBtcMode = !state.weekendBtcMode;
    if (state.weekendBtcMode) {
      selectSignalPair('BTCUSDT');
    }
    saveState();
    updateClockAndSessions();
    showToast(`Weekend BTC Mode: ${state.weekendBtcMode ? 'AKTIF' : 'NONAKTIF'}`, 'info');
  }

  function triggerAntiRevengeCooldown(minutes = 20) {
    state.cooldownUntilMs = Date.now() + minutes * 60000;
    saveState();
    updateCooldownTicker();
    showToast(`🧊 Cooldown ${minutes} menit aktif untuk mencegah revenge trade!`, 'warn');
  }

  function clearCooldownManual() {
    state.cooldownUntilMs = 0;
    saveState();
    updateCooldownTicker();
    showToast('Cooldown dilewati secara manual.', 'info');
  }

  function updateCooldownTicker() {
    const banner = document.getElementById('cooldown-banner');
    const timerText = document.getElementById('cooldown-timer-text');
    if (!banner || !timerText) return;

    const remMs = state.cooldownUntilMs - Date.now();
    if (remMs > 0) {
      banner.classList.remove('hidden');
      const totalSec = Math.ceil(remMs / 1000);
      const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
      const secs = String(totalSec % 60).padStart(2, '0');
      timerText.textContent = `${mins}:${secs}`;
    } else {
      if (state.cooldownUntilMs !== 0) {
        state.cooldownUntilMs = 0;
        saveState();
      }
      banner.classList.add('hidden');
    }
  }

  function evaluateHardRiskLock() {
    const acc = getActiveAccount();
    if (!acc) return { locked: false, reason: '' };

    const curSl = Number(acc.curSl) || 0;
    const maxSl = Number(acc.maxSl) || 2;
    const curEntry = Number(acc.curEntry) || 0;
    const maxEntry = Number(acc.maxEntry) || 2;
    const bal = Number(acc.balance) || 1000;
    const eq = Number(acc.equity) || bal;
    const dailyDdDollar = (bal * (Number(acc.dailyDdPct) || 4)) / 100;
    const drawdownUsed = Math.max(0, bal - eq);

    if (curSl >= maxSl) {
      return {
        locked: true,
        reason: `Max SL Harian (${curSl}/${maxSl}) pada akun ${acc.name} telah tercapai. Eksekusi dikunci otomatis hingga reset 05:00 WIB.`
      };
    }
    if (drawdownUsed >= dailyDdDollar * 0.9) {
      return {
        locked: true,
        reason: `Drawdown akun ${acc.name} ($${drawdownUsed.toFixed(2)}) mendekati batas Daily DD $${dailyDdDollar.toFixed(2)}.`
      };
    }
    if (curEntry >= maxEntry) {
      return {
        locked: false,
        warningOnly: true,
        reason: `Kuota Max Entry Harian (${curEntry}/${maxEntry}) penuh.`
      };
    }
    return { locked: false, reason: '' };
  }

  function getCalibratedPrice(pair) {
    const sym = String(pair || 'XAUUSD').toUpperCase();
    const rawNum = Number(state.prices[sym]);
    if (!Number.isFinite(rawNum) || rawNum <= 0) return null;
    const offset = Number(state.priceOffsets[sym]) || 0;
    const spec = getPairSpecSafe(sym);
    return Number((rawNum + offset).toFixed(spec.decimals));
  }

  function openCalibrationModal(pairOverride = null) {
    const pair = String(pairOverride || state.signal?.pair || 'XAUUSD').toUpperCase();
    const spec = getPairSpecSafe(pair);
    const raw = Number(state.prices[pair]);
    const hasRaw = Number.isFinite(raw) && raw > 0;
    const offset = Number(state.priceOffsets[pair]) || 0;
    const calibrated = getCalibratedPrice(pair);

    setText('cal-pair-name', pair);
    setText('cal-raw-price', hasRaw ? formatPriceSafe(pair, raw) : '--');
    setText('cal-current-offset', `${offset >= 0 ? '+' : ''}${offset.toFixed(spec.decimals)}`);
    setVal('cal-broker-price-input', calibrated !== null ? formatPriceSafe(pair, calibrated) : '');

    const acc = getActiveAccount();
    const lotBox = document.getElementById('cal-lot-breakdown');
    if (lotBox && acc) {
      const riskDollar = ((Number(acc.equity) || Number(acc.balance) || 1000) * (Number(acc.riskPct) || 0.4)) / 100;
      lotBox.innerHTML = `
        <div class="font-bold text-slate-200">Kalkulator Risiko Akun (${escapeHtml(acc.name)}):</div>
        <div>Ekuitas: <strong class="text-white">$${Number(acc.equity).toFixed(2)}</strong> • Risk/Trade: <strong class="text-cyan-300">${acc.riskPct}% ($${riskDollar.toFixed(2)})</strong></div>
        <div>Hard Max Lot: <strong class="text-amber-300">${acc.maxLot} lot</strong> • Pip Value: <strong>$${spec.pipValuePerLot}/lot</strong></div>
      `;
    }
    openModal('modal-calibration');
  }

  function applyBrokerPriceCalibration() {
    const pair = String(document.getElementById('cal-pair-name')?.textContent || state.signal?.pair || 'XAUUSD').toUpperCase();
    const spec = getPairSpecSafe(pair);
    const raw = Number(state.prices[pair]);
    const brokerPx = Number(String(document.getElementById('cal-broker-price-input')?.value ?? '').replace(',', '.'));

    if (!Number.isFinite(raw) || raw <= 0) {
      showToast(`Belum ada harga dasar ${pair} dari feed untuk dikalibrasi.`, 'warn');
      return;
    }

    if (!Number.isFinite(brokerPx) || brokerPx <= 0) {
      showToast('Masukkan harga broker yang valid (> 0)', 'warn');
      return;
    }

    const offset = Number((brokerPx - raw).toFixed(spec.decimals));
    state.priceOffsets[pair] = offset;
    if (global.LiamMethods && typeof global.LiamMethods.clearLockedSignal === 'function') {
      global.LiamMethods.clearLockedSignal();
    }
    saveState();
    closeModal('modal-calibration');
    renderPriceDisplays();
    recalculateAndRenderSignal(false);
    evaluateActiveTradesAgainstLivePrices();
    showToast(`Kalibrasi ${pair} dikunci (Offset: ${offset >= 0 ? '+' : ''}${offset.toFixed(spec.decimals)})`, 'success');
  }

  function resetBrokerPriceCalibration(pairOverride = null) {
    const pair = String(pairOverride || document.getElementById('cal-pair-name')?.textContent || state.signal?.pair || 'XAUUSD').toUpperCase();
    const spec = getPairSpecSafe(pair);
    const raw = Number(state.prices[pair]);
    state.priceOffsets[pair] = 0;
    if (global.LiamMethods && typeof global.LiamMethods.clearLockedSignal === 'function') {
      global.LiamMethods.clearLockedSignal();
    }
    setVal('cal-broker-price-input', Number.isFinite(raw) && raw > 0 ? formatPriceSafe(pair, raw) : '');
    setText('cal-current-offset', (0).toFixed(spec.decimals));
    saveState();
    renderPriceDisplays();
    recalculateAndRenderSignal(false);
    evaluateActiveTradesAgainstLivePrices();
    showToast(`Offset kalibrasi ${pair} direset ke 0`, 'info');
  }

  function updateFeedIntegrityStrip() {
    const sourceEl = document.getElementById('header-feed-source');
    const tsEl = document.getElementById('header-feed-timestamp');
    const badgeEl = document.getElementById('header-feed-status-badge');

    const lastSync = Number(state.lastPriceSyncMs) || 0;
    const ageSec = lastSync > 0 ? Math.max(0, Math.round((Date.now() - lastSync) / 1000)) : 9999;
    const activePairForBadge = state.signal.pair || 'XAUUSD';
    const quoteKind = (state.pairQuoteKind && state.pairQuoteKind[activePairForBadge]) || '';
    const quoteTs = Number(state.pairQuoteTsMs && state.pairQuoteTsMs[activePairForBadge]) || 0;
    const quoteAgeSec = quoteTs > 0 ? Math.max(0, Math.round((Date.now() - quoteTs) / 1000)) : null;
    const isFresh = quoteKind === 'LIVE' && quoteAgeSec !== null && quoteAgeSec <= 120;

    if (sourceEl) {
      sourceEl.textContent = `Sumber: ${state.priceSourceLabel || 'Belum Ada Feed Live'}`;
    }

    if (tsEl) {
      if (lastSync > 0) {
        const d = new Date(lastSync + (new Date().getTimezoneOffset() + 420) * 60000);
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        const ss = String(d.getSeconds()).padStart(2, '0');
        tsEl.textContent = `Sync: ${hh}:${mm}:${ss} WIB (${ageSec}d lalu)`;
      } else {
        tsEl.textContent = 'Sync: Belum ada feed live';
      }
    }

    renderBackgroundSnapshotStrip();

    if (badgeEl) {
      if (isFresh) {
        badgeEl.textContent = 'LIVE';
        badgeEl.className = 'px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-mono font-extrabold text-emerald-300';
      } else if (quoteKind === 'REFERENCE') {
        badgeEl.textContent = 'REFERENSI';
        badgeEl.className = 'px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-mono font-extrabold text-sky-300';
      } else if (lastSync > 0) {
        badgeEl.textContent = quoteAgeSec !== null && quoteAgeSec > 120
          ? `DELAYED ${Math.round(quoteAgeSec / 60)}m` : 'DELAYED';
        badgeEl.className = 'px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[9px] font-mono font-extrabold text-amber-300';
      } else {
        badgeEl.textContent = 'NO LIVE FEED';
        badgeEl.className = 'px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-[9px] font-mono font-extrabold text-rose-300';
      }
    }
  }

  function renderPriceDisplays() {
    const xauPrice = getCalibratedPrice('XAUUSD');
    const us100Price = getCalibratedPrice('US100');
    const btcPrice = getCalibratedPrice('BTCUSDT');
    const eurPrice = getCalibratedPrice('EURUSD');

    const headerTicker = document.getElementById('header-ticker-text');
    const feedDot = document.getElementById('header-feed-dot');
    const activePair = state.signal.pair || 'XAUUSD';
    const activeCal = getCalibratedPrice(activePair);

    if (headerTicker) {
      headerTicker.textContent = activeCal !== null
        ? `${activePair} ${formatPriceSafe(activePair, activeCal)}`
        : `${activePair} NO LIVE FEED`;
    }
    if (feedDot) {
      if (!state.config.engineMasterActive) {
        feedDot.className = 'w-2 h-2 rounded-full bg-amber-400';
      } else if (state.feedVerifiedLive) {
        feedDot.className = 'w-2 h-2 rounded-full bg-emerald-400 animate-pulse';
      } else {
        feedDot.className = 'w-2 h-2 rounded-full bg-rose-400';
      }
    }

    const pXau = document.getElementById('pair-btn-price-XAUUSD');
    const pUs = document.getElementById('pair-btn-price-US100');
    const pBtc = document.getElementById('pair-btn-price-BTCUSDT');
    const pEur = document.getElementById('pair-btn-price-EURUSD');

    if (pXau) pXau.textContent = xauPrice !== null ? xauPrice.toFixed(2) : '--';
    if (pUs) pUs.textContent = us100Price !== null ? us100Price.toFixed(2) : '--';
    if (pBtc) pBtc.textContent = btcPrice !== null ? btcPrice.toFixed(2) : '--';
    if (pEur) pEur.textContent = eurPrice !== null ? eurPrice.toFixed(5) : '--';

    const quotaEl = document.getElementById('td-quota-badge');
    if (quotaEl) quotaEl.textContent =
      `Kuota TD tercatat lokal: ${state.tdQuotaUsed || 0} / 800 · est. aplikasi ±52/jam + worker ±10,5/jam`;

    updateFeedIntegrityStrip();
  }

  // P1: BTC real-time via WebSocket Binance (gratis). Harga lain tetap polling.
  let btcWs = null;
  let btcWsRetryMs = 2000;
  let btcWsLastRenderMs = 0;
  function startBtcWebSocket() {
    if (typeof WebSocket === 'undefined') return;
    if (btcWs && (btcWs.readyState === WebSocket.OPEN || btcWs.readyState === WebSocket.CONNECTING)) return;
    try {
      btcWs = new WebSocket('wss://stream.binance.com:9443/ws/btcusdt@miniTicker');
    } catch (_) { return; }
    btcWs.onopen = () => { btcWsRetryMs = 2000; };
    btcWs.onmessage = (ev) => {
      try {
        const d = JSON.parse(ev.data);
        const px = Number(d && d.c);
        if (!Number.isFinite(px) || px <= 0) return;
        state.prices.BTCUSDT = px;
        state.pairFresh = state.pairFresh || {};
        state.pairUpdatedAtMs = state.pairUpdatedAtMs || {};
        const qts = Number(d.E || d.T || Date.now());
        state.pairFresh.BTCUSDT = Date.now() - qts <= 120000;
        state.pairUpdatedAtMs.BTCUSDT = Date.now();
        state.pairQuoteTsMs = state.pairQuoteTsMs || {};
        state.pairQuoteKind = state.pairQuoteKind || {};
        state.pairQuoteTsMs.BTCUSDT = qts;
        state.pairQuoteKind.BTCUSDT = Date.now() - qts <= 120000 ? 'LIVE' : 'DELAYED';
        if (state.signal.pair === 'BTCUSDT') {
          state.feedVerifiedLive = state.pairQuoteKind.BTCUSDT === 'LIVE';
          state.lastPriceSyncMs = Date.now();
          state.priceSourceLabel = 'Binance WebSocket';
        }
        const now = Date.now();
        if (now - btcWsLastRenderMs >= 1000) {
          btcWsLastRenderMs = now;
          renderPriceDisplays();
          pushLivePriceToChart();
        }
      } catch (_) {}
    };
    btcWs.onclose = () => {
      btcWs = null;
      setTimeout(startBtcWebSocket, btcWsRetryMs);
      btcWsRetryMs = Math.min(30000, btcWsRetryMs * 2);
    };
    btcWs.onerror = () => { try { btcWs.close(); } catch (_) {} };
  }

  let priceSyncInFlight = false;
  async function syncLiveMarketPrices(forceShowToast = false) {
    if (priceSyncInFlight) return; // P1: jangan tumpang tindih
    priceSyncInFlight = true;
    try {
      await syncLiveMarketPricesInner(forceShowToast);
    } finally {
      priceSyncInFlight = false;
    }
  }

  async function syncLiveMarketPricesInner(forceShowToast = false) {
    let liveVerified = false;
    let fetchedAtMs = 0;
    let sourceTag = state.lastPriceSyncMs > 0 ? (state.priceSourceLabel || 'Cached Feed') : 'Belum Ada Feed Live';

    try {
      if (global.LiamPriceFeed && typeof global.LiamPriceFeed.fetchAccuratePrices === 'function') {
        const live = await global.LiamPriceFeed.fetchAccuratePrices(state.config.tdApiKey, (tick) => {
          // Tick tercepat langsung tampil, tidak menunggu semua sumber selesai.
          if (!tick || !(Number(tick.price) > 0) || !state.prices.hasOwnProperty(tick.pair)) return;
          state.prices[tick.pair] = Number(tick.price);
          state.pairFresh = state.pairFresh || {};
          state.pairUpdatedAtMs = state.pairUpdatedAtMs || {};
          const tickKind = tick.quoteKind || 'DELAYED';
          state.pairFresh[tick.pair] = tickKind === 'LIVE';
          state.pairUpdatedAtMs[tick.pair] = Number(tick.fetchedAtMs) || Date.now();
          state.pairQuoteTsMs = state.pairQuoteTsMs || {};
          state.pairQuoteKind = state.pairQuoteKind || {};
          state.pairQuoteTsMs[tick.pair] = Number(tick.quoteTsMs) || 0;
          state.pairQuoteKind[tick.pair] = tickKind;
          if (tick.pair === state.signal.pair) {
            state.feedVerifiedLive = tickKind === 'LIVE';
            state.lastPriceSyncMs = state.pairUpdatedAtMs[tick.pair];
            state.priceSourceLabel = tick.source || 'Sumber harga';
          }
          renderPriceDisplays();
          pushLivePriceToChart();
        });
        if (live && typeof live === 'object') {
          let anyPriceInPayload = false;
          if (Number(live.XAUUSD) > 0) { state.prices.XAUUSD = Number(live.XAUUSD); anyPriceInPayload = true; }
          if (Number(live.US100) > 0)  { state.prices.US100 = Number(live.US100);   anyPriceInPayload = true; }
          if (Number(live.BTCUSDT) > 0){ state.prices.BTCUSDT = Number(live.BTCUSDT); anyPriceInPayload = true; }
          if (Number(live.EURUSD) > 0) { state.prices.EURUSD = Number(live.EURUSD); anyPriceInPayload = true; }

          const parsedFetchedAt = Number(live.fetchedAtMs || live.timestampMs || 0);
          state.pairFresh = live.pairFresh || state.pairFresh || {};
          state.pairUpdatedAtMs = live.pairUpdatedAtMs || state.pairUpdatedAtMs || {};
          state.pairQuoteTsMs = live.pairQuoteTsMs || state.pairQuoteTsMs || {};
          state.pairQuoteKind = live.pairQuoteKind || state.pairQuoteKind || {};
          const activeKind = state.pairQuoteKind[state.signal.pair] || '';
          const activeQuoteAge = Number(state.pairQuoteTsMs[state.signal.pair]) > 0
            ? Date.now() - Number(state.pairQuoteTsMs[state.signal.pair]) : Infinity;
          liveVerified = Boolean(activeKind === 'LIVE' && activeQuoteAge <= 120000 && anyPriceInPayload);
          if (liveVerified) {
            fetchedAtMs = parsedFetchedAt > 0 ? parsedFetchedAt : Date.now();
            if (live.source) sourceTag = String(live.source);
          } else if (live.source && state.lastPriceSyncMs === 0) {
            sourceTag = `${String(live.source)} (Unverified)`;
          }
        }
      }
    } catch (_) {
      liveVerified = false;
    }

    if (!liveVerified && global.LiamCandles && typeof global.LiamCandles.getCachedCandles === 'function') {
      const pairsList = ['XAUUSD', 'US100', 'BTCUSDT', 'EURUSD'];
      for (const p of pairsList) {
        const cObj = global.LiamCandles.getCachedCandles(p, 'M15', { allowStale: true });
        if (cObj && Number(cObj.lastPrice) > 0 && (!Number.isFinite(Number(state.prices[p])) || Number(state.prices[p]) <= 0)) {
          state.prices[p] = Number(cObj.lastPrice);
        }
      }
    }

    if (liveVerified) {
      state.feedVerifiedLive = true;
      state.lastPriceSyncMs = fetchedAtMs;
      state.priceSourceLabel = sourceTag;
    } else {
      state.feedVerifiedLive = false;
      state.priceSourceLabel = sourceTag;
    }

    saveState();
    renderPriceDisplays();
    recalculateAndRenderSignal(false);
    evaluateActiveTradesAgainstLivePrices();
    flushNotificationQueue(false);

    if (global.LiamIntelligence && typeof global.LiamIntelligence.updateMarketRegimeBrief === 'function') {
      global.LiamIntelligence.updateMarketRegimeBrief();
    }

    if (state.activeTab === 'news') {
      renderNewsSection();
    } else if (state.activeTab === 'chart') {
      scanChartStructure(false);
      pushLivePriceToChart();
    }

    if (liveVerified && state.config.engineMasterActive && state.config.tgAutoSignal) {
      recalculateAndRenderSignal(true);
    }

    if (forceShowToast) {
      showToast(
        liveVerified
          ? `Harga live terverifikasi (${sourceTag})`
          : 'Feed live tidak terverifikasi — hasil sinyal NO_TRADE / data basi dicegah',
        liveVerified ? 'success' : 'warn'
      );
    }
  }

  function readCandlesFromSource(bucket, sym, tf) {
    if (!bucket) return [];
    if (typeof bucket.getCandles === 'function') {
      const res = bucket.getCandles(sym, tf);
      if (Array.isArray(res) && res.length > 0) return res;
    }
    if (typeof bucket.getCachedCandles === 'function') {
      const cached = bucket.getCachedCandles(sym, tf, { allowStale: true, instrumentScope: 'spot' });
      if (cached && Array.isArray(cached.candles) && cached.candles.length > 0) return cached.candles;
    }
    if (bucket.cache && typeof bucket.cache === 'object') {
      const keys = [`${sym}:${tf}`, `${sym}_${tf}`, `${sym}-${tf}`, `${sym}${tf}`];
      for (const k of keys) {
        if (Array.isArray(bucket.cache[k]) && bucket.cache[k].length > 0) {
          return bucket.cache[k];
        }
      }
    }
    if (Array.isArray(bucket.candles) && bucket.candles.length > 0) {
      return bucket.candles;
    }
    return [];
  }

  function getCandlesForEngine(pair, timeframe) {
    const sym = String(pair || 'XAUUSD').toUpperCase();
    const tf = String(timeframe || 'M15').toUpperCase();
    const sources = [
      global.LiamCandles,
      global.LiamOhlcFeed,
      global.LiamCandlesAdapter,
      global.LiamNPatternBridge,
      global.LiamNPattern,
      global.__LIAM_CANDLES__
    ].filter(Boolean);

    let candles = [];
    let h1Candles = [];
    let h4Candles = [];

    for (const src of sources) {
      if (candles.length === 0) candles = readCandlesFromSource(src, sym, tf);
      if (h1Candles.length === 0) h1Candles = readCandlesFromSource(src, sym, 'H1');
      if (h4Candles.length === 0) h4Candles = readCandlesFromSource(src, sym, 'H4');
      if (candles.length > 0 && h1Candles.length > 0 && h4Candles.length > 0) break;
    }

    return {
      candles: Array.isArray(candles) ? candles : [],
      h1Candles: Array.isArray(h1Candles) ? h1Candles : [],
      h4Candles: Array.isArray(h4Candles) ? h4Candles : []
    };
  }

  function getHighImpactEventsForEngine(pair) {
    if (!global.LiamNews || typeof global.LiamNews.buildDynamicEconomicEvents !== 'function') {
      return [];
    }
    try {
      const rawEvents = global.LiamNews.buildDynamicEconomicEvents(state.prices) || [];
      const sym = String(pair || '').toUpperCase();
      return rawEvents
        .filter((evt) => {
          const isHigh = String(evt.impact || '').toLowerCase() === 'high';
          if (!isHigh) return false;
          if (!sym || !Array.isArray(evt.affectedPairs) || evt.affectedPairs.length === 0) return true;
          return evt.affectedPairs.map((p) => String(p).toUpperCase()).includes(sym);
        })
        .map((evt) => ({
          title: evt.title || 'High Impact Event',
          timestampMs: Number(evt.timestampMs) || 0,
          impact: evt.impact || 'high',
          currency: evt.currency || '',
          affectedPairs: Array.isArray(evt.affectedPairs) ? evt.affectedPairs : [],
          actual: evt.actual,
          forecast: evt.forecast
        }));
    } catch (_) {
      return [];
    }
  }

  function evaluateTradeLiveMetrics(item) {
    const pair = String(item.pair || 'XAUUSD').toUpperCase();
    const spec = getPairSpecSafe(pair);
    const livePx = getCalibratedPrice(pair);
    const entryPx = Number(item.entry);
    const slPx = Number(item.sl);
    const tp1Px = Number(item.tp1);
    const tp2Px = Number(item.tp2);
    const tp3Px = Number(item.tp3);
    const isBuy = String(item.direction || '').toUpperCase() === 'BUY' || String(item.orderType || '').toUpperCase().includes('BUY');
    const isLimit = String(item.orderType || '').toUpperCase().includes('LIMIT');
    const lot = Math.max(0.01, Number(item.lot) || 0.02);
    const pipSize = Number(spec.pipSize) || (pair === 'EURUSD' ? 0.0001 : pair === 'US100' || pair === 'BTCUSDT' ? 1.0 : 0.1);
    const pipValuePerLot = Number(spec.pipValuePerLot) || (pair === 'US100' || pair === 'BTCUSDT' ? 1 : 10);

    const candleData = getCandlesForEngine(pair, item.timeframe || 'M15');
    const sinceTs = Number(item.triggeredAt) || Number(item.timestamp) || 0;
    const relevantCandles = candleData.candles.filter((c) => {
      const cTs = Number(c && (c.ts || c.timestampMs || c.time));
      return Number.isFinite(cTs) && cTs > 0 && cTs >= sinceTs;
    });

    let highSpan = livePx;
    let lowSpan = livePx;
    for (const c of relevantCandles) {
      const cHigh = Number(c.high ?? c.h);
      const cLow = Number(c.low ?? c.l);
      if (Number.isFinite(cHigh)) highSpan = highSpan !== null ? Math.max(highSpan, cHigh) : cHigh;
      if (Number.isFinite(cLow)) lowSpan = lowSpan !== null ? Math.min(lowSpan, cLow) : cLow;
    }

    let liveStatus = isLimit ? 'MENUNGGU LIMIT' : 'RUNNING';
    let autoOutcome = null;
    let outcomePrice = livePx;

    if (item.status === 'done' && item.outcome) {
      liveStatus = `${item.outcome} HIT`;
    } else if (item.status === 'cancel') {
      liveStatus = 'DIBATALKAN';
    } else if (Number.isFinite(entryPx) && entryPx > 0 && Number.isFinite(livePx) && livePx > 0) {
      const limitTriggered = isLimit
        ? isBuy
          ? (lowSpan !== null && lowSpan <= entryPx) || livePx <= entryPx
          : (highSpan !== null && highSpan >= entryPx) || livePx >= entryPx
        : true;

      if (!item.triggeredAt && limitTriggered) {
        item.triggeredAt = Date.now();
        liveStatus = 'RUNNING';
      }

      if (item.triggeredAt || !isLimit) {
        liveStatus = 'RUNNING';
        const hitSl = Number.isFinite(slPx) && slPx > 0 && (
          isBuy ? (lowSpan !== null && lowSpan <= slPx) || livePx <= slPx
                : (highSpan !== null && highSpan >= slPx) || livePx >= slPx
        );
        const hitTp3 = Number.isFinite(tp3Px) && tp3Px > 0 && (
          isBuy ? (highSpan !== null && highSpan >= tp3Px) || livePx >= tp3Px
                : (lowSpan !== null && lowSpan <= tp3Px) || livePx <= tp3Px
        );
        const hitTp2 = Number.isFinite(tp2Px) && tp2Px > 0 && (
          isBuy ? (highSpan !== null && highSpan >= tp2Px) || livePx >= tp2Px
                : (lowSpan !== null && lowSpan <= tp2Px) || livePx <= tp2Px
        );
        const hitTp1 = Number.isFinite(tp1Px) && tp1Px > 0 && (
          isBuy ? (highSpan !== null && highSpan >= tp1Px) || livePx >= tp1Px
                : (lowSpan !== null && lowSpan <= tp1Px) || livePx <= tp1Px
        );

        // Siklus hidup: TP1/TP2 KENA = parsial+BE, posisi runner lanjut;
        // penutup hanya TP3, atau SL (bila sudah TP>=1 hasilnya TP tertinggi).
        const prevMaxTp = Number(item.maxTpReached) || 0;
        if (hitTp1) item.maxTpReached = Math.max(prevMaxTp, 1);
        if (hitTp2) item.maxTpReached = Math.max(Number(item.maxTpReached) || 0, 2);
        if (hitTp3) item.maxTpReached = 3;
        if (hitSl && (Number(item.maxTpReached) || 0) === 0) {
          autoOutcome = 'SL';
          outcomePrice = slPx;
          liveStatus = 'SL HIT';
        } else if (hitTp3) {
          autoOutcome = 'TP3';
          outcomePrice = tp3Px;
          liveStatus = 'TP3 SELESAI';
        } else if (hitSl && (Number(item.maxTpReached) || 0) >= 1) {
          autoOutcome = 'TP' + item.maxTpReached;
          outcomePrice = [tp1Px, tp2Px, tp3Px][item.maxTpReached - 1];
          liveStatus = autoOutcome + ' SELESAI (balik ke SL/BE)';
        } else if (hitTp2) {
          liveStatus = 'TP2 KENA — runner, trailing swing';
        } else if (hitTp1) {
          liveStatus = 'TP1 KENA — parsial 50%, SL ke BE';
        }
      } else {
        liveStatus = 'MENUNGGU LIMIT';
      }
    }

    const isPendingLimit = liveStatus === 'MENUNGGU LIMIT' || liveStatus === 'PENDING LIMIT';
    const diffFromEntryPrice = !isPendingLimit && Number.isFinite(livePx) && Number.isFinite(entryPx)
      ? isBuy
        ? livePx - entryPx
        : entryPx - livePx
      : 0;
    const floatingPips = Number((diffFromEntryPrice / pipSize).toFixed(1));
    const floatingDollar = Number((floatingPips * pipValuePerLot * lot).toFixed(2));
    const distToEntryPips = Number.isFinite(livePx) && Number.isFinite(entryPx)
      ? Number((Math.abs(livePx - entryPx) / pipSize).toFixed(1))
      : 0;

    return {
      livePx,
      outcomePrice,
      liveStatus,
      autoOutcome,
      floatingPips,
      floatingDollar,
      distToEntryPips,
      isRunning: liveStatus === 'RUNNING' || liveStatus.includes('HIT')
    };
  }


  // ===== Jurnal sinyal: DIAMBIL vs TIDAK DIAMBIL =====
  // Setiap sinyal valid (skor >= ambang pengguna, bawaan 5) tercatat.
  // Tombol Ambil menandai taken=true;
  // yang tidak diambil tetap dilacak hasilnya dari candle/harga sesudahnya.
  // Hasil tidak dikarang: celah data -> outcome UNKNOWN (tidak diketahui),
  // dikeluarkan dari win rate & total R.
  function signalJournalKey(sig) {
    return [sig.pair, sig.timeframe, sig.direction, sig.entryFmt, sig.slFmt,
      sig.selectedMethodKey || sig.methodKey].join('|');
  }

  function recordValidSignalToJournal(rawSig) {
    if (!rawSig || rawSig.isNoSetup || !(Number(rawSig.score) >= scoreGateValue())) return null;
    const sig = normalizeTpLevels(rawSig);
    const key = signalJournalKey(sig);
    const existing = state.tradeLogs.find((t) => t.signalKey === key &&
      (t.status === 'tracking' || t.status === 'active'));
    if (existing) return existing;
    const acc = getActiveAccount();
    const item = {
      id: 'log-' + Date.now() + '-' + Math.floor(Math.random() * 1e6),
      signalKey: key,
      signalId: sig.signalId || `sig-${sig.pair}-${sig.timeframe}-${Date.now()}`,
      methodKey: sig.selectedMethodKey || sig.methodKey || 'auto',
      timestamp: Date.now(),
      timeLabel: formatWibShortTime(),
      accountId: acc ? acc.id : '',
      accountName: acc ? acc.name : 'Default',
      pair: sig.pair,
      timeframe: sig.timeframe,
      methodLabel: sig.methodLabel,
      direction: sig.direction,
      orderType: sig.orderType,
      entry: sig.entryFmt,
      sl: sig.slFmt,
      tp1: sig.tp1Fmt,
      tp2: sig.tp2Fmt,
      tp3: sig.tp3Fmt,
      slPips: sig.slPips,
      tp1Pips: sig.tp1Pips,
      tp2Pips: sig.tp2Pips,
      tp3Pips: sig.tp3Pips,
      rrTp1: sig.rrTp1,
      lot: sig.pos ? sig.pos.lot : 0.01,
      score: Number(sig.score) || null,
      scoreGroup: scoreGroupLabel(sig.score),
      checklist: Array.isArray(sig.checklist) ? sig.checklist.slice() : [],
      taken: false,
      status: 'tracking',
      outcome: null,
      pipsResult: 0,
      rMultiple: null,
      maxTpReached: 0,
      expiresAt: Number(sig.expiresAt) || (Date.now() + 60 * 60000),
      lastObservedAt: Date.now()
    };
    state.tradeLogs.unshift(item);
    saveState();
    return item;
  }

  // TP selalu urut jarak dari entry, termasuk snapshot worker versi lama
  // (kasus TP1 3710.98 / TP3 3661.37 pada BUY). Pips & RR TP1 dihitung
  // ulang dari level sesudah diurutkan agar konsisten.
  function normalizeTpLevels(sig) {
    if (!sig) return sig;
    const entry = Number(String(sig.entryFmt != null ? sig.entryFmt : sig.entry).replace(/,/g, ''));
    const sl = Number(String(sig.slFmt != null ? sig.slFmt : sig.sl).replace(/,/g, ''));
    if (!Number.isFinite(entry) || entry <= 0) return sig;
    const spec = getPairSpecSafe(sig.pair);
    const levels = [1, 2, 3].map((n) => {
      const raw = sig['tp' + n + 'Fmt'] != null ? sig['tp' + n + 'Fmt'] : sig['tp' + n];
      const price = Number(String(raw == null ? '' : raw).replace(/,/g, ''));
      return {
        price,
        fmt: sig['tp' + n + 'Fmt'] || (Number.isFinite(price) ? formatPriceSafe(sig.pair, price) : raw),
        label: sig['tp' + n + 'Label'] || sig['tp' + n + 'Reason'] || null
      };
    }).filter((t) => Number.isFinite(t.price) && t.price > 0 &&
      (sig.direction === 'SELL' ? t.price < entry : t.price > entry))
      .sort((a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry));
    if (!levels.length) return sig;
    while (levels.length < 3) levels.push(levels[levels.length - 1]);
    const out = { ...sig };
    levels.forEach((t, i) => {
      const n = i + 1;
      out['tp' + n] = t.price;
      out['tp' + n + 'Fmt'] = t.fmt;
      out['tp' + n + 'Pips'] = Number((Math.abs(t.price - entry) / (spec.pipSize || 0.1)).toFixed(1));
      if (t.label) {
        out['tp' + n + 'Label'] = t.label;
        out['tp' + n + 'Reason'] = t.label;
      }
    });
    const risk = Math.abs(entry - sl);
    if (risk > 0) out.rrTp1 = Number((Math.abs(levels[0].price - entry) / risk).toFixed(2));
    return out;
  }

  // ===== Snapshot latar belakang worker =====
  // Worker scan terus saat aplikasi ditutup dan menyimpan snapshot KV.
  // Saat aplikasi dibuka, snapshot dimuat dulu dan ditampilkan segera
  // (dengan label umur data jujur), lalu sumber live menyusul di belakang.
  // Gagal snapshot = aplikasi jalan seperti biasa.
  let backgroundSnapshot = null;
  let lastSnapshotFetchMs = 0;
  let lastSnapshotSuccessMs = 0;
  let snapshotFetchInFlight = false;
  let pendingWorkerSignalKey = (() => {
    try {
      return new URLSearchParams(window.location.search).get('signalKey') || '';
    } catch (_) { return ''; }
  })();
  let pendingWorkerSignalUntilMs = pendingWorkerSignalKey
    ? Date.now() + 10 * 60000 : 0;
  let pendingWorkerSignalRetries = 0;

  function snapshotWorkerBaseUrl() {
    const fromNews = global.LiamNews && global.LiamNews.workerBaseUrl;
    return String(fromNews ||
      'https://liamvtrade-scanner.ilhammaulananuralrasyid.workers.dev').replace(/\/$/, '');
  }

  function formatSnapshotAge(updatedAtMs, nowMs) {
    const ageMs = Math.max(0, (nowMs || Date.now()) - Number(updatedAtMs || 0));
    const ageMin = Math.floor(ageMs / 60000);
    if (ageMin < 1) return 'baru saja';
    if (ageMin < 60) return `${ageMin} menit lalu`;
    const ageHour = Math.floor(ageMin / 60);
    if (ageHour < 24) return `${ageHour} jam ${ageMin % 60} menit lalu`;
    return `${Math.floor(ageHour / 24)} hari lalu`;
  }

  function formatWibClockMs(ms) {
    const d = new Date(Number(ms) + (new Date().getTimezoneOffset() + 420) * 60000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} WIB`;
  }

  function renderBackgroundSnapshotStrip() {
    const el = document.getElementById('background-snapshot-strip');
    if (!el) return;
    if (!backgroundSnapshot || !Number(backgroundSnapshot.updatedAtMs)) {
      el.textContent = 'Data latar belakang: menunggu snapshot worker…';
      return;
    }
    const snap = backgroundSnapshot;
    const activeCount = workerActiveSignals(snap).length;
    const nearest = Array.isArray(snap.newsNearest) && snap.newsNearest[0]
      ? ` · News terdekat: ${snap.newsNearest[0].currency} ${snap.newsNearest[0].title} ${formatWibClockMs(snap.newsNearest[0].timestampMs)}`
      : '';
    el.textContent =
      `Data latar belakang · ${formatSnapshotAge(snap.updatedAtMs)}` +
      ` · Worker scan terakhir ${formatWibClockMs(snap.updatedAtMs)}` +
      ` · ${activeCount} sinyal aktif${nearest}`;
  }

  function workerSignalKey(sig) {
    if (!sig) return '';
    return String(sig.key || sig.signalKey || [sig.pair, sig.timeframe,
      sig.direction, sig.entryFmt, sig.slFmt, sig.methodKey].join('|'));
  }

  function workerSignalStatus(sig, nowMs) {
    const now = nowMs || Date.now();
    const outcome = String((sig && sig.outcome) || '').toUpperCase();
    let status = String((sig && sig.status) || '').toUpperCase();
    if (!status) {
      status = /^TP[123]/.test(outcome) ? outcome.slice(0, 3)
        : outcome === 'SL' ? 'SL'
        : outcome ? 'EXPIRED'
        : Number(sig && sig.maxTpReached) > 0 ? 'TP' + Number(sig.maxTpReached)
        : sig && (sig.entered || sig.triggeredAtMs) ? 'RUNNING'
        : Number(sig && sig.expiresAtMs) > 0 && Number(sig.expiresAtMs) <= now
          ? 'EXPIRED' : 'ACTIVE';
    }
    if (status === 'ACTIVE' && Number(sig && sig.expiresAtMs) > 0 &&
        Number(sig.expiresAtMs) <= now) status = 'EXPIRED';
    const label = status === 'ACTIVE' ? 'AKTIF'
      : status === 'RUNNING' ? 'RUNNING'
      : status === 'EXPIRED' ? 'KEDALUWARSA'
      : /^TP[123]$/.test(status) ? status + ' KENA'
      : status === 'SL' ? 'SL KENA'
      : status === 'MISSED' ? 'TERLEWAT' : status;
    return { status, label,
      isActive: ['ACTIVE', 'RUNNING', 'TP1', 'TP2'].includes(status),
      isTerminal: Boolean(sig && sig.closedAtMs) ||
        /^(TP[123](\+(BE|EXPIRED))?|SL|MISSED|EXPIRED_NO_FILL|EXPIRED)$/.test(outcome) };
  }

  // Riwayat worker adalah sumber tampilan, bukan activeSignals saja.
  // Snapshot lama yang hanya punya activeSignals tetap dimigrasi di sini.
  function workerSignalHistory(snapshot) {
    const snap = snapshot || backgroundSnapshot;
    if (!snap) return [];
    const byKey = new Map();
    const lists = [
      ...(Array.isArray(snap.signalHistory) ? snap.signalHistory : []),
      ...(Array.isArray(snap.activeSignals) ? snap.activeSignals : [])
    ];
    for (const rawSig of lists) {
      if (!rawSig || !rawSig.pair || !rawSig.entryFmt || !rawSig.slFmt) continue;
      const sig = normalizeTpLevels(rawSig);
      sig.key = workerSignalKey(sig);
      if (!sig.key) continue;
      const foundAt = Number(sig.foundAtMs) || Number(snap.updatedAtMs) || 0;
      if (foundAt && Date.now() - foundAt > 7 * 24 * 3600000) continue;
      const existing = byKey.get(sig.key);
      if (!existing || Number(sig.lastSeenAtMs || sig.foundAtMs || 0) >=
          Number(existing.lastSeenAtMs || existing.foundAtMs || 0)) {
        const keepTerminal = existing && workerSignalStatus(existing).isTerminal &&
          !workerSignalStatus(sig).isTerminal;
        byKey.set(sig.key, keepTerminal ? existing : sig);
      }
    }
    return Array.from(byKey.values())
      .map((sig) => {
        const st = workerSignalStatus(sig);
        return { ...sig, status: st.status, statusLabel: st.label,
          workerStatus: st.status, workerStatusLabel: st.label,
          workerIsActive: st.isActive, workerIsTerminal: st.isTerminal };
      })
      .sort((a, b) => Number(b.foundAtMs || 0) - Number(a.foundAtMs || 0))
      .slice(0, 30);
  }

  function workerActiveSignals(snapshot) {
    return workerSignalHistory(snapshot).filter((sig) => sig.workerIsActive);
  }

  // Kartu menampilkan semua yang aktif plus riwayat terakhir (maks 10
  // kartu agar tab Sinyal tidak tenggelam); jurnal tetap menerima 30.
  function workerDisplayedSignals(snapshot) {
    return workerSignalHistory(snapshot)
      .slice()
      .sort((a, b) => Number(b.foundAtMs || 0) - Number(a.foundAtMs || 0));
  }

  // ===== Menu Riwayat Sinyal: worker + lokal, persisten =====
  const SIGNAL_HISTORY_KEY = 'liamvtrade_signal_history_v1';
  let signalHistoryPairFilter = 'ALL';
  let signalHistoryStatusFilter = 'ALL';
  let signalHistoryRendered = [];
  let signalHistoryCache = { signature: '', list: [] };
  const SIGNAL_CARD_PREFS_KEY = 'liamvtrade_signal_card_prefs_v1';
  const signalCardPrefs = (() => {
    try {
      const raw = JSON.parse(localStorage.getItem(SIGNAL_CARD_PREFS_KEY) || '{}');
      return { workerCollapsed: Boolean(raw.workerCollapsed),
        historyCollapsed: Boolean(raw.historyCollapsed) };
    } catch (_) { return { workerCollapsed: false, historyCollapsed: false }; }
  })();
  let workerSignalsVisible = 5;
  let signalHistoryVisible = 5;
  function saveSignalCardPrefs() {
    try { localStorage.setItem(SIGNAL_CARD_PREFS_KEY, JSON.stringify(signalCardPrefs)); } catch (_) {}
  }
  function toggleWorkerSignalsCard() {
    signalCardPrefs.workerCollapsed = !signalCardPrefs.workerCollapsed;
    saveSignalCardPrefs();
    renderWorkerActiveSignals();
  }
  function loadMoreWorkerSignals() {
    workerSignalsVisible += 5;
    renderWorkerActiveSignals();
  }
  function toggleSignalHistoryCard() {
    signalCardPrefs.historyCollapsed = !signalCardPrefs.historyCollapsed;
    saveSignalCardPrefs();
    renderSignalHistory();
  }
  function loadMoreSignalHistory() {
    signalHistoryVisible += 5;
    renderSignalHistory();
  }

  function formatWibDateTimeMs(ms) {
    const n = Number(ms);
    if (!Number.isFinite(n) || n <= 0) return '--';
    const d = new Date(n + 7 * 3600000);
    const pad = (v) => String(v).padStart(2, '0');
    return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ` +
      `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} WIB`;
  }

  function signalHistoryStatus(raw, source, nowMs) {
    const now = nowMs || Date.now();
    const outcome = String((raw && raw.outcome) || '').toUpperCase();
    const workerStatus = String((raw && (raw.workerStatus || raw.status)) || '').toUpperCase();
    let code = '';
    if (/^TP[123]/.test(outcome)) code = outcome.slice(0, 3);
    else if (outcome === 'SL' || outcome === 'CUT_SL') code = 'SL';
    else if (outcome === 'MISSED' || outcome === 'EXPIRED_NO_FILL' || outcome === 'CANCEL') code = 'MISSED';
    else if (outcome === 'EXPIRED' || outcome === 'UNKNOWN') code = 'EXPIRED';
    else if (workerStatus === 'ACTIVE' || workerStatus === 'AKTIF') code = 'ACTIVE';
    else if (workerStatus === 'RUNNING') code = 'RUNNING';
    else if (/^TP[123]$/.test(workerStatus)) code = workerStatus;
    else if (workerStatus === 'SL') code = 'SL';
    else if (workerStatus === 'MISSED') code = 'MISSED';
    else if (workerStatus === 'EXPIRED') code = 'EXPIRED';
    else if (raw && raw.status === 'cancel') code = 'MISSED';
    else if (raw && (raw.triggeredAt || raw.triggeredAtMs || raw.entered)) code = 'RUNNING';
    else code = 'ACTIVE';
    const expiresAt = Number(raw && (raw.expiresAtMs || raw.expiresAt)) || 0;
    if (code === 'ACTIVE' && expiresAt > 0 && expiresAt <= now) code = 'EXPIRED';
    const label = code === 'ACTIVE' ? 'AKTIF'
      : code === 'RUNNING' ? 'RUNNING'
      : code === 'EXPIRED' ? 'KEDALUWARSA'
      : code === 'MISSED' ? 'TERLEWAT'
      : code === 'SL' ? 'SL KENA'
      : /^TP[123]$/.test(code) ? code + ' KENA' : code;
    const group = /^TP/.test(code) ? 'TP'
      : code === 'SL' ? 'SL'
      : code === 'EXPIRED' ? 'KEDALUWARSA'
      : code === 'MISSED' ? 'TERLEWAT' : label;
    return { code, label, group,
      isTerminal: ['TP1', 'TP2', 'TP3', 'SL', 'EXPIRED', 'MISSED'].includes(code) };
  }

  function normalizeSignalHistoryItem(raw, source) {
    if (!raw || !raw.pair) return null;
    const entryFmt = raw.entryFmt != null ? String(raw.entryFmt)
      : raw.entry != null ? String(raw.entry) : '';
    const slFmt = raw.slFmt != null ? String(raw.slFmt)
      : raw.sl != null ? String(raw.sl) : '';
    if (!entryFmt || !slFmt) return null;
    const timestamp = Number(raw.foundAtMs || raw.timestamp || raw.createdAtMs ||
      raw.savedAtMs) || 0;
    const direction = String(raw.direction || '').toUpperCase() ||
      (String(raw.orderType || '').toUpperCase().includes('SELL') ? 'SELL' : 'BUY');
    const methodKey = raw.methodKey || 'auto';
    const key = String(raw.key || raw.signalKey || [raw.pair, raw.timeframe,
      direction, entryFmt, slFmt, methodKey].join('|'));
    const st = signalHistoryStatus(raw, source);
    const outcome = raw.outcome ? String(raw.outcome).toUpperCase() : null;
    let rMultiple = Number.isFinite(Number(raw.rMultiple)) && raw.rMultiple != null
      ? Number(raw.rMultiple) : null;
    if (rMultiple === null && outcome && outcome !== 'UNKNOWN' &&
        typeof journalRMultiple === 'function') {
      const derived = journalRMultiple({
        direction, entry: entryFmt, sl: slFmt,
        tp1: raw.tp1Fmt != null ? raw.tp1Fmt : raw.tp1,
        tp2: raw.tp2Fmt != null ? raw.tp2Fmt : raw.tp2,
        tp3: raw.tp3Fmt != null ? raw.tp3Fmt : raw.tp3,
        exitPrice: raw.exitPrice
      }, outcome);
      rMultiple = Number.isFinite(Number(derived)) ? Number(derived) : null;
    }
    return {
      key, signalKey: key,
      pair: raw.pair,
      timeframe: raw.timeframe || '',
      direction,
      orderType: raw.orderType || (direction === 'SELL' ? 'SELL LIMIT' : 'BUY LIMIT'),
      methodKey,
      methodLabel: raw.methodLabel || methodKey || 'AUTO',
      score: Number.isFinite(Number(raw.score)) && raw.score != null ? Number(raw.score) : null,
      entryFmt, slFmt,
      tp1Fmt: raw.tp1Fmt != null ? String(raw.tp1Fmt) : raw.tp1 != null ? String(raw.tp1) : '',
      tp2Fmt: raw.tp2Fmt != null ? String(raw.tp2Fmt) : raw.tp2 != null ? String(raw.tp2) : '',
      tp3Fmt: raw.tp3Fmt != null ? String(raw.tp3Fmt) : raw.tp3 != null ? String(raw.tp3) : '',
      timestamp, foundAtMs: timestamp,
      expiresAtMs: Number(raw.expiresAtMs || raw.expiresAt) || null,
      triggeredAtMs: Number(raw.triggeredAtMs || raw.triggeredAt) || null,
      closedAtMs: Number(raw.closedAtMs || raw.closedAt) || null,
      maxTpReached: Number(raw.maxTpReached) || 0,
      outcome,
      status: st.code, statusLabel: st.label, statusGroup: st.group,
      isTerminal: st.isTerminal,
      rMultiple,
      pipsResult: Number.isFinite(Number(raw.pipsResult)) ? Number(raw.pipsResult) : null,
      rrTp1: Number(raw.rrTp1) || null,
      taken: raw.taken,
      source: source || raw.source || 'lokal',
      statusHistory: Array.isArray(raw.statusHistory) ? raw.statusHistory : [],
      updatedAtMs: Number(raw.updatedAtMs || raw.lastSeenAtMs || raw.closedAtMs ||
        raw.closedAt) || timestamp
    };
  }

  function mergeSignalHistoryLists(lists) {
    const byKey = new Map();
    for (const list of lists || []) {
      for (const raw of list || []) {
        const item = raw && raw.statusGroup && raw.entryFmt
          ? normalizeSignalHistoryItem(raw, raw.source)
          : raw;
        if (!item || !item.key) continue;
        const existing = byKey.get(item.key);
        if (!existing) { byKey.set(item.key, item); continue; }
        const itemTime = Number(item.updatedAtMs || item.timestamp || 0);
        const existTime = Number(existing.updatedAtMs || existing.timestamp || 0);
        // Hasil terminal tidak ditimpa status aktif yang lebih lama;
        // selain itu data terbaru menang, R yang diketahui dipertahankan.
        const preferItem = (item.isTerminal && !existing.isTerminal) ||
          (item.isTerminal === existing.isTerminal && itemTime >= existTime);
        const winner = preferItem ? item : existing;
        const loser = preferItem ? existing : item;
        byKey.set(item.key, {
          ...loser, ...winner,
          rMultiple: winner.rMultiple != null ? winner.rMultiple : loser.rMultiple,
          taken: winner.taken !== undefined ? winner.taken : loser.taken,
          source: winner.source === loser.source ? winner.source
            : [winner.source, loser.source].filter(Boolean).join('+')
        });
      }
    }
    return Array.from(byKey.values())
      .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0))
      .slice(0, 200);
  }

  function loadPersistedSignalHistory() {
    try {
      const arr = JSON.parse(localStorage.getItem(SIGNAL_HISTORY_KEY) || '[]');
      return Array.isArray(arr)
        ? arr.map((x) => normalizeSignalHistoryItem(x, x && x.source)).filter(Boolean)
        : [];
    } catch (_) { return []; }
  }

  function collectSignalHistory() {
    const workerRaw = workerSignalHistory();
    const signature = [
      workerRaw.map((x) => x.key + ':' + (x.status || '') + ':' + (x.outcome || '')).join(','),
      (state.tradeLogs || []).map((x) =>
        (x.signalKey || x.id || '') + ':' + (x.outcome || '') + ':' + (x.status || '')
      ).join(','),
      Math.floor(Date.now() / 60000)
    ].join('|');
    if (signature === signalHistoryCache.signature) return signalHistoryCache.list;
    const worker = workerRaw
      .map((x) => normalizeSignalHistoryItem(x, 'worker')).filter(Boolean);
    const local = (state.tradeLogs || [])
      .map((x) => normalizeSignalHistoryItem(x,
        String(x.source || '').startsWith('worker') ? 'worker' : 'lokal'))
      .filter(Boolean);
    const merged = mergeSignalHistoryLists(
      [loadPersistedSignalHistory(), worker, local]);
    try {
      localStorage.setItem(SIGNAL_HISTORY_KEY, JSON.stringify(merged));
    } catch (_) {}
    signalHistoryCache = { signature, list: merged };
    return merged;
  }

  function filteredSignalHistory(list) {
    return (list || collectSignalHistory()).filter((item) =>
      (signalHistoryPairFilter === 'ALL' || item.pair === signalHistoryPairFilter) &&
      (signalHistoryStatusFilter === 'ALL' ||
        item.statusGroup === signalHistoryStatusFilter));
  }

  function setSignalHistoryPairFilter(pair) {
    signalHistoryPairFilter = pair || 'ALL';
    signalHistoryVisible = 5;
    renderSignalHistory();
  }

  function setSignalHistoryStatusFilter(status) {
    signalHistoryStatusFilter = status || 'ALL';
    signalHistoryVisible = 5;
    renderSignalHistory();
  }

  function renderSignalHistory() {
    const listEl = document.getElementById('signal-history-list');
    if (!listEl) return;
    document.querySelectorAll('.history-pair-btn').forEach((btn) => {
      const active = btn.getAttribute('data-history-pair') === signalHistoryPairFilter;
      btn.className = 'history-pair-btn min-h-[36px] py-1.5 rounded-xl text-[11px] font-bold ' +
        (active ? 'bg-blue-600 text-white'
          : 'bg-slate-900 border border-slate-800 text-slate-400');
    });
    document.querySelectorAll('.history-status-btn').forEach((btn) => {
      const active = btn.getAttribute('data-history-status') === signalHistoryStatusFilter;
      btn.className = 'history-status-btn min-h-[34px] px-2.5 py-1.5 rounded-full text-[11px] font-bold ' +
        (active ? 'bg-cyan-500 text-slate-950'
          : 'bg-slate-900 border border-slate-800 text-slate-300');
    });
    const all = collectSignalHistory();
    const list = filteredSignalHistory(all);
    const visibleList = list.slice(0, signalHistoryVisible);
    signalHistoryRendered = visibleList;
    const countEl = document.getElementById('signal-history-count');
    if (countEl) countEl.textContent = `${visibleList.length}/${list.length} tampil · ${all.length} sinyal`;
    const bodyEl = document.getElementById('signal-history-body');
    if (bodyEl) bodyEl.classList.toggle('hidden', signalCardPrefs.historyCollapsed);
    const toggleEl = document.getElementById('signal-history-toggle');
    if (toggleEl) {
      toggleEl.textContent = signalCardPrefs.historyCollapsed ? 'Buka' : 'Tutup';
      toggleEl.setAttribute('aria-expanded', signalCardPrefs.historyCollapsed ? 'false' : 'true');
    }
    const moreEl = document.getElementById('signal-history-load-more');
    if (moreEl) {
      const remaining = list.length - visibleList.length;
      moreEl.classList.toggle('hidden', remaining <= 0);
      moreEl.textContent = remaining > 0 ? `Muat Lagi (${remaining} tersisa)` : 'Muat Lagi';
    }
    if (!list.length) {
      listEl.innerHTML = '<div class="rounded-xl bg-slate-900/90 border border-slate-800 p-3 text-xs text-slate-400">' +
        'Belum ada riwayat sinyal pada filter ini. Sinyal worker dan lokal akan tersimpan di sini.</div>';
      return;
    }
    listEl.innerHTML = visibleList.map((item, idx) => {
      const isBuy = item.direction === 'BUY';
      const statusClass = item.statusGroup === 'TP'
        ? 'bg-emerald-500/20 text-emerald-300'
        : item.statusGroup === 'SL' ? 'bg-rose-500/20 text-rose-300'
        : item.statusGroup === 'AKTIF' || item.statusGroup === 'RUNNING'
          ? 'bg-cyan-500/20 text-cyan-300' : 'bg-slate-700 text-slate-200';
      const rText = item.rMultiple != null
        ? ` · Hasil ${item.rMultiple >= 0 ? '+' : ''}${Number(item.rMultiple).toFixed(2)}R` : '';
      return '<button type="button" onclick="openSignalHistoryOnChart(' + idx + ')" ' +
        'class="w-full text-left rounded-xl bg-slate-900/90 border ' +
        (isBuy ? 'border-emerald-500/40' : 'border-rose-500/40') +
        ' p-3 space-y-2 tap-spring' + (item.isTerminal ? ' opacity-80' : '') + '">' +
        '<span class="flex items-center justify-between gap-2 flex-wrap">' +
          '<strong class="text-sm font-extrabold text-white">' + escapeHtml(item.pair) +
            ' · ' + escapeHtml(item.timeframe || '-') + '</strong>' +
          '<span class="px-2.5 py-1 rounded-full text-[11px] font-extrabold ' +
            (isBuy ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300') +
            '">' + escapeHtml(item.orderType) + '</span>' +
          '<span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold ' +
            statusClass + '">' + escapeHtml(item.statusLabel) + '</span>' +
        '</span>' +
        '<span class="block text-[11px] text-slate-300">' +
          escapeHtml(item.methodLabel) +
          ' · Skor ' + (item.score != null ? item.score.toFixed(1) : '--') +
          ' · ' + escapeHtml(formatWibDateTimeMs(item.timestamp)) +
          ' · ' + escapeHtml(item.source || 'lokal') + escapeHtml(rText) +
        '</span>' +
        (Array.isArray(item.statusHistory) && item.statusHistory.length
          ? '<span class="block text-[10px] font-mono text-slate-400">Tahap: ' +
            escapeHtml(item.statusHistory.map((e) => e.label || e.stage).filter(Boolean).join(' → ')) + '</span>'
          : '') +
        '<span class="grid grid-cols-3 gap-1.5 text-center font-mono tabular-nums text-[11px]">' +
          '<span class="rounded-lg bg-slate-950/80 p-1.5 border border-slate-800"><span class="text-[9px] text-slate-400 block">ENTRY</span><strong class="text-sky-400">' + escapeHtml(item.entryFmt) + '</strong></span>' +
          '<span class="rounded-lg bg-slate-950/80 p-1.5 border border-slate-800"><span class="text-[9px] text-slate-400 block">SL</span><strong class="text-rose-400">' + escapeHtml(item.slFmt) + '</strong></span>' +
          '<span class="rounded-lg bg-slate-950/80 p-1.5 border border-slate-800"><span class="text-[9px] text-slate-400 block">TP1</span><strong class="text-emerald-400">' + escapeHtml(item.tp1Fmt || '--') + '</strong></span>' +
          '<span class="rounded-lg bg-slate-950/80 p-1.5 border border-slate-800"><span class="text-[9px] text-slate-400 block">TP2</span><strong class="text-emerald-400">' + escapeHtml(item.tp2Fmt || '--') + '</strong></span>' +
          '<span class="rounded-lg bg-slate-950/80 p-1.5 border border-slate-800"><span class="text-[9px] text-slate-400 block">TP3</span><strong class="text-emerald-400">' + escapeHtml(item.tp3Fmt || '--') + '</strong></span>' +
          '<span class="rounded-lg bg-slate-950/80 p-1.5 border border-slate-800"><span class="text-[9px] text-slate-400 block">CHART</span><strong class="text-violet-300">BUKA</strong></span>' +
        '</span>' +
      '</button>';
    }).join('');
  }

  function openSignalHistoryOnChart(idx) {
    const item = signalHistoryRendered[Number(idx) || 0];
    if (!item) {
      showToast('Riwayat sinyal tidak ditemukan lagi.', 'warn');
      return;
    }
    rememberSignalForChart({
      ...item,
      entry: item.entryFmt, sl: item.slFmt,
      tp1: item.tp1Fmt, tp2: item.tp2Fmt, tp3: item.tp3Fmt,
      createdAtMs: Number(item.timestamp) || Date.now(),
      savedAtMs: Number(item.timestamp) || Date.now(),
      foundAtMs: Number(item.timestamp) || null,
      expiresAt: Number(item.expiresAtMs) || null,
      selectedAtMs: Date.now(),
      source: 'signal-history'
    }, true);
    state.chart.pair = item.pair;
    state.chart.interval = CHART_TF_TO_INTERVAL[item.timeframe] || '15';
    saveState();
    if (state.activeTab !== 'chart') switchMainTab('chart');
    const sel = document.getElementById('chart-pair-select');
    if (sel) sel.value = item.pair;
    renderLiamChart(item.pair, state.chart.interval).then(() => {
      const canvas = document.getElementById('liam-chart');
      const entry = Number(item.entryFmt);
      if (canvas && global.LiamChart && global.LiamChart.centerOnPrice && entry > 0) {
        const levels = [Number(item.slFmt), Number(item.tp2Fmt), entry]
          .filter((v) => v > 0);
        const span = levels.length > 1
          ? Math.max(...levels) - Math.min(...levels) : null;
        global.LiamChart.centerOnPrice(canvas, entry, span);
      }
    });
  }

  function buildSignalHistoryCsv(list) {
    const headers = ['WaktuWIB', 'Pair', 'Timeframe', 'Arah', 'OrderType',
      'Metode', 'Skor', 'Entry', 'SL', 'TP1', 'TP2', 'TP3', 'Status',
      'Hasil', 'R', 'Sumber', 'SignalKey'];
    const quote = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = (list || []).map((r) => [
      formatWibDateTimeMs(r.timestamp), r.pair, r.timeframe, r.direction,
      r.orderType, r.methodLabel, r.score == null ? '' : r.score,
      r.entryFmt, r.slFmt, r.tp1Fmt, r.tp2Fmt, r.tp3Fmt, r.statusLabel,
      r.outcome || '', r.rMultiple == null ? '' : r.rMultiple,
      r.source || '', r.key
    ].map(quote).join(','));
    return [headers.join(','), ...rows].join('\n');
  }

  function exportSignalHistoryCsv() {
    const list = filteredSignalHistory();
    if (!list.length) {
      showToast('Belum ada riwayat sinyal pada filter ini untuk di-export.', 'warn');
      return;
    }
    const blob = new Blob([buildSignalHistoryCsv(list)],
      { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `liamvtrade-riwayat-sinyal-${getWibDateKey()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Riwayat sinyal (.CSV) berhasil diunduh!', 'success');
  }

  // Kartu khusus di tab Sinyal: sinyal push worker TIDAK bergantung pada
  // scan lokal (currentSignalObj) maupun filter jurnal, jadi selalu
  // terlihat begitu snapshot termuat.
  function renderWorkerActiveSignals() {
    const el = document.getElementById('worker-active-signals');
    if (!el) return;
    let list = workerDisplayedSignals();
    if (!list.length) {
      // Snapshot belum tiba/gagal: kartu worker tetap tampil dari riwayat
      // persisten + jurnal lokal, tidak pernah kosong bila data lokal ada.
      list = collectSignalHistory()
        .filter((item) => String(item.source || '').includes('worker'))
        .map((item) => ({
          ...item,
          foundAtMs: item.timestamp,
          workerStatus: item.status,
          workerStatusLabel: item.statusLabel,
          workerIsActive: ['ACTIVE', 'RUNNING'].includes(item.status) ||
            (['TP1', 'TP2'].includes(item.status) && !item.outcome)
        }));
    }
    if (!list.length) {
      el.innerHTML = '';
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    const now = Date.now();
    const visibleList = list.slice(0, workerSignalsVisible);
    const remaining = list.length - visibleList.length;
    el.innerHTML =
      '<div class="flex items-center justify-between gap-2 flex-wrap">' +
        '<div class="text-xs font-extrabold text-cyan-300">SINYAL WORKER · AKTIF & TERAKHIR</div>' +
        '<span class="text-[10px] font-mono text-slate-400">' +
          (signalCardPrefs.workerCollapsed
            ? list.length + ' sinyal tersimpan · ketuk Buka · '
            : visibleList.length + '/' + list.length + ' tampil · scan latar belakang · ') +
          escapeHtml(backgroundSnapshot && backgroundSnapshot.updatedAtMs ? formatSnapshotAge(backgroundSnapshot.updatedAtMs, now) : 'riwayat lokal') + '</span>' +
        '<button type="button" onclick="toggleWorkerSignalsCard()" aria-expanded="' +
          (signalCardPrefs.workerCollapsed ? 'false' : 'true') +
          '" class="min-h-[38px] px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200 tap-spring">' +
          (signalCardPrefs.workerCollapsed ? 'Buka' : 'Tutup') + '</button>' +
      '</div>' +
      (signalCardPrefs.workerCollapsed ? '' : visibleList.map((sig, idx) => {
        const isBuy = sig.direction === 'BUY';
        const faded = !sig.workerIsActive;
        const statusClass = sig.workerIsActive
          ? 'bg-cyan-500/20 text-cyan-300'
          : /^TP/.test(sig.workerStatus) ? 'bg-emerald-500/20 text-emerald-300'
          : sig.workerStatus === 'SL' ? 'bg-rose-500/20 text-rose-300'
          : 'bg-slate-700 text-slate-200';
        const foundAt = Number(sig.foundAtMs) || Number(backgroundSnapshot && backgroundSnapshot.updatedAtMs) || now;
        return '<div class="rounded-xl bg-slate-900/90 border ' +
          (isBuy ? 'border-emerald-500/45' : 'border-rose-500/45') +
          ' p-3 space-y-2' + (faded ? ' opacity-70' : '') + '">' +
          '<div class="flex items-center justify-between gap-2 flex-wrap">' +
            '<strong class="text-sm font-extrabold text-white">' + escapeHtml(sig.pair) + ' · ' +
              escapeHtml(sig.timeframe || '') + '</strong>' +
            '<span class="px-2.5 py-1 rounded-full text-[11px] font-extrabold ' +
              (isBuy ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300') + '">' +
              escapeHtml(sig.orderType || sig.direction || '') + '</span>' +
            '<span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold ' +
              statusClass + '">' + escapeHtml(sig.workerStatusLabel) + '</span>' +
          '</div>' +
          '<div class="text-[11px] text-slate-300">' +
            escapeHtml(sig.methodLabel || sig.methodKey || 'AUTO') +
            ' · Skor ' + (Number.isFinite(Number(sig.score)) ? Number(sig.score).toFixed(1) : '--') +
            ' · ditemukan ' + escapeHtml(formatWibClockMs(foundAt)) +
            ' (' + escapeHtml(formatSnapshotAge(foundAt, now)) + ')' +
            (Number(sig.rrTp1) > 0 ? ' · RR TP1 1:' + Number(sig.rrTp1).toFixed(2) : '') +
            (sig.outcome && sig.outcome !== 'UNKNOWN'
              ? ' · hasil ' + escapeHtml(sig.outcome) : '') +
            (sig.statusReason ? ' · ' + escapeHtml(sig.statusReason) : '') +
          '</div>' +
          (Array.isArray(sig.statusHistory) && sig.statusHistory.length
            ? '<div class="text-[10px] font-mono text-slate-400">Tahap: ' +
              escapeHtml(sig.statusHistory.map((e) => e.label || e.stage).filter(Boolean).join(' → ')) + '</div>'
            : '') +
          '<div class="grid grid-cols-3 gap-1.5 text-center font-mono tabular-nums text-[11px]">' +
            '<div class="rounded-lg bg-slate-950/80 p-1.5 border border-slate-800"><span class="text-[9px] text-slate-400 block">ENTRY</span><strong class="text-sky-400">' + escapeHtml(sig.entryFmt) + '</strong></div>' +
            '<div class="rounded-lg bg-slate-950/80 p-1.5 border border-slate-800"><span class="text-[9px] text-slate-400 block">SL</span><strong class="text-rose-400">' + escapeHtml(sig.slFmt) + '</strong></div>' +
            '<div class="rounded-lg bg-slate-950/80 p-1.5 border border-slate-800"><span class="text-[9px] text-slate-400 block">TP1</span><strong class="text-emerald-400">' + escapeHtml(sig.tp1Fmt || '--') + '</strong></div>' +
            '<div class="rounded-lg bg-slate-950/80 p-1.5 border border-slate-800"><span class="text-[9px] text-slate-400 block">TP2</span><strong class="text-emerald-400">' + escapeHtml(sig.tp2Fmt || '--') + '</strong></div>' +
            '<div class="rounded-lg bg-slate-950/80 p-1.5 border border-slate-800"><span class="text-[9px] text-slate-400 block">TP3</span><strong class="text-emerald-400">' + escapeHtml(sig.tp3Fmt || '--') + '</strong></div>' +
            '<div class="rounded-lg bg-slate-950/80 p-1.5 border border-slate-800"><span class="text-[9px] text-slate-400 block">SUMBER</span><strong class="text-cyan-300">WORKER</strong></div>' +
          '</div>' +
          '<button type="button" onclick="openWorkerSignalOnChart(' + idx + ')" ' +
            'class="w-full min-h-[42px] py-2 rounded-xl bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-xs font-extrabold tap-spring">' +
            'Lihat di Chart ' + escapeHtml(sig.pair) + ' ' + escapeHtml(sig.timeframe || '') +
          '</button>' +
        '</div>';
      }).join('') +
      (remaining > 0
        ? '<button type="button" onclick="loadMoreWorkerSignals()" class="w-full min-h-[42px] py-2 rounded-xl bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 text-xs font-extrabold tap-spring">Muat Lagi (' + remaining + ' tersisa)</button>'
        : ''));
  }

  function openWorkerSignalOnChart(idx) {
    const sig = workerDisplayedSignals()[Number(idx) || 0];
    if (!sig) {
      showToast('Sinyal worker tidak ditemukan lagi di snapshot.', 'warn');
      return;
    }
    rememberSignalForChart({
      ...sig,
      createdAtMs: Number(sig.foundAtMs) || Date.now(),
      savedAtMs: Number(sig.foundAtMs) || Date.now(),
      expiresAt: Number(sig.expiresAtMs) || null,
      source: 'worker-history'
    });
    state.chart.pair = sig.pair;
    state.chart.interval = CHART_TF_TO_INTERVAL[sig.timeframe] || '15';
    saveState();
    if (state.activeTab !== 'chart') switchMainTab('chart');
    const sel = document.getElementById('chart-pair-select');
    if (sel) sel.value = sig.pair;
    renderLiamChart(sig.pair, state.chart.interval).then(() => {
      const canvas = document.getElementById('liam-chart');
      const entry = Number(sig.entryFmt);
      if (canvas && global.LiamChart && global.LiamChart.centerOnPrice && entry > 0) {
        const levels = [Number(sig.slFmt), Number(sig.tp2Fmt), entry].filter((v) => v > 0);
        const span = levels.length > 1 ? Math.max(...levels) - Math.min(...levels) : null;
        global.LiamChart.centerOnPrice(canvas, entry, span);
      }
    });
  }

  function openWorkerSignalByKey(signalKey) {
    const sig = workerSignalHistory().find((item) => item.key === signalKey);
    if (!sig) return false;
    const idx = workerDisplayedSignals().findIndex((item) => item.key === signalKey);
    if (idx >= 0) {
      openWorkerSignalOnChart(idx);
      return true;
    }
    // Riwayat lama di luar 10 kartu tetap bisa dibuka dari push.
    rememberSignalForChart({ ...sig,
      createdAtMs: Number(sig.foundAtMs) || Date.now(),
      savedAtMs: Number(sig.foundAtMs) || Date.now(),
      expiresAt: Number(sig.expiresAtMs) || null,
      source: 'worker-history' });
    state.chart.pair = sig.pair;
    state.chart.interval = CHART_TF_TO_INTERVAL[sig.timeframe] || '15';
    saveState();
    if (state.activeTab !== 'chart') switchMainTab('chart');
    renderLiamChart(sig.pair, state.chart.interval);
    return true;
  }

  // Gabung riwayat snapshot ke jurnal lokal tanpa duplikat per key.
  // Sinyal yang baru terlihat setelah kedaluwarsa/TP/SL tetap masuk jurnal;
  // hasil worker hanya menutup jurnal tidak-diambil, bukan posisi pengguna.
  function mergeBackgroundSnapshotSignals(snap) {
    const list = workerSignalHistory(snap);
    let added = 0;
    let changed = 0;
    for (const sig of list) {
      const key = sig.key;
      const foundAt = Number(sig.foundAtMs) || Number(snap.updatedAtMs) || Date.now();
      const outcome = String(sig.outcome || '').toUpperCase() || null;
      const terminalOutcome = outcome && outcome !== 'UNKNOWN' &&
        /^(TP[123](\+(BE|EXPIRED))?|SL|MISSED|EXPIRED_NO_FILL|EXPIRED)$/.test(outcome)
        ? outcome : null;
      const existing = state.tradeLogs.find((t) => t.signalKey === key);
      if (existing) {
        existing.tp1 = sig.tp1Fmt; existing.tp2 = sig.tp2Fmt; existing.tp3 = sig.tp3Fmt;
        existing.tp1Pips = sig.tp1Pips; existing.tp2Pips = sig.tp2Pips;
        existing.tp3Pips = sig.tp3Pips; existing.rrTp1 = sig.rrTp1;
        existing.maxTpReached = Math.max(Number(existing.maxTpReached) || 0,
          Number(sig.maxTpReached) || 0);
        if (sig.triggeredAtMs && !existing.triggeredAt) {
          existing.triggeredAt = Number(sig.triggeredAtMs);
        }
        existing.workerStatus = sig.workerStatus;
        existing.workerStatusLabel = sig.workerStatusLabel;
        existing.source = existing.source || 'worker-history';
        const correctable = !existing.outcome || existing.status !== 'done' ||
          ['UNKNOWN', 'EXPIRED_NO_FILL', 'MISSED', 'EXPIRED'].includes(existing.outcome);
        if (terminalOutcome && !existing.taken && correctable &&
            existing.outcome !== terminalOutcome) {
          existing.outcome = null;
          existing.status = 'tracking';
          finalizeJournalOutcome(existing, terminalOutcome,
            Number(sig.exitPrice) > 0 ? Number(sig.exitPrice) : null);
          existing.closedAt = Number(sig.closedAtMs) || existing.closedAt;
          existing.outcomeNote = 'Hasil terdeteksi worker dari candle sesudah sinyal.';
        }
        changed += 1;
        continue;
      }
      const acc = getActiveAccount();
      const item = {
        id: 'log-worker-' + foundAt + '-' + Math.floor(Math.random() * 1e6),
        signalKey: key,
        signalId: `worker-${sig.pair}-${sig.timeframe}-${foundAt}`,
        methodKey: sig.methodKey || 'auto',
        timestamp: foundAt,
        timeLabel: formatWibClockMs(foundAt),
        accountId: acc ? acc.id : '',
        accountName: acc ? acc.name : 'Default',
        pair: sig.pair,
        timeframe: sig.timeframe,
        methodLabel: sig.methodLabel || sig.methodKey || 'AUTO',
        direction: sig.direction,
        orderType: sig.orderType || (sig.direction === 'BUY' ? 'BUY LIMIT' : 'SELL LIMIT'),
        entry: sig.entryFmt,
        sl: sig.slFmt,
        tp1: sig.tp1Fmt,
        tp2: sig.tp2Fmt,
        tp3: sig.tp3Fmt,
        slPips: sig.slPips,
        tp1Pips: sig.tp1Pips,
        tp2Pips: sig.tp2Pips,
        tp3Pips: sig.tp3Pips,
        rrTp1: sig.rrTp1,
        lot: 0.01,
        score: Number(sig.score) || null,
        scoreGroup: sig.scoreGroup || scoreGroupLabel(sig.score),
        checklist: ['Sinyal dari scan latar belakang worker saat aplikasi ditutup'],
        taken: false,
        status: 'tracking',
        outcome: null,
        pipsResult: 0,
        rMultiple: null,
        maxTpReached: Number(sig.maxTpReached) || 0,
        triggeredAt: Number(sig.triggeredAtMs) || null,
        expiresAt: Number(sig.expiresAtMs) || (foundAt + 4 * 3600000),
        lastObservedAt: Number(sig.updatedAtMs || sig.lastSeenAtMs) || foundAt,
        workerStatus: sig.workerStatus,
        workerStatusLabel: sig.workerStatusLabel,
        instrumentId: sig.instrumentId || (sig.pair === 'US100' ? '^NDX' : sig.pair),
        instrumentLabel: sig.instrumentLabel ||
          (sig.pair === 'US100' ? '^NDX · indeks Nasdaq (bukan CFD US100)' : sig.pair + ' spot'),
        source: 'worker-history'
      };
      state.tradeLogs.unshift(item);
      if (terminalOutcome) {
        finalizeJournalOutcome(item, terminalOutcome,
          Number(sig.exitPrice) > 0 ? Number(sig.exitPrice) : null);
        item.closedAt = Number(sig.closedAtMs) || item.closedAt;
        item.outcomeNote = 'Hasil terdeteksi worker dari candle sesudah sinyal.';
      }
      added += 1;
    }
    // Riwayat terbaru di atas, tanpa mengubah urutan jurnal lokal lain
    // lebih dari yang perlu untuk sinyal worker yang baru digabung.
    state.tradeLogs.sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0));
    if (added > 0 || changed > 0) saveState();
    return added;
  }

  function applyBackgroundSnapshot(snap) {
    if (!snap || !Number(snap.updatedAtMs)) return false;
    if (backgroundSnapshot && Number(backgroundSnapshot.updatedAtMs) > Number(snap.updatedAtMs)) {
      renderWorkerActiveSignals();
      renderSignalHistory();
      return false;
    }
    snap = {
      ...snap,
      activeSignals: (Array.isArray(snap.activeSignals) ? snap.activeSignals : [])
        .map((sig) => normalizeTpLevels(sig)),
      signalHistory: (Array.isArray(snap.signalHistory) ? snap.signalHistory : [])
        .map((sig) => normalizeTpLevels(sig))
    };
    backgroundSnapshot = snap;
    try { localStorage.setItem('liamvtrade_bg_snapshot_v1', JSON.stringify(snap)); } catch (_) {}
    // Harga snapshot hanya mengisi bila data lokal lebih tua, agar tidak
    // menimpa harga live yang sudah segar. Umur data tetap jujur.
    if (Number(state.lastPriceSyncMs || 0) < Number(snap.updatedAtMs)) {
      let filled = false;
      for (const pair of ['XAUUSD', 'US100', 'BTCUSDT', 'EURUSD']) {
        const px = snap.prices && snap.prices[pair] && Number(snap.prices[pair].price);
        if (Number.isFinite(px) && px > 0) {
          state.prices[pair] = px;
          filled = true;
        }
      }
      if (filled) {
        state.feedVerifiedLive = false;
        state.lastPriceSyncMs = Number(snap.updatedAtMs);
        state.priceSourceLabel = 'Data latar belakang worker';
      }
    }
    mergeBackgroundSnapshotSignals(snap);
    // Sinyal worker terbaru disimpan sebagai overlay chart juga, walau
    // jurnal sudah punya kunci yang sama (duplikat bukan alasan hilang).
    const newestWorker = workerSignalHistory()[0];
    if (newestWorker) {
      rememberSignalForChart({
        ...newestWorker,
        createdAtMs: Number(newestWorker.foundAtMs) || Number(snap.updatedAtMs),
        savedAtMs: Number(newestWorker.foundAtMs) || Number(snap.updatedAtMs),
        expiresAt: Number(newestWorker.expiresAtMs) || null,
        source: 'worker-history'
      });
    }
    renderPriceDisplays();
    renderBackgroundSnapshotStrip();
    renderWorkerActiveSignals();
    renderSignalHistory();
    renderPerformanceAndLogs();
    if (state.activeTab === 'chart') {
      renderLiamChart(state.chart.pair || 'XAUUSD', state.chart.interval || '15');
    }
    if (pendingWorkerSignalKey && Date.now() <= pendingWorkerSignalUntilMs &&
        openWorkerSignalByKey(pendingWorkerSignalKey)) {
      pendingWorkerSignalKey = '';
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('signalKey');
        window.history.replaceState(null, '', cleanUrl.toString());
      } catch (_) {}
    }
    return true;
  }

  // Snapshot terakhir dari kunjungan sebelumnya tampil SEKETIKA (umur jujur),
  // fetch snapshot segar + tick live menyusul paralel di belakang.
  function applyCachedBackgroundSnapshot() {
    try {
      const raw = localStorage.getItem('liamvtrade_bg_snapshot_v1');
      if (raw) applyBackgroundSnapshot(JSON.parse(raw));
    } catch (_) {}
    // Cache harga terakhir juga langsung tampil bila lebih baru dari state.
    try {
      const c = global.LiamPriceFeed && global.LiamPriceFeed.loadCache
        ? global.LiamPriceFeed.loadCache() : null;
      if (c && Number(c.fetchedAtMs) > Number(state.lastPriceSyncMs || 0)) {
        for (const pair of ['XAUUSD', 'US100', 'BTCUSDT', 'EURUSD']) {
          if (Number(c[pair]) > 0) state.prices[pair] = Number(c[pair]);
        }
        state.feedVerifiedLive = false;
        state.lastPriceSyncMs = Number(c.fetchedAtMs);
        state.priceSourceLabel = `${c.source || 'Cache'} (cache, memuat live…)`;
        renderPriceDisplays();
      }
    } catch (_) {}
  }

  async function loadBackgroundSnapshot(force) {
    const now = Date.now();
    if (snapshotFetchInFlight) return false;
    if (!force && !pendingWorkerSignalKey &&
        ((lastSnapshotSuccessMs && now - lastSnapshotSuccessMs < 60000) ||
         (!lastSnapshotSuccessMs && now - lastSnapshotFetchMs < 10000))) return false;
    snapshotFetchInFlight = true;
    lastSnapshotFetchMs = now;
    try {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const tid = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
      const res = await fetch(`${snapshotWorkerBaseUrl()}/snapshot`,
        ctrl ? { signal: ctrl.signal } : undefined);
      if (tid) clearTimeout(tid);
      if (!res.ok) return false;
      const data = await res.json();
      const applied = applyBackgroundSnapshot(data && data.snapshot);
      if (applied) lastSnapshotSuccessMs = Date.now();
      return applied;
    } catch (_) {
      renderWorkerActiveSignals();
      renderSignalHistory();
      return false; // snapshot gagal: riwayat lokal tetap tampil
    } finally {
      snapshotFetchInFlight = false;
      // Push dikirim sebelum snapshot akhir scan tersimpan; bila key dari
      // notifikasi belum ada, coba lagi sebentar tanpa menunggu 60 detik.
      if (pendingWorkerSignalKey && Date.now() <= pendingWorkerSignalUntilMs &&
          pendingWorkerSignalRetries < 6) {
        pendingWorkerSignalRetries += 1;
        setTimeout(() => loadBackgroundSnapshot(true), 5000);
      }
    }
  }

  function journalRMultiple(item, outcome) {
    // R parsial 50/25/25 yang sama dengan backtest (analytics.js).
    if (global.LiamAnalytics && global.LiamAnalytics.partialRForOutcome) {
      return global.LiamAnalytics.partialRForOutcome(item, outcome);
    }
    const entry = Number(item.entry), sl = Number(item.sl);
    const risk = Math.abs(entry - sl);
    if (!(risk > 0)) return null;
    if (outcome === 'SL') return -1;
    if (['BE','CANCEL','MISSED','EXPIRED_NO_FILL'].includes(outcome)) return 0;
    const m = /^TP([123])(?:\+(BE|EXPIRED))?$/.exec(String(outcome || ''));
    if (m) {
      const weights = [0.5, 0.25, 0.25];
      let realized = 0, remaining = 1;
      for (let k = 0; k < Number(m[1]); k++) {
        const tp = Number(item['tp' + (k + 1)]);
        if (!Number.isFinite(tp)) return null;
        realized += weights[k] * Math.abs(tp - entry) / risk;
        remaining -= weights[k];
      }
      if (m[2] === 'EXPIRED' && remaining > 0 && Number.isFinite(Number(item.exitPrice))) {
        const signed = item.direction === 'SELL'
          ? entry - Number(item.exitPrice) : Number(item.exitPrice) - entry;
        realized += remaining * signed / risk;
      }
      return Number(realized.toFixed(3));
    }
    if (outcome === 'EXPIRED' && Number.isFinite(Number(item.exitPrice))) {
      const signed = item.direction === 'SELL'
        ? entry - Number(item.exitPrice) : Number(item.exitPrice) - entry;
      return Number((signed / risk).toFixed(3));
    }
    return null;
  }

  function finalizeJournalOutcome(item, outcome, exitPrice, rOverride) {
    if (item.outcome && item.status === 'done') return;
    item.outcome = outcome;
    item.status = outcome === 'CANCEL' ? 'cancel' : 'done';
    item.closedAt = Date.now();
    if (exitPrice !== undefined && exitPrice !== null) {
      item.exitPrice = formatPriceSafe(item.pair, exitPrice);
    }
    item.rMultiple = outcome === 'UNKNOWN' ? null
      : Number.isFinite(Number(rOverride)) && rOverride !== null && rOverride !== undefined
        ? Number(Number(rOverride).toFixed(3))
        : journalRMultiple(item, outcome);
    if (!(Number(item.slPips) > 0)) {
      const pipSize = item.pair === 'EURUSD' ? 0.0001 : item.pair === 'XAUUSD' ? 0.1 : 1;
      const dist = Math.abs(Number(item.entry) - Number(item.sl));
      if (dist > 0) item.slPips = Number((dist / pipSize).toFixed(1));
    }
    item.pipsResult = Number.isFinite(Number(item.rMultiple)) && Number(item.slPips) > 0
      ? Number((item.rMultiple * Number(item.slPips)).toFixed(1))
      : outcome === 'SL' ? -Math.abs(Number(item.slPips) || 0) : 0;
  }

  function evaluateTrackedSignal(item, nowMs) {
    // Evaluator kronologis BERSAMA backtest (analytics.js): SL dulu dalam
    // candle yang sama, R parsial 50/25/25, expiry entry terpisah dari
    // umur trade. Celah data sesudah deadline = UNKNOWN, tidak dikarang.
    const tfMsMap = { M5: 300000, M15: 900000, H1: 3600000, H4: 14400000 };
    const tfMs = tfMsMap[item.timeframe] || 900000;
    const tradeMaxBars = (global.LiamAnalytics &&
      global.LiamAnalytics.TF_TRADE_MAX_BARS[item.timeframe]) || 96;
    const entryExpiresAt = Number(item.expiresAt) || (Number(item.timestamp) + 3600000);
    const livePx = getCalibratedPrice(item.pair);
    if (Number.isFinite(livePx) && livePx > 0) item.lastObservedAt = nowMs;
    if (!global.LiamAnalytics || !global.LiamAnalytics.evaluateTradeChronological) {
      return false;
    }
    const bundle = getCandlesForEngine(item.pair, item.timeframe || 'M15');
    const candles = (bundle.candles || [])
      .map((c) => ({
        ts: Number(c.ts || c.timestampMs || c.time),
        open: Number(c.open ?? c.o ?? c.close ?? c.c),
        high: Number(c.high ?? c.h), low: Number(c.low ?? c.l),
        close: Number(c.close ?? c.c)
      }))
      // Hanya candle yang mulai sesudah sinyal lahir; high/low utuh
      // candle berjalan memuat pergerakan sebelum sinyal (bug TP palsu).
      .filter((c) => Number.isFinite(c.ts) && c.ts >= Number(item.timestamp) &&
        Number.isFinite(c.high) && Number.isFinite(c.low) && Number.isFinite(c.close))
      .sort((a, b) => a.ts - b.ts);
    const entryExpiryBars = Math.max(1,
      Math.ceil((entryExpiresAt - Number(item.timestamp)) / tfMs));
    const pipSize = item.pair === 'EURUSD' ? 0.0001
      : item.pair === 'XAUUSD' ? 0.1 : 1;
    const spreadPrice = (typeof getSpreadPips === 'function'
      ? getSpreadPips(item.pair) : 0) * pipSize;
    const sig = { direction: item.direction, entry: Number(item.entry),
      sl: Number(item.sl), tp1: Number(item.tp1), tp2: Number(item.tp2),
      tp3: Number(item.tp3) };
    const runEval = (dataComplete) => global.LiamAnalytics
      .evaluateTradeChronological(sig, candles, {
        entryExpiryBars, tradeMaxBars, spreadPrice, dataComplete
      });

    let sim = runEval(false);
    if (sim.filled && candles[sim.filledBar]) {
      item.triggeredAt = candles[sim.filledBar].ts;
    }
    item.maxTpReached = Math.max(Number(item.maxTpReached) || 0, sim.maxTp || 0);

    // Celah cakupan sebelum bar keluar/deadline membuat hasil tidak pasti.
    const hasGapThrough = (throughTs) => {
      if (!candles.length) return true;
      if (candles[0].ts > Number(item.timestamp) + tfMs) return true;
      let prev = candles[0].ts;
      for (const c of candles.slice(1)) {
        if (c.ts > throughTs) break;
        if (c.ts - prev > tfMs * 1.5) return true;
        prev = c.ts;
      }
      return false;
    };

    if (sim.terminal) {
      const exitTs = candles[sim.exitBar] ? candles[sim.exitBar].ts : nowMs;
      if (hasGapThrough(exitTs)) {
        finalizeJournalOutcome(item, 'UNKNOWN', null);
        item.outcomeNote = 'Tidak diketahui: celah data candle sebelum hasil tercapai.';
        return true;
      }
      finalizeJournalOutcome(item, sim.outcome, sim.exitPrice, sim.r);
      if (sim.outcome === 'MISSED') {
        item.outcomeNote = 'Harga mencapai TP/SL tanpa menjemput entry — setup terlewat.';
      }
      return true;
    }

    const deadline = sim.filled
      ? Number(item.triggeredAt || item.timestamp) + tradeMaxBars * tfMs
      : entryExpiresAt;
    if (nowMs < deadline) return false;
    const coveredThroughDeadline = candles.length > 0 &&
      candles[candles.length - 1].ts >= deadline - tfMs * 2 &&
      !hasGapThrough(deadline);
    if (!coveredThroughDeadline) {
      finalizeJournalOutcome(item, 'UNKNOWN', null);
      item.outcomeNote = 'Tidak diketahui: data harga sesudah sinyal tidak lengkap (aplikasi tertutup/feed putus).';
      return true;
    }
    sim = runEval(true);
    finalizeJournalOutcome(item, sim.outcome, sim.exitPrice, sim.r);
    if (sim.outcome === 'EXPIRED_NO_FILL') {
      item.outcomeNote = 'Entry tidak terjemput sampai expiry entry.';
    }
    return true;
  }

  function evaluateActiveTradesAgainstLivePrices() {
    let changed = false;

    for (const item of state.tradeLogs) {
      if (item.status === 'tracking') {
        if (evaluateTrackedSignal(item, Date.now())) changed = true;
        continue;
      }
      if (item.status !== 'active') continue;
      const prevTriggered = Boolean(item.triggeredAt);
      const metrics = evaluateTradeLiveMetrics(item);

      if (!prevTriggered && item.triggeredAt) {
        changed = true;
        enqueueNotificationJob({
          dedupeKey: `trig-${item.id}`,
          cooldownMs: 30 * 60000,
          pushTitle: `⚡ Limit Terjemput — ${item.pair} (${item.timeframe})`,
          pushBody: `${item.orderType} @ ${item.entry} kini RUNNING (Live ${metrics.livePx ?? '--'}).`,
          tgHtml: [
            `<b>${escapeHtml(item.pair)} ${escapeHtml(item.timeframe)} \u2014 RUNNING</b>`,
            escapeHtml(item.orderType),
            `<pre>${escapeHtml([`Entry ${item.entry}`, `Live  ${formatPriceSafe(item.pair, metrics.livePx)}`, `SL    ${item.sl}`, `TP1   ${item.tp1}`, `TP2   ${item.tp2}`].join('\n'))}</pre>`
          ].join('\n')
        });
      }

      const tpStage = Number(item.maxTpReached) || 0;
      if (tpStage > (Number(item.notifiedTpStage) || 0)) {
        changed = true;
        for (let n = (Number(item.notifiedTpStage) || 0) + 1; n <= tpStage; n++) {
          enqueueNotificationJob({
            dedupeKey: `tp${n}-${item.id}`,
            cooldownMs: 30 * 60000,
            pushTitle: `✅ TP${n} KENA — ${item.pair} (${item.timeframe})`,
            pushBody: `${item.orderType} @ ${item.entry} | TP1 ${item.tp1} | TP2 ${item.tp2} | TP3 ${item.tp3} | Tahap TP${n} tercapai`,
            tgHtml: `<b>${escapeHtml(item.pair)} ${escapeHtml(item.timeframe)} \u2014 TP${n} KENA</b>\n<pre>${escapeHtml([`Entry ${item.entry}`, `TP1   ${item.tp1}`, `TP2   ${item.tp2}`, `TP3   ${item.tp3}`].join('\n'))}</pre>`
          });
        }
        item.notifiedTpStage = tpStage;
      }
      if (metrics.autoOutcome) {
        changed = true;
        markTradeOutcome(item.id, metrics.autoOutcome, { exitPrice: metrics.outcomePrice, silentToast: true });
      }
    }

    if (changed) {
      saveState();
      renderPerformanceAndLogs();
    }
    renderActiveSignalRunningWidget();
  }

  function getLatestActiveLogForCurrentPair() {
    const pair = currentSignalObj?.pair || state.signal.pair;
    return (
      state.tradeLogs.find((t) => t.status === 'active' && t.pair === pair) ||
      state.tradeLogs.find((t) => t.status === 'active') ||
      null
    );
  }

  function renderActiveSignalRunningWidget() {
    const s = currentSignalObj;
    if (!s) return;

    const activeLog = getLatestActiveLogForCurrentPair();
    const spec = getPairSpecSafe(s.pair);
    const livePx = getCalibratedPrice(s.pair);
    const entryNum = Number(s.entryFmt);
    const tp1Num = Number(s.tp1Fmt);
    const isBuy = s.direction === 'BUY';

    let statusText = s.isNoSetup ? (s.engineStatus === 'WAIT' ? 'WAIT' : 'NO SETUP') : 'MENUNGGU LIMIT';
    let statusTone = s.isNoSetup
      ? (s.engineStatus === 'WAIT'
        ? 'bg-amber-500/20 border-amber-400/40 text-amber-300'
        : 'bg-rose-500/20 border-rose-400/40 text-rose-300')
      : 'bg-slate-800 border-slate-700 text-slate-300';
    let pipsInfo = '';
    let dollarInfo = '';

    if (activeLog) {
      const m = evaluateTradeLiveMetrics(activeLog);
      statusText = m.liveStatus;
      if (m.liveStatus.includes('TP')) {
        statusTone = 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300';
      } else if (m.liveStatus.includes('SL')) {
        statusTone = 'bg-rose-500/20 border-rose-400/50 text-rose-300';
      } else if (m.liveStatus === 'RUNNING') {
        statusTone = 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300';
      } else {
        statusTone = 'bg-amber-500/20 border-amber-400/50 text-amber-300';
      }
      const pSign = m.floatingPips > 0 ? '+' : '';
      const dSign = m.floatingDollar > 0 ? '+' : m.floatingDollar < 0 ? '-' : '';
      pipsInfo = `${pSign}${m.floatingPips} pips`;
      dollarInfo = `${dSign}$${Math.abs(m.floatingDollar).toFixed(2)}`;
    } else if (!s.isNoSetup && Number.isFinite(entryNum) && Number.isFinite(livePx) && livePx > 0) {
      const touched = isBuy ? livePx <= entryNum : livePx >= entryNum;
      statusText = touched ? 'AREA LIMIT TERSENTUH (SIAP RUNNING)' : 'MENUNGGU LIMIT';
      statusTone = touched
        ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
        : 'bg-slate-800 border-slate-700 text-slate-300';
      const distPips = (Math.abs(livePx - entryNum) / (spec.pipSize || 0.1)).toFixed(1);
      pipsInfo = `Jarak Limit: ${distPips} pips`;
      dollarInfo = `Live: ${formatPriceSafe(s.pair, livePx)}`;
    } else {
      pipsInfo = s.reasonCode || 'Menunggu Data/Konfluensi Valid';
      dollarInfo = livePx !== null ? `Live: ${formatPriceSafe(s.pair, livePx)}` : 'Live: --';
    }

    const badgeEl = document.getElementById('sig-live-status-badge');
    if (badgeEl) {
      badgeEl.textContent = `● ${statusText}`;
      badgeEl.className = `px-2.5 py-1 rounded-full border text-[10px] font-mono font-extrabold ${statusTone}`;
    }

    setText('sig-live-delta-pips', pipsInfo);
    setText('sig-live-floating-usd', dollarInfo);

    const runPanel = document.getElementById('sig-running-action-panel');
    if (runPanel) {
      const showControls = Boolean(activeLog && activeLog.status === 'active');
      runPanel.classList.toggle('hidden', !showControls);
      const tpInput = document.getElementById('sig-manual-tp-input');
      if (tpInput && showControls && !tpInput.value && Number.isFinite(tp1Num) && livePx !== null) {
        tpInput.placeholder = `TP manual (cth: ${formatPriceSafe(s.pair, livePx)})`;
      }
    }
  }

  function applyManualTpHitForLog(logId, customTpValue = null) {
    const item = state.tradeLogs.find((t) => t.id === logId) || getLatestActiveLogForCurrentPair();
    if (!item) {
      showToast('Belum ada posisi aktif yang sedang berjalan.', 'warn');
      return;
    }

    const spec = getPairSpecSafe(item.pair);
    const livePx = getCalibratedPrice(item.pair);
    const rawInput =
      customTpValue !== null && customTpValue !== undefined
        ? customTpValue
        : document.getElementById(`manual-tp-input-${item.id}`)?.value ||
          document.getElementById('sig-manual-tp-input')?.value ||
          '';

    const parsedTp = Number(String(rawInput).replace(',', '.').trim());
    const exitPrice = Number.isFinite(parsedTp) && parsedTp > 0 ? parsedTp : livePx;
    if (!Number.isFinite(exitPrice) || exitPrice <= 0) {
      showToast('Masukkan harga TP keluar yang valid.', 'warn');
      return;
    }

    const entryNum = Number(item.entry);
    const isBuy = item.direction === 'BUY';

    let calcPips = Number(item.tp1Pips) || 25;
    if (Number.isFinite(entryNum) && Number.isFinite(exitPrice) && spec.pipSize > 0) {
      const signedDiff = isBuy ? exitPrice - entryNum : entryNum - exitPrice;
      calcPips = Number((signedDiff / spec.pipSize).toFixed(1));
    }

    item.outcome = 'MANUAL_TP';
    item.status = 'done';
    item.exitPrice = formatPriceSafe(item.pair, exitPrice);
    item.pipsResult = calcPips;
    item.closedAt = Date.now();
    state.signal.manualRunningTpInput = '';

    const inpEl = document.getElementById('sig-manual-tp-input');
    if (inpEl) inpEl.value = '';

    saveState();
    renderHomeSection();
    renderPerformanceAndLogs();
    renderActiveSignalRunningWidget();

    const pSign = calcPips >= 0 ? '+' : '';
    showToast(`✅ TP Manual HIT (${item.pair} @ ${item.exitPrice}) • ${pSign}${calcPips} pips!`, 'success');

    if (state.config.tgAutoResult) {
      enqueueNotificationJob({
        dedupeKey: `manual-tp-${item.id}`,
        cooldownMs: 60000,
        pushTitle: `✅ TP Manual HIT — ${item.pair}`,
        pushBody: `Keluar @ ${item.exitPrice} (${pSign}${calcPips} pips).`,
        tgHtml: [
          `✅ <b>MANUAL TP HIT — ${escapeHtml(item.pair)}</b>`,
          `Arah: <b>${escapeHtml(item.orderType)}</b> • Entry: <code>${escapeHtml(item.entry)}</code>`,
          `TP Keluar: <code>${escapeHtml(item.exitPrice)}</code> (${pSign}${calcPips} pips)`,
          `Akun: ${escapeHtml(item.accountName)}`
        ].join('\n')
      });
    }
  }

  function moveActiveTradeToBreakeven(logId) {
    const item = state.tradeLogs.find((t) => t.id === logId) || getLatestActiveLogForCurrentPair();
    if (!item) {
      showToast('Tidak ada posisi aktif untuk digeser ke BE.', 'warn');
      return;
    }
    item.sl = item.entry;
    item.slPips = 0;
    item.movedToBe = true;
    saveState();
    renderPerformanceAndLogs();
    renderActiveSignalRunningWidget();
    showToast(`🛡️ SL ${item.pair} digeser ke Breakeven (${item.entry})!`, 'success');
  }

  function cutActiveTradeNow(logId) {
    const item = state.tradeLogs.find((t) => t.id === logId) || getLatestActiveLogForCurrentPair();
    if (!item) {
      showToast('Tidak ada posisi aktif untuk ditutup.', 'warn');
      return;
    }
    const spec = getPairSpecSafe(item.pair);
    const livePx = getCalibratedPrice(item.pair);
    if (!Number.isFinite(livePx) || livePx <= 0) {
      showToast('Harga live belum tersedia untuk menutup posisi.', 'warn');
      return;
    }
    const entryNum = Number(item.entry);
    const isBuy = item.direction === 'BUY';

    let diffPips = 0;
    if (Number.isFinite(entryNum) && Number.isFinite(livePx) && spec.pipSize > 0) {
      const signed = isBuy ? livePx - entryNum : entryNum - livePx;
      diffPips = Number((signed / spec.pipSize).toFixed(1));
    }

    const isProfit = diffPips >= 0;
    item.outcome = isProfit ? 'CUT_TP' : 'CUT_SL';
    item.status = 'done';
    item.exitPrice = formatPriceSafe(item.pair, livePx);
    item.pipsResult = diffPips;
    item.closedAt = Date.now();
    state.signal.manualRunningTpInput = '';

    if (!isProfit) {
      const acc = state.accounts.find((a) => a.id === item.accountId) || getActiveAccount();
      if (acc) acc.curSl = (Number(acc.curSl) || 0) + 1;
      triggerAntiRevengeCooldown(20);
    }

    saveState();
    renderHomeSection();
    renderPerformanceAndLogs();
    renderActiveSignalRunningWidget();

    const pSign = diffPips >= 0 ? '+' : '';
    showToast(`✂️ Posisi ${item.pair} ditutup @ ${item.exitPrice} (${pSign}${diffPips} pips)`, isProfit ? 'success' : 'warn');
  }

  function toggleNewsLockWarning() {
    state.flags.newsLockWarning = !state.flags.newsLockWarning;
    saveState();
    syncFilterButtonsUI();
    renderNewsLockWarning();
    showToast(
      `Peringatan News Lock: ${state.flags.newsLockWarning ? 'ON (Peringatan Saja)' : 'OFF'}`,
      'info'
    );
  }

  function renderNewsLockWarning() {
    const btn = document.getElementById('btn-news-lock-warning');
    if (btn) {
      btn.innerHTML = (global.olfIcon ? global.olfIcon(state.flags.newsLockWarning ? 'bell' : 'bellOff') : '') + ' News Lock Warn: ' + (state.flags.newsLockWarning ? 'ON' : 'OFF');
      btn.className = state.flags.newsLockWarning
        ? 'px-2.5 py-1.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[11px] font-bold'
        : 'px-2.5 py-1.5 rounded-full bg-slate-900 border border-slate-700 text-slate-400 text-[11px] font-bold';
    }

    const banner = document.getElementById('news-lock-warning-banner');
    if (!banner) return;

    const pair = currentSignalObj?.pair || state.signal?.pair || 'XAUUSD';
    const lockInfo =
      state.flags.newsLockWarning &&
      global.LiamNews &&
      typeof global.LiamNews.getActiveNewsLock === 'function'
        ? global.LiamNews.getActiveNewsLock(Date.now(), pair, 30)
        : { locked: false };

    if (lockInfo.locked && lockInfo.event) {
      banner.classList.remove('hidden');
      banner.innerHTML = `${global.olfIcon ? global.olfIcon('warn') : ''} <strong>Peringatan News Lock (±30m):</strong> Mendekati/berlangsung <strong>${escapeHtml(lockInfo.event.title)}</strong> (${escapeHtml(lockInfo.event.timeWib)}). Waspadai lonjakan spread/whipsaw.`;
    } else {
      banner.classList.add('hidden');
    }
  }

  function getActiveAccount() {
    return state.accounts.find((a) => a.id === state.activeAccountId) || state.accounts[0];
  }

  function switchActiveAccount(accountId) {
    state.activeAccountId = accountId;
    saveState();
    renderHomeSection();
    recalculateAndRenderSignal(false);
    const acc = getActiveAccount();
    if (acc) showToast(`Akun aktif: ${acc.name}`, 'info');
  }

  function adjustAccountLimit(field, delta) {
    const acc = getActiveAccount();
    if (!acc) return;
    const currentVal = Number(acc[field]) || 2;
    acc[field] = Math.max(1, Math.min(20, currentVal + delta));
    saveState();
    renderHomeSection();
    recalculateAndRenderSignal(false);
  }

  function adjustAccountCounter(field, delta) {
    const acc = getActiveAccount();
    if (!acc) return;
    const nextVal = Math.max(0, (Number(acc[field]) || 0) + delta);
    acc[field] = nextVal;

    if (field === 'curSl' && delta > 0) {
      triggerAntiRevengeCooldown(20);
      if (nextVal >= (Number(acc.maxSl) || 2)) {
        showToast(`🛑 Batas Max SL Harian (${acc.maxSl}) tercapai pada ${acc.name}!`, 'error');
      }
    } else if (field === 'curEntry' && delta > 0) {
      if (nextVal >= (Number(acc.maxEntry) || 2)) {
        showToast(`⚠️ Kuota Max Entry Harian (${acc.maxEntry}) pada ${acc.name} telah penuh.`, 'warn');
      }
    }

    saveState();
    renderHomeSection();
    recalculateAndRenderSignal(false);
  }

  function resetAllAccountsDailyTrackers(silent = false) {
    state.accounts.forEach((acc) => {
      acc.curEntry = 0;
      acc.curSl = 0;
    });
    state.cooldownUntilMs = 0;
    saveState();
    renderHomeSection();
    recalculateAndRenderSignal(false);
    if (!silent) showToast('Counter Entry & SL harian semua akun direset ke 0.', 'success');
  }

  function getSopProgress() {
    const items = state.sopItems || [];
    if (items.length === 0) return { checked: 0, total: 0, percent: 0, scoreBonus: 0 };
    const checkedCount = items.filter((i) => i.checked).length;
    const percent = Math.round((checkedCount / items.length) * 100);
    const scoreBonus = Number(((checkedCount / items.length) * 0.6).toFixed(1));
    return { checked: checkedCount, total: items.length, percent, scoreBonus };
  }

  function toggleSopItem(id) {
    const item = state.sopItems.find((i) => i.id === id);
    if (!item) return;
    item.checked = !item.checked;
    saveState();
    renderHomeSection();
    recalculateAndRenderSignal(false);
  }

  function addCustomSopItem() {
    const input = document.getElementById('new-sop-input');
    if (!input) return;
    const text = input.value.trim();
    if (!text) {
      showToast('Isi teks aturan SOP terlebih dahulu.', 'warn');
      return;
    }
    state.sopItems.push({
      id: 'sop-' + Date.now(),
      text,
      checked: true
    });
    input.value = '';
    saveState();
    renderHomeSection();
    recalculateAndRenderSignal(false);
    showToast('Aturan SOP kustom ditambahkan.', 'success');
  }

  function removeSopItem(id, ev) {
    if (ev) ev.stopPropagation();
    state.sopItems = state.sopItems.filter((i) => i.id !== id);
    saveState();
    renderHomeSection();
    recalculateAndRenderSignal(false);
  }

  function resetSopChecklist() {
    state.sopItems.forEach((i) => {
      i.checked = false;
    });
    saveState();
    renderHomeSection();
    recalculateAndRenderSignal(false);
    showToast('Checklist SOP direset.', 'info');
  }

  function toggleAddAccountDrawer() {
    const drawer = document.getElementById('add-account-drawer');
    const arrow = document.getElementById('add-account-arrow');
    if (!drawer) return;
    const isHidden = drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !isHidden);
    if (arrow) arrow.textContent = isHidden ? 'Tutup' : 'Buka';
  }

  function saveNewPropAccount() {
    const name = (document.getElementById('new-acc-name')?.value || '').trim();
    const firm = (document.getElementById('new-acc-firm')?.value || 'Prop Firm').trim();
    const balance = Number(document.getElementById('new-acc-balance')?.value) || 5000;
    const riskPct = Number(document.getElementById('new-acc-risk')?.value) || 0.5;
    const maxLot = Number(document.getElementById('new-acc-maxlot')?.value) || 0.5;
    const dailyDdPct = Number(document.getElementById('new-acc-dailydd')?.value) || 4;
    const maxDdPct = Number(document.getElementById('new-acc-maxdd')?.value) || 8;
    const targetPct = Number(document.getElementById('new-acc-target')?.value) || 8;
    const maxEntry = Number(document.getElementById('new-acc-maxentry')?.value) || 2;
    const maxSl = Number(document.getElementById('new-acc-maxsl')?.value) || 2;
    const notes = (document.getElementById('new-acc-notes')?.value || '').trim();

    if (!name) {
      showToast('Masukkan nama akun Prop Firm!', 'error');
      return;
    }

    const newAcc = {
      id: 'acc-' + Date.now(),
      name,
      firm,
      balance,
      equity: balance,
      riskPct,
      maxLot,
      dailyDdPct,
      maxDdPct,
      targetPct,
      minBuffer: Math.round(balance * 0.025),
      maxEntry,
      maxSl,
      curEntry: 0,
      curSl: 0,
      winrate: 70,
      myfxbookId: '',
      notes
    };

    state.accounts.push(newAcc);
    state.activeAccountId = newAcc.id;
    saveState();

    document.getElementById('new-acc-name').value = '';
    document.getElementById('new-acc-notes').value = '';
    toggleAddAccountDrawer();
    renderHomeSection();
    recalculateAndRenderSignal(false);
    showToast(`Akun ${name} berhasil ditambahkan!`, 'success');
  }

  function openEditAccountModal(accountId) {
    const acc = state.accounts.find((a) => a.id === accountId);
    if (!acc) return;

    document.getElementById('edit-acc-id').value = acc.id;
    document.getElementById('edit-acc-name').value = acc.name;
    document.getElementById('edit-acc-firm').value = acc.firm;
    document.getElementById('edit-acc-balance').value = acc.balance;
    document.getElementById('edit-acc-equity').value = acc.equity;
    document.getElementById('edit-acc-risk').value = acc.riskPct;
    document.getElementById('edit-acc-maxlot').value = acc.maxLot;
    document.getElementById('edit-acc-dailydd').value = acc.dailyDdPct;
    document.getElementById('edit-acc-maxdd').value = acc.maxDdPct;
    document.getElementById('edit-acc-target').value = acc.targetPct;
    document.getElementById('edit-acc-buffer').value = acc.minBuffer || 0;
    document.getElementById('edit-acc-maxentry').value = acc.maxEntry || 2;
    document.getElementById('edit-acc-maxsl').value = acc.maxSl || 2;
    document.getElementById('edit-acc-myfxbook').value = acc.myfxbookId || '';
    document.getElementById('edit-acc-notes').value = acc.notes || '';

    openModal('modal-edit-account');
  }

  function saveEditedAccount() {
    const id = document.getElementById('edit-acc-id').value;
    const acc = state.accounts.find((a) => a.id === id);
    if (!acc) return;

    acc.name = (document.getElementById('edit-acc-name').value || acc.name).trim();
    acc.firm = (document.getElementById('edit-acc-firm').value || acc.firm).trim();
    acc.balance = Number(document.getElementById('edit-acc-balance').value) || acc.balance;
    acc.equity = Number(document.getElementById('edit-acc-equity').value) || acc.equity;
    acc.riskPct = Number(document.getElementById('edit-acc-risk').value) || acc.riskPct;
    acc.maxLot = Number(document.getElementById('edit-acc-maxlot').value) || acc.maxLot;
    acc.dailyDdPct = Number(document.getElementById('edit-acc-dailydd').value) || acc.dailyDdPct;
    acc.maxDdPct = Number(document.getElementById('edit-acc-maxdd').value) || acc.maxDdPct;
    acc.targetPct = Number(document.getElementById('edit-acc-target').value) || acc.targetPct;
    acc.minBuffer = Number(document.getElementById('edit-acc-buffer').value) || 0;
    acc.maxEntry = Number(document.getElementById('edit-acc-maxentry').value) || 2;
    acc.maxSl = Number(document.getElementById('edit-acc-maxsl').value) || 2;
    acc.myfxbookId = (document.getElementById('edit-acc-myfxbook').value || '').trim();
    acc.notes = (document.getElementById('edit-acc-notes').value || '').trim();

    saveState();
    closeModal('modal-edit-account');
    renderHomeSection();
    recalculateAndRenderSignal(false);
    showToast(`Data akun ${acc.name} diperbarui!`, 'success');
  }

  function deleteEditedAccount() {
    const id = document.getElementById('edit-acc-id').value;
    if (state.accounts.length <= 1) {
      showToast('Minimal harus ada 1 akun Prop Firm aktif.', 'warn');
      return;
    }
    state.accounts = state.accounts.filter((a) => a.id !== id);
    if (state.activeAccountId === id) {
      state.activeAccountId = state.accounts[0].id;
    }
    saveState();
    closeModal('modal-edit-account');
    renderHomeSection();
    recalculateAndRenderSignal(false);
    showToast('Akun Prop Firm dihapus.', 'info');
  }

  function renderHomeSection() {
    const acc = getActiveAccount();
    if (!acc) return;

    const selectEl = document.getElementById('active-account-select');
    if (selectEl) {
      selectEl.innerHTML = state.accounts
        .map((a) => {
          const pnl = Number(a.equity) - Number(a.balance);
          const sign = pnl >= 0 ? '+' : '';
          return `<option value="${a.id}" ${a.id === acc.id ? 'selected' : ''}>${a.name} — $${Number(a.equity).toFixed(2)} (${sign}$${pnl.toFixed(2)})</option>`;
        })
        .join('');
    }

    const hardLock = evaluateHardRiskLock();
    const lockBanner = document.getElementById('hard-risk-lock-banner');
    const lockReasonEl = document.getElementById('hard-risk-lock-reason');
    if (lockBanner && lockReasonEl) {
      if (hardLock.locked) {
        lockBanner.classList.remove('hidden');
        lockReasonEl.textContent = hardLock.reason;
      } else {
        lockBanner.classList.add('hidden');
      }
    }

    const maxEntry = Number(acc.maxEntry) || 2;
    const maxSl = Number(acc.maxSl) || 2;
    const curEntry = Number(acc.curEntry) || 0;
    const curSl = Number(acc.curSl) || 0;

    setText('disp-max-entry', maxEntry);
    setText('disp-max-entry-2', maxEntry);
    setText('disp-cur-entry', curEntry);
    setText('disp-max-sl', maxSl);
    setText('disp-max-sl-2', maxSl);
    setText('disp-cur-sl', curSl);

    const sop = getSopProgress();
    setText('sop-score-boost', `+${sop.scoreBonus.toFixed(1)} Score`);
    setText('sop-percent-badge', `${sop.percent}%`);

    const sopListEl = document.getElementById('sop-list-container');
    if (sopListEl) {
      sopListEl.innerHTML = state.sopItems
        .map(
          (item) => `
          <div onclick="toggleSopItem('${item.id}')"
            class="cursor-pointer rounded-xl p-3 border transition flex items-start justify-between gap-2.5 ${
              item.checked
                ? 'bg-emerald-950/35 border-emerald-500/45 text-white'
                : 'bg-slate-900/75 border-slate-800 text-slate-300'
            }">
            <div class="flex items-start gap-2.5 min-w-0">
              <span class="mt-0.5 w-5 h-5 rounded-md flex items-center justify-center text-xs font-extrabold shrink-0 ${
                item.checked ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 border border-slate-600 text-transparent'
              }">✓</span>
              <span class="text-xs leading-relaxed ${item.checked ? 'line-through opacity-85' : ''}">${item.text}</span>
            </div>
            <button type="button" onclick="removeSopItem('${item.id}', event)" title="Hapus SOP"
              class="text-slate-500 hover:text-rose-400 text-xs font-bold px-1 shrink-0">✕</button>
          </div>`
        )
        .join('');
    }

    const totalBalance = state.accounts.reduce((sum, a) => sum + (Number(a.balance) || 0), 0);
    const totalEquity = state.accounts.reduce((sum, a) => sum + (Number(a.equity) || 0), 0);
    const netPnl = totalEquity - totalBalance;
    const avgWr = Math.round(
      state.accounts.reduce((sum, a) => sum + (Number(a.winrate) || 70), 0) / Math.max(1, state.accounts.length)
    );

    setText('portfolio-total-equity', `$${totalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    const netEl = document.getElementById('portfolio-net-profit');
    if (netEl) {
      netEl.textContent = `${netPnl >= 0 ? '+' : '-'}$${Math.abs(netPnl).toFixed(2)}`;
      netEl.className = `text-sm font-mono font-extrabold mt-0.5 ${netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`;
    }
    setText('portfolio-avg-winrate', `${avgWr}%`);

    const accListEl = document.getElementById('prop-accounts-list');
    if (accListEl) {
      accListEl.innerHTML = state.accounts
        .map((a) => {
          const eq = Number(a.equity) || 0;
          const bal = Number(a.balance) || 1;
          const pnl = eq - bal;
          const pnlPct = ((pnl / bal) * 100).toFixed(2);
          const dailyDdDollar = (bal * (Number(a.dailyDdPct) || 4)) / 100;
          const maxDdDollar = (bal * (Number(a.maxDdPct) || 8)) / 100;
          const targetDollar = (bal * (Number(a.targetPct) || 8)) / 100;
          const isSelected = a.id === acc.id;

          return `
            <div class="rounded-2xl p-3.5 border transition ${
              isSelected
                ? 'bg-slate-900/95 border-sky-500/60'
                : 'bg-slate-900/65 border-slate-800'
            } space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div onclick="switchActiveAccount('${a.id}')" class="cursor-pointer min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-sm font-extrabold text-white">${a.name}</span>
                    ${isSelected ? '<span class="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 text-[9px] font-extrabold">AKTIF</span>' : ''}
                  </div>
                  <div class="text-[11px] text-slate-400 font-mono mt-0.5">
                    ${a.firm} • Risk ${a.riskPct}% • Max Lot ${a.maxLot}
                  </div>
                </div>
                <button type="button" onclick="openEditAccountModal('${a.id}')"
                  class="px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-[11px] font-bold text-sky-300 active:scale-95 shrink-0">
                  ${global.olfIcon ? global.olfIcon('edit') : ''} Edit Saldo
                </button>
              </div>

              <div class="grid grid-cols-3 gap-2 font-mono text-xs pt-1 border-t border-slate-800/80">
                <div>
                  <span class="text-[9px] text-slate-400 block">EQUITY</span>
                  <strong class="text-white">$${eq.toFixed(2)}</strong>
                </div>
                <div>
                  <span class="text-[9px] text-slate-400 block">GAIN / LOSS</span>
                  <strong class="${pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${pnl >= 0 ? '+' : '-'}$${Math.abs(pnl).toFixed(2)} (${pnlPct}%)</strong>
                </div>
                <div>
                  <span class="text-[9px] text-slate-400 block">TARGET (${a.targetPct}%)</span>
                  <strong class="text-cyan-400">+$${targetDollar.toFixed(0)}</strong>
                </div>
              </div>

              <div class="flex items-center justify-between text-[10px] font-mono text-slate-400 bg-slate-950/70 rounded-xl px-2.5 py-1.5">
                <span>Daily DD Guard: <strong class="text-amber-300">$${dailyDdDollar.toFixed(0)} (${a.dailyDdPct}%)</strong></span>
                <span>Max DD: <strong class="text-rose-300">$${maxDdDollar.toFixed(0)} (${a.maxDdPct}%)</strong></span>
              </div>

              ${a.notes ? `<p class="text-[11px] text-slate-400 italic">Catatan: ${a.notes}</p>` : ''}
            </div>`;
        })
        .join('');
    }
  }

  function setNewsPeriodFilter(period) {
    state.news.period = period;
    saveState();
    renderNewsSection();
  }

  function setNewsImpactFilter(impact) {
    state.news.impact = impact;
    saveState();
    renderNewsSection();
  }

  function setNewsPairFilter(pair) {
    state.news.pair = pair;
    saveState();
    renderNewsSection();
  }

  function setNewsCurrencyFilter(currency) {
    state.news.currency = currency;
    saveState();
    renderNewsSection();
  }

  // Timer refresh news adaptif: kalender rapat 1 mnt di jendela event High,
  // santai 60 mnt di luar jendela; wire penjaga 15 mnt, rapat 2 mnt saat
  // berita mendadak (lihat getAdaptiveNewsRefresh news.js).
  let newsRefreshTimer = null;
  function scheduleNewsAdaptiveRefresh(delayMs) {
    if (newsRefreshTimer) clearTimeout(newsRefreshTimer);
    const delay = Math.min(60 * 60 * 1000, Math.max(15000, Number(delayMs) || 60 * 60 * 1000));
    newsRefreshTimer = setTimeout(() => {
      if (document.hidden) {
        // Hemat data: jangan fetch saat aplikasi tidak terlihat.
        scheduleNewsAdaptiveRefresh(5 * 60 * 1000);
        return;
      }
      syncNewsEngine(false);
    }, delay);
  }

  async function syncNewsEngine(forceToast = false) {
    const statusEl = document.getElementById('news-sync-status');
    if (statusEl) statusEl.textContent = '● Menyinkronkan Kalender & Macro Wire...';

    try {
      if (global.LiamNews && typeof global.LiamNews.fetchLiveMacroWire === 'function') {
        const wireItems = await global.LiamNews.fetchLiveMacroWire(Boolean(forceToast));
        // Wire lama tetap ditampilkan bila sinkronisasi kali ini gagal total.
        if (Array.isArray(wireItems) && wireItems.length > 0) state.news.wire = wireItems;
      }
    } catch (_) {}

    saveState();

    if (statusEl) {
      const meta = global.LiamNews && global.LiamNews.getCalendarStatusMeta
        ? global.LiamNews.getCalendarStatusMeta() : null;
      const ageText = meta && meta.ageMinutes !== null && meta.ageMinutes !== undefined
        ? (meta.ageMinutes < 1 ? 'baru saja' : `${meta.ageMinutes} menit lalu`)
        : null;
      const refreshLabel = meta && meta.refresh && meta.refresh.label
        ? ` · ${meta.refresh.label}` : '';
      if (meta && meta.hasCache && !meta.stale) {
        statusEl.textContent = `● Kalender + Wire via worker (data ${ageText})${refreshLabel}`;
      } else if (meta && meta.hasCache) {
        statusEl.textContent = `● Kalender dari cache terakhir (${ageText}) — sumber live sedang gagal, coba Sinkronkan${refreshLabel}`;
      } else {
        statusEl.textContent = `● Kalender live belum tersedia — tidak ada jadwal karangan yang ditampilkan${refreshLabel}`;
      }
    }

    renderNewsSection();
    renderNewsLockWarning();
    recalculateAndRenderSignal(false);
    // Jadwalkan refresh berikutnya sesuai mode adaptif dan umur cache.
    try {
      const meta2 = global.LiamNews && global.LiamNews.getCalendarStatusMeta
        ? global.LiamNews.getCalendarStatusMeta() : null;
      const ttl = meta2 && meta2.refresh ? meta2.refresh.calendarTtlMs : 60 * 60 * 1000;
      const wireTtl = meta2 && meta2.refresh ? meta2.refresh.wireTtlMs : 15 * 60 * 1000;
      const ageMs = meta2 && meta2.savedAtMs ? Date.now() - meta2.savedAtMs : 0;
      // Bangun untuk yang paling dekat: kalender terjadwal atau wire penjaga.
      scheduleNewsAdaptiveRefresh(Math.min(ttl - ageMs, wireTtl));
    } catch (_) {
      scheduleNewsAdaptiveRefresh(15 * 60 * 1000);
    }
    if (forceToast) showToast('Kalender Ekonomi & Macro Wire diperbarui!', 'success');
  }

  function getFilteredNewsEvents() {
    if (!global.LiamNews || typeof global.LiamNews.buildDynamicEconomicEvents !== 'function') {
      return [];
    }
    const allEvents = global.LiamNews.buildDynamicEconomicEvents(state.prices);
    const dates = global.LiamNews.getWibTodayStrings ? global.LiamNews.getWibTodayStrings() : { today: getWibDateKey(), day6: '9999-99-99', day18: '9999-99-99' };
    const period = state.news.period || 'today';
    const impact = state.news.impact || 'all';
    const pair = state.news.pair || 'ALL';
    const currency = state.news.currency || 'ALL';

    return allEvents.filter((evt) => {
      let dateOk = true;
      if (period === 'today') {
        dateOk = evt.dateStr === dates.today;
      } else if (period === 'week') {
        dateOk = evt.dateStr <= dates.day6;
      } else if (period === 'month') {
        dateOk = evt.dateStr <= dates.day18;
      }

      const impactOk = impact === 'all' || evt.impact === impact;
      const pairOk = pair === 'ALL' || (Array.isArray(evt.affectedPairs) && evt.affectedPairs.includes(pair));
      const currencyOk = currency === 'ALL' || evt.currency === currency;

      return dateOk && impactOk && pairOk && currencyOk;
    });
  }

  // ===== News: ikon SVG kecil (bukan emoji keyboard) =====
  const NEWS_SVG = {
    chevron: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>',
    chart: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/></svg>',
    copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
    external: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4 11 13M19 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h6"/></svg>',
    close: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
  };

  function escAttr(str) {
    return escapeHtml(str).replace(/"/g, '&quot;');
  }

  function newsDateLabel(dateStr) {
    const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return String(dateStr || '');
    const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return `${Number(m[3])} ${bulan[Number(m[2]) - 1] || ''} ${m[1]}`;
  }

  function newsImpactChip(impact) {
    const high = impact === 'high';
    return `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
      high ? 'bg-rose-500/15 text-rose-300 border-rose-500/40' : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
    }"><span class="w-1.5 h-1.5 rounded-full ${high ? 'bg-rose-400' : 'bg-amber-400'}"></span>${high ? 'High' : 'Medium'}</span>`;
  }

  function newsPairTendencyRows(pairs) {
    if (!pairs) return '';
    return Object.keys(pairs).map((pair) => {
      const t = pairs[pair] || {};
      const color = t.dir === 'naik' ? 'text-emerald-300' : t.dir === 'turun' ? 'text-rose-300' : 'text-slate-400';
      const arrow = t.dir === 'naik'
        ? '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>'
        : t.dir === 'turun'
        ? '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14m6-6-6 6-6-6"/></svg>'
        : '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>';
      return `<div class="flex items-start justify-between gap-2 py-1 border-b border-slate-800/60 last:border-0">
        <span class="font-mono text-[11px] font-extrabold text-slate-200">${pair}</span>
        <span class="text-right">
          <span class="inline-flex items-center gap-1 text-[11px] font-extrabold ${color}">${arrow} cenderung ${escapeHtml(t.dir || 'netral')}</span>
          <span class="block text-[10px] text-slate-400">${escapeHtml(t.note || '')}</span>
        </span>
      </div>`;
    }).join('');
  }

  // Panel Konteks & Alasan: analisa multi-faktor dari data sebelumnya.
  function newsContextHtml(evt) {
    if (!evt || evt.impact !== 'high' || !global.LiamNews || !global.LiamNews.analyzeNewsContext) return '';
    const allEvents = global.LiamNews.buildDynamicEconomicEvents(state.prices);
    const ctx = global.LiamNews.analyzeNewsContext(evt, allEvents);
    if (!ctx) return '';
    const famRows = ctx.families.map((f) => `
      <div class="flex items-center justify-between gap-2 py-1 border-b border-slate-800/60 last:border-0">
        <span class="text-[11px] text-slate-300">${escapeHtml(f.label)}</span>
        <span class="text-[11px] font-mono font-bold ${f.count === 0 ? 'text-slate-500' : f.score > 0.25 ? 'text-rose-300' : f.score < -0.25 ? 'text-emerald-300' : 'text-slate-400'}">${escapeHtml(f.reading)}${f.count ? ` (${f.count} data, skor ${f.score > 0 ? '+' : ''}${String(Math.round(f.score * 10) / 10).replace('.', ',')})` : ''}</span>
      </div>`).join('');
    const factorRows = ctx.factors.slice(0, 8).map((f) => `
      <li class="text-[11px] text-slate-300 leading-relaxed">
        <strong class="text-slate-100">${escapeHtml(f.label)}</strong>
        <span class="text-slate-500">(${newsDateLabel(f.dateStr)} ${escapeHtml(f.timeWib)})</span> —
        ${escapeHtml(f.reason)}
      </li>`).join('');
    const historyRows = ctx.history.map((h) => `
      <li class="text-[11px] text-slate-400 font-mono">${newsDateLabel(h.dateStr)} ${escapeHtml(h.timeWib)} — Aktual ${escapeHtml(h.actual)} · Prakiraan ${escapeHtml(h.forecast)} · Sebelumnya ${escapeHtml(h.previous)}${h.released ? '' : ' (belum rilis)'}</li>`).join('');
    return `
      <div class="space-y-2">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-violet-300">Konteks &amp; Alasan — Data Sebelumnya</div>
        <div class="rounded-xl bg-violet-950/25 border border-violet-500/35 p-3 space-y-2">
          ${ctx.bias ? `
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <strong class="text-xs text-white">${escapeHtml(ctx.bias.currencyText)}</strong>
              <span class="px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/50 text-violet-200 text-[10px] font-extrabold">Keyakinan ${escapeHtml(ctx.bias.confidence)}</span>
            </div>
            <p class="text-xs text-slate-200 leading-relaxed">${escapeHtml(ctx.bias.xauText)}</p>
            <p class="text-[11px] text-slate-400 leading-relaxed">${escapeHtml(ctx.bias.reason)}</p>`
          : `<p class="text-xs text-slate-300 leading-relaxed">${escapeHtml(ctx.insufficientText || '')}</p>`}
          <div>
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Tren data sebelumnya</div>
            <p class="text-[11px] text-slate-300 leading-relaxed">${escapeHtml(ctx.trendText)}</p>
            <p class="text-[11px] text-slate-500 leading-relaxed">${escapeHtml(ctx.historyText)}</p>
            ${historyRows ? `<ul class="mt-1 space-y-0.5">${historyRows}</ul>` : ''}
          </div>
          <div>
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Faktor terkait yang sudah rilis</div>
            ${famRows}
            ${factorRows ? `<ul class="mt-1.5 space-y-1 list-disc pl-4">${factorRows}</ul>`
              : '<p class="text-[11px] text-slate-500">Belum ada faktor terkait yang rilis dengan angka lengkap di kalender ini.</p>'}
          </div>
          <div>
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Konteks suku bunga</div>
            <p class="text-[11px] text-slate-300 leading-relaxed">${escapeHtml(ctx.rateContext.lastText)}</p>
            <p class="text-[11px] text-slate-300 leading-relaxed">${escapeHtml(ctx.rateContext.nextText)}</p>
            <p class="text-[11px] text-slate-400 leading-relaxed">${escapeHtml(ctx.rateContext.pathText)}</p>
          </div>
          <div>
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">Syarat entry yang aman</div>
            <ul class="mt-1 space-y-1 list-disc pl-4">
              ${ctx.entryRules.map((r) => `<li class="text-[11px] text-slate-300 leading-relaxed">${escapeHtml(r)}</li>`).join('')}
            </ul>
          </div>
          <p class="text-[10px] text-slate-500 leading-relaxed">${escapeHtml(ctx.disclaimer)}</p>
        </div>
      </div>`;
  }


  // Badge + panel potensi spike (estimasi mentah, bukan arah/kepastian).
  function newsSpikeBadge(evt, allEvents) {
    if (!global.LiamNews || !global.LiamNews.estimateSpikePotential) return '';
    const sp = global.LiamNews.estimateSpikePotential(evt, allEvents);
    if (!sp) return '';
    const color = sp.pct >= 75 ? 'bg-rose-500/15 border-rose-400/50 text-rose-200'
      : sp.pct >= 55 ? 'bg-orange-500/15 border-orange-400/50 text-orange-200'
      : sp.pct >= 35 ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
      : 'bg-slate-800 border-slate-700 text-slate-300';
    return `<span class="px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${color}">Potensi spike ${escapeHtml(sp.rangeText)} · ${escapeHtml(sp.category)}</span>`;
  }

  function newsSpikeChainHtml(evt) {
    if (!global.LiamNews) return '';
    const allEvents = global.LiamNews.buildDynamicEconomicEvents(state.prices);
    const sp = global.LiamNews.estimateSpikePotential
      ? global.LiamNews.estimateSpikePotential(evt, allEvents) : null;
    const chain = global.LiamNews.analyzeNewsChain
      ? global.LiamNews.analyzeNewsChain(evt, allEvents) : null;
    const countdown = global.LiamNews.newsCountdownText
      ? global.LiamNews.newsCountdownText(evt) : '';
    let reaction = null;
    if (global.LiamNews.measureNewsReaction) {
      try {
        const bundle = getCandlesForEngine(evt.primaryPair || 'XAUUSD', 'M15');
        reaction = global.LiamNews.measureNewsReaction(evt, bundle.candles || []);
      } catch (_) { reaction = null; }
    }
    const chainRows = (list, emptyText) => list && list.length ? list.map((c) => `
      <li class="text-[11px] text-slate-300 leading-relaxed">
        <strong class="text-slate-100">${escapeHtml(c.label)}</strong> — ${escapeHtml(c.why)}
        ${c.event
          ? `<span class="block text-slate-500 font-mono">${newsDateLabel(c.event.dateStr)} ${escapeHtml(c.event.timeWib)} · Aktual ${escapeHtml(c.event.actual)} · Prakiraan ${escapeHtml(c.event.forecast)} · Sebelumnya ${escapeHtml(c.event.previous)}${c.event.released ? '' : ' (belum rilis)'}</span>`
          : `<span class="block text-slate-500">${escapeHtml(c.note || '')}</span>`}
      </li>`).join('')
      : `<li class="text-[11px] text-slate-500">${escapeHtml(emptyText)}</li>`;
    return `
      ${sp ? `
      <div class="space-y-2">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-orange-300">Potensi Spike — Patokan Mentah</div>
        <div class="rounded-xl bg-orange-950/25 border border-orange-500/35 p-3 space-y-1.5">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <strong class="text-sm text-white">${escapeHtml(sp.rangeText)} · ${escapeHtml(sp.category)}</strong>
            <span class="text-[10px] font-mono text-orange-200">estimasi kasar ±${sp.pct}%</span>
          </div>
          <div class="h-2 rounded-full bg-slate-800 overflow-hidden"><div class="h-full bg-orange-400" style="width:${sp.pct}%"></div></div>
          <p class="text-[11px] text-slate-300 leading-relaxed">${escapeHtml(sp.definition)}</p>
          <ul class="space-y-1 list-disc pl-4">
            ${sp.drivers.map((d) => `<li class="text-[11px] text-slate-400 leading-relaxed">${escapeHtml(d)}</li>`).join('')}
          </ul>
          ${countdown ? `<p class="text-[11px] font-bold text-amber-200">${escapeHtml(countdown)}</p>` : ''}
        </div>
      </div>` : ''}
      ${chain ? `
      <div class="space-y-2">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-teal-300">Rantai Terkait — News Saling Terikat</div>
        <div class="rounded-xl bg-teal-950/25 border border-teal-500/35 p-3 space-y-2">
          <p class="text-[11px] text-slate-400 leading-relaxed">${escapeHtml(chain.text)}</p>
          <div>
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Dipengaruhi oleh (sebelumnya)</div>
            <ul class="mt-1 space-y-1.5 list-disc pl-4">${chainRows(chain.upstream, 'Tidak ada rantai hulu yang dipetakan.')}</ul>
          </div>
          <div>
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Memengaruhi (berikutnya)</div>
            <ul class="mt-1 space-y-1.5 list-disc pl-4">${chainRows(chain.downstream, 'Tidak ada rantai hilir yang dipetakan.')}</ul>
          </div>
        </div>
      </div>` : ''}
      ${reaction ? `
      <div class="space-y-2">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">Reaksi Harga Nyata (Candle Aplikasi)</div>
        <div class="rounded-xl bg-slate-900/85 border border-slate-800 p-3">
          <p class="text-[11px] text-slate-300 leading-relaxed">${escapeHtml(reaction.available ? reaction.text : reaction.reason)}</p>
        </div>
      </div>` : ''}`;
  }


  // Panel arah spekulasi BUY/SELL/WAIT dari data berjalan (news.js).
  function newsDirectionHtml(evt, allEvents) {
    if (!evt || !global.LiamNews || !global.LiamNews.analyzeNewsDirection) return '';
    let reaction = null;
    if (global.LiamNews.measureNewsReaction) {
      try {
        const bundle = getCandlesForEngine(evt.primaryPair || 'XAUUSD', 'M15');
        reaction = global.LiamNews.measureNewsReaction(evt, bundle.candles || []);
      } catch (_) { reaction = null; }
    }
    const d = global.LiamNews.analyzeNewsDirection(
      evt, allEvents || global.LiamNews.buildDynamicEconomicEvents(state.prices),
      { pair: evt.primaryPair || evt.verdictPair || 'XAUUSD', reaction });
    if (!d) return '';
    const cls = d.bias === 'BUY' ? 'news-dir-buy' : d.bias === 'SELL' ? 'news-dir-sell' : 'news-dir-wait';
    return `
      <div class="news-direction-panel ${cls}">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span class="text-[10px] font-extrabold uppercase tracking-wider">Arah Spekulasi ${escapeHtml(d.pair)} · ${escapeHtml(d.phase)}</span>
          <span class="news-dir-badge">BIAS ${escapeHtml(d.bias)} · keyakinan ${escapeHtml(d.confidence)}</span>
        </div>
        <ul class="mt-1.5 space-y-1 list-disc pl-4">
          ${d.reasons.map((r) => `<li class="text-[11px] leading-relaxed">${escapeHtml(r)}</li>`).join('')}
        </ul>
        <p class="text-[11px] leading-relaxed mt-1.5"><strong>Konfirmasi:</strong> ${escapeHtml(d.confirmation.replace(/^Konfirmasi: /, ''))}</p>
        <p class="text-[11px] leading-relaxed"><strong>Invalidasi:</strong> ${escapeHtml(d.invalidation.replace(/^Invalidasi[^:]*: /, ''))}</p>
        <p class="text-[10px] leading-relaxed opacity-80">${escapeHtml(d.disclaimer)}</p>
      </div>`;
  }

  function renderNewsSection() {
    document.querySelectorAll('.news-period-btn').forEach((btn) => {
      const active = btn.getAttribute('data-news-period') === state.news.period;
      btn.className = active
        ? 'news-period-btn min-h-[38px] py-2 rounded-xl text-xs font-bold bg-blue-600 text-white'
        : 'news-period-btn min-h-[38px] py-2 rounded-xl text-xs font-bold bg-slate-900 border border-slate-800 text-slate-300';
    });

    document.querySelectorAll('.news-impact-btn').forEach((btn) => {
      const imp = btn.getAttribute('data-news-impact');
      const active = imp === state.news.impact;
      const baseColor = imp === 'high' ? 'text-rose-300' : imp === 'medium' ? 'text-amber-300' : 'text-slate-300';
      btn.className = active
        ? 'news-impact-btn min-h-[38px] py-2 rounded-xl text-xs font-bold bg-blue-600 text-white'
        : `news-impact-btn min-h-[38px] py-2 rounded-xl text-xs font-bold bg-slate-900 border border-slate-800 ${baseColor}`;
    });

    document.querySelectorAll('.news-pair-btn').forEach((btn) => {
      const p = btn.getAttribute('data-news-pair');
      const active = p === state.news.pair;
      btn.className = active
        ? 'news-pair-btn min-h-[36px] py-1.5 rounded-lg text-[11px] font-bold bg-sky-500/20 border border-sky-400/50 text-sky-300'
        : 'news-pair-btn min-h-[36px] py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 border border-slate-800 text-slate-400';
    });

    document.querySelectorAll('.news-currency-btn').forEach((btn) => {
      const c = btn.getAttribute('data-news-currency');
      const active = c === (state.news.currency || 'ALL');
      btn.className = active
        ? 'news-currency-btn min-h-[36px] py-1.5 rounded-lg text-[11px] font-bold bg-amber-500/20 border border-amber-400/50 text-amber-300'
        : 'news-currency-btn min-h-[36px] py-1.5 rounded-lg text-[11px] font-bold bg-slate-900 border border-slate-800 text-slate-400';
    });

    const allEvents = global.LiamNews && typeof global.LiamNews.buildDynamicEconomicEvents === 'function'
      ? global.LiamNews.buildDynamicEconomicEvents(state.prices)
      : [];
    const filtered = getFilteredNewsEvents();

    const summaryEl = document.getElementById('news-summary-banner');
    if (summaryEl) {
      const highCount = filtered.filter((e) => e.impact === 'high').length;
      const calMeta = global.LiamNews && global.LiamNews.getCalendarStatusMeta
        ? global.LiamNews.getCalendarStatusMeta() : null;
      const staleNote = calMeta && calMeta.hasCache && calMeta.stale
        ? `<span class="block mb-1 text-amber-300">Menampilkan kalender dari cache terakhir (${calMeta.ageMinutes === null ? 'umur tidak diketahui' : calMeta.ageMinutes < 1 ? 'baru saja' : `${calMeta.ageMinutes} menit lalu`}) karena sumber live sedang gagal diambil. Angka aktual bisa belum terbarui.</span>`
        : '';
      summaryEl.innerHTML = allEvents.length === 0
        ? 'Kalender live tidak tersedia saat ini dan belum ada cache tersimpan. Tidak ada jadwal karangan yang ditampilkan; ketuk Sinkronkan untuk mencoba lagi lewat worker.'
        : staleNote + `Menampilkan <strong>${filtered.length}</strong> agenda makro (<strong>${highCount} High Impact</strong>) untuk filter aktif. Ketuk kartu event untuk detail, potensi spike, rantai terkait, dan analisa skenario. Hindari entry agresif ±30 menit menjelang rilis data merah.` +
          (() => {
            const now = Date.now();
            const upcomingHigh = allEvents
              .filter((e) => e.impact === 'high' && e.timestampMs && e.timestampMs > now)
              .sort((a, b) => a.timestampMs - b.timestampMs).slice(0, 3);
            if (!upcomingHigh.length) return '';
            const items = upcomingHigh.map((e) => {
              const sp = global.LiamNews.estimateSpikePotential
                ? global.LiamNews.estimateSpikePotential(e, allEvents) : null;
              return `${escapeHtml(e.title)} (${newsDateLabel(e.dateStr)} ${escapeHtml(e.timeWib)}${sp ? `, spike ${escapeHtml(sp.rangeText)}` : ''})`;
            }).join(' · ');
            return `<span class="block mt-1 text-slate-400">High impact terdekat: ${items}.</span>`;
          })();
    }

    const bestEvt = global.LiamNews && typeof global.LiamNews.pickBestNewsOpportunity === 'function'
      ? global.LiamNews.pickBestNewsOpportunity(filtered.length > 0 ? filtered : allEvents, state.news.pair)
      : (filtered[0] || allEvents[0]);

    const bestContentEl = document.getElementById('best-news-content');
    if (bestContentEl && !bestEvt) {
      bestContentEl.innerHTML = emptyState('Kalender live tidak tersedia', 'Tidak ada event karangan yang ditampilkan.', 'calendar');
    }
    if (bestContentEl && bestEvt) {
      const dirBadge = bestEvt.verdictDirection === 'BUY'
        ? '<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono font-extrabold">BUY</span>'
        : bestEvt.verdictDirection === 'SELL'
        ? '<span class="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-mono font-extrabold">SELL</span>'
        : '<span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono font-extrabold">WAIT</span>';

      bestContentEl.innerHTML = `
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <strong class="text-white text-sm">${escapeHtml(bestEvt.title)} (${escapeHtml(bestEvt.timeWib)})</strong>
          <div class="flex items-center gap-1.5 text-[11px]">
            <span class="font-mono font-bold text-cyan-300">${escapeHtml(bestEvt.verdictPair)}</span>
            ${dirBadge}
          </div>
        </div>
        <p class="text-slate-300 mt-1">${escapeHtml(bestEvt.verdictSummary)}</p>
        ${newsDirectionHtml(bestEvt, allEvents)}
        <div class="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
          <span class="text-[11px] font-mono text-amber-300">${escapeHtml(bestEvt.verdictConfidence)}</span>
          <span class="flex items-center gap-1.5 flex-wrap">
            <button type="button" onclick="openNewsEventDetail('${escAttr(bestEvt.id)}')"
              class="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 text-[11px] font-extrabold active:scale-95">
              Detail &amp; Analisa
            </button>
            <button type="button" onclick="viewNewsEventOnChart('${escAttr(bestEvt.id)}')"
              class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 text-white text-[11px] font-extrabold active:scale-95">
              ${NEWS_SVG.chart} Lihat di Chart
            </button>
            <button type="button" onclick="applyNewsEventToSignalTab('${escAttr(bestEvt.id)}')"
              class="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-extrabold active:scale-95">
              Muat ke Terminal
            </button>
          </span>
        </div>
      `;
    }

    const wireListEl = document.getElementById('breaking-wire-list');
    if (wireListEl) {
      const wireData = state.news.wire && state.news.wire.length > 0 ? state.news.wire : [];
      if (wireData.length === 0) {
        wireListEl.innerHTML = emptyState('Macro wire live tidak tersedia', 'Tidak ada headline karangan yang ditampilkan.', 'news');
      } else {
        wireListEl.innerHTML = wireData.map((w) => {
          const description = w.description
            ? (global.LiamNews && global.LiamNews.cleanWireDescription
              ? global.LiamNews.cleanWireDescription(w.description)
              : String(w.description))
            : '';
          const analysis = w.impactExplanation
            ? { tag: w.impactTag, label: w.impactLabel, explanation: w.impactExplanation, pairs: w.impactPairs }
            : (global.LiamNews && global.LiamNews.analyzeWireHeadline
              ? global.LiamNews.analyzeWireHeadline(w.title, description)
              : { tag: w.impactTag || 'PANTAU', label: '', explanation: '', pairs: '' });
          return `
          <div class="rounded-xl bg-slate-900/85 border border-slate-800 p-3 space-y-1.5">
            <div class="flex items-center justify-between gap-2 text-[10px] font-mono">
              <span class="text-sky-400 font-bold">${escapeHtml(w.source || 'FXSTREET LIVE WIRE')}</span>
              <span class="px-2 py-0.5 rounded bg-slate-800 text-amber-300 font-bold">${escapeHtml(analysis.tag || 'PANTAU')} • ${escapeHtml(w.time || '')}</span>
            </div>
            <div class="text-xs font-bold text-slate-100 leading-snug">${escapeHtml(w.title)}</div>
            ${description ? `
            <div>
              <div class="text-[9px] font-extrabold uppercase tracking-wider text-slate-500">Deskripsi singkat (FXStreet)</div>
              <p class="text-[11px] text-slate-300 leading-relaxed">${escapeHtml(description)}</p>
            </div>` : ''}
            ${analysis.explanation ? `<p class="text-[11px] text-slate-400 leading-relaxed"><strong class="text-slate-300">${escapeHtml(analysis.label || '')}.</strong> ${escapeHtml(analysis.explanation)}</p>` : ''}
            ${analysis.pairs ? `<div class="text-[10px] font-mono text-cyan-300">${escapeHtml(analysis.pairs)} <span class="text-slate-500">— indikasi, bukan sinyal</span></div>` : ''}
            ${w.link ? `<a href="${escAttr(w.link)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-[10px] font-bold text-sky-400">Buka sumber FXStreet ${NEWS_SVG.external} <span class="font-normal text-slate-500">(mungkin terblokir di Indonesia — deskripsi di atas sudah cukup)</span></a>` : ''}
          </div>`;
        }).join('');
      }
    }

    const eventsContainer = document.getElementById('news-events-list');
    if (!eventsContainer) return;

    if (filtered.length === 0) {
      eventsContainer.innerHTML = allEvents.length === 0
        ? emptyState('Kalender live tidak tersedia', 'Sumber kalender ekonomi sedang tidak bisa diakses dan belum ada cache tersimpan di HP ini. Tidak ada jadwal karangan yang ditampilkan; ketuk Sinkronkan untuk mencoba lagi lewat worker.', 'calendar')
        : emptyState('Tidak ada jadwal news sesuai filter ini', 'Coba ubah periode ke "Minggu Ini" atau longgarkan filter mata uang/dampak.', 'search');
      return;
    }

    eventsContainer.innerHTML = filtered.map((evt) => {
      const isHigh = evt.impact === 'high';
      const released = evt.actualNum !== null && evt.actualNum !== undefined;
      const dirChip = evt.verdictDirection === 'BUY'
        ? '<span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-mono font-extrabold">BUY bias</span>'
        : evt.verdictDirection === 'SELL'
        ? '<span class="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-mono font-extrabold">SELL bias</span>'
        : '<span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-mono font-extrabold">WAIT</span>';
      const ctxBadge = isHigh && global.LiamNews && global.LiamNews.newsContextBadge
        ? global.LiamNews.newsContextBadge(evt, allEvents) : null;
      return `
        <div class="glass-card rounded-2xl border ${isHigh ? 'border-rose-500/35' : 'border-slate-800'} overflow-hidden">
          <button type="button" onclick="openNewsEventDetail('${escAttr(evt.id)}')"
            class="w-full text-left p-4 space-y-2.5 active:bg-slate-900/60">
            <div class="flex items-center justify-between gap-2">
              <span class="flex items-center gap-1.5 flex-wrap">
                <span class="px-2 py-0.5 rounded-md bg-slate-800 font-mono text-[10px] font-extrabold text-sky-300">${escapeHtml(evt.currency)}</span>
                ${newsImpactChip(evt.impact)}
                ${released ? '<span class="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 text-[10px] font-extrabold">Sudah rilis</span>' : ''}
              </span>
              <span class="flex items-center gap-1 text-slate-400">
                <span class="text-[11px] font-mono">${newsDateLabel(evt.dateStr)} • <strong class="text-white">${escapeHtml(evt.timeWib)}</strong></span>
                ${NEWS_SVG.chevron}
              </span>
            </div>
            <div>
              <h3 class="text-sm font-extrabold text-white leading-snug">${escapeHtml(evt.title)}</h3>
              <div class="text-[11px] text-slate-400 mt-0.5">${escapeHtml(evt.indicatorLabel || '')} • Pair: ${(evt.affectedPairs || []).map(escapeHtml).join(', ')}</div>
            </div>
            <div class="grid grid-cols-3 gap-2 text-center font-mono text-xs bg-slate-950/75 rounded-xl p-2.5 border border-slate-800/80">
              <div><span class="text-[9px] text-slate-400 block">AKTUAL</span><strong class="${released ? 'text-amber-300' : 'text-slate-500'}">${escapeHtml(evt.actual)}</strong></div>
              <div><span class="text-[9px] text-slate-400 block">PRAKIRAAN</span><strong class="text-sky-300">${escapeHtml(evt.forecast)}</strong></div>
              <div><span class="text-[9px] text-slate-400 block">SEBELUMNYA</span><strong class="text-slate-200">${escapeHtml(evt.previous)}</strong></div>
            </div>
            <div class="flex items-center justify-between gap-2">
              <span class="text-[10px] font-mono text-slate-400">${escapeHtml(evt.verdictPair)} • ${escapeHtml(evt.verdictConfidence)}</span>
              ${dirChip}
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">${newsSpikeBadge(evt, allEvents)}${ctxBadge ? `<span class="px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/50 text-violet-200 text-[10px] font-extrabold">${escapeHtml(ctxBadge.text)} · keyakinan ${escapeHtml(ctxBadge.confidence)}</span>` : ''}</div>
          </button>
          <div class="grid grid-cols-3 gap-2 px-4 pb-4">
            <button type="button" onclick="openNewsEventDetail('${escAttr(evt.id)}')"
              class="min-h-[38px] py-2 rounded-xl bg-blue-600 text-white text-[11px] font-extrabold active:scale-95">Detail &amp; Analisa</button>
            <button type="button" onclick="viewNewsEventOnChart('${escAttr(evt.id)}')"
              class="min-h-[38px] py-2 rounded-xl bg-sky-600/20 border border-sky-500/50 text-sky-300 text-[11px] font-extrabold active:scale-95 inline-flex items-center justify-center gap-1">${NEWS_SVG.chart} Lihat di Chart</button>
            <button type="button" onclick="copyNewsEventPlan('${escAttr(evt.id)}')"
              class="min-h-[38px] py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-bold active:scale-95 inline-flex items-center justify-center gap-1">${NEWS_SVG.copy} Copy Info</button>
          </div>
        </div>`;
    }).join('');
  }

  function openNewsEventDetail(id) {
    const evt = findNewsEventById(id);
    const modal = document.getElementById('news-detail-modal');
    const body = document.getElementById('news-detail-body');
    if (!evt || !modal || !body) return;
    const analysis = global.LiamNews && global.LiamNews.analyzeNewsEvent
      ? global.LiamNews.analyzeNewsEvent(evt) : null;
    const released = evt.actualNum !== null && evt.actualNum !== undefined;

    const scenarioHtml = analysis && !released ? `
      <div class="space-y-2">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">Analisa Pra-Rilis — Skenario</div>
        ${analysis.preBias ? `
          <div class="rounded-xl bg-amber-950/30 border border-amber-500/35 p-3 space-y-1.5">
            <div class="text-[11px] font-extrabold text-amber-200">${escapeHtml(analysis.preBias.label)}</div>
            <p class="text-xs text-slate-200 leading-relaxed">${escapeHtml(analysis.preBias.text)}</p>
            ${analysis.preBias.pairs ? `<div class="pt-1">${newsPairTendencyRows(analysis.preBias.pairs)}</div>` : ''}
          </div>` : ''}
        ${analysis.scenarios.map((sc) => `
          <div class="rounded-xl bg-slate-900/85 border border-slate-800 p-3 space-y-1.5">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <strong class="text-xs text-white">${escapeHtml(sc.title)}</strong>
              <span class="text-[11px] font-mono font-bold text-cyan-300">${escapeHtml(sc.currencyEffect)}</span>
            </div>
            <p class="text-xs text-slate-300 leading-relaxed">${escapeHtml(sc.reason)}</p>
            ${sc.pairs ? `<div class="pt-1">${newsPairTendencyRows(sc.pairs)}</div>` : ''}
          </div>`).join('')}
      </div>` : '';

    const postHtml = analysis && released && analysis.post ? `
      <div class="space-y-2">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">Analisa Hasil Rilis</div>
        <div class="rounded-xl bg-cyan-950/30 border border-cyan-500/35 p-3 space-y-1.5">
          <p class="text-xs text-slate-100 leading-relaxed">${escapeHtml(analysis.post.surpriseText)}</p>
          <div class="text-[11px] font-mono font-bold text-cyan-300">${escapeHtml(analysis.post.currencyEffect)}</div>
          <p class="text-xs text-slate-300 leading-relaxed">${escapeHtml(analysis.post.reason)}</p>
          ${analysis.post.pairs ? `<div class="pt-1">${newsPairTendencyRows(analysis.post.pairs)}</div>` : ''}
          <p class="text-[11px] text-slate-400 leading-relaxed">${escapeHtml(analysis.post.note)}</p>
        </div>
      </div>` : '';

    body.innerHTML = `
      <div class="flex items-start justify-between gap-3">
        <div class="space-y-1.5">
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-sky-400">Market Calendar ${escapeHtml(evt.currency)}</div>
          <h3 class="text-lg font-extrabold text-white leading-tight">${escapeHtml(evt.title)}</h3>
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="px-2 py-0.5 rounded-md bg-slate-800 font-mono text-[10px] font-extrabold text-sky-300">${escapeHtml(evt.currency)}</span>
            ${newsImpactChip(evt.impact)}
            <span class="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300">${newsDateLabel(evt.dateStr)} • ${escapeHtml(evt.timeWib)} (Asia/Jakarta)</span>
            ${released ? '<span class="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 text-[10px] font-extrabold">Sudah rilis</span>' : '<span class="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-extrabold">Belum rilis</span>'}
          </div>
        </div>
        <button type="button" onclick="closeNewsEventDetail()" aria-label="Tutup detail"
          class="shrink-0 w-9 h-9 rounded-full bg-slate-800 border border-slate-700 text-slate-200 inline-flex items-center justify-center active:scale-95">${NEWS_SVG.close}</button>
      </div>

      <div class="grid grid-cols-3 gap-2 text-center font-mono">
        <div class="rounded-xl bg-slate-950/80 border border-slate-800 p-3">
          <span class="text-[9px] tracking-wider text-slate-400 block">AKTUAL</span>
          <strong class="text-base ${released ? 'text-amber-300' : 'text-slate-500'}">${escapeHtml(evt.actual)}</strong>
        </div>
        <div class="rounded-xl bg-slate-950/80 border border-slate-800 p-3">
          <span class="text-[9px] tracking-wider text-slate-400 block">PRAKIRAAN</span>
          <strong class="text-base text-sky-300">${escapeHtml(evt.forecast)}</strong>
        </div>
        <div class="rounded-xl bg-slate-950/80 border border-slate-800 p-3">
          <span class="text-[9px] tracking-wider text-slate-400 block">SEBELUMNYA</span>
          <strong class="text-base text-slate-100">${escapeHtml(evt.previous)}</strong>
        </div>
      </div>

      <div class="rounded-xl bg-slate-900/85 border border-slate-800 p-3 space-y-1">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-sky-400">Deskripsi — ${escapeHtml(evt.indicatorLabel || evt.title)}</div>
        <p class="text-xs text-slate-300 leading-relaxed">${escapeHtml(analysis ? analysis.description : (evt.description || ''))}</p>
        <div class="text-[11px] text-slate-400">Pair terdampak: <span class="font-mono text-slate-200">${(evt.affectedPairs || []).map(escapeHtml).join(', ')}</span></div>
      </div>

      ${newsDirectionHtml(evt)}
      ${newsSpikeChainHtml(evt)}
      ${newsContextHtml(evt)}
      ${scenarioHtml}
      ${postHtml}

      <div class="rounded-xl bg-slate-900/85 border border-slate-800 p-3 space-y-1">
        <div class="text-[10px] font-extrabold uppercase tracking-wider text-sky-400">Sumber</div>
        <p class="text-xs text-slate-300">${escapeHtml(analysis ? analysis.source : (evt.source || 'ForexFactory (kalender ekonomi)'))}</p>
        <p class="text-[11px] text-amber-300/90 leading-relaxed">${escapeHtml(analysis ? analysis.disclaimer : 'Prediksi sementara, bukan kepastian.')}</p>
      </div>

      <div class="grid grid-cols-2 gap-2 pb-1">
        <button type="button" onclick="viewNewsEventOnChart('${escAttr(evt.id)}')"
          class="min-h-[42px] py-2.5 rounded-xl bg-sky-600 text-white text-xs font-extrabold active:scale-95 inline-flex items-center justify-center gap-1.5">${NEWS_SVG.chart} Lihat di Chart</button>
        <button type="button" onclick="copyNewsEventPlan('${escAttr(evt.id)}')"
          class="min-h-[42px] py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-100 text-xs font-bold active:scale-95 inline-flex items-center justify-center gap-1.5">${NEWS_SVG.copy} Copy Info</button>
      </div>`;
    modal.classList.remove('hidden');
    syncModalScrollLock();
  }

  function closeNewsEventDetail() {
    const modal = document.getElementById('news-detail-modal');
    if (modal) modal.classList.add('hidden');
    syncModalScrollLock();
  }

  function updateChartNewsEventBanner() {
    const banner = document.getElementById('chart-news-event-banner');
    if (!banner) return;
    const ev = state.chart && state.chart.newsEvent;
    if (!ev || ev.pair !== (state.chart.pair || 'XAUUSD')) {
      banner.classList.add('hidden');
      banner.classList.remove('flex');
      banner.innerHTML = '';
      return;
    }
    banner.classList.remove('hidden');
    banner.classList.add('flex');
    banner.innerHTML = `
      <span class="text-[11px] leading-snug"><strong class="text-amber-300">Event news:</strong>
      <span class="text-slate-100 font-bold">${escapeHtml(ev.title)}</span>
      <span class="text-slate-400">• ${escapeHtml(ev.currency || '')} • ${newsDateLabel(ev.dateStr)} ${escapeHtml(ev.timeWib || '')} • garis penanda di chart bila waktunya masuk rentang candle</span></span>
      <button type="button" onclick="clearChartNewsEvent()" aria-label="Hapus penanda event"
        class="shrink-0 w-7 h-7 rounded-full bg-slate-800 border border-slate-700 text-slate-300 inline-flex items-center justify-center active:scale-95">${NEWS_SVG.close}</button>`;
  }

  function clearChartNewsEvent() {
    if (state.chart) state.chart.newsEvent = null;
    saveState();
    updateChartNewsEventBanner();
    renderLiamChart(state.chart.pair || 'XAUUSD', state.chart.interval || '15');
  }

  function viewNewsEventOnChart(id) {
    const evt = findNewsEventById(id);
    if (!evt) return;
    const pair = evt.primaryPair || evt.verdictPair || 'XAUUSD';
    closeNewsEventDetail();
    state.chart.pair = pair;
    state.chart.interval = '15';
    state.chart.newsEvent = {
      id: evt.id, title: evt.title, currency: evt.currency,
      dateStr: evt.dateStr, timeWib: evt.timeWib,
      timestampMs: evt.timestampMs || null, pair
    };
    saveState();
    if (state.activeTab !== 'chart') switchMainTab('chart');
    const sel = document.getElementById('chart-pair-select');
    if (sel) sel.value = pair;
    updateChartNewsEventBanner();
    renderLiamChart(pair, '15');
    scanChartStructure(false);
    showToast(`Chart ${pair} M15 — event ${evt.title} (${evt.timeWib})`, 'info');
  }

  function findNewsEventById(id) {
    if (!global.LiamNews || typeof global.LiamNews.buildDynamicEconomicEvents !== 'function') return null;
    const events = global.LiamNews.buildDynamicEconomicEvents(state.prices);
    return events.find((e) => e.id === id) || null;
  }

  function applyNewsEventToSignalTab(id) {
    const evt = findNewsEventById(id);
    if (!evt) return;
    if (evt.verdictPair && getPairSpecSafe(evt.verdictPair)) {
      state.signal.pair = evt.verdictPair;
    }
    saveState();
    switchMainTab('signals');
    showToast(`Pair sinyal diarahkan ke ${evt.verdictPair} (${evt.title})`, 'info');
  }

  function copyNewsEventPlan(id) {
    const evt = findNewsEventById(id);
    if (!evt) return;
    const tp = evt.tradePlan || {};
    const analysis = global.LiamNews && global.LiamNews.analyzeNewsEvent
      ? global.LiamNews.analyzeNewsEvent(evt) : null;
    const ctxBadge = global.LiamNews && global.LiamNews.newsContextBadge
      ? global.LiamNews.newsContextBadge(evt, global.LiamNews.buildDynamicEconomicEvents(state.prices)) : null;
    const txt = [
      `NEWS: ${evt.title} (${evt.dateStr} ${evt.timeWib})`,
      `Pair: ${evt.verdictPair} | Arah dari aktual vs prakiraan: ${evt.verdictDirection}`,
      `Aktual: ${evt.actual} | Prakiraan: ${evt.forecast} | Sebelumnya: ${evt.previous}`,
      analysis && analysis.post ? `Analisa hasil: ${analysis.post.surpriseText} ${analysis.post.currencyEffect}.` : '',
      (() => { const d = global.LiamNews && global.LiamNews.analyzeNewsDirection
        ? global.LiamNews.analyzeNewsDirection(evt, global.LiamNews.buildDynamicEconomicEvents(state.prices)) : null;
        return d ? `Arah spekulasi ${d.pair}: BIAS ${d.bias} (keyakinan ${d.confidence}, ${d.phase}) — ${d.reasons.join(' ')} ${d.confirmation} ${d.invalidation} ${d.disclaimer}` : ''; })(),
      ctxBadge ? `Konteks data sebelumnya: ${ctxBadge.text} (keyakinan ${ctxBadge.confidence}) — analisa latar, bukan sinyal. News lock ±30 menit, tunggu konfirmasi candle.` : '',
      (() => { const sp = global.LiamNews && global.LiamNews.estimateSpikePotential
        ? global.LiamNews.estimateSpikePotential(evt, global.LiamNews.buildDynamicEconomicEvents(state.prices)) : null;
        return sp ? `Potensi spike ${sp.rangeText} (${sp.category}) — estimasi mentah peluang range 30 menit >1x ATR M15, bukan arah/kepastian.` : ''; })(),
      global.LiamNews && global.LiamNews.newsCountdownText ? global.LiamNews.newsCountdownText(evt) : '',
      analysis && analysis.preBias ? `Bias sementara (lemah): ${analysis.preBias.text}` : '',
      analysis ? 'Catatan: prediksi sementara, bukan kepastian/bukan sinyal entry. Sumber: ForexFactory.' : '',
      evt.poiPreNews?.range && evt.poiPreNews.range !== '--' ? `Pre-News POI: ${evt.poiPreNews.range}` : '',
      evt.poiPostNews?.range && evt.poiPostNews.range !== '--' ? `Post-News POI: ${evt.poiPostNews.range}` : '',
      tp.entry ? `Entry: ${tp.entry} | SL: ${tp.sl} | TP1: ${tp.tp1} | TP2: ${tp.tp2}` : ''
    ]
      .filter(Boolean)
      .join('\n');
    copyTextValue(txt, 'Rencana News');
  }

  function canExecuteNewsPlan() {
    if (!state.config.engineMasterActive) {
      showToast('Mesin sinyal sedang dijeda oleh Owner di tab Profil.', 'warn');
      return false;
    }
    const hardLock = evaluateHardRiskLock();
    if (hardLock.locked) {
      showToast(`⛔ ${hardLock.reason}`, 'error');
      return false;
    }
    if (state.flags.blockOnCooldown && state.cooldownUntilMs > Date.now()) {
      showToast('🧊 Masih dalam masa Anti-Revenge Cooldown! Tunggu atau lewati dulu.', 'warn');
      return false;
    }
    if (state.flags.requireSop100) {
      const sop = getSopProgress();
      if (sop.percent < 100) {
        showToast(`SOP baru ${sop.percent}%. Centang 100% SOP terlebih dahulu!`, 'warn');
        return false;
      }
    }
    return true;
  }

  function executeNewsPlanToJournal(id) {
    const evt = findNewsEventById(id);
    if (!evt) return;
    if ((evt.verdictDirection !== 'BUY' && evt.verdictDirection !== 'SELL') || !evt.tradePlan || !evt.tradePlan.entry) {
      showToast('News ini WAIT / tanpa trade plan — tidak ada yang dicatat ke jurnal. Entry menunggu struktur candle asli.', 'warn');
      return;
    }
    if (!canExecuteNewsPlan()) return;

    const acc = getActiveAccount();
    const tp = evt.tradePlan || {};
    const pair = String(evt.verdictPair || 'XAUUSD').toUpperCase();
    const spec = getPairSpecSafe(pair);
    const pipSize = Number(spec.pipSize) || 0.1;

    const entryNum = Number(tp.entry);
    const slNum = Number(tp.sl);
    const tp1Num = Number(tp.tp1);
    const tp2Num = Number(tp.tp2);
    const tp3Num = Number(tp.tp3);

    const slPipsCalc = Number.isFinite(entryNum) && Number.isFinite(slNum) && entryNum > 0 && slNum > 0
      ? Math.max(1, Math.round(Math.abs(entryNum - slNum) / pipSize))
      : (pair === 'EURUSD' ? 20 : pair === 'US100' ? 50 : pair === 'BTCUSDT' ? 120 : 40);

    const tp1PipsCalc = Number.isFinite(entryNum) && Number.isFinite(tp1Num) && entryNum > 0 && tp1Num > 0
      ? Math.max(1, Math.round(Math.abs(tp1Num - entryNum) / pipSize))
      : Math.round(slPipsCalc * 1.3);

    const tp2PipsCalc = Number.isFinite(entryNum) && Number.isFinite(tp2Num) && entryNum > 0 && tp2Num > 0
      ? Math.max(tp1PipsCalc + 1, Math.round(Math.abs(tp2Num - entryNum) / pipSize))
      : Math.round(slPipsCalc * 2.2);

    const tp3PipsCalc = Number.isFinite(entryNum) && Number.isFinite(tp3Num) && entryNum > 0 && tp3Num > 0
      ? Math.max(tp2PipsCalc + 1, Math.round(Math.abs(tp3Num - entryNum) / pipSize))
      : Math.round(slPipsCalc * 3.0);

    const sizing = computePositionSizeSafe(acc, {
      pair,
      slPips: slPipsCalc,
      tp1Pips: tp1PipsCalc,
      tp2Pips: tp2PipsCalc,
      tp3Pips: tp3PipsCalc
    });

    const entryFmt = Number.isFinite(entryNum) && entryNum > 0
      ? formatPriceSafe(pair, entryNum)
      : (getCalibratedPrice(pair) !== null ? formatPriceSafe(pair, getCalibratedPrice(pair)) : '--');

    const logEntry = {
      id: 'log-' + Date.now(),
      signalId: `news-${evt.id}-${Date.now()}`,
      methodKey: 'news_plan',
      timestamp: Date.now(),
      timeLabel: formatWibShortTime(),
      accountId: acc ? acc.id : '',
      accountName: acc ? acc.name : 'Default',
      pair,
      timeframe: 'NEWS',
      methodLabel: `News Quant (${String(evt.title || '').slice(0, 28)})`,
      direction: evt.verdictDirection,
      orderType: `${evt.verdictDirection} STOP/LIMIT`,
      entry: entryFmt,
      sl: Number.isFinite(slNum) && slNum > 0 ? formatPriceSafe(pair, slNum) : '--',
      tp1: Number.isFinite(tp1Num) && tp1Num > 0 ? formatPriceSafe(pair, tp1Num) : '--',
      tp2: Number.isFinite(tp2Num) && tp2Num > 0 ? formatPriceSafe(pair, tp2Num) : '--',
      tp3: Number.isFinite(tp3Num) && tp3Num > 0 ? formatPriceSafe(pair, tp3Num) : '--',
      slPips: slPipsCalc,
      tp1Pips: tp1PipsCalc,
      tp2Pips: tp2PipsCalc,
      tp3Pips: tp3PipsCalc,
      lot: sizing.lot,
      trigger: {
        jenis: 'NEWS_PLAN',
        level: entryFmt,
        waktuCandle: `${evt.dateStr || ''} ${evt.timeWib || ''}`.trim()
      },
      checklist: [
        `Event: ${evt.title || 'News Event'} (${evt.impact || 'medium'})`,
        `Bias Arah: ${evt.verdictDirection} (${evt.verdictConfidence || 'N/A'})`,
        `Risk sizing: ${sizing.lot.toFixed(2)} lot ($${sizing.actualRiskDollar.toFixed(2)})`
      ],
      status: 'active',
      outcome: null,
      pipsResult: 0
    };

    state.tradeLogs.unshift(logEntry);
    if (acc) acc.curEntry = (Number(acc.curEntry) || 0) + 1;
    saveState();
    renderHomeSection();
    renderPerformanceAndLogs();
    renderActiveSignalRunningWidget();
    showToast(`Setup News ${pair} ${evt.verdictDirection} (Lot ${sizing.lot.toFixed(2)}) dicatat ke Jurnal!`, 'success');
  }

  async function sendNewsEventToTelegram(id) {
    const evt = findNewsEventById(id);
    if (!evt) return;
    if ((evt.verdictDirection !== 'BUY' && evt.verdictDirection !== 'SELL') || !evt.tradePlan || !evt.tradePlan.entry) {
      showToast('News ini WAIT / tanpa trade plan — tidak dikirim ke Telegram sebagai sinyal.', 'warn');
      return;
    }
    const tp = evt.tradePlan || {};
    const msg = [
      `🚨 <b>XLIAMVR NEWS QUANT ALERT</b>`,
      `📌 Event: <b>${escapeHtml(evt.title)}</b>`,
      `🕒 Jadwal: <code>${escapeHtml(evt.dateStr)} ${escapeHtml(evt.timeWib)}</code> (${escapeHtml(evt.currency)})`,
      `📊 Forecast: <code>${escapeHtml(evt.forecast)}</code> | Prev: <code>${escapeHtml(evt.previous)}</code>`,
      `🎯 Bias: <b>${escapeHtml(evt.verdictPair)} — ${escapeHtml(evt.verdictDirection)}</b> (${escapeHtml(evt.verdictConfidence)})`,
      tp.entry ? `📍 Entry: <code>${escapeHtml(tp.entry)}</code> | SL: <code>${escapeHtml(tp.sl)}</code> | TP1: <code>${escapeHtml(tp.tp1)}</code> | TP2: <code>${escapeHtml(tp.tp2)}</code>` : '',
      `💡 <i>${escapeHtml(evt.verdictSummary)}</i>`
    ]
      .filter(Boolean)
      .join('\n');

    await dispatchTelegramMessage(msg, true);
  }

  function canExecuteNewTrade() {
    if (!state.config.engineMasterActive) {
      showToast('Mesin sinyal sedang dijeda oleh Owner di tab Profil.', 'warn');
      return false;
    }
    const hardLock = evaluateHardRiskLock();
    if (hardLock.locked) {
      showToast(`⛔ ${hardLock.reason}`, 'error');
      return false;
    }
    if (!currentSignalObj || currentSignalObj.isNoSetup) {
      const statusLabel = currentSignalObj?.engineStatus || 'NO_TRADE';
      const codeLabel = currentSignalObj?.reasonCode ? ` (${currentSignalObj.reasonCode})` : '';
      showToast(`🚫 Status saat ini ${statusLabel}${codeLabel} — eksekusi diblokir!`, 'warn');
      return false;
    }
    if (state.flags.blockOnCooldown && state.cooldownUntilMs > Date.now()) {
      showToast('🧊 Masih dalam masa Anti-Revenge Cooldown! Tunggu atau lewati dulu.', 'warn');
      return false;
    }
    if (state.flags.requireSop100) {
      const sop = getSopProgress();
      if (sop.percent < 100) {
        showToast(`SOP baru ${sop.percent}%. Centang 100% SOP terlebih dahulu!`, 'warn');
        return false;
      }
    }
    return true;
  }

  function selectSignalPair(pair) {
    if (!pair) return;
    state.signal.pair = pair;
    state.signal.expiryEndMs = Date.now() + (getTfConfig(state.signal.timeframe).expiryMin || 45) * 60000;
    saveState();
    renderPriceDisplays();
    recalculateAndRenderSignal(false);
  }

  function selectSignalTimeframe(tf) {
    if (!tf) return;
    state.signal.timeframe = tf;
    state.signal.expiryEndMs = Date.now() + (getTfConfig(tf).expiryMin || 45) * 60000;
    saveState();
    recalculateAndRenderSignal(false);
  }

  function selectSignalMethod(methodKey) {
    if (!methodKey) return;
    state.signal.method = methodKey;
    saveState();
    recalculateAndRenderSignal(false);
    const label = global.LiamMethods?.METHOD_LABELS?.[methodKey] || global.LiamMethods?.METHOD_CATALOG?.[methodKey]?.name || methodKey;
    showToast(`Metode: ${label}`, 'info');
  }

  function forceRescanSignal() {
    state.signal.scanSeed = (Number(state.signal.scanSeed) || 1) + 1;
    state.signal.expiryEndMs = Date.now() + (getTfConfig(state.signal.timeframe).expiryMin || 45) * 60000;
    if (global.LiamMethods && typeof global.LiamMethods.clearLockedSignal === 'function') {
      global.LiamMethods.clearLockedSignal();
    }
    saveState();
    recalculateAndRenderSignal(true);
    showToast(`Struktur ${state.signal.pair} (${state.signal.timeframe}) di-scan ulang!`, 'success');
  }

  function openMappingFromSignals() {
    const pair = state.signal.pair || 'XAUUSD';
    state.chart.pair = pair;
    saveState();
    switchMainTab('chart');
    if (global.LiamIntelligence && typeof global.LiamIntelligence.generateTechnicalMappingBoard === 'function') {
      global.LiamIntelligence.generateTechnicalMappingBoard(true);
    }
  }

  function toggleSignalFilterDrawer() {
    const drawer = document.getElementById('signal-filter-drawer');
    if (drawer) drawer.classList.toggle('hidden');
  }

  function syncMinScoreFromInput() {
    const el = document.getElementById('minScoreInput');
    const v = el ? Number(el.value) : NaN;
    state.config.minScore = Math.min(10, Math.max(4, Number.isFinite(v) ? v : 5));
    if (el) el.value = state.config.minScore;
    saveState();
    recalculateAndRenderSignal(false);
  }

  function saveTerminalGuardPrefs() {
    const chkSop = document.getElementById('chk-require-sop');
    const chkCd = document.getElementById('chk-require-cooldown');
    const chkNoSetup = document.getElementById('chk-strict-no-setup');
    if (chkSop) state.flags.requireSop100 = chkSop.checked;
    if (chkCd) state.flags.blockOnCooldown = chkCd.checked;
    if (chkNoSetup) state.flags.strictNoSetup = chkNoSetup.checked;
    saveState();
    recalculateAndRenderSignal(false);
    showToast('Filter perlindungan eksekusi disimpan.', 'info');
  }

  function toggleTerminalFlag(flagName) {
    state.flags[flagName] = !state.flags[flagName];
    saveState();
    syncFilterButtonsUI();
    renderNewsLockWarning();
    recalculateAndRenderSignal(false);
    showToast(`${flagName}: ${state.flags[flagName] ? 'ON' : 'OFF'}`, 'info');
  }

  function toggleSignalAlertMode() {
    state.flags.signalAlert = !state.flags.signalAlert;
    saveState();
    syncFilterButtonsUI();
    showToast(`Alert Sinyal: ${state.flags.signalAlert ? 'ON' : 'OFF'}`, 'info');
  }

  function toggleNewsSniperMode() {
    state.flags.newsSniper = !state.flags.newsSniper;
    saveState();
    syncFilterButtonsUI();
    renderNewsSniperPanel();
    showToast(`News Sniper Mode: ${state.flags.newsSniper ? 'AKTIF' : 'OFF'}`, state.flags.newsSniper ? 'success' : 'info');
    if (state.flags.newsSniper && state.config.tgAutoNews) {
      const newsKey = `sniper|${getWibDateKey()}`;
      if (newsKey !== lastAutoSentNewsKey) {
        lastAutoSentNewsKey = newsKey;
        dispatchNewsSniperTelegram(false);
      }
    }
  }

  function syncFilterButtonsUI() {
    const chkSop = document.getElementById('chk-require-sop');
    const chkCd = document.getElementById('chk-require-cooldown');
    const chkNoSetup = document.getElementById('chk-strict-no-setup');
    if (chkSop) chkSop.checked = Boolean(state.flags.requireSop100);
    if (chkCd) chkCd.checked = Boolean(state.flags.blockOnCooldown);
    if (chkNoSetup) chkNoSetup.checked = Boolean(state.flags.strictNoSetup);

    const alertBtn = document.getElementById('btn-signal-alert-toggle');
    if (alertBtn) {
      alertBtn.textContent = state.flags.signalAlert ? '● ALERT: ON' : '○ ALERT: OFF';
      alertBtn.className = state.flags.signalAlert
        ? 'px-2.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-extrabold active:scale-95'
        : 'px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-400 text-[11px] font-bold active:scale-95';
    }

    const nsBtn = document.getElementById('btn-news-shield');
    if (nsBtn) {
      nsBtn.innerHTML = (global.olfIcon ? global.olfIcon('shield') : '') + ' News Shield: ' + (state.flags.newsShield ? 'ON' : 'OFF');
      nsBtn.className = state.flags.newsShield
        ? 'px-2.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold'
        : 'px-2.5 py-1.5 rounded-full bg-slate-900 border border-slate-700 text-slate-400 text-[11px] font-bold';
    }

    const warnBtn = document.getElementById('btn-news-lock-warning');
    if (warnBtn) {
      warnBtn.innerHTML = (global.olfIcon ? global.olfIcon(state.flags.newsLockWarning ? 'bell' : 'bellOff') : '') + ' News Lock Warn: ' + (state.flags.newsLockWarning ? 'ON' : 'OFF');
      warnBtn.className = state.flags.newsLockWarning
        ? 'px-2.5 py-1.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[11px] font-bold'
        : 'px-2.5 py-1.5 rounded-full bg-slate-900 border border-slate-700 text-slate-400 text-[11px] font-bold';
    }

    const mfBtn = document.getElementById('btn-monday-filter');
    if (mfBtn) {
      mfBtn.innerHTML = (global.olfIcon ? global.olfIcon('calendar') : '') + ' Monday Filter: ' + (state.flags.mondayFilter ? 'ON' : 'OFF');
      mfBtn.className = state.flags.mondayFilter
        ? 'px-2.5 py-1.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[11px] font-bold'
        : 'px-2.5 py-1.5 rounded-full bg-slate-900 border border-slate-700 text-slate-400 text-[11px] font-bold';
    }

    const mornBtn = document.getElementById('btn-morning-filter');
    if (mornBtn) {
      mornBtn.innerHTML = (global.olfIcon ? global.olfIcon('sunrise') : '') + ' Filter Pagi: ' + (state.flags.morningFilter ? 'ON' : 'OFF');
      mornBtn.className = state.flags.morningFilter
        ? 'px-2.5 py-1.5 rounded-full bg-sky-500/15 border border-sky-400/40 text-sky-300 text-[11px] font-bold'
        : 'px-2.5 py-1.5 rounded-full bg-slate-900 border border-slate-700 text-slate-400 text-[11px] font-bold';
    }

    const sniperBtn = document.getElementById('btn-news-sniper-toggle');
    if (sniperBtn) {
      sniperBtn.textContent = state.flags.newsSniper ? 'News Sniper: ON' : 'News Sniper: OFF';
      sniperBtn.className = state.flags.newsSniper
        ? 'px-3 py-1.5 rounded-full bg-amber-400 text-slate-950 text-[11px] font-extrabold shrink-0 active:scale-95'
        : 'px-3 py-1.5 rounded-full bg-slate-800 border border-slate-600 text-slate-300 text-[11px] font-extrabold shrink-0 active:scale-95';
    }

    const shieldBar = document.getElementById('news-shield-status-bar');
    if (shieldBar) {
      const ctx = getWibContextSafe();
      let extraMsg = '';
      if (state.flags.mondayFilter && ctx.day === 1) {
        extraMsg += ' • <strong>Monday Filter Aktif:</strong> Hari Senin awal, tunggu pembentukan range yang matang.';
      }
      if (state.flags.morningFilter && ctx.hour >= 5 && ctx.hour < 12) {
        extraMsg += ' • <strong>Filter Pagi Aktif:</strong> Sesi pagi WIB likuiditas masih tipis.';
      }
      shieldBar.innerHTML = state.flags.newsShield
        ? `${global.olfIcon ? global.olfIcon('shield') : ''} <strong>News Shield Aktif:</strong> Terminal memantau jadwal High Impact USD/EUR di tab News. Hindari entry ±30 menit saat rilis data merah.${extraMsg}`
        : `${global.olfIcon ? global.olfIcon('warn') : ''} <strong>News Shield Nonaktif:</strong> Pastikan kamu mengecek kalender rilis berita secara manual sebelum entry.${extraMsg}`;
    }
  }

  function buildNewsSniperSetup() {
    const events = global.LiamNews && typeof global.LiamNews.buildDynamicEconomicEvents === 'function'
      ? global.LiamNews.buildDynamicEconomicEvents(state.prices)
      : [];
    const activeEvt = events.find((e) => e.impact === 'high') || events[0] || null;
    const pair = (activeEvt && activeEvt.verdictPair) || state.signal.pair || 'XAUUSD';

    // News tidak pernah mengarang entry/SL/TP dari offset tetap.
    // Tanpa trade plan nyata dari struktur candle, statusnya WAIT.
    if (!activeEvt) {
      return {
        event: { title: 'Kalender live tidak tersedia', timeWib: '—' },
        pair,
        direction: 'WAIT',
        entryFmt: '--',
        slFmt: '--',
        tpFmt: '--',
        rationale: 'Kalender live tidak tersedia. Tidak ada setup news karangan yang ditampilkan.'
      };
    }
    if ((activeEvt.verdictDirection !== 'BUY' && activeEvt.verdictDirection !== 'SELL') || !activeEvt.tradePlan || !activeEvt.tradePlan.entry) {
      return {
        event: activeEvt,
        pair,
        direction: 'WAIT',
        entryFmt: '--',
        slFmt: '--',
        tpFmt: '--',
        rationale: `${activeEvt.title} (${activeEvt.timeWib}) — ${activeEvt.verdictConfidence || 'Menunggu rilis data'}. Zona dan entry dihitung dari struktur candle asli di tab Chart/Sinyal.`
      };
    }
    const tp = activeEvt.tradePlan;
    return {
      event: activeEvt,
      pair,
      direction: activeEvt.verdictDirection,
      entryFmt: String(tp.entry),
      slFmt: String(tp.sl || '--'),
      tpFmt: String(tp.tp2 || tp.tp1 || '--'),
      rationale: `${activeEvt.title} (${activeEvt.timeWib}) — ${activeEvt.verdictSummary}`
    };
  }

  function renderNewsSniperPanel() {
    const panel = document.getElementById('news-sniper-live-panel');
    if (!panel) return;
    if (!state.flags.newsSniper) {
      panel.classList.add('hidden');
      return;
    }

    panel.classList.remove('hidden');
    const ns = buildNewsSniperSetup();
    setText('news-sniper-event-title', `${ns.event.title} • ${ns.event.timeWib}`);
    const badge = document.getElementById('news-sniper-direction-badge');
    if (badge) {
      badge.textContent = `${ns.direction} ${ns.pair}`;
      badge.className = `px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
        ns.direction === 'BUY' ? 'bg-emerald-500 text-slate-950' : ns.direction === 'SELL' ? 'bg-rose-500 text-white' : 'bg-amber-500 text-slate-950'
      }`;
    }
    setText('news-sniper-rationale', ns.rationale);
    setText('news-sniper-entry', ns.entryFmt);
    setText('news-sniper-sl', ns.slFmt);
    setText('news-sniper-tp', ns.tpFmt);
  }

  async function dispatchNewsSniperTelegram(showFeedback = true) {
    const ns = buildNewsSniperSetup();
    if (ns.direction === 'WAIT' || ns.entryFmt === '--') {
      if (showFeedback) showToast('News Sniper WAIT / tanpa trade plan — tidak dikirim sebagai sinyal.', 'warn');
      return;
    }
    const msg = [
      `<b>${escapeHtml(ns.pair)} \u2014 ${escapeHtml(ns.direction)} (News)</b>`,
      `${escapeHtml(ns.event.title)} \u00b7 ${escapeHtml(ns.event.timeWib)}`,
      `<pre>${escapeHtml([`Entry ${ns.entryFmt}`, `SL    ${ns.slFmt}`, `TP    ${ns.tpFmt}`].join('\n'))}</pre>`,
      `<i>${escapeHtml(ns.rationale)}</i>`
    ].join('\n');

    enqueueNotificationJob({
      dedupeKey: `news-sniper-${ns.pair}-${ns.direction}-${ns.entryFmt}`,
      cooldownMs: 10 * 60000,
      pushTitle: `⚡ News Sniper: ${ns.direction} ${ns.pair}`,
      pushBody: `${ns.event.title} • Entry ${ns.entryFmt} | SL ${ns.slFmt} | TP ${ns.tpFmt}`,
      tgHtml: msg
    });
    if (showFeedback) {
      await flushNotificationQueue(true);
    }
  }

  function buildBlockedEngineState(pair, timeframe, methodKey, statusCode, reasonCode, reasonText) {
    const spec = getPairSpecSafe(pair);
    const methodLabels = {
      auto: ['Auto Sniper (Multi-Confluence + Pola N)', 'AUTO'],
      n_pattern: ['Pola N (Impulse-Pullback-Break)', 'POLA N'],
      judas: ['ICT Judas Swing (Session Manipulation)', 'JUDAS'],
      smc_ob: ['SMC Order Block + FVG Confluence', 'SMC OB'],
      sweep: ['Liquidity Sweep (Turtle Soup Stop-Hunt)', 'SWEEP'],
      silver_bullet: ['ICT Silver Bullet (Time-Window FVG)', 'SILVER BULLET'],
      ote: ['FIB OTE (Optimal Trade Entry 0.62–0.79)', 'FIB OTE'],
      xliamvr_v6: ['XLIAMVR V6 (Sweep Skor Konfluensi M5)', 'XLIAMVR V6']
    };
    const [mLabel, mTag] = methodLabels[methodKey] || methodLabels.auto;

    return {
      status: statusCode || 'NO_TRADE',
      engineStatus: statusCode || 'NO_TRADE',
      reasonCode: reasonCode || 'NO_SETUP',
      reasonText: reasonText || 'Tidak ada setup valid yang memenuhi gerbang ketat.',
      pair,
      timeframe,
      methodKey,
      methodLabel: mLabel,
      methodShortTag: mTag,
      direction: null,
      orderType: 'NO SETUP',
      score: 0,
      zoneRangeFormatted: '-- – --',
      entryFmt: '--',
      entryNote: reasonText || 'Tidak ada setup valid',
      slFmt: '--',
      slPips: 0,
      slReason: '--',
      tp1Fmt: '--',
      tp1Pips: 0,
      tp1Reason: '--',
      tp2Fmt: '--',
      tp2Pips: 0,
      tp2Reason: '--',
      tp3Fmt: '--',
      tp3Pips: 0,
      tp3Reason: '--',
      trigger: null,
      checklist: [],
      rrTp1: null,
      invalidation: '--',
      validUntil: null,
      poiSummary: reasonText || 'Menunggu data OHLC / feed live & konfluensi struktur valid.',
      educationHtml: `<p>${escapeHtml(reasonText || 'Gerbang ketat NO_TRADE / WAIT aktif — tidak ada sinyal palsu yang dibuat.')}</p>`,
      pipValuePerLot: spec.pipValuePerLot
    };
  }

  function adaptEngineSignalToApp(rawSig, pair, tf, methodKey, sopScoreBonus) {
    const methodShortMap = {
      auto: 'AUTO',
      n_pattern: 'POLA N',
      judas: 'JUDAS',
      smc_ob: 'SMC OB',
      sweep: 'SWEEP',
      silver_bullet: 'SILVER BULLET',
      ote: 'FIB OTE',
      xliamvr_v6: 'XLIAMVR V6'
    };

    const resolvedTf = String(rawSig.timeframe || rawSig.tf || tf).toUpperCase();
    const resolvedMethod = String(rawSig.methodKey || methodKey || 'auto');
    const shortTag = methodShortMap[rawSig.selectedMethodKey || resolvedMethod] || String(resolvedMethod).toUpperCase();
    // Skor murni dari engine inti bersama (sama dengan worker). SOP adalah
    // disiplin eksekusi, bukan komponen skor sinyal.
    const finalScore = Number(rawSig.score) || 0;
    const checklist = Array.isArray(rawSig.checklist) ? rawSig.checklist.slice() : [];

    const eduListHtml = checklist.length > 0
      ? `<ul class="list-disc pl-4 space-y-1">${checklist.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>`
      : `<p>${escapeHtml(rawSig.trigger || 'Struktur ICT/SMC & Pola N terkonfirmasi.')}</p>`;

    const normalized = normalizeTpLevels(rawSig);
    return {
      ...normalized,
      status: 'SIGNAL',
      engineStatus: 'SIGNAL',
      pair,
      timeframe: resolvedTf,
      methodKey: resolvedMethod,
      methodLabel: rawSig.methodLabel || `${shortTag} (${resolvedTf})`,
      methodShortTag: shortTag,
      orderType: rawSig.orderType || (rawSig.direction === 'SELL' ? 'SELL LIMIT' : 'BUY LIMIT'),
      score: finalScore,
      zoneRangeFormatted: rawSig.zoneRangeFormatted || rawSig.zoneRangeFmt || `${rawSig.entryFmt} – ${rawSig.entryFmt}`,
      entryNote: rawSig.entryNote || (rawSig.trigger ? `Trigger: ${rawSig.trigger}` : `Zona POI ${resolvedTf}`),
      slReason: rawSig.slReason || rawSig.invalidation || `Batas invalidasi ${resolvedTf}`,
      tp1Reason: normalized.tp1Reason || normalized.tp1Label || 'Target Likuiditas TP1',
      tp2Reason: normalized.tp2Reason || normalized.tp2Label || 'Target Likuiditas TP2',
      tp3Reason: normalized.tp3Reason || normalized.tp3Label || 'Target Likuiditas TP3',
      poiSummary: rawSig.poiSummary || (checklist.length > 0 ? checklist.join(' • ') : `${shortTag} terkonfirmasi pada ${pair} ${resolvedTf}`),
      educationHtml: rawSig.educationHtml || eduListHtml
    };
  }

  function computePositionSizeSafe(acc, sig) {
    const spec = getPairSpecSafe(sig.pair);
    const equity = Number(acc && (acc.equity !== undefined ? acc.equity : acc.balance)) || 1000;
    const riskPct = Number(acc && acc.riskPct) || 0.4;
    const hardMaxLot = Number(acc && acc.maxLot) || 0.15;

    if (global.LiamMethods && typeof global.LiamMethods.calculatePositionSize === 'function') {
      const calc = global.LiamMethods.calculatePositionSize(
        { equity, balance: equity, riskPct, maxLot: hardMaxLot },
        sig
      );
      if (calc && Number(calc.lot) > 0) {
        return {
          lot: Number(calc.lot),
          actualRiskDollar: Number(calc.actualRiskDollar) || 0,
          tp1Dollar: Number(calc.tp1Dollar) || 0,
          tp2Dollar: Number(calc.tp2Dollar) || 0,
          tp3Dollar: Number(calc.tp3Dollar) || 0,
          wasCapped: Boolean(calc.wasCapped)
        };
      }
    }

    const targetRiskDollar = equity * (riskPct / 100);
    const slPips = Math.max(1, Number(sig.slPips) || 20);
    const rawLot = targetRiskDollar / (slPips * spec.pipValuePerLot);
    let lot = Math.max(0.01, Math.floor(rawLot * 100) / 100);
    let wasCapped = false;
    if (lot > hardMaxLot) {
      lot = hardMaxLot;
      wasCapped = true;
    }

    const actualRiskDollar = Number((lot * slPips * spec.pipValuePerLot).toFixed(2));
    const tp1Dollar = Number((lot * (Number(sig.tp1Pips) || 0) * spec.pipValuePerLot).toFixed(2));
    const tp2Dollar = Number((lot * (Number(sig.tp2Pips) || 0) * spec.pipValuePerLot).toFixed(2));
    const tp3Dollar = Number((lot * (Number(sig.tp3Pips) || 0) * spec.pipValuePerLot).toFixed(2));

    return {
      lot: Number(lot.toFixed(2)),
      actualRiskDollar,
      tp1Dollar,
      tp2Dollar,
      tp3Dollar,
      wasCapped
    };
  }

  function recalculateAndRenderSignal(allowAutoTelegram = false) {
    document.querySelectorAll('.pair-select-btn').forEach((btn) => {
      const p = btn.getAttribute('data-pair');
      const active = p === state.signal.pair;
      btn.className = active
        ? 'pair-select-btn rounded-xl p-2 bg-blue-600 text-white text-center border border-blue-400/60 transition active:scale-95'
        : 'pair-select-btn rounded-xl p-2 bg-slate-900 text-slate-300 text-center border border-slate-800 transition active:scale-95';
    });

    document.querySelectorAll('.tf-select-btn').forEach((btn) => {
      const tf = btn.getAttribute('data-tf');
      const active = tf === state.signal.timeframe;
      btn.className = active
        ? 'tf-select-btn py-2 rounded-xl text-xs font-extrabold bg-cyan-500 text-slate-950'
        : 'tf-select-btn py-2 rounded-xl text-xs font-extrabold bg-slate-900 border border-slate-800 text-slate-400';
    });

    const methodSelect = document.getElementById('signal-method-select');
    if (methodSelect) methodSelect.value = state.signal.method;

    const sop = getSopProgress();
    const acc = getActiveAccount();
    const pair = String(state.signal.pair || 'XAUUSD').toUpperCase();
    const tf = String(state.signal.timeframe || 'M15').toUpperCase();
    const methodKey = state.signal.method || 'auto';
    const seed = Number(state.signal.scanSeed) || 1;
    const nowMs = Date.now();
    const livePrice = getCalibratedPrice(pair);
    const lastSyncMs = Number(state.lastPriceSyncMs) || 0;
    const feedVerifiedLive = Boolean(state.feedVerifiedLive) && lastSyncMs > 0;

    const candleBundle = getCandlesForEngine(pair, tf);
    const highImpactEvents = getHighImpactEventsForEngine(pair);

    let sig = null;
    try {
      if (global.LiamMethods && typeof global.LiamMethods.buildSignalSetup === 'function') {
        const rawSig = global.LiamMethods.buildSignalSetup({
          pair,
          timeframe: tf,
          method: methodKey,
          livePrice,
          candles: candleBundle.candles,
          h1Candles: candleBundle.h1Candles,
          h4Candles: candleBundle.h4Candles,
          highImpactEvents,
          spreadPips: getSpreadPips(pair),
          feedVerifiedLive,
          nowMs,
          lastUpdateTs: lastSyncMs > 0 ? lastSyncMs : null,
          maxDataAgeMs: 120000,
          scanSeed: seed,
          sopScoreBonus: sop.scoreBonus
        });

        const isEngineValid = Boolean(
          rawSig &&
          (rawSig.status === 'SIGNAL' || rawSig.status === 'VALID' || rawSig.valid === true) &&
          rawSig.entryFmt &&
          rawSig.entryFmt !== '--'
        );

        if (isEngineValid) {
          sig = adaptEngineSignalToApp(rawSig, pair, tf, methodKey, sop.scoreBonus);
        } else if (rawSig) {
          sig = buildBlockedEngineState(
            pair,
            tf,
            methodKey,
            rawSig.status || 'NO_TRADE',
            rawSig.reasonCode || 'NO_SETUP',
            rawSig.reasonText || rawSig.reason || 'Tidak ada setup valid dari engine OHLC.'
          );
        }
      }
    } catch (err) {
      sig = buildBlockedEngineState(
        pair,
        tf,
        methodKey,
        'NO_TRADE',
        'ENGINE_ERROR',
        `Engine gagal mengevaluasi setup: ${err && err.message ? err.message : 'error'}`
      );
    }

    if (!sig) {
      sig = buildBlockedEngineState(
        pair,
        tf,
        methodKey,
        'NO_TRADE',
        'MISSING_METHODS_ENGINE',
        'Modul LiamMethods.buildSignalSetup belum tersedia — status NO_TRADE.'
      );
    }

    const hardLock = evaluateHardRiskLock();
    const ctx = getWibContextSafe();
    const isMondayBlocked = state.flags.mondayFilter && ctx.day === 1 && ctx.hour < 14;
    const isMorningBlocked = state.flags.morningFilter && ctx.hour >= 5 && ctx.hour < 12;
    const scoreNum = Number(sig.score || 0);
    const scoreGate = scoreGateValue();
    const isLowScore = sig.engineStatus === 'SIGNAL' && scoreNum < scoreGate;

    let isNoSetup = sig.engineStatus !== 'SIGNAL';
    let gateReason = sig.reasonText || `Konfluensi ${sig.methodShortTag} terverifikasi pada ${pair} (${tf}). Bias terkunci 1 arah: ${sig.orderType}.`;
    let gateBadgeText = sig.engineStatus === 'WAIT'
      ? `WAIT • ${sig.reasonCode || 'STANDBY'}`
      : isNoSetup
      ? `NO SETUP • ${sig.reasonCode || 'FILTERED'}`
      : 'SETUP VALID • 1 ARAH TERKUNCI';
    let gateBadgeClass = sig.engineStatus === 'WAIT'
      ? 'px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[10px] font-mono font-extrabold text-amber-300'
      : isNoSetup
      ? 'px-2 py-0.5 rounded bg-rose-500/25 border border-rose-400/50 text-[10px] font-mono font-extrabold text-rose-300'
      : 'px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-mono font-extrabold text-emerald-300';

    if (!feedVerifiedLive && !isNoSetup) {
      isNoSetup = true;
      sig.engineStatus = 'NO_TRADE';
      sig.reasonCode = 'UNVERIFIED_PRICE_FEED';
      gateReason = 'Belum ada feed harga live terverifikasi — hasil dikunci ke NO_TRADE.';
      gateBadgeText = 'NO SETUP • UNVERIFIED_PRICE_FEED';
      gateBadgeClass = 'px-2 py-0.5 rounded bg-rose-500/25 border border-rose-400/50 text-[10px] font-mono font-extrabold text-rose-300';
    } else if (hardLock.locked) {
      isNoSetup = true;
      sig.engineStatus = 'NO_TRADE';
      sig.reasonCode = 'HARD_RISK_LOCK';
      gateReason = hardLock.reason;
      gateBadgeText = 'NO SETUP • HARD RISK LOCK';
      gateBadgeClass = 'px-2 py-0.5 rounded bg-rose-500/25 border border-rose-400/50 text-[10px] font-mono font-extrabold text-rose-300';
    } else if (isMondayBlocked || isMorningBlocked) {
      isNoSetup = true;
      sig.engineStatus = 'WAIT';
      sig.reasonCode = isMondayBlocked ? 'MONDAY_FILTER' : 'MORNING_SESSION_FILTER';
      gateReason = isMondayBlocked
        ? 'Monday Filter aktif — terminal menahan entry awal Senin hingga likuiditas terbentuk matang.'
        : 'Filter Sesi Pagi WIB aktif — menunggu pembukaan likuiditas London (13:00 WIB).';
      gateBadgeText = 'WAIT • SESSION FILTER';
      gateBadgeClass = 'px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-mono font-extrabold text-amber-300';
    } else if (isLowScore) {
      isNoSetup = true;
      sig.engineStatus = 'NO_TRADE';
      sig.reasonCode = 'SCORE_BELOW_GATE';
      gateReason = `Skor konfluensi (${scoreNum.toFixed(1)}/10 · ${scoreGroupLabel(scoreNum)}) di bawah ambang ${scoreGate.toFixed(1)}. Sinyal di bawah ambang tidak dikirim push/Telegram. ${SCORE_CALIBRATION_NOTE}`;
      gateBadgeText = `NO SETUP • SKOR < ${scoreGate.toFixed(1)}`;
      gateBadgeClass = 'px-2 py-0.5 rounded bg-rose-500/25 border border-rose-400/50 text-[10px] font-mono font-extrabold text-rose-300';
    }

    sig.isNoSetup = isNoSetup;
    if (!isNoSetup) {
      const journalItem = recordValidSignalToJournal(sig);
      if (journalItem && Number(journalItem.timestamp)) {
        sig.createdAtMs = Number(journalItem.timestamp);
        sig.savedAtMs = Number(journalItem.timestamp);
      }
      rememberSignalForChart(sig);
    }

    const pos = !isNoSetup
      ? computePositionSizeSafe(acc, sig)
      : { lot: 0, actualRiskDollar: 0, tp1Dollar: 0, tp2Dollar: 0, tp3Dollar: 0, wasCapped: false };
    sig.pos = pos;
    currentSignalObj = sig;

    const isBuy = sig.direction === 'BUY';
    const mainCard = document.getElementById('main-sniper-card');
    if (mainCard) {
      mainCard.className = `glass-card motion-card rounded-2xl p-4 border ${
        isNoSetup ? 'border-slate-700' : isBuy ? 'border-emerald-500/45' : 'border-rose-500/45'
      } space-y-3.5`;
    }

    setText('sig-pair-tf', `${sig.pair} • ${sig.timeframe}`);
    setText('sig-method-label', sig.methodLabel);
    setText('sig-score-label', isNoSetup ? `Score ${scoreNum.toFixed(1)}/10 · ${scoreGroupLabel(scoreNum)} (${sig.engineStatus})` : `Score ${scoreNum.toFixed(1)}/10 · ${scoreGroupLabel(scoreNum)}`);

    const gateBadgeEl = document.getElementById('sig-gate-verdict-badge');
    if (gateBadgeEl) {
      gateBadgeEl.textContent = gateBadgeText;
      gateBadgeEl.className = gateBadgeClass;
    }
    setText('sig-gate-reason-text', gateReason);
    setText('sig-mtf-alignment-badge', isNoSetup ? `MTF: ${sig.engineStatus}` : `MTF: H4/H1/${tf} ${isBuy ? 'Bullish' : 'Bearish'}`);

    const dirBadge = document.getElementById('sig-direction-badge');
    if (dirBadge) {
      if (isNoSetup) {
        dirBadge.textContent = sig.engineStatus === 'WAIT' ? 'WAIT' : 'NO SETUP';
        dirBadge.className = 'px-3 py-1 rounded-full bg-slate-800 border border-slate-600 text-slate-300 text-xs font-extrabold tracking-wide shrink-0';
      } else {
        dirBadge.textContent = `● ${sig.orderType}`;
        dirBadge.className = isBuy
          ? 'px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-xs font-extrabold tracking-wide shrink-0'
          : 'px-3 py-1 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-300 text-xs font-extrabold tracking-wide shrink-0';
      }
    }

    setText('sig-entry-zone-range', isNoSetup ? `-- – -- (${sig.engineStatus})` : sig.zoneRangeFormatted);
    setText('sig-entry-type-label', isNoSetup ? sig.engineStatus : sig.orderType);
    const entryEl = document.getElementById('sig-entry-price');
    if (entryEl) {
      entryEl.textContent = isNoSetup ? '--' : sig.entryFmt;
      entryEl.className = `text-lg font-mono font-extrabold ${isNoSetup ? 'text-slate-500' : isBuy ? 'text-sky-400' : 'text-amber-300'}`;
    }
    setText('sig-entry-note', isNoSetup ? gateReason : sig.entryNote);

    setText('sig-sl-pips-label', isNoSetup ? 'STOP LOSS' : `STOP LOSS (-${sig.slPips} pips)`);
    setText('sig-sl-price', isNoSetup ? '--' : sig.slFmt);
    setText('sig-sl-reason', isNoSetup ? 'Terkunci' : sig.slReason);

    setText('sig-tp1-pips', isNoSetup ? 'TP 1' : `TP 1 (+${sig.tp1Pips})`);
    setText('sig-tp1-price', isNoSetup ? '--' : sig.tp1Fmt);
    setText('sig-tp1-reason', isNoSetup ? '--' : sig.tp1Reason);

    setText('sig-tp2-pips', isNoSetup ? 'TP 2' : `TP 2 (+${sig.tp2Pips})`);
    setText('sig-tp2-price', isNoSetup ? '--' : sig.tp2Fmt);
    setText('sig-tp2-reason', isNoSetup ? '--' : sig.tp2Reason);

    setText('sig-tp3-pips', isNoSetup ? 'TP 3' : `TP 3 (+${sig.tp3Pips})`);
    setText('sig-tp3-price', isNoSetup ? '--' : sig.tp3Fmt);
    setText('sig-tp3-reason', isNoSetup ? '--' : sig.tp3Reason);

    const poiSummaryEl = document.getElementById('sig-poi-summary');
    if (poiSummaryEl) {
      poiSummaryEl.innerHTML = isNoSetup
        ? `${global.olfIcon ? global.olfIcon('stop') : ''} <strong class="text-rose-300">${sig.engineStatus} (${sig.reasonCode}):</strong> ${escapeHtml(gateReason)}`
        : `${global.olfIcon ? global.olfIcon('ruler') : ''} <strong class="text-amber-300">Struktur POI:</strong> ${escapeHtml(sig.poiSummary || '')}`;
    }

    const eduContentEl = document.getElementById('poi-edu-content');
    if (eduContentEl) eduContentEl.innerHTML = sig.educationHtml || '';

    setText('sig-account-name', acc ? acc.name : 'Account');
    setText('sig-lot-risk', isNoSetup ? 'Lot: 0.00 (Terkunci)' : `Lot: ${pos.lot.toFixed(2)} (Risk ${acc ? acc.riskPct : 0.4}%)`);
    setText('sig-dollar-metrics', isNoSetup ? 'Risk: $0.00 | TP2: $0.00' : `Risk: -$${pos.actualRiskDollar.toFixed(2)} | TP2: +$${pos.tp2Dollar.toFixed(2)}`);

    const sopBadge = document.getElementById('sig-sop-readiness');
    if (sopBadge) {
      sopBadge.textContent = `SOP: ${sop.percent}%`;
      sopBadge.className = `px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-mono font-extrabold shrink-0 ${
        sop.percent >= 80 ? 'text-emerald-400' : sop.percent >= 40 ? 'text-amber-300' : 'text-slate-300'
      }`;
    }

    const lotWarn = document.getElementById('sig-lot-warning');
    if (lotWarn) lotWarn.classList.toggle('hidden', !pos.wasCapped);

    const stdBox = document.getElementById('standard-format-preview');
    if (stdBox && state.signal.showStandardFormat) {
      stdBox.textContent = formatSignalPlainText(currentSignalObj);
    }

    renderNewsSniperPanel();
    renderActiveSignalRunningWidget();
    renderNewsLockWarning();
    updateSignalExpiryTicker();

    if (allowAutoTelegram && state.config.engineMasterActive && !isNoSetup) {
      const sigKey = `${sig.pair}|${sig.timeframe}|${sig.methodKey}|${sig.direction}|${sig.entryFmt}|${sig.slFmt}|${sig.tp2Fmt}`;
      const tsNow = Date.now();
      const cooldownPassed = tsNow - lastAutoSentSignalTimeMs >= AUTO_TELEGRAM_COOLDOWN_MS;
      if (sigKey !== lastAutoSentSignalKey || cooldownPassed) {
        lastAutoSentSignalKey = sigKey;
        lastAutoSentSignalTimeMs = tsNow;

        const htmlMsg = buildSignalTelegramHtml(sig);
        enqueueNotificationJob({
          dedupeKey: `auto-sig-${sigKey}`,
          cooldownMs: AUTO_TELEGRAM_COOLDOWN_MS,
          pushTitle: `🎯 Setup ${sig.orderType} — ${sig.pair} (${sig.timeframe})`,
          pushBody: `Entry ${sig.entryFmt} | SL ${sig.slFmt} | TP1 ${sig.tp1Fmt} | TP2 ${sig.tp2Fmt} | TP3 ${sig.tp3Fmt} • Skor ${Number(sig.score).toFixed(1)} (${scoreGroupLabel(sig.score)}) • Lot ${sig.pos.lot.toFixed(2)}`,
          tgHtml: state.config.tgAutoSignal ? htmlMsg : ''
        });
      }
    }
  }

  function updateSignalExpiryTicker() {
    const el = document.getElementById('sig-expiry-timer');
    if (!el) return;
    const tfMin = getTfConfig(state.signal?.timeframe).expiryMin || 45;
    const maxWindowMs = tfMin * 60000;
    const now = Date.now();
    let endMs = Number(state.signal?.expiryEndMs) || 0;
    if (!Number.isFinite(endMs) || endMs <= 0 || endMs - now > maxWindowMs) {
      endMs = now + maxWindowMs;
      state.signal.expiryEndMs = endMs;
      saveState();
    }
    if (endMs <= now) {
      // P1: expiry sungguhan — jangan diatur ulang diam-diam.
      el.innerHTML = '<span class="text-rose-300 font-extrabold">EXPIRED — pindai ulang</span>';
      return;
    }
    const remSec = Math.max(0, Math.floor((endMs - now) / 1000));
    const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
    const ss = String(remSec % 60).padStart(2, '0');
    el.innerHTML = `<span class="inline-block animate-pulse">${global.olfIcon ? global.olfIcon('clock') : ''}</span> <span>${mm}:${ss}</span>`;
  }

  function togglePoiEducationDrawer() {
    state.signal.showPoiEducation = !state.signal.showPoiEducation;
    saveState();
    const drawer = document.getElementById('poi-education-drawer');
    const badge = document.getElementById('poi-edu-toggle-badge');
    if (drawer) drawer.classList.toggle('hidden', !state.signal.showPoiEducation);
    if (badge) badge.innerHTML = (global.olfIcon ? global.olfIcon('book') : '') + (state.signal.showPoiEducation ? ' Tutup' : ' Belajar');
  }

  function copySignalField(field) {
    if (!currentSignalObj) {
      recalculateAndRenderSignal(false);
    }
    if (!currentSignalObj || currentSignalObj.isNoSetup) {
      showToast(`Status saat ini ${currentSignalObj?.engineStatus || 'NO_TRADE'} — belum ada angka entry valid.`, 'warn');
      return;
    }
    const map = {
      entry: { val: currentSignalObj.entryFmt, label: 'Entry' },
      sl: { val: currentSignalObj.slFmt, label: 'Stop Loss' },
      tp1: { val: currentSignalObj.tp1Fmt, label: 'TP 1' },
      tp2: { val: currentSignalObj.tp2Fmt, label: 'TP 2' },
      tp3: { val: currentSignalObj.tp3Fmt, label: 'TP 3' }
    };
    const item = map[field];
    if (item) copyTextValue(item.val, item.label);
  }

  function formatSignalPlainText(s) {
    if (!s) return '';
    if (s.isNoSetup) {
      return `${s.pair} (${s.timeframe}) — ${s.engineStatus || 'NO_TRADE'} (${s.reasonCode || 'NO_SETUP'})\n${s.reasonText || 'Menunggu konfirmasi struktur & data valid.'}`;
    }
    return [
      `${s.pair} (${s.timeframe}) — ${s.orderType}`,
      `Metode: ${s.methodLabel} | Score: ${s.score}/10 (${scoreGroupLabel(s.score)})`,
      SCORE_CALIBRATION_NOTE,
      `Zona POI: ${s.zoneRangeFormatted}`,
      `Entry: ${s.entryFmt}`,
      `SL: ${s.slFmt} (-${s.slPips} pips)`,
      `TP1: ${s.tp1Fmt} (+${s.tp1Pips})`,
      `TP2: ${s.tp2Fmt} (+${s.tp2Pips})`,
      `TP3: ${s.tp3Fmt} (+${s.tp3Pips})`,
      `Lot: ${s.pos ? s.pos.lot.toFixed(2) : '0.01'}`
    ].join('\n');
  }

  function copyFullSignalSetup() {
    if (!currentSignalObj) {
      recalculateAndRenderSignal(false);
    }
    if (!currentSignalObj) return;
    copyTextValue(formatSignalPlainText(currentSignalObj), 'Setup Lengkap');
  }

  function toggleStandardFormatBox() {
    if (!currentSignalObj) {
      recalculateAndRenderSignal(false);
    }
    state.signal.showStandardFormat = !state.signal.showStandardFormat;
    saveState();
    const box = document.getElementById('standard-format-preview');
    if (!box) return;
    box.classList.toggle('hidden', !state.signal.showStandardFormat);
    if (state.signal.showStandardFormat && currentSignalObj) {
      box.textContent = formatSignalPlainText(currentSignalObj);
    }
  }

  function buildSignalTelegramHtml(s) {
    const row = (label, value, note) =>
      `${label.padEnd(6)}${String(value).padEnd(12)}${note || ''}`.trimEnd();
    const rr = s.rrTp1 ?? s.rr ?? '--';
    const table = [
      row('Entry', s.entryFmt),
      row('SL', s.slFmt, `-${s.slPips} pip`),
      row('TP1', s.tp1Fmt, `+${s.tp1Pips} pip`),
      row('TP2', s.tp2Fmt, `+${s.tp2Pips} pip`),
      row('TP3', s.tp3Fmt, `+${s.tp3Pips} pip`),
      row('RR', `1:${rr}`, `Skor ${Number(s.score).toFixed(1)} (${scoreGroupLabel(s.score)})`),
      row('Lot', s.pos ? s.pos.lot.toFixed(2) : '0.01')
    ].join('\n');
    const confirm = (Array.isArray(s.checklist) ? s.checklist : [])
      .map((c) => `\u2022 ${escapeHtml(String(c).replace(/^[\u2714\u25d0]\s*/, ''))}`)
      .join('\n');
    return [
      `<b>${escapeHtml(s.pair)} ${escapeHtml(s.timeframe)} \u2014 ${escapeHtml(s.orderType)}</b>`,
      `${escapeHtml(s.methodShortTag)}${s.sessionName ? ' \u00b7 ' + escapeHtml(s.sessionName) : ''}`,
      `<pre>${escapeHtml(table)}</pre>`,
      s.zoneRangeFormatted ? `Zona POI: ${escapeHtml(s.zoneRangeFormatted)}` : '',
      confirm ? `<b>Konfirmasi</b>\n${confirm}` : '',
      `<i>${escapeHtml(SCORE_CALIBRATION_NOTE)}</i>`
    ].filter(Boolean).join('\n');
  }

  async function takeSetupAndSendTelegram() {
    if (!currentSignalObj) {
      recalculateAndRenderSignal(false);
    }
    if (!currentSignalObj) return;
    if (!canExecuteNewTrade()) return;

    const acc = getActiveAccount();
    const s = currentSignalObj;

    const tracked = state.tradeLogs.find((t) => t.signalKey === signalJournalKey(s) && t.status === 'tracking');
    if (tracked) {
      tracked.taken = true;
      tracked.status = 'active';
      tracked.takenAt = Date.now();
      tracked.lot = s.pos ? s.pos.lot : tracked.lot;
      if (acc) acc.curEntry = (Number(acc.curEntry) || 0) + 1;
      saveState();
      renderHomeSection();
      renderPerformanceAndLogs();
      renderActiveSignalRunningWidget();
      enqueueNotificationJob({
        dedupeKey: `take-${tracked.id}`,
        cooldownMs: 30000,
        pushTitle: `⚡ Setup Diambil — ${s.pair} (${s.timeframe})`,
        pushBody: `${s.orderType} @ ${s.entryFmt} | SL ${s.slFmt} | TP1 ${s.tp1Fmt} | TP2 ${s.tp2Fmt} | TP3 ${s.tp3Fmt}`,
        tgHtml: buildSignalTelegramHtml(s)
      });
      showToast(`Setup ${s.pair} ${s.orderType} diambil & masuk Jurnal!`, 'success');
      await flushNotificationQueue(true);
      return;
    }

    const logItem = {
      id: 'log-' + Date.now(),
      signalId: s.signalId || `sig-${s.pair}-${s.timeframe}-${Date.now()}`,
      methodKey: s.methodKey || 'auto',
      timestamp: Date.now(),
      timeLabel: formatWibShortTime(),
      accountId: acc ? acc.id : '',
      accountName: acc ? acc.name : 'Default',
      pair: s.pair,
      timeframe: s.timeframe,
      methodLabel: s.methodLabel,
      direction: s.direction,
      orderType: s.orderType,
      entry: s.entryFmt,
      sl: s.slFmt,
      tp1: s.tp1Fmt,
      tp2: s.tp2Fmt,
      tp3: s.tp3Fmt,
      slPips: s.slPips,
      tp1Pips: s.tp1Pips,
      tp2Pips: s.tp2Pips,
      tp3Pips: s.tp3Pips,
      lot: s.pos ? s.pos.lot : 0.01,
      trigger: s.trigger || {
        jenis: s.orderType,
        level: s.entryFmt,
        waktuCandle: formatWibShortTime()
      },
      checklist: Array.isArray(s.checklist) ? s.checklist.slice() : [],
      taken: true,
      signalKey: signalJournalKey(s),
      score: Number(s.score) || null,
      scoreGroup: scoreGroupLabel(s.score),
      expiresAt: Number(s.expiresAt) || (Date.now() + 60 * 60000),
      status: 'active',
      outcome: null,
      pipsResult: 0
    };

    state.tradeLogs.unshift(logItem);
    if (acc) {
      acc.curEntry = (Number(acc.curEntry) || 0) + 1;
    }
    saveState();
    renderHomeSection();
    renderPerformanceAndLogs();
    renderActiveSignalRunningWidget();

    enqueueNotificationJob({
      dedupeKey: `take-${logItem.id}`,
      cooldownMs: 30000,
      pushTitle: `⚡ Setup Diambil — ${s.pair} (${s.timeframe})`,
      pushBody: `${s.orderType} @ ${s.entryFmt} | SL ${s.slFmt} | TP1 ${s.tp1Fmt} | TP2 ${s.tp2Fmt} | TP3 ${s.tp3Fmt}`,
      tgHtml: buildSignalTelegramHtml(s)
    });

    showToast(`Setup ${s.pair} ${s.orderType} diambil & masuk Jurnal!`, 'success');
    await flushNotificationQueue(true);
  }

  async function sendCurrentSignalToTelegramOnly(showFeedback = true) {
    if (!currentSignalObj) {
      recalculateAndRenderSignal(false);
    }
    if (!currentSignalObj || currentSignalObj.isNoSetup) {
      if (showFeedback) showToast(`Status saat ini ${currentSignalObj?.engineStatus || 'NO_TRADE'} — tidak ada sinyal aktif dikirim.`, 'warn');
      return;
    }
    const s = currentSignalObj;
    enqueueNotificationJob({
      dedupeKey: showFeedback ? '' : `manual-sig-${s.pair}-${s.entryFmt}`,
      cooldownMs: 60000,
      pushTitle: `🎯 Sinyal ${s.pair} (${s.timeframe})`,
      pushBody: `${s.orderType} @ ${s.entryFmt} | SL ${s.slFmt} | TP1 ${s.tp1Fmt} | TP2 ${s.tp2Fmt} | TP3 ${s.tp3Fmt}`,
      tgHtml: buildSignalTelegramHtml(s)
    });
    if (showFeedback) {
      await flushNotificationQueue(true);
    }
  }

  function setRecapPeriod(period) {
    state.recapPeriod = period;
    saveState();
    renderPerformanceAndLogs();
  }

  function switchLogSubTab(tab) {
    state.logSubTab = tab;
    saveState();
    renderPerformanceAndLogs();
  }

  function setLogStatusFilter(status) {
    state.logStatusFilter = status;
    saveState();
    renderPerformanceAndLogs();
  }

  function setLogPairFilter(pair) {
    state.logPairFilter = pair;
    saveState();
    renderPerformanceAndLogs();
  }

  function getPeriodFilteredLogs() {
    const now = Date.now();
    const dayMs = 86400000;
    const period = state.recapPeriod || 'today';

    return state.tradeLogs.filter((item) => {
      const ts = Number(item.timestamp) || now;
      const diff = now - ts;
      if (period === 'today') return getWibDateFromMs(ts) === getWibDateKey();
      if (period === 'week') return diff <= 7 * dayMs;
      if (period === 'month') return diff <= 30 * dayMs;
      if (period === 'year') return diff <= 365 * dayMs;
      return true;
    });
  }

  function getWibDateFromMs(ms) {
    const d = new Date(ms + 7 * 3600000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }

  async function markTradeOutcome(logId, outcome, opts = {}) {
    const item = state.tradeLogs.find((t) => t.id === logId);
    if (!item) return;

    item.outcome = outcome;
    if (opts.exitPrice !== undefined && opts.exitPrice !== null && opts.exitPrice !== '') {
      item.exitPrice = formatPriceSafe(item.pair, opts.exitPrice);
    }

    if (outcome === 'TP1') {
      item.status = 'done';
      item.pipsResult = Number(item.tp1Pips) || 25;
    } else if (outcome === 'TP2') {
      item.status = 'done';
      item.pipsResult = Number(item.tp2Pips) || 50;
    } else if (outcome === 'TP3') {
      item.status = 'done';
      item.pipsResult = Number(item.tp3Pips) || 80;
    } else if (outcome === 'BE') {
      item.status = 'done';
      item.pipsResult = 0;
    } else if (outcome === 'SL') {
      item.status = 'done';
      item.pipsResult = -Math.abs(Number(item.slPips) || 20);
      const acc = state.accounts.find((a) => a.id === item.accountId) || getActiveAccount();
      if (acc) acc.curSl = (Number(acc.curSl) || 0) + 1;
      triggerAntiRevengeCooldown(20);
    } else if (outcome === 'CANCEL') {
      item.status = 'cancel';
      item.pipsResult = 0;
    }

    item.rMultiple = journalRMultiple(item, outcome);
    item.closedAt = Date.now();
    saveState();
    renderHomeSection();
    renderPerformanceAndLogs();
    renderActiveSignalRunningWidget();

    if (!opts.silentToast) {
      showToast(`Status ${item.pair} diperbarui menjadi ${outcome}`, 'info');
    }

    if (state.config.tgAutoResult && outcome !== 'CANCEL') {
      const pipSign = item.pipsResult > 0 ? `+${item.pipsResult}` : `${item.pipsResult}`;
      const msg = [
        `📣 <b>UPDATE HASIL TRADE — ${escapeHtml(item.pair)}</b>`,
        `Hasil: <b>${escapeHtml(outcome)}</b> (${escapeHtml(pipSign)} pips)`,
        item.exitPrice ? `Harga Keluar: <code>${escapeHtml(item.exitPrice)}</code>` : '',
        `Arah: ${escapeHtml(item.orderType)} • Entry: <code>${escapeHtml(item.entry)}</code>`,
        `Akun: ${escapeHtml(item.accountName)}`
      ]
        .filter(Boolean)
        .join('\n');

      enqueueNotificationJob({
        dedupeKey: `outcome-${item.id}-${outcome}`,
        cooldownMs: 5 * 60000,
        pushTitle: `📣 ${outcome} — ${item.pair} (${pipSign} pips)`,
        pushBody: `${item.orderType} @ ${item.entry} • Akun ${item.accountName}`,
        tgHtml: msg
      });
    }
  }

  function resetTradeLogs() {
    state.tradeLogs = [];
    saveState();
    renderPerformanceAndLogs();
    renderActiveSignalRunningWidget();
    showToast('Semua riwayat jurnal sinyal direset.', 'info');
  }

  function renderPerformanceAndLogs() {
    document.querySelectorAll('.recap-period-btn').forEach((btn) => {
      const active = btn.getAttribute('data-recap-period') === state.recapPeriod;
      btn.className = active
        ? 'recap-period-btn py-1.5 rounded-xl text-[11px] font-bold bg-blue-600 text-white'
        : 'recap-period-btn py-1.5 rounded-xl text-[11px] font-bold bg-slate-900 border border-slate-800 text-slate-400';
    });

    document.querySelectorAll('.log-subtab-btn').forEach((btn) => {
      const active = btn.getAttribute('data-log-tab') === state.logSubTab;
      btn.className = active
        ? 'log-subtab-btn py-2 rounded-xl text-xs font-extrabold bg-blue-600 text-white'
        : 'log-subtab-btn py-2 rounded-xl text-xs font-extrabold text-slate-400';
    });

    document.querySelectorAll('.log-status-btn').forEach((btn) => {
      const active = btn.getAttribute('data-log-status') === state.logStatusFilter;
      btn.className = active
        ? 'log-status-btn px-3 py-1.5 rounded-full text-xs font-bold bg-cyan-500 text-slate-950'
        : 'log-status-btn px-3 py-1.5 rounded-full text-xs font-bold bg-slate-900 border border-slate-800 text-slate-300';
    });

    document.querySelectorAll('.log-pair-btn').forEach((btn) => {
      const active = btn.getAttribute('data-log-pair') === state.logPairFilter;
      btn.className = active
        ? 'log-pair-btn py-1.5 rounded-xl text-[11px] font-bold bg-blue-600 text-white'
        : 'log-pair-btn py-1.5 rounded-xl text-[11px] font-bold bg-slate-900 border border-slate-800 text-slate-400';
    });

    const periodLogs = getPeriodFilteredLogs();
    let tpHit = 0;
    let slHit = 0;
    let beHit = 0;
    let plusPips = 0;
    let minusPips = 0;
    let runningDdPips = 0;
    let maxDdPips = 0;
    let curLossStreak = 0;
    let maxLossStreak = 0;
    let totalR = 0;

    [...periodLogs].reverse().forEach((item) => {
      const pips = Number(item.pipsResult) || 0;
      const slBase = Math.max(1, Number(item.slPips) || 20);
      if (String(item.outcome || '').startsWith('TP') || item.outcome === 'MANUAL_TP' || ((item.outcome === 'CUT_TP' || item.outcome === 'EXPIRED') && pips > 0)) {
        tpHit += 1;
        plusPips += Math.abs(pips);
        runningDdPips = Math.max(0, runningDdPips - Math.abs(pips));
        curLossStreak = 0;
        totalR += Number.isFinite(Number(item.rMultiple)) ? Number(item.rMultiple) : Math.abs(pips) / slBase;
      } else if (item.outcome === 'SL' || ((item.outcome === 'CUT_SL' || item.outcome === 'EXPIRED') && pips < 0)) {
        slHit += 1;
        minusPips += Math.abs(pips);
        runningDdPips += Math.abs(pips);
        maxDdPips = Math.max(maxDdPips, runningDdPips);
        curLossStreak += 1;
        maxLossStreak = Math.max(maxLossStreak, curLossStreak);
        totalR += Number.isFinite(Number(item.rMultiple)) ? Number(item.rMultiple) : -Math.abs(pips) / slBase;
      } else if (item.outcome === 'BE' || /\+BE$/.test(String(item.outcome || ''))) {
        beHit += 1;
        if (pips > 0) plusPips += Math.abs(pips);
        totalR += Number.isFinite(Number(item.rMultiple)) ? Number(item.rMultiple) : 0;
      }
    });

    const totalClosed = tpHit + slHit;
    const winrate = totalClosed > 0 ? Math.round((tpHit / totalClosed) * 100) : 0;
    const netPips = Number((plusPips - minusPips).toFixed(1));
    const profitFactor = minusPips > 0 ? (plusPips / minusPips).toFixed(2) : plusPips > 0 ? '9.99' : '0.00';
    const expectancyR = totalClosed > 0 ? (totalR / totalClosed).toFixed(2) : '0.00';

    renderSignalHistory();
    setText('journal-count-pill', `${state.tradeLogs.length} JURNAL`);
    setText('journal-tab-count', `${state.tradeLogs.length}`);
    setText('stat-tp-hit', tpHit);
    setText('stat-sl-hit', slHit);
    setText('stat-be-hit', beHit);
    setText('stat-winrate', `${winrate}%`);
    setText('stat-plus-pips', `+${plusPips}`);
    setText('stat-minus-pips', `-${minusPips}`);
    setText('stat-net-pips', `${netPips > 0 ? '+' : ''}${netPips}`);
    setText('stat-profit-factor', `${profitFactor}x`);
    setText('stat-expectancy', `${Number(expectancyR) >= 0 ? '+' : ''}${expectancyR}R`);
    setText('stat-max-dd-pips', `${maxDdPips.toFixed(0)} pips`);
    setText('stat-loss-streak', `${maxLossStreak}x`);

    const reviewEl = document.getElementById('ai-trade-review-summary');
    if (reviewEl) {
      if (totalClosed === 0) {
        reviewEl.textContent = 'Belum ada trade selesai pada periode ini. Pertahankan disiplin SOP dan batasi maksimal 2 entry berkualitas per sesi.';
      } else if (maxLossStreak >= 2) {
        reviewEl.textContent = `Terdeteksi streak ${maxLossStreak}x SL. Pastikan jeda Anti-Revenge Cooldown dipatuhi penuh dan hanya ambil setup dengan SOP >= 80%.`;
      } else {
        reviewEl.textContent = `Expectancy ${expectancyR}R dengan Winrate ${winrate}% (Profit Factor ${profitFactor}x). Pertahankan ukuran lot proporsional sesuai Daily DD Guard.`;
      }
    }


    // Ringkasan terpisah Diambil vs Tidak Diambil (periode terpilih).
    const summarizeJournal = (list) => {
      const done = list.filter((i) => i.status === 'done' && i.outcome && i.outcome !== 'UNKNOWN');
      const rOf = (i) => Number.isFinite(Number(i.rMultiple)) ? Number(i.rMultiple)
        : journalRMultiple(i, i.outcome);
      const wins = done.filter((i) => /^TP[123]/.test(String(i.outcome || '')) ||
        i.outcome === 'MANUAL_TP' || (rOf(i) !== null && rOf(i) > 0));
      const losses = done.filter((i) => i.outcome === 'SL' ||
        (rOf(i) !== null && rOf(i) < 0 && !/^TP[123]/.test(String(i.outcome || ''))));
      const totalR = done.reduce((a, i) => a + (Number.isFinite(Number(i.rMultiple))
        ? Number(i.rMultiple)
        : (journalRMultiple(i, i.outcome) || 0)), 0);
      const decided = wins.length + losses.length;
      return {
        count: list.length,
        done: done.length,
        unknown: list.filter((i) => i.outcome === 'UNKNOWN').length,
        winRate: decided > 0 ? Math.round((wins.length / decided) * 100) : null,
        totalR: Number(totalR.toFixed(2))
      };
    };
    const takenSummary = summarizeJournal(periodLogs.filter((i) => i.taken !== false));
    const notTakenSummary = summarizeJournal(periodLogs.filter((i) => i.taken === false));
    const fmtSummary = (x) =>
      `${x.count} sinyal • selesai ${x.done} • WR ${x.winRate === null ? '--' : x.winRate + '%'} • Total ${x.totalR >= 0 ? '+' : ''}${x.totalR}R` +
      (x.unknown ? ` • tidak diketahui ${x.unknown}` : '');
    setText('journal-taken-summary', fmtSummary(takenSummary));
    setText('journal-nottaken-summary', fmtSummary(notTakenSummary));
    renderJournalDeepStats();

    const filteredList = state.tradeLogs.filter((item) => {
      const statusOk =
        state.logStatusFilter === 'all' ||
        (state.logStatusFilter === 'done' && item.status === 'done') ||
        (state.logStatusFilter === 'cancel' && item.status === 'cancel');
      const pairOk = state.logPairFilter === 'ALL' || item.pair === state.logPairFilter;
      return statusOk && pairOk;
    });

    const listEl = document.getElementById('trade-logs-container');
    if (!listEl) return;

    if (filteredList.length === 0) {
      listEl.innerHTML = emptyState('Belum ada catatan sinyal pada filter ini', 'Tekan Ambil Setup & Kirim Tele untuk mulai mencatat.', 'book');
      return;
    }

    listEl.innerHTML = filteredList
      .map((item) => {
        const metrics = evaluateTradeLiveMetrics(item);
        const isClosed = item.status === 'done' || item.status === 'cancel';
        const outcomeBadge = item.outcome
          ? `<span class="px-2 py-0.5 rounded text-[10px] font-mono font-extrabold ${
              (String(item.outcome || '').startsWith('TP') || ['MANUAL_TP', 'CUT_TP'].includes(item.outcome))
                ? 'bg-emerald-500/20 text-emerald-300'
                : ['SL', 'CUT_SL'].includes(item.outcome)
                ? 'bg-rose-500/20 text-rose-300'
                : 'bg-slate-700 text-slate-200'
            }">${item.outcome} (${item.pipsResult > 0 ? '+' : ''}${item.pipsResult} pips)</span>`
          : `<span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
              metrics.liveStatus === 'RUNNING'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                : 'bg-amber-500/20 text-amber-300'
            }">${metrics.liveStatus}</span>`;

        const livePnlLine = !isClosed
          ? `<div class="text-[10px] font-mono text-slate-400 flex items-center justify-between flex-wrap gap-1 bg-slate-950/70 rounded-lg px-2 py-1">
              <span>Live: <strong class="text-white">${formatPriceSafe(item.pair, metrics.livePx)}</strong></span>
              <span>Floating: <strong class="${metrics.floatingPips >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${metrics.floatingPips >= 0 ? '+' : ''}${metrics.floatingPips} pips (${metrics.floatingDollar >= 0 ? '+' : '-'}$${Math.abs(metrics.floatingDollar).toFixed(2)})</strong></span>
            </div>`
          : '';

        const runningManualBar = item.status === 'active'
          ? `<div class="pt-1.5 space-y-1.5 border-t border-slate-800/80">
              <div class="flex items-center gap-1.5">
                <input id="manual-tp-input-${item.id}" type="number" step="any"
                  placeholder="Input harga TP keluar..."
                  class="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-[11px] font-mono text-white" />
                <button type="button" onclick="applyManualTpHitForLog('${item.id}')"
                  class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[10px] font-extrabold active:scale-95 shrink-0">
                  ${global.olfIcon ? global.olfIcon('check') : ''} Hit TP
                </button>
                <button type="button" onclick="moveActiveTradeToBreakeven('${item.id}')"
                  class="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-amber-500/40 text-amber-300 text-[10px] font-extrabold active:scale-95 shrink-0">
                  SL→BE
                </button>
                <button type="button" onclick="cutActiveTradeNow('${item.id}')"
                  class="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-sky-300 text-[10px] font-extrabold active:scale-95 shrink-0">
                  Cut
                </button>
              </div>
              <div class="grid grid-cols-5 gap-1">
                <button type="button" onclick="markTradeOutcome('${item.id}', 'TP1')" class="py-1 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-[10px] font-extrabold text-emerald-300 active:scale-95">TP1</button>
                <button type="button" onclick="markTradeOutcome('${item.id}', 'TP2')" class="py-1 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-[10px] font-extrabold text-emerald-300 active:scale-95">TP2</button>
                <button type="button" onclick="markTradeOutcome('${item.id}', 'BE')" class="py-1 rounded-lg bg-slate-800 border border-slate-700 text-[10px] font-extrabold text-amber-300 active:scale-95">BE</button>
                <button type="button" onclick="markTradeOutcome('${item.id}', 'SL')" class="py-1 rounded-lg bg-rose-950/70 border border-rose-500/40 text-[10px] font-extrabold text-rose-300 active:scale-95">SL</button>
                <button type="button" onclick="markTradeOutcome('${item.id}', 'CANCEL')" class="py-1 rounded-lg bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-400 active:scale-95">Batal</button>
              </div>
            </div>`
          : '';

        return `
          <div class="rounded-xl bg-slate-900/90 border border-slate-800 p-3 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <strong class="text-xs font-extrabold text-white">${item.pair}</strong>
                <span class="text-[10px] font-mono text-slate-400">${item.timeframe} • ${item.timeLabel}</span>
              </div>
              ${outcomeBadge}
            </div>
            <div class="flex items-center gap-1.5">
              <span class="px-2 py-0.5 rounded text-[10px] font-extrabold ${item.taken === false ? 'bg-slate-700 text-slate-200' : 'bg-blue-600/30 text-blue-300'}">${item.taken === false ? 'TIDAK DIAMBIL' : 'DIAMBIL'}</span>
              ${item.outcome === 'UNKNOWN' ? '<span class="text-[10px] text-amber-300">hasil tidak diketahui (data tidak lengkap)</span>' : ''}
              ${item.outcome === 'EXPIRED' ? '<span class="text-[10px] text-slate-400">kedaluwarsa</span>' : ''}
              ${Number.isFinite(Number(item.rMultiple)) && item.status === 'done' ? `<span class="text-[10px] font-mono ${Number(item.rMultiple) >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${Number(item.rMultiple) >= 0 ? '+' : ''}${item.rMultiple}R</span>` : ''}
              ${Number.isFinite(Number(item.score)) ? `<span class="text-[10px] font-mono text-slate-300">Skor ${Number(item.score).toFixed(1)} · ${escapeHtml(item.scoreGroup || scoreGroupLabel(item.score))}</span>` : ''}
            </div>
            <div class="text-[11px] font-mono text-slate-300 flex items-center justify-between flex-wrap gap-1">
              <span>${item.orderType} @ <strong class="text-sky-400">${item.entry}</strong></span>
              <span>SL: <strong class="text-rose-400">${item.sl}</strong> | TP2: <strong class="text-emerald-400">${item.tp2}</strong></span>
              <span>Lot: <strong>${Number(item.lot).toFixed(2)}</strong></span>
            </div>
            ${livePnlLine}
            ${runningManualBar}
          </div>`;
      })
      .join('');
  }

  function copyPerformanceRecap() {
    const tp = document.getElementById('stat-tp-hit')?.textContent || '0';
    const sl = document.getElementById('stat-sl-hit')?.textContent || '0';
    const wr = document.getElementById('stat-winrate')?.textContent || '0%';
    const net = document.getElementById('stat-net-pips')?.textContent || '0';
    const pf = document.getElementById('stat-profit-factor')?.textContent || '0.00x';

    const txt = [
      `REKAP PERFORMA XLIAMVR (${state.recapPeriod.toUpperCase()})`,
      `TP Hit: ${tp} | SL Hit: ${sl}`,
      `Winrate: ${wr} | Profit Factor: ${pf}`,
      `Net Pips: ${net}`
    ].join('\n');

    copyTextValue(txt, 'Rekap Performa');
  }

  function exportJournalCsv() {
    if (state.tradeLogs.length === 0) {
      showToast('Belum ada data jurnal untuk di-export.', 'warn');
      return;
    }
    const headers = ['Waktu', 'SignalId', 'Akun', 'Pair', 'Instrumen', 'Timeframe', 'MethodKey', 'Metode', 'Arah', 'Skor', 'KelompokSkor', 'Entry', 'SL', 'TP1', 'TP2', 'Lot', 'Diambil', 'Hasil', 'Pips', 'R'];
    const rows = state.tradeLogs.map((r) => [
      `"${r.timeLabel}"`,
      `"${r.signalId || ''}"`,
      `"${r.accountName}"`,
      r.pair,
      `"${r.instrumentLabel || (r.pair === 'US100' ? '^NDX indeks Nasdaq' : r.pair + ' spot')}"`,
      r.timeframe,
      `"${r.methodKey || ''}"`,
      `"${r.methodLabel}"`,
      r.orderType,
      r.score === null || r.score === undefined ? '' : r.score,
      `"${r.scoreGroup || scoreGroupLabel(r.score)}"`,
      r.entry,
      r.sl,
      r.tp1,
      r.tp2,
      r.lot,
      r.taken === false ? 'Tidak' : 'Ya',
      r.outcome || 'OPEN',
      r.pipsResult || 0,
      r.rMultiple === null || r.rMultiple === undefined ? '' : r.rMultiple
    ]);
    const csvContent = [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `liamvtrade-journal-${getWibDateKey()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('File Jurnal (.CSV) berhasil diunduh!', 'success');
  }

  const TV_SYMBOL_MAP = {
    XAUUSD: 'OANDA:XAUUSD',
    US100: 'CAPITALCOM:US100',
    BTCUSDT: 'BINANCE:BTCUSDT',
    EURUSD: 'FX:EURUSD'
  };

  function changeChartPair(pair) {
    state.chart.pair = pair;
    saveState();
    refreshTradingViewPanelIfOpen();
    renderTradingViewChart(pair, state.chart.interval || '15');
    scanChartStructure(false);
  }

  const CHART_ALL_TFS = ['M1', 'M3', 'M5', 'M10', 'M15', 'M30', 'H1', 'H2',
    'H4', 'H12', 'D1', 'W1', 'MN1', '1Y'];
  const CHART_ENGINE_TFS = ['M5', 'M15', 'H1', 'H4'];
  const CHART_INTERVAL_TO_TF = {
    '1': 'M1', '3': 'M3', '5': 'M5', '10': 'M10', '15': 'M15', '30': 'M30',
    '60': 'H1', '120': 'H2', '240': 'H4', '720': 'H12', '1440': 'D1',
    '10080': 'W1', '43200': 'MN1', '525600': '1Y'
  };
  const CHART_TF_TO_INTERVAL = Object.fromEntries(
    Object.entries(CHART_INTERVAL_TO_TF).map(([k, v]) => [v, k]));
  const TF_FAVORITES_KEY = 'liamvtrade_chart_tf_favorites';
  function loadTfFavorites() {
    try {
      const raw = JSON.parse(localStorage.getItem(TF_FAVORITES_KEY) || 'null');
      if (Array.isArray(raw)) {
        const clean = raw.filter((t) => CHART_ALL_TFS.includes(t));
        if (clean.length) return clean;
      }
    } catch (_) {}
    return ['M1', 'M5', 'M15', 'H1', 'H4', 'D1'];
  }
  function currentChartTf() {
    return CHART_INTERVAL_TO_TF[String(state.chart.interval || '15')] || 'M15';
  }
  function starSvg(filled) {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="${filled ? '#f59e0b' : 'none'}" stroke="#f59e0b" stroke-width="2" aria-hidden="true"><path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z"/></svg>`;
  }
  let tfFavoritesSig = '';
  function renderTfFavorites() {
    const favs = loadTfFavorites();
    const cur = currentChartTf();
    const sig = favs.join(',') + '|' + cur + '|' + (state.chart.pair || '');
    const listEl = document.getElementById('chart-tf-all-list');
    if (sig === tfFavoritesSig && listEl && listEl.innerHTML) return;
    tfFavoritesSig = sig;
    const bar = document.getElementById('chart-tf-favorites');
    if (bar) {
      bar.innerHTML = favs.map((tf) => `
        <button type="button" onclick="selectChartTf('${tf}')"
          class="min-h-[34px] px-2.5 rounded-lg text-[11px] font-extrabold tap-spring shrink-0 whitespace-nowrap ${tf === cur ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-200'}">${tf}</button>`).join('');
    }
    const list = document.getElementById('chart-tf-all-list');
    if (list) {
      const pair = state.chart.pair || 'XAUUSD';
      list.innerHTML = CHART_ALL_TFS.map((tf) => {
        const sup = global.LiamCandles && global.LiamCandles.timeframeSupport
          ? global.LiamCandles.timeframeSupport(pair, tf) : null;
        const note = sup && sup.mode === 'aggregate'
          ? `agregasi ${sup.base}` : (CHART_ENGINE_TFS.includes(tf) ? 'engine sinyal' : 'chart/analisa');
        return `<div class="flex items-center gap-1 rounded-lg ${tf === cur ? 'bg-sky-700' : 'bg-slate-800'} px-1 py-1">
          <button type="button" onclick="selectChartTf('${tf}')" class="flex-1 text-left px-2 py-1.5 text-[12px] font-extrabold text-white tap-spring">${tf}
            <span class="block text-[9px] font-bold text-slate-300">${note}</span></button>
          <button type="button" aria-label="Favorit ${tf}" onclick="toggleTfFavorite('${tf}')" class="p-2 tap-spring">${starSvg(favs.includes(tf))}</button>
        </div>`;
      }).join('');
    }
  }
  function toggleAllTimeframesPanel() {
    const panel = document.getElementById('chart-tf-all-panel');
    if (panel) panel.classList.toggle('hidden');
    renderTfFavorites();
  }
  function toggleTfFavorite(tf) {
    let favs = loadTfFavorites();
    if (favs.includes(tf)) {
      if (favs.length <= 1) { showToast('Minimal satu TF favorit.', 'warn'); return; }
      favs = favs.filter((t) => t !== tf);
    } else {
      favs = CHART_ALL_TFS.filter((t) => favs.includes(t) || t === tf);
    }
    try { localStorage.setItem(TF_FAVORITES_KEY, JSON.stringify(favs)); } catch (_) {}
    renderTfFavorites();
  }
  function selectChartTf(tf) {
    if (!CHART_ALL_TFS.includes(tf)) return;
    focusChartTimeframe(CHART_TF_TO_INTERVAL[tf]);
  }
  function focusChartTimeframe(intervalCode) {
    state.chart.interval = String(intervalCode);
    saveState();
    refreshTradingViewPanelIfOpen();
    renderTradingViewChart(state.chart.pair || 'XAUUSD', intervalCode);
    const tf = CHART_INTERVAL_TO_TF[String(intervalCode)] || intervalCode;
    showToast(CHART_ENGINE_TFS.includes(tf)
      ? `Chart ${tf} (timeframe engine sinyal).`
      : `Chart ${tf} untuk analisa; engine sinyal tetap M5/M15/H1/H4.`, 'info');
    renderTfFavorites();
  }
  const LAST_SIGNAL_CHART_KEY = 'liamvtrade_last_signal_chart_v1';
  let liamChartSeq = 0;
  let liamChartRefreshTimer = null;

  function parseSignalPrice(v) {
    const n = Number(String(v == null ? '' : v).replace(/,/g, ''));
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  function signalToChartOverlay(rawSig) {
    if (!rawSig || rawSig.isNoSetup) return null;
    const sig = normalizeTpLevels(rawSig);
    // Gerbang skor: sinyal di bawah ambang TIDAK digambar/disimpan sebagai
    // sinyal valid, walau flag strictNoSetup mati (kasus SELL 6.0 tergambar).
    const scoreGate = scoreGateValue();
    const sigScore = Number(sig.score);
    const fromWorker = String(sig.source || '').startsWith('worker-') ||
      sig.source === 'signal-history' ||
      Boolean(sig.key && sig.foundAtMs);
    if (!fromWorker && (!Number.isFinite(sigScore) || sigScore < scoreGate)) return null;
    const entry = parseSignalPrice(sig.entryFmt != null ? sig.entryFmt : sig.entry);
    if (!entry) return null;
    return {
      pair: sig.pair,
      timeframe: sig.timeframe,
      direction: sig.direction,
      score: Number(sig.score) || null,
      scoreGroup: scoreGroupLabel(sig.score),
      entry,
      sl: parseSignalPrice(sig.slFmt != null ? sig.slFmt : sig.sl),
      tp1: parseSignalPrice(sig.tp1Fmt != null ? sig.tp1Fmt : sig.tp1),
      tp2: parseSignalPrice(sig.tp2Fmt != null ? sig.tp2Fmt : sig.tp2),
      tp3: parseSignalPrice(sig.tp3Fmt != null ? sig.tp3Fmt : sig.tp3),
      savedAtMs: Number(sig.savedAtMs) || Number(sig.foundAtMs) || Date.now(),
      createdAtMs: Number(sig.createdAtMs) || Number(sig.foundAtMs) ||
        Number(sig.savedAtMs) || Date.now(),
      foundAtMs: Number(sig.foundAtMs) || null,
      selectedAtMs: Number(sig.selectedAtMs) || null,
      expiresAt: Number(sig.expiresAt) || Number(sig.expiresAtMs) || null,
      source: sig.source || null,
      methodKey: sig.methodKey || null,
      methodLabel: sig.methodLabel || null,
      rrTp1: Number(sig.rrTp1) || null,
      key: sig.key || sig.signalKey || null,
      signalKey: sig.signalKey || sig.key || null,
      status: sig.workerStatus || sig.status || null,
      outcome: sig.outcome || null,
      entered: Boolean(sig.entered || sig.triggeredAtMs),
      triggeredAtMs: Number(sig.triggeredAtMs) || null,
      maxTpReached: Number(sig.maxTpReached) || 0,
      closedAtMs: Number(sig.closedAtMs) || null,
      lifecycle: sig.lifecycle || null
    };
  }
  // Sinyal valid terakhir disimpan agar overlay tetap tergambar setelah
  // ganti tab/pair lalu kembali, bahkan setelah aplikasi dimuat ulang.

  // ===== Siklus hidup sinyal di chart =====
  // AKTIF (menunggu entry) -> RUNNING -> TP1 KENA -> TP2 KENA ->
  // TP3 SELESAI / SL KENA / EXPIRED. Setelah selesai overlay tampil pudar
  // berlabel jelas selama jendela tampil, lalu hilang/diganti sinyal baru.
  // Tidak berkedip dan tidak mengikuti harga seolah masih aktif.
  const SIGNAL_TF_MS = { M5: 300000, M15: 900000, H1: 3600000, H4: 14400000 };
  function signalLifecycleUpdate(sig, livePrice, nowMs) {
    if (!sig || !sig.entry) return sig;
    const now = nowMs || Date.now();
    const tfMs = SIGNAL_TF_MS[sig.timeframe] || 900000;
    const workerOutcome = String(sig.outcome || '').toUpperCase();
    const workerStatus = String(sig.status || '').toUpperCase();
    const workerLifecycle = workerOutcome || workerStatus ? {
      status: /^TP[123]/.test(workerOutcome)
          ? workerOutcome.slice(0, 3) + (workerOutcome.includes('+') ? ' SELESAI' : ' KENA')
        : workerOutcome === 'SL' ? 'SL KENA'
        : workerOutcome ? 'EXPIRED'
        : workerStatus === 'ACTIVE' ? 'AKTIF'
        : workerStatus === 'EXPIRED' ? 'EXPIRED'
        : /^TP[123]$/.test(workerStatus) ? workerStatus + ' KENA'
        : workerStatus === 'SL' ? 'SL KENA' : workerStatus,
      entered: Boolean(sig.entered || sig.triggeredAtMs),
      maxTpReached: Number(sig.maxTpReached) || 0,
      closedAtMs: Number(sig.closedAtMs) || null,
      outcome: workerOutcome && workerOutcome !== 'UNKNOWN' ? workerOutcome : null,
      displayUntilMs: String(sig.source || '').startsWith('worker-')
        ? (Number(sig.foundAtMs || sig.createdAtMs) || now) + 7 * 24 * 3600000
        : null
    } : {};
    const lc = Object.assign({
      status: 'AKTIF', entered: false, maxTpReached: 0,
      hitTimes: {}, closedAtMs: null, outcome: null
    }, workerLifecycle, sig.lifecycle || {});
    const terminal = ['TP3 SELESAI', 'SL KENA', 'EXPIRED'].includes(lc.status) ||
      (lc.outcome && lc.closedAtMs);
    if (terminal) { sig.lifecycle = lc; return sig; }
    // Sinkron dari jurnal (sumber kebenaran hasil akhir, tercatat sekali).
    const log = (state.tradeLogs || []).find((t) =>
        sig.signalKey && t.signalKey === sig.signalKey) ||
      (state.tradeLogs || []).find((t) =>
        t.pair === sig.pair && t.timeframe === sig.timeframe &&
        t.direction === sig.direction &&
        Math.abs(Number(t.entry) - sig.entry) < 1e-9);
    if (log) {
      if (log.triggeredAt) lc.entered = true;
      lc.maxTpReached = Math.max(lc.maxTpReached, Number(log.maxTpReached) || 0);
      if (log.outcome && log.status === 'done') {
        lc.outcome = log.outcome;
        lc.closedAtMs = Number(log.closedAt) || now;
        lc.status = log.outcome === 'TP3' ? 'TP3 SELESAI'
          : log.outcome === 'SL' ? 'SL KENA'
          : log.outcome === 'EXPIRED' || log.outcome === 'UNKNOWN' ? 'EXPIRED'
          : (log.outcome + ' SELESAI');
        if (log.outcome.startsWith('TP')) {
          lc.maxTpReached = Math.max(lc.maxTpReached, Number(log.outcome.slice(2)) || 0);
        }
        sig.lifecycle = lc;
        return sig;
      }
    }
    const px = Number(livePrice);
    const isBuy = sig.direction === 'BUY';
    const tps = [sig.tp1, sig.tp2, sig.tp3];
    const expiresAt = Number(sig.expiresAt) ||
      (Number(sig.createdAtMs || sig.savedAtMs) || now) + tfMs * 12;
    const close = (status, outcome) => {
      lc.status = status; lc.outcome = outcome; lc.closedAtMs = now;
      lc.displayUntilMs = String(sig.source || '').startsWith('worker-')
        ? (Number(sig.foundAtMs || sig.createdAtMs) || now) + 7 * 24 * 3600000
        : now + Math.min(4 * 3600000, Math.max(30 * 60000, tfMs * 2));
    };
    if (Number.isFinite(px) && px > 0) {
      const beyondTp = (tp) => Number.isFinite(tp) && (isBuy ? px >= tp : px <= tp);
      const beyondSl = Number.isFinite(sig.sl) && (isBuy ? px <= sig.sl : px >= sig.sl);
      if (!lc.entered) {
        if (isBuy ? px <= sig.entry : px >= sig.entry) {
          lc.entered = true; lc.enteredAtMs = now; lc.status = 'RUNNING';
        } else if (beyondTp(tps[0]) || beyondSl) {
          // Harga melewati TP/SL tanpa menjemput entry: terlewat, bukan aktif.
          // Kecuali overlay lama tanpa catatan entered yang harganya sudah
          // melewati TP3 (kasus screenshot): itu TP selesai, bukan expired.
          if (beyondTp(tps[2]) && (now - (Number(sig.savedAtMs) || now)) > tfMs) {
            lc.entered = true; lc.maxTpReached = 3;
            lc.hitTimes.tp3 = lc.hitTimes.tp3 || now;
            close('TP3 SELESAI', 'TP3');
          } else {
            close('EXPIRED', 'EXPIRED');
            lc.note = 'Harga melewati TP/SL tanpa menjemput entry';
          }
          sig.lifecycle = lc; return sig;
        }
      }
      if (lc.entered) {
        tps.forEach((tp, i) => {
          if (beyondTp(tp) && lc.maxTpReached < i + 1) {
            lc.maxTpReached = i + 1;
            lc.hitTimes['tp' + (i + 1)] = now;
          }
        });
        if (lc.maxTpReached >= 3) { close('TP3 SELESAI', 'TP3'); sig.lifecycle = lc; return sig; }
        if (beyondSl) {
          if (lc.maxTpReached >= 1) close('TP' + lc.maxTpReached + ' SELESAI', 'TP' + lc.maxTpReached);
          else { lc.hitTimes.sl = now; close('SL KENA', 'SL'); }
          sig.lifecycle = lc; return sig;
        }
        lc.status = lc.maxTpReached >= 2 ? 'TP2 KENA'
          : lc.maxTpReached >= 1 ? 'TP1 KENA' : 'RUNNING';
      }
    }
    if (now >= expiresAt) {
      if (lc.maxTpReached >= 1) close('TP' + lc.maxTpReached + ' SELESAI', 'TP' + lc.maxTpReached);
      else close('EXPIRED', 'EXPIRED');
    }
    sig.lifecycle = lc;
    return sig;
  }
  function signalOverlayVisible(sig, nowMs) {
    if (!sig) return null;
    const now = nowMs || Date.now();
    if (sig.source === 'signal-history') return sig;
    if (String(sig.source || '').startsWith('worker-')) {
      const foundAt = Number(sig.foundAtMs || sig.createdAtMs || sig.savedAtMs) || 0;
      // Sinyal worker terakhir pair/TF tetap tergambar pudar sesudah
      // kedaluwarsa/TP/SL selama retensi riwayat 7 hari.
      return !foundAt || now - foundAt <= 7 * 24 * 3600000 ? sig : null;
    }
    const lc = sig.lifecycle;
    if (lc && lc.closedAtMs) {
      const until = Number(lc.displayUntilMs) ||
        lc.closedAtMs + Math.min(4 * 3600000, Math.max(30 * 60000, (SIGNAL_TF_MS[sig.timeframe] || 900000) * 2));
      if (now > until) return null; // selesai & jendela tampil habis
    }
    return sig;
  }
  function rememberSignalForChart(sig, force) {
    const overlay = signalToChartOverlay(sig);
    if (!overlay) return;
    try {
      const prev = JSON.parse(localStorage.getItem(LAST_SIGNAL_CHART_KEY) || 'null');
      const same = prev && prev.pair === overlay.pair &&
        prev.timeframe === overlay.timeframe && prev.direction === overlay.direction &&
        prev.entry === overlay.entry && prev.sl === overlay.sl && prev.tp2 === overlay.tp2;
      const prevAt = Number(prev && (prev.createdAtMs || prev.savedAtMs)) || 0;
      const overlayAt = Number(overlay.createdAtMs || overlay.savedAtMs) || 0;
      // Overlay yang lebih baru tidak ditimpa sinyal lama; yang sama
      // selalu ditulis ulang agar urutan TP lama ikut ternormalisasi.
      // Pilihan eksplisit dari menu Riwayat tidak ditimpa snapshot berkala.
      const selectedRecent = prev && prev.source === 'signal-history' &&
        Number(prev.selectedAtMs) > 0 &&
        Date.now() - Number(prev.selectedAtMs) < 30 * 60000;
      if (force || (!selectedRecent && (same || overlayAt >= prevAt))) {
        localStorage.setItem(LAST_SIGNAL_CHART_KEY, JSON.stringify(overlay));
      }
    } catch (_) {}
  }
  function lastSignalForChart(pair, timeframe) {
    const now = Date.now();
    const candidates = [];
    const addCandidate = (raw) => {
      const overlay = signalToChartOverlay(raw);
      if (!overlay) return;
      if (pair && overlay.pair !== pair) return;
      if (timeframe && overlay.timeframe !== timeframe) return;
      candidates.push(overlay);
    };
    // Sinyal aktif worker adalah kandidat kelas satu: push saat aplikasi
    // tertutup harus tergambar walau scan lokal sekarang NO_TRADE.
    workerSignalHistory().forEach((sig) => addCandidate({
      ...sig,
      createdAtMs: Number(sig.foundAtMs) || null,
      savedAtMs: Number(sig.foundAtMs) || null,
      expiresAt: Number(sig.expiresAtMs) || null,
      source: 'worker-history'
    }));
    if (!backgroundSnapshot) {
      try {
        const cachedSnap = JSON.parse(
          localStorage.getItem('liamvtrade_bg_snapshot_v1') || 'null');
        workerSignalHistory(cachedSnap).forEach((sig) => addCandidate({
            ...sig,
            createdAtMs: Number(sig.foundAtMs) || null,
            savedAtMs: Number(sig.foundAtMs) || null,
            expiresAt: Number(sig.expiresAtMs) || null,
            source: 'worker-history'
          }));
      } catch (_) {}
    }
    addCandidate(currentSignalObj);
    try {
      const saved = JSON.parse(localStorage.getItem(LAST_SIGNAL_CHART_KEY) || 'null');
      if (saved && saved.entry) addCandidate(saved);
    } catch (_) {}

    const selected = candidates.find((c) => c.source === 'signal-history' &&
      Number(c.selectedAtMs) > 0);
    if (selected) {
      signalLifecycleUpdate(selected, getCalibratedPrice(selected.pair), now);
      return signalOverlayVisible(selected, now);
    }
    candidates.sort((a, b) =>
      Number(b.createdAtMs || b.savedAtMs || 0) -
      Number(a.createdAtMs || a.savedAtMs || 0));
    for (const candidate of candidates) {
      signalLifecycleUpdate(candidate, getCalibratedPrice(candidate.pair), now);
      const visible = signalOverlayVisible(candidate, now);
      if (visible) return visible;
    }
    return null;
  }
  function chartDataSourceLabel(pair, bundle) {
    const src = bundle && bundle.source ? String(bundle.source) : '';
    const stale = bundle && bundle.staleFallback ? ' (cache basi)' : '';
    // Label jujur per instrumen: futures/indeks tidak disamarkan jadi spot.
    if (src === 'yahoo-gcf-futures') return 'Yahoo GC=F · futures emas, bukan spot XAUUSD' + stale;
    if (src === 'yahoo-eurusd-spot') return 'Yahoo EURUSD spot' + stale;
    if (src === 'yahoo-ndx-index') return 'Yahoo ^NDX · indeks Nasdaq, bukan CFD broker' + stale;
    if (src === 'coinbase-btcusd-spot') return 'Coinbase BTC-USD spot' + stale;
    if (src === 'binance') return 'Binance BTCUSDT live' + stale;
    if (src === 'twelvedata') return 'TwelveData' + (bundle.staleFallback ? ' (cache basi)' : ' · konfirmasi/cadangan');
    if (pair === 'US100') return (src || 'Cache') + ' · indeks Nasdaq, bukan CFD broker';
    return (src || 'Candle cache') + stale +
      (bundle && bundle.aggregatedFrom ? ` · agregasi ${bundle.aggregatedFrom}` : '');
  }
  // Dorong harga live aplikasi ke chart tanpa fetch candle ulang.
  function pushLivePriceToChart() {
    if (state.activeTab !== 'chart') return;
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart || !global.LiamChart.updateLivePrice) return;
    const pair = state.chart.pair || 'XAUUSD';
    const sig = lastSignalForChart(pair, currentChartTf());
    global.LiamChart.updateLivePrice(canvas, getCalibratedPrice(pair), {
      signal: sig
    });
  }
  // Refresh candle adaptif hanya saat tab Chart terbuka.
  // Batas kuota TwelveData gratis: 8 kredit/menit, 800/hari (berbagi worker).
  // Candle chart = 1 kredit/fetch, jadi TTL terpendek 25-30 dtk (2/menit)
  // untuk TF kecil; candle berjalan digerakkan tick harga live di antaranya.
  // BTC dari Binance gratis: TTL 4 dtk + WebSocket tick.
  function chartCandleTtlMs(pair, tf) {
    if (pair === 'BTCUSDT') return 4000;
    const map = { M1: 25000, M3: 30000, M5: 30000, M10: 40000, M15: 45000,
      M30: 60000, H1: 120000, H2: 180000, H4: 300000 };
    return map[tf] || undefined;
  }
  let liamChartLastFetchMs = 0;
  function ensureLiamChartRefreshLoop() {
    if (liamChartRefreshTimer) return;
    liamChartRefreshTimer = setInterval(() => {
      if (state.activeTab !== 'chart' || document.hidden) return;
      const pair = state.chart.pair || 'XAUUSD';
      const tf = CHART_INTERVAL_TO_TF[String(state.chart.interval || '15')] || 'M15';
      const ttl = chartCandleTtlMs(pair, tf) || 120000;
      const cadence = state.config.dataSaver ? ttl * 2 : ttl;
      if (Date.now() - liamChartLastFetchMs < cadence) return;
      liamChartLastFetchMs = Date.now();
      renderLiamChart(pair, state.chart.interval || '15');
    }, 5000);
  }


  function setLiamChartStatus(pair, tf, mode, message) {
    const box = document.getElementById('liam-chart-status');
    if (!box) return;
    if (mode === 'hide') { box.classList.add('hidden'); box.classList.remove('flex'); return; }
    box.classList.remove('hidden'); box.classList.add('flex');
    const title = document.getElementById('liam-chart-status-title');
    const text = document.getElementById('liam-chart-status-text');
    const retry = document.getElementById('liam-chart-retry');
    if (title) title.textContent = (mode === 'error' ? 'Candle belum termuat' : 'Memuat candle') + ' · ' + pair + ' ' + tf;
    if (text) text.textContent = message || (mode === 'error'
      ? 'Sumber data belum memberi candle. Periksa jaringan/API key, lalu coba lagi.'
      : 'Mengambil candle asli dari sumber data (maks ±8 detik).');
    if (retry) {
      retry.classList.toggle('hidden', mode !== 'error');
      retry.onclick = function () {
        renderLiamChart(pair, CHART_TF_TO_INTERVAL[tf] || '15', true);
      };
    }
    box.querySelectorAll('.liam-chart-skeleton').forEach(function (el) {
      el.style.display = mode === 'error' ? 'none' : '';
    });
  }
  function chartAppTheme() {
    return document.documentElement.getAttribute('data-theme') || state.theme;
  }

  function syncFsChartBar() {
    const label = document.getElementById('fs-chart-pair-tf');
    const tf = currentChartTf();
    if (label) label.textContent = (state.chart.pair || 'XAUUSD') + ' \u00b7 ' + tf;
    document.querySelectorAll('[data-fs-tf]').forEach((b) => {
      const on = b.getAttribute('data-fs-tf') === tf;
      b.classList.toggle('fs-tf-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  async function renderLiamChart(pair, interval = '15', forceFetch) {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    const tf = CHART_INTERVAL_TO_TF[String(interval)] || 'M15';
    syncFsChartBar();
    const seq = ++liamChartSeq;
    const spec = getPairSpecSafe(pair);
    let candles = [];
    let bundle = null;
    // Placeholder segera: jangan biarkan canvas hitam diam saat fetch.
    setLiamChartStatus(pair, tf, 'loading');
    try {
      const cached = global.LiamCandles && global.LiamCandles.getCachedCandles
        ? global.LiamCandles.getCachedCandles(pair, tf, { allowStale: true, instrumentScope: 'chart' }) : null;
      if (cached && Array.isArray(cached.candles) && cached.candles.length >= 20) {
        global.LiamChart.render(canvas, cached.candles, {
          pair, timeframe: tf, decimals: spec.decimals, pipSize: spec.pipSize,
          appTheme: chartAppTheme(), livePrice: getCalibratedPrice(pair),
          signal: lastSignalForChart(pair, tf),
          dataSource: 'Cache candle · memuat data segar…',
          dataFetchedAt: cached.fetchedAt || null
        });
        setLiamChartStatus(pair, tf, 'hide');
      }
    } catch (_) {}
    try {
      if (global.LiamCandles && typeof global.LiamCandles.fetchCandles === 'function') {
        liamChartLastFetchMs = Date.now();
        bundle = await global.LiamCandles.fetchCandles(pair, tf, {
          ttlMs: chartCandleTtlMs(pair, tf), preferFree: true, instrumentScope: 'chart',
          apiKey: state.config.tdApiKey || undefined,
          limit: 150, timeoutMs: 8000, force: Boolean(forceFetch)
        });
        candles = Array.isArray(bundle) ? bundle : (bundle.candles || []);
      }
    } catch (err) {
      candles = [];
      bundle = { error: err && err.message ? err.message : String(err) };
    }
    if (seq !== liamChartSeq) return;
    if (candles.length < 20) {
      try {
        const cached2 = global.LiamCandles && global.LiamCandles.getCachedCandles
          ? global.LiamCandles.getCachedCandles(pair, tf, { allowStale: true, instrumentScope: 'chart' }) : null;
        if (cached2 && Array.isArray(cached2.candles) && cached2.candles.length >= 20) {
          candles = cached2.candles;
          bundle = { ...(bundle || {}), source: 'cache', fetchedAt: cached2.fetchedAt || null,
            error: ((bundle && bundle.error) || 'Fetch segar gagal') + ' — menampilkan cache candle terakhir.' };
        }
      } catch (_) {}
    }
    if (candles.length >= 20) {
      setLiamChartStatus(pair, tf, 'hide');
    } else {
      setLiamChartStatus(pair, tf, 'error',
        (bundle && bundle.error ? bundle.error + ' ' : '') +
        'Candle yang diterima: ' + candles.length + '. Chart tidak diisi data karangan.');
    }
    if (candles.length >= 20 && bundle && bundle.source === 'cache' && bundle.error) {
      setLiamChartStatus(pair, tf, 'error', bundle.error);
    }
    // Overlay sinyal: sinyal aktif, atau sinyal valid terakhir tersimpan
    // (tetap tergambar setelah ganti tab/pair lalu kembali).
    // Kartu TF: isi bias jujur dari candle TF yang sedang dibuka
    // (posisi harga dalam dealing range 60 candle), bukan '--' selamanya.
    try {
      const biasEl = document.getElementById('mtf-bias-' + tf);
      const dotEl = document.getElementById('mtf-dot-' + tf);
      if (biasEl && candles.length >= 15) {
        const win = candles.slice(-60);
        const hi = Math.max(...win.map((c) => Number(c.high)).filter(Number.isFinite));
        const lo = Math.min(...win.map((c) => Number(c.low)).filter(Number.isFinite));
        const px = getCalibratedPrice(pair) || Number(candles[candles.length - 1].close);
        if (hi > lo && Number.isFinite(px)) {
          const pct = Math.max(0, Math.min(100, Math.round(((px - lo) / (hi - lo)) * 100)));
          biasEl.textContent = (pct >= 50 ? 'Premium ' : 'Discount ') + pct + '%';
          biasEl.className = 'text-[10px] font-extrabold mt-0.5 ' +
            (pct >= 50 ? 'text-rose-300' : 'text-emerald-300');
          if (dotEl) dotEl.className = 'w-1.5 h-1.5 rounded-full ' +
            (pct >= 50 ? 'bg-rose-400' : 'bg-emerald-400');
        }
      }
    } catch (_) {}
    const sig = lastSignalForChart(pair, tf);
    const newsEv = state.chart && state.chart.newsEvent && state.chart.newsEvent.pair === pair
      ? state.chart.newsEvent : null;
    updateChartNewsEventBanner();
    global.LiamChart.render(canvas, candles, {
      eventMarker: newsEv && newsEv.timestampMs
        ? { timestampMs: newsEv.timestampMs, label: 'NEWS ' + (newsEv.timeWib || '') }
        : null,
      pair, timeframe: tf, decimals: spec.decimals, pipSize: spec.pipSize,
      appTheme: chartAppTheme(), signal: sig,
      // Harga live aplikasi — sama persis dengan angka real-time di aplikasi.
      livePrice: getCalibratedPrice(pair),
      dataSource: chartDataSourceLabel(pair, bundle),
      dataFetchedAt: bundle && !Array.isArray(bundle) ? bundle.fetchedAt : null,
      onPriceAlert: (a) => showToast(
        `Alert harga ${a.pair} tersentuh di ${formatPriceSafe(a.pair, a.target)} (live ${formatPriceSafe(a.pair, a.price)}).`, 'success'),
      onReplayChange: () => syncLiamChartToolbar()
    });
    ensureLiamChartRefreshLoop();
    syncLiamChartToolbar();
  }

  // Alias nama lama agar pemanggil lain tidak rusak.
  function renderTradingViewChart(pair, interval) {
    return renderLiamChart(pair, interval || state.chart.interval || '15');
  }

  // Tombol "Gambar Sinyal": lompat ke pair/TF sinyal terakhir dan
  // pusatkan chart ke zona entry-nya.
  function drawSignalOnChart() {
    const sig = lastSignalForChart();
    if (!sig) {
      showToast('Belum ada sinyal BUY/SELL valid untuk digambar. Jalankan scan sinyal dulu.', 'warn');
      return;
    }
    state.chart.pair = sig.pair;
    state.chart.interval = CHART_TF_TO_INTERVAL[sig.timeframe] || '15';
    saveState();
    if (state.activeTab !== 'chart') switchMainTab('chart');
    const sel = document.getElementById('chart-pair-select');
    if (sel) sel.value = sig.pair;
    renderLiamChart(sig.pair, state.chart.interval).then(() => {
      const canvas = document.getElementById('liam-chart');
      if (canvas && global.LiamChart && global.LiamChart.centerOnPrice) {
        const levels = [sig.sl, sig.tp2 || sig.tp1, sig.entry].filter((v) => Number(v) > 0);
        const span = levels.length > 1 ? Math.max(...levels) - Math.min(...levels) : null;
        global.LiamChart.centerOnPrice(canvas, sig.entry, span);
      }
      scanChartStructure(false);
    });
    showToast(`Sinyal ${sig.direction} ${sig.pair} ${sig.timeframe} digambar di chart.`, 'success');
  }

  function goLiveLiamChart() {
    const canvas = document.getElementById('liam-chart');
    if (canvas && global.LiamChart && global.LiamChart.goLive) {
      global.LiamChart.goLive(canvas);
    }
  }

  function syncLiamChartToolbar() {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart || !global.LiamChart.getState) return;
    const st = global.LiamChart.getState(canvas);
    document.querySelectorAll('[data-chart-tool]').forEach((btn) => {
      const active = btn.getAttribute('data-chart-tool') === st.tool;
      btn.classList.toggle('bg-sky-600', active);
      btn.classList.toggle('bg-slate-800', !active);
    });
    document.querySelectorAll('[data-chart-ind]').forEach((btn) => {
      const name = btn.getAttribute('data-chart-ind');
      const active = Boolean(st.indicators[name]);
      btn.classList.toggle('bg-sky-700', active);
      const check = btn.querySelector('[data-ind-check]');
      if (check) check.textContent = active ? '[x]' : '[ ]';
    });
    const themeBtn = document.getElementById('liam-chart-theme-btn');
    if (themeBtn) themeBtn.textContent = 'Tema Chart: ' + ({ olympus: 'Olympus', asgard: 'Asgard', tartarus: 'Tartarus', dark: 'Asgard', light: 'Olympus' }[st.theme] || 'Asgard');
    document.querySelectorAll('[data-chart-type]').forEach((btn) => {
      const active = btn.getAttribute('data-chart-type') === st.chartType;
      btn.classList.toggle('bg-sky-700', active);
      const check = btn.querySelector('[data-type-check]');
      if (check) check.textContent = active ? '[x]' : '[ ]';
    });
    const magnetBtn = document.getElementById('liam-chart-magnet-btn');
    if (magnetBtn) {
      magnetBtn.textContent = st.magnet ? 'Magnet: Nyala' : 'Magnet: Mati';
      magnetBtn.classList.toggle('bg-sky-600', Boolean(st.magnet));
      magnetBtn.classList.toggle('bg-slate-800', !st.magnet);
    }
    const alertBtn = document.getElementById('liam-chart-alert-btn');
    if (alertBtn) alertBtn.textContent = st.alerts > 0 ? `Alert Garis (${st.alerts} aktif)` : 'Alert Garis';
    const replayBar = document.getElementById('liam-chart-replay-bar');
    if (replayBar) {
      replayBar.classList.toggle('hidden', !st.replay.active);
      replayBar.classList.toggle('flex', Boolean(st.replay.active));
    }
    const replayLabel = document.getElementById('liam-chart-replay-label');
    if (replayLabel && st.replay.active) {
      replayLabel.textContent = `Replay candle ${st.replay.index + 1}${st.replay.playing ? ' · berjalan' : ' · jeda'}`;
    }
    const playBtn = document.getElementById('liam-chart-replay-play');
    if (playBtn) playBtn.textContent = st.replay.playing ? 'Jeda' : 'Putar';
    const lockBtn = document.getElementById('liam-chart-lock-btn');
    if (lockBtn) {
      lockBtn.textContent = st.selectedLocked ? 'Buka Kunci Gambar' : 'Kunci Gambar';
      lockBtn.classList.toggle('bg-amber-600', Boolean(st.selectedLocked));
      lockBtn.classList.toggle('bg-slate-800', !st.selectedLocked);
    }
    if (st.params) {
      Object.keys(st.params).forEach((k) => {
        const input = document.getElementById('ind-param-' + k);
        if (input && document.activeElement !== input) input.value = st.params[k];
      });
      const labels = {
        ema20: `EMA ${st.params.emaFast}`, ema50: `EMA ${st.params.emaSlow}`,
        sma50: `SMA ${st.params.sma}`, rsi: `RSI ${st.params.rsi}`,
        atr: `ATR ${st.params.atr}`,
        bb: `Bollinger Bands ${st.params.bbPeriod}/${st.params.bbDev}`
      };
      Object.keys(labels).forEach((k) => {
        const el = document.querySelector(`[data-ind-name="${k}"]`);
        if (el) el.textContent = labels[k];
      });
    }
    const multiCfg = multiChartConfig();
    document.querySelectorAll('[data-multi-mode]').forEach((btn) => {
      const active = Number(btn.getAttribute('data-multi-mode')) === multiCfg.mode;
      btn.classList.toggle('bg-sky-700', active);
    });
    document.querySelectorAll('[data-multi-density]').forEach((btn) => {
      const active = btn.getAttribute('data-multi-density') === multiCfg.density;
      btn.classList.toggle('bg-sky-700', active);
    });
    renderTfFavorites();
  }

  function toggleLiamChartLock() {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    const res = global.LiamChart.toggleLockSelected(canvas);
    if (!res) { showToast('Pilih dulu gambarnya dengan Kursor, lalu kunci.', 'warn'); return; }
    syncLiamChartToolbar();
    showToast(res.locked
      ? 'Gambar dikunci: tidak bisa digeser/dihapus sampai dibuka kunci.'
      : 'Kunci gambar dibuka.', 'success');
  }
  function applyLiamChartParams() {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    const partial = {};
    ['emaFast', 'emaSlow', 'sma', 'rsi', 'atr', 'bbPeriod', 'bbDev'].forEach((k) => {
      const input = document.getElementById('ind-param-' + k);
      if (input && input.value !== '') partial[k] = Number(input.value);
    });
    global.LiamChart.setParams(canvas, partial);
    syncLiamChartToolbar();
    showToast('Parameter indikator diterapkan dan tersimpan.', 'success');
  }
  function resetLiamChartParams() {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    global.LiamChart.resetParams(canvas);
    syncLiamChartToolbar();
    showToast('Parameter indikator direset ke bawaan.', 'info');
  }

  // ---------- Multi-chart 2/4 panel ----------
  const MULTI_KEY = 'liamvtrade_multichart';
  let multiChartTimer = null;
  let multiChartSeq = 0;
  function multiChartConfig() {
    let cfg = null;
    try { cfg = JSON.parse(localStorage.getItem(MULTI_KEY) || 'null'); } catch (_) {}
    const defaults = {
      mode: 1,
      density: 'clean',
      panels: [
        { pair: 'XAUUSD', tf: 'M15' }, { pair: 'XAUUSD', tf: 'H1' },
        { pair: 'BTCUSDT', tf: 'M15' }, { pair: 'EURUSD', tf: 'M15' }
      ]
    };
    if (!cfg || typeof cfg !== 'object') return defaults;
    cfg.mode = [1, 2, 4].includes(cfg.mode) ? cfg.mode : 1;
    cfg.density = cfg.density === 'full' ? 'full' : 'clean';
    if (!Array.isArray(cfg.panels)) cfg.panels = defaults.panels;
    while (cfg.panels.length < 4) cfg.panels.push(defaults.panels[cfg.panels.length]);
    cfg.panels = cfg.panels.slice(0, 4).map((pn, i) => ({
      pair: ['XAUUSD', 'US100', 'BTCUSDT', 'EURUSD'].includes(pn && pn.pair)
        ? pn.pair : defaults.panels[i].pair,
      tf: CHART_ALL_TFS.includes(pn && pn.tf) ? pn.tf : defaults.panels[i].tf
    }));
    return cfg;
  }
  function saveMultiChartConfig(cfg) {
    try { localStorage.setItem(MULTI_KEY, JSON.stringify(cfg)); } catch (_) {}
  }
  function setLiamMultiChartMode(mode) {
    const cfg = multiChartConfig();
    cfg.mode = [1, 2, 4].includes(mode) ? mode : 1;
    saveMultiChartConfig(cfg);
    document.querySelectorAll('[data-chart-panel]').forEach((el) => el.classList.add('hidden'));
    renderMultiChart();
    syncLiamChartToolbar();
    showToast(cfg.mode === 1 ? 'Chart utama 1 panel.' : `Multi-chart ${cfg.mode} panel. Ketuk panel untuk fokus.`, 'info');
  }
  function setLiamMultiChartDensity(density) {
    const cfg = multiChartConfig();
    cfg.density = density === 'full' ? 'full' : 'clean';
    saveMultiChartConfig(cfg);
    renderMultiChart();
    syncLiamChartToolbar();
    showToast(cfg.density === 'clean'
      ? 'Panel multi-chart bersih: candle + EMA cepat saja.'
      : 'Panel multi-chart lengkap: label SMC/struktur ditampilkan.', 'info');
  }
  function updateMultiPanel(index, field, value) {
    const cfg = multiChartConfig();
    if (!cfg.panels[index]) return;
    cfg.panels[index][field] = value;
    saveMultiChartConfig(cfg);
    renderMultiChart();
  }
  function focusMultiPanel(index) {
    const cfg = multiChartConfig();
    const pn = cfg.panels[index];
    if (!pn) return;
    state.chart.pair = pn.pair;
    state.chart.interval = CHART_TF_TO_INTERVAL[pn.tf] || '15';
    saveState();
    const sel = document.getElementById('chart-pair-select');
    if (sel) sel.value = pn.pair;
    cfg.mode = 1;
    saveMultiChartConfig(cfg);
    renderMultiChart();
    renderLiamChart(pn.pair, state.chart.interval);
    scanChartStructure(false);
    syncLiamChartToolbar();
  }
  async function renderMultiChart() {
    const wrap = document.getElementById('liam-multi-chart');
    const mainWrap = document.getElementById('tv-chart-wrapper');
    if (!wrap) return;
    const cfg = multiChartConfig();
    if (cfg.mode === 1) {
      wrap.classList.add('hidden'); wrap.classList.remove('grid');
      if (mainWrap) mainWrap.classList.remove('hidden');
      if (multiChartTimer) { clearInterval(multiChartTimer); multiChartTimer = null; }
      return;
    }
    wrap.classList.remove('hidden'); wrap.classList.add('grid');
    wrap.className = 'grid gap-2 ' + (cfg.mode === 4 ? 'grid-cols-2' : 'grid-cols-1');
    if (mainWrap) mainWrap.classList.add('hidden');
    const pairs = ['XAUUSD', 'US100', 'BTCUSDT', 'EURUSD'];
    wrap.innerHTML = cfg.panels.slice(0, cfg.mode).map((pn, i) => `
      <div class="rounded-2xl overflow-hidden border border-slate-800 bg-slate-950">
        <div class="flex gap-1 p-1.5" onclick="event.stopPropagation()">
          <select onchange="updateMultiPanel(${i},'pair',this.value)" class="flex-1 min-w-0 rounded-lg bg-slate-800 text-white text-[10px] font-extrabold px-1.5 py-1.5">
            ${pairs.map((pr) => `<option value="${pr}" ${pr === pn.pair ? 'selected' : ''}>${pr}</option>`).join('')}
          </select>
          <select onchange="updateMultiPanel(${i},'tf',this.value)" class="rounded-lg bg-slate-800 text-white text-[10px] font-extrabold px-1.5 py-1.5">
            ${CHART_ALL_TFS.map((tf) => `<option value="${tf}" ${tf === pn.tf ? 'selected' : ''}>${tf}</option>`).join('')}
          </select>
        </div>
        <canvas id="liam-multi-canvas-${i}" class="w-full block cursor-pointer"
          style="height:${cfg.mode === 4 ? 190 : 240}px" onclick="focusMultiPanel(${i})"></canvas>
      </div>`).join('');
    const seq = ++multiChartSeq;
    // Berurutan + cache candle: hemat kuota TwelveData, panel kecil saja.
    for (let i = 0; i < cfg.mode; i += 1) {
      const pn = cfg.panels[i];
      const canvas = document.getElementById('liam-multi-canvas-' + i);
      if (!canvas || !global.LiamChart || !global.LiamCandles) continue;
      try {
        const bundle = await global.LiamCandles.fetchCandles(pn.pair, pn.tf, {
          apiKey: state.config.tdApiKey, limit: 100, preferFree: true, instrumentScope: 'chart'
        });
        if (seq !== multiChartSeq) return;
        const spec = getPairSpecSafe(pn.pair);
        global.LiamChart.render(canvas, bundle.candles || [], {
          mini: true, miniDensity: cfg.density, hideDrawings: true,
          pair: pn.pair, timeframe: pn.tf,
          decimals: spec.decimals, pipSize: spec.pipSize, appTheme: chartAppTheme(),
          livePrice: getCalibratedPrice(pn.pair),
          signal: lastSignalForChart(pn.pair, pn.tf),
          dataSource: chartDataSourceLabel(pn.pair, bundle),
          dataFetchedAt: bundle.fetchedAt
        });
      } catch (_) {}
    }
    if (!multiChartTimer) {
      multiChartTimer = setInterval(() => {
        if (state.activeTab === 'chart' && !document.hidden &&
            multiChartConfig().mode > 1) renderMultiChart();
      }, 60000);
    }
  }

  function setLiamChartType(type) {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    const applied = global.LiamChart.setChartType(canvas, type);
    document.querySelectorAll('[data-chart-panel]').forEach((el) => el.classList.add('hidden'));
    syncLiamChartToolbar();
    const names = { candle: 'Candle', heikin: 'Heikin Ashi (hanya tampilan, indikator/zona dari candle asli)', line: 'Garis', area: 'Area' };
    showToast(`Jenis chart: ${names[applied] || applied}.`, 'info');
  }
  function toggleLiamChartMagnet() {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    const on = global.LiamChart.toggleMagnet(canvas);
    syncLiamChartToolbar();
    showToast(on ? 'Magnet nyala: titik gambar menempel ke OHLC terdekat.' : 'Magnet mati.', 'info');
  }
  function toggleLiamChartAlert() {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    const res = global.LiamChart.toggleAlertSelected(canvas);
    if (!res) {
      showToast('Pilih dulu garis horizontal/label harga dengan Kursor, lalu pasang alert.', 'warn');
      return;
    }
    if (res.active && global.Notification && global.Notification.permission === 'default') {
      global.Notification.requestPermission().catch(() => {});
    }
    syncLiamChartToolbar();
    showToast(res.active
      ? `Alert aktif di ${formatPriceSafe(state.chart.pair || 'XAUUSD', res.price)}. Hanya berbunyi saat aplikasi terbuka.`
      : 'Alert garis dimatikan.', res.active ? 'success' : 'info');
  }
  function startLiamChartReplay() {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    const res = global.LiamChart.startReplay(canvas);
    if (!res) { showToast('Data candle belum cukup untuk replay.', 'warn'); return; }
    syncLiamChartToolbar();
    showToast('Mode replay: indikator/zona hanya dari candle sampai titik ini.', 'info');
  }
  function stepLiamChartReplay(dir) {
    const canvas = document.getElementById('liam-chart');
    if (canvas && global.LiamChart) global.LiamChart.replayStep(canvas, dir);
    syncLiamChartToolbar();
  }
  function toggleLiamChartReplayPlay() {
    const canvas = document.getElementById('liam-chart');
    if (canvas && global.LiamChart) global.LiamChart.toggleReplayPlay(canvas);
    syncLiamChartToolbar();
  }
  function exitLiamChartReplay() {
    const canvas = document.getElementById('liam-chart');
    if (canvas && global.LiamChart) global.LiamChart.exitReplay(canvas);
    syncLiamChartToolbar();
    showToast('Replay selesai, kembali ke chart live.', 'info');
  }
  function saveLiamChartTemplate() {
    const canvas = document.getElementById('liam-chart');
    if (canvas && global.LiamChart) global.LiamChart.saveTemplate(canvas);
    showToast('Template indikator + jenis chart + magnet + tema disimpan.', 'success');
  }
  function loadLiamChartTemplate() {
    const canvas = document.getElementById('liam-chart');
    const tpl = canvas && global.LiamChart ? global.LiamChart.loadTemplate(canvas) : null;
    syncLiamChartToolbar();
    showToast(tpl ? 'Template chart dimuat.' : 'Belum ada template tersimpan.', tpl ? 'success' : 'warn');
  }

  function setLiamChartTool(tool) {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    global.LiamChart.setTool(canvas, tool);
    document.querySelectorAll('[data-chart-panel]').forEach((el) => el.classList.add('hidden'));
    syncLiamChartToolbar();
    const hints = {
      cursor: 'Kursor: geser untuk pan, ketuk gambar untuk memilih.',
      trend: 'Garis Tren: ketuk titik pertama, lalu titik kedua.',
      hline: 'Garis Horizontal: ketuk di harga yang diinginkan.',
      rect: 'Kotak/Zona: ketuk sudut pertama, lalu sudut kedua.',
      fib: 'Fibonacci: ketuk swing awal, lalu swing akhir.',
      text: 'Teks: ketuk posisi label, lalu isi teksnya.',
      vline: 'Garis Vertikal: ketuk di waktu yang diinginkan.',
      ray: 'Sinar: ketuk titik awal, lalu arah sinarnya.',
      arrow: 'Panah: ketuk titik awal, lalu ujung panahnya.',
      ellipse: 'Elips: ketuk sudut pertama, lalu sudut kedua.',
      fibext: 'Fib Extension: ketuk swing awal, lalu swing akhir.',
      pricelabel: 'Label Harga: ketuk di harga yang diinginkan.',
      measure: 'Ukur: ketuk titik awal, lalu titik akhir — jarak, % dan pips tampil.',
      channel: 'Channel Sejajar: ketuk dua titik garis utama, lalu titik ketiga untuk lebar channel.'
    };
    showToast(hints[tool] || '', 'info');
  }

  function toggleLiamChartIndicator(name) {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    global.LiamChart.toggleIndicator(canvas, name);
    syncLiamChartToolbar();
  }

  function toggleLiamChartPanel(name) {
    const toolbar = document.getElementById('liam-chart-toolbar');
    document.querySelectorAll('[data-chart-panel]').forEach((el) => {
      const isTarget = el.getAttribute('data-chart-panel') === name;
      const willShow = isTarget && el.classList.contains('hidden');
      el.classList.toggle('hidden', !willShow);
      if (willShow && toolbar) {
        // Panel fixed agar tidak terpotong overflow toolbar. Di layar penuh
        // toolbar vertikal di kiri, jadi panel dibuka di kanan toolbar.
        const r = toolbar.getBoundingClientRect();
        el.style.position = 'fixed';
        if (document.fullscreenElement) {
          el.style.top = Math.max(56, Math.min(r.top, window.innerHeight - 320)) + 'px';
          el.style.left = Math.max(8, Math.min(r.right + 8, window.innerWidth - 240)) + 'px';
        } else {
          el.style.top = (r.bottom + 4) + 'px';
          el.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 240)) + 'px';
        }
        el.style.zIndex = '60';
      }
    });
    syncLiamChartToolbar();
  }

  function toggleLiamChartTheme() {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    const theme = global.LiamChart.toggleTheme(canvas);
    syncLiamChartToolbar();
    showToast('Tema chart: ' + ({ olympus: 'Olympus', asgard: 'Asgard', tartarus: 'Tartarus' }[theme] || theme) + '.', 'info');
  }

  function zoomLiamChart(dir) {
    const canvas = document.getElementById('liam-chart');
    if (canvas && global.LiamChart) global.LiamChart.zoomStep(canvas, dir);
  }

  function deleteLiamChartDrawing() {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    const ok = global.LiamChart.deleteSelected(canvas);
    if (ok === 'locked') {
      showToast('Gambar terkunci. Buka kunci dulu untuk menghapus.', 'warn');
    } else {
      showToast(ok ? 'Gambar terpilih dihapus.' : 'Ketuk dulu gambarnya dengan Kursor untuk memilih.', ok ? 'success' : 'warn');
    }
    syncLiamChartToolbar();
  }

  function clearLiamChartDrawings() {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    const res = global.LiamChart.clearDrawings(canvas) || {};
    showToast(res.keptLocked
      ? `${res.removed} gambar dihapus; ${res.keptLocked} gambar terkunci dipertahankan.`
      : 'Semua gambar di pair/timeframe ini dihapus.', 'success');
    syncLiamChartToolbar();
  }

  // Panel TradingView DI DALAM aplikasi, lazy: iframe embed resmi hanya
  // dibuat saat tombol TV diklik, mengikuti pair+TF chart yang dibuka.
  // Data/tampilan TradingView, terpisah dari engine kita.
  let tvEmbedLoadTimer = null;
  function tradingViewExternalUrl() {
    const pair = state.chart.pair || 'XAUUSD';
    const symbol = TV_SYMBOL_MAP[pair] || 'OANDA:XAUUSD';
    return `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(symbol)}`;
  }
  function tradingViewEmbedUrl() {
    const pair = state.chart.pair || 'XAUUSD';
    const symbol = TV_SYMBOL_MAP[pair] || 'OANDA:XAUUSD';
    const tf = currentChartTf();
    const intervalMap = { M1: '1', M3: '3', M5: '5', M10: '10', M15: '15',
      M30: '30', H1: '60', H2: '120', H4: '240', H12: '720',
      D1: 'D', W1: 'W', MN1: 'M', '1Y': 'M' };
    const params = new URLSearchParams({
      symbol, interval: intervalMap[tf] || '15',
      hidesidetoolbar: '1', symboledit: '1', saveimage: '0',
      toolbarbg: '131722', studies: '[]', theme: 'dark', style: '1',
      timezone: 'Asia/Jakarta', withdateranges: '1', showpopupbutton: '0',
      locale: 'id'
    });
    return `https://www.tradingview.com/widgetembed/?${params.toString()}`;
  }
  function loadTradingViewEmbed() {
    const container = document.getElementById('tradingview-embed-container');
    const fallback = document.getElementById('tradingview-embed-fallback');
    const title = document.getElementById('tradingview-embed-title');
    const external = document.getElementById('tradingview-external-link');
    if (!container) return;
    if (title) title.textContent =
      `TradingView · ${state.chart.pair || 'XAUUSD'} ${currentChartTf()}`;
    if (external) external.href = tradingViewExternalUrl();
    if (fallback) fallback.classList.add('hidden');
    container.innerHTML = '';
    const iframe = document.createElement('iframe');
    iframe.title = 'Chart TradingView';
    iframe.className = 'w-full block border-0';
    iframe.style.height = 'min(72vh,760px)';
    iframe.setAttribute('allowfullscreen', '');
    iframe.setAttribute('loading', 'lazy');
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    let loaded = false;
    iframe.addEventListener('load', () => {
      loaded = true;
      if (tvEmbedLoadTimer) { clearTimeout(tvEmbedLoadTimer); tvEmbedLoadTimer = null; }
    });
    iframe.addEventListener('error', () => {
      if (fallback) fallback.classList.remove('hidden');
    });
    iframe.src = tradingViewEmbedUrl();
    container.appendChild(iframe);
    if (tvEmbedLoadTimer) clearTimeout(tvEmbedLoadTimer);
    tvEmbedLoadTimer = setTimeout(() => {
      // Embed mungkin diblokir jaringan/browser: tawarkan cadangan luar.
      if (!loaded && fallback) fallback.classList.remove('hidden');
    }, 12000);
  }
  function toggleTradingViewPanel() {
    const panel = document.getElementById('tradingview-embed-panel');
    if (!panel) return;
    if (!panel.classList.contains('hidden')) { closeTradingViewPanel(); return; }
    panel.classList.remove('hidden');
    const mainWrap = document.getElementById('tv-chart-wrapper');
    const multiWrap = document.getElementById('liam-multi-chart');
    if (mainWrap) mainWrap.classList.add('hidden');
    if (multiWrap) { multiWrap.classList.add('hidden'); multiWrap.classList.remove('grid'); }
    loadTradingViewEmbed();
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function closeTradingViewPanel() {
    const panel = document.getElementById('tradingview-embed-panel');
    const container = document.getElementById('tradingview-embed-container');
    if (tvEmbedLoadTimer) { clearTimeout(tvEmbedLoadTimer); tvEmbedLoadTimer = null; }
    if (container) container.innerHTML = ''; // unload iframe TV
    if (panel) panel.classList.add('hidden');
    renderMultiChart(); // kembalikan chart kita (1 panel / multi)
    renderLiamChart(state.chart.pair || 'XAUUSD', state.chart.interval || '15');
  }
  function refreshTradingViewPanelIfOpen() {
    const panel = document.getElementById('tradingview-embed-panel');
    if (panel && !panel.classList.contains('hidden')) loadTradingViewEmbed();
  }
  // Cadangan saja: buka di luar bila embed diblokir.
  function openTradingViewCompare() {
    global.open(tradingViewExternalUrl(), '_blank');
  }

  function resetLiamChartView() {
    const canvas = document.getElementById('liam-chart');
    if (canvas && global.LiamChart) global.LiamChart.resetView(canvas);
  }

  let liamChartFullscreenListenerReady = false;
  function toggleLiamChartToolbarOverlay() {
    const toolbar = document.getElementById('liam-chart-toolbar');
    if (toolbar) toolbar.classList.toggle('fs-hidden');
  }

  function toggleLiamChartFullscreen() {
    // Fullscreen-kan stage (toolbar + chart) agar alat/indikator/otomatis/
    // mode/gambar sinyal ikut tampil sebagai overlay seperti TradingView.
    const wrapper = document.getElementById('liam-chart-stage') ||
      document.getElementById('tv-chart-wrapper');
    const canvas = document.getElementById('liam-chart');
    if (!wrapper || !canvas) return;
    if (!liamChartFullscreenListenerReady) {
      liamChartFullscreenListenerReady = true;
      document.addEventListener('fullscreenchange', () => {
        const c = document.getElementById('liam-chart');
        if (!c) return;
        // Keluar lewat tombol Back/Esc juga harus mengembalikan tinggi chart.
        c.style.height = document.fullscreenElement ? '100dvh' : '';
        if (!document.fullscreenElement) {
          const tb = document.getElementById('liam-chart-toolbar');
          if (tb) tb.classList.remove('fs-hidden');
          document.querySelectorAll('[data-chart-panel]').forEach((el) => el.classList.add('hidden'));
        }
        syncFsChartBar();
        // Render setelah ukuran layar penuh stabil agar canvas tidak gepeng.
        requestAnimationFrame(() => setTimeout(() =>
          renderLiamChart(state.chart.pair || 'XAUUSD', state.chart.interval || '15'), 60));
      });
    }
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else if (wrapper.requestFullscreen) {
      wrapper.requestFullscreen().catch(() =>
        showToast('Layar penuh tidak didukung browser ini.', 'warn'));
    } else {
      showToast('Layar penuh tidak didukung browser ini.', 'warn');
    }
  }

  function downloadChartPng() {
    const canvas = document.getElementById('liam-chart');
    if (!canvas || !global.LiamChart) return;
    const a = document.createElement('a');
    a.href = global.LiamChart.toPNG(canvas);
    a.download = `liamvtrade-${state.chart.pair || 'XAUUSD'}-chart.png`;
    a.click();
    showToast('Gambar chart diunduh.', 'success');
  }

  function sendChartToTelegram() {
    const canvas = document.getElementById('liam-chart');
    const token = (state.config.tgToken || '').trim();
    const chatId = (state.config.tgChatId || '').trim();
    if (!token || !chatId) {
      showToast('Token/Chat ID Telegram belum diisi di tab Profil.', 'warn');
      return;
    }
    if (!canvas) return;
    const pair = state.chart.pair || 'XAUUSD';
    const price = getCalibratedPrice(pair);
    canvas.toBlob(async (blob) => {
      if (!blob) {
        showToast('Gagal membuat gambar chart.', 'warn');
        return;
      }
      const form = new FormData();
      form.append('chat_id', chatId);
      form.append('photo', blob, `liamvtrade-${pair}.png`);
      form.append('caption',
        `LIAMVTRADE ${pair} ${state.signal.timeframe || 'M15'}` +
        (Number.isFinite(price) ? ` @ ${formatPriceSafe(pair, price)}` : ''));
      try {
        const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
          method: 'POST', body: form
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        showToast('Chart terkirim ke Telegram.', 'success');
      } catch (err) {
        showToast(`Gagal kirim chart ke Telegram (${err.message}).`, 'warn');
      }
    }, 'image/png');
  }

  function scanChartStructure(showFeedback = true) {
    const pair = state.chart.pair || 'XAUUSD';
    const price = getCalibratedPrice(pair);
    const tf = state.signal.timeframe || 'M15';
    const seed = Number(state.signal.scanSeed) || 1;
    const spec = getPairSpecSafe(pair);
    const dec = spec.decimals;

    if (!Number.isFinite(price) || price <= 0) {
      setText('chart-swing-high', '--');
      setText('chart-swing-low', '--');
      setText('chart-active-range', '--');
      const verdictBox = document.getElementById('chart-scan-verdict-box');
      if (verdictBox) {
        verdictBox.innerHTML = `<strong>${pair} (${TV_SYMBOL_MAP[pair]})</strong> menunggu feed harga live terverifikasi untuk memindai dealing range.`;
      }
      if (showFeedback) showToast('Belum ada harga live untuk memindai struktur.', 'warn');
      return;
    }

    const candleBundle = getCandlesForEngine(pair, tf);
    // P0: dealing range HANYA dari candle asli. Tanpa data cukup, tampilkan
    // status jujur — bukan angka rumus dari harga.
    const realCandles = Array.isArray(candleBundle.candles) ? candleBundle.candles : [];
    if (realCandles.length < 15) {
      setText('chart-swing-high', '--');
      setText('chart-swing-low', '--');
      setText('chart-active-range', '--');
      const verdictBox0 = document.getElementById('chart-scan-verdict-box');
      if (verdictBox0) {
        verdictBox0.innerHTML = `<strong>${pair} (${TV_SYMBOL_MAP[pair]})</strong> data candle asli belum cukup (${realCandles.length}/15) untuk memindai dealing range. Isi TwelveData API key / tunggu feed candle, lalu pindai lagi.`;
      }
      if (showFeedback) showToast('Data candle asli belum cukup untuk dealing range.', 'warn');
      return;
    }
    const rangeWindow = realCandles.slice(-60);
    const swingHighNum = Math.max(...rangeWindow.map((c) => Number(c.high)).filter(Number.isFinite));
    const swingLowNum = Math.min(...rangeWindow.map((c) => Number(c.low)).filter(Number.isFinite));
    const totalRangeNum = Math.max(0.00001, Math.abs(swingHighNum - swingLowNum));
    const eqNum = (swingHighNum + swingLowNum) / 2;
    const pdPct = Math.max(0, Math.min(100, Math.round(((price - swingLowNum) / totalRangeNum) * 100)));
    const highFmt = swingHighNum.toFixed(dec);
    const lowFmt = swingLowNum.toFixed(dec);
    const rangeFmt = totalRangeNum.toFixed(dec);
    const eqFmt = eqNum.toFixed(dec);

    const shEl = document.getElementById('chart-swing-high');
    const slEl = document.getElementById('chart-swing-low');
    const arEl = document.getElementById('chart-active-range');

    if (shEl) {
      shEl.textContent = highFmt;
      shEl.className = 'text-xs font-mono font-extrabold text-rose-400';
    }
    if (slEl) {
      slEl.textContent = lowFmt;
      slEl.className = 'text-xs font-mono font-extrabold text-emerald-400';
    }
    if (arEl) {
      arEl.textContent = rangeFmt;
      arEl.className = 'text-xs font-mono font-extrabold text-sky-400';
    }

    if (global.LiamIntelligence && typeof global.LiamIntelligence.updateMultiTimeframeMatrix === 'function') {
      global.LiamIntelligence.updateMultiTimeframeMatrix(pair, price, swingHighNum, swingLowNum, eqNum);
    }

    const verdictBox = document.getElementById('chart-scan-verdict-box');
    const zoneLabel = pdPct >= 50 ? 'PREMIUM (Area Jual / Distribusi)' : 'DISCOUNT (Area Beli / Akumulasi)';
    const text = `<strong>${pair} (${TV_SYMBOL_MAP[pair]})</strong> berada pada posisi <strong>${pdPct}% Dealing Range</strong> → Zona <strong>${zoneLabel}</strong>. Equilibrium di <code>${eqFmt}</code>.`;

    if (verdictBox) verdictBox.innerHTML = text;
    if (showFeedback) showToast(`Struktur ${pair} dipindai!`, 'success');
  }

  function runStrategyLabAudit() {
    const outEl = document.getElementById('strategy-lab-results');
    if (!outEl) return;

    const logs = state.tradeLogs || [];
    const byMethod = {};
    logs.forEach((l) => {
      if (l.status !== 'done') return;
      const key = l.methodLabel || 'Auto Sniper';
      if (!byMethod[key]) byMethod[key] = { wins: 0, losses: 0, netPips: 0 };
      const pips = Number(l.pipsResult) || 0;
      if (pips > 0) byMethod[key].wins += 1;
      else if (pips < 0) byMethod[key].losses += 1;
      byMethod[key].netPips += pips;
    });

    const entries = Object.entries(byMethod);
    if (entries.length === 0) {
      outEl.innerHTML = `
        <div class="rounded-xl bg-slate-950/80 border border-slate-800 p-3 text-[11px] text-slate-300 leading-relaxed">
          Belum ada trade selesai di Jurnal untuk di-audit Out-of-Sample. Catat minimal 3–5 trade dengan status TP/SL untuk melihat perbandingan Winrate &amp; Expectancy tiap metode ICT/SMC &amp; Pola N.
        </div>`;
      return;
    }

    outEl.innerHTML = entries
      .map(([name, m]) => {
        const total = m.wins + m.losses;
        const wr = total > 0 ? Math.round((m.wins / total) * 100) : 0;
        return `
          <div class="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5 flex items-center justify-between gap-2 font-mono text-[11px]">
            <span class="text-white font-bold truncate">${escapeHtml(name)}</span>
            <span class="text-sky-300">WR ${wr}%</span>
            <span class="${m.netPips >= 0 ? 'text-emerald-400' : 'text-rose-400'}">${m.netPips >= 0 ? '+' : ''}${m.netPips.toFixed(1)} pips</span>
          </div>`;
      })
      .join('');
    showToast('Audit Strategy Lab selesai!', 'success');
  }

  function populateProfileInputs() {
    const bInput = document.getElementById('owner-broadcast-input');
    if (bInput) bInput.value = state.broadcastMessage || '';

    const masterBtn = document.getElementById('btn-engine-master-toggle');
    if (masterBtn) {
      masterBtn.innerHTML = '<span class="olf-dot ' + (state.config.engineMasterActive ? 'on' : 'off') + '"></span> Mesin Sinyal: ' +
        (state.config.engineMasterActive ? 'AKTIF (Ketuk untuk Jeda)' : 'DIJEDA (Ketuk untuk Aktifkan)');
      masterBtn.className = state.config.engineMasterActive
        ? 'w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold active:scale-95 transition'
        : 'w-full py-2.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold active:scale-95 transition';
    }

    setVal('cfg-td-apikey', state.config.tdApiKey || '');
    setVal('cfg-sb-url', state.config.sbUrl || DEFAULT_SB_URL);
    setVal('cfg-sb-key', state.config.sbKey || DEFAULT_SB_KEY);
    setVal('cfg-tg-token', state.config.tgToken || '');
    populateSyncIdInput();
    setVal('cfg-tg-chatid', state.config.tgChatId || '');

    const cSig = document.getElementById('cfg-tg-auto-signal');
    const cNews = document.getElementById('cfg-tg-auto-news');
    const cRes = document.getElementById('cfg-tg-auto-result');
    if (cSig) cSig.checked = Boolean(state.config.tgAutoSignal);
    if (cNews) cNews.checked = Boolean(state.config.tgAutoNews);
    if (cRes) cRes.checked = Boolean(state.config.tgAutoResult);

    updatePushPermissionLabel();
  }

  function saveOwnerBroadcast() {
    const input = document.getElementById('owner-broadcast-input');
    if (!input) return;
    state.broadcastMessage = input.value.trim();
    state.broadcastDismissed = false;
    saveState();
    renderBroadcastBanner();
    showToast(state.broadcastMessage ? 'Siaran global disiarkan!' : 'Siaran global dikosongkan.', 'success');
  }

  function renderBroadcastBanner() {
    const bar = document.getElementById('global-broadcast-bar');
    const textEl = document.getElementById('global-broadcast-text');
    if (!bar || !textEl) return;
    if (state.broadcastMessage && !state.broadcastDismissed) {
      textEl.innerHTML = (global.olfIcon ? global.olfIcon('mega') : '') + ' <span></span>'; textEl.querySelector('span').textContent = state.broadcastMessage;
      bar.classList.remove('hidden');
    } else {
      bar.classList.add('hidden');
    }
  }

  function dismissBroadcastBanner() {
    state.broadcastDismissed = true;
    saveState();
    renderBroadcastBanner();
  }

  function toggleSignalEngineMaster() {
    state.config.engineMasterActive = !state.config.engineMasterActive;
    saveState();
    populateProfileInputs();
    renderPriceDisplays();
    recalculateAndRenderSignal(false);
    showToast(
      state.config.engineMasterActive ? 'Mesin Sinyal diaktifkan kembali.' : 'Mesin Sinyal dijeda.',
      state.config.engineMasterActive ? 'success' : 'warn'
    );
  }

  function toggleMemberCodeDrawer() {
    const d = document.getElementById('member-code-drawer');
    if (d) d.classList.toggle('hidden');
  }

  function generateCommercialMemberCode() {
    const label = (document.getElementById('member-label-input')?.value || 'VIP MEMBER').trim();
    const randomPart = Math.random().toString(36).substring(2, 7).toUpperCase();
    const code = `XLIAM-VIP-${randomPart}`;
    state.memberCodes.unshift({ code, label, createdAt: formatWibShortTime() });
    saveState();
    const box = document.getElementById('generated-member-code-box');
    if (box) box.textContent = `Kode baru (${label}): ${code}`;
    copyTextValue(code, 'Kode Member VIP');
  }

  async function saveApiAndCloudSettings() {
    state.config.tdApiKey = (document.getElementById('cfg-td-apikey')?.value || '').trim();
    state.config.sbUrl = (document.getElementById('cfg-sb-url')?.value || DEFAULT_SB_URL).trim();
    state.config.sbKey = (document.getElementById('cfg-sb-key')?.value || DEFAULT_SB_KEY).trim();
    state.config.tgToken = (document.getElementById('cfg-tg-token')?.value || '').trim();
    state.config.tgChatId = (document.getElementById('cfg-tg-chatid')?.value || '').trim();
    state.config.tgAutoSignal = Boolean(document.getElementById('cfg-tg-auto-signal')?.checked);
    state.config.tgAutoNews = Boolean(document.getElementById('cfg-tg-auto-news')?.checked);
    state.config.tgAutoResult = Boolean(document.getElementById('cfg-tg-auto-result')?.checked);

    if (state.config.tdApiKey && global.LiamCandles && typeof global.LiamCandles.setTwelveDataApiKey === 'function') {
      global.LiamCandles.setTwelveDataApiKey(state.config.tdApiKey);
    }

    saveState();
    showToast('Semua pengaturan API, Supabase & Telegram disimpan!', 'success');
    await syncLiveMarketPrices(false);
    await flushNotificationQueue(false);
  }

  // Keamanan sync: daftar putih ketat. Rahasia TIDAK PERNAH ikut
  // sync/backup cloud, termasuk kunci rahasia bersarang di mana pun.
  const SYNC_STATE_KEYS = [
    'theme','activeTab','activeAccountId','weekendBtcMode','cooldownUntilMs',
    'lastResetDateWib','flags','broadcastMessage','broadcastDismissed',
    'memberCodes','positionCalc','lastJournalReminderWeek','priceOffsets',
    'signal','chart','news','sopItems','accounts','recapPeriod','logSubTab',
    'logStatusFilter','logPairFilter','tradeLogs','notifiedEventKeys'
  ];
  const SYNC_CONFIG_KEYS = [
    'engineMasterActive','sbUrl','tgChatId','tgAutoSignal','tgAutoNews',
    'tgAutoResult','spreadPips','minScore','newsPushVeryHigh',
    'newsPushLeadMin','dataSaver'
  ];
  const SECRET_KEY_RE = /(token|secret|password|passwd|api[-_]?key|apikey|sbkey|tgkey|private|credential|admin[-_]?secret)/i;
  function stripSecretsDeep(value) {
    if (Array.isArray(value)) return value.map(stripSecretsDeep);
    if (value && typeof value === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        if (SECRET_KEY_RE.test(k)) continue;
        out[k] = stripSecretsDeep(v);
      }
      return out;
    }
    return value;
  }
  function sanitizeStateForCloud(src) {
    const input = src || {};
    const clone = {};
    for (const k of SYNC_STATE_KEYS) {
      if (k in input) clone[k] = stripSecretsDeep(JSON.parse(JSON.stringify(input[k])));
    }
    const cfg = {};
    for (const k of SYNC_CONFIG_KEYS) {
      if (input.config && k in input.config) cfg[k] = stripSecretsDeep(JSON.parse(JSON.stringify(input.config[k])));
    }
    clone.config = cfg;
    if (global.LiamChart && global.LiamChart.exportDrawings) {
      clone.chartDrawings = stripSecretsDeep(global.LiamChart.exportDrawings());
    }
    return clone;
  }

  // ID sync acak 128-bit per pemasangan, disimpan lokal. ID lama yang
  // mudah ditebak hanya dibaca sebagai fallback migrasi, lalu ditimpa
  // penanda kosong setelah push pertama ke ID baru berhasil.
  const LEGACY_SYNC_ID = 'xliamvr_owner_state';
  function getSyncId() {
    try {
      let id = localStorage.getItem('liamvtrade_sync_id') || '';
      if (!/^lt_[0-9a-f]{32}$/.test(id)) {
        const bytes = new Uint8Array(16);
        (global.crypto || window.crypto).getRandomValues(bytes);
        id = 'lt_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        localStorage.setItem('liamvtrade_sync_id', id);
      }
      return id;
    } catch (_) { return LEGACY_SYNC_ID; }
  }
  function setSyncIdFromInput() {
    const el = document.getElementById('cfg-sync-id');
    const id = (el?.value || '').trim();
    if (!/^lt_[0-9a-f]{32}$/.test(id)) { showToast('ID Sync tidak valid (format lt_ + 32 hex).', 'warn'); return; }
    try { localStorage.setItem('liamvtrade_sync_id', id); } catch (_) {}
    showToast('ID Sync disimpan. Ketuk Muat dari Cloud untuk mengambil data perangkat lain.', 'success');
  }
  function copySyncId() { copyTextValue(getSyncId(), 'ID Sync'); }
  function populateSyncIdInput() {
    const el = document.getElementById('cfg-sync-id');
    if (el && document.activeElement !== el) el.value = getSyncId();
  }

  function localSecretsSnapshot() {
    return {
      tgToken: state.config?.tgToken || '',
      tdApiKey: state.config?.tdApiKey || '',
      sbKey: state.config?.sbKey || ''
    };
  }

  async function pushDataToSupabase() {
    const sbUrl = (state.config.sbUrl || '').replace(/\/+$/, '');
    const sbKey = state.config.sbKey || '';
    if (!sbUrl || !sbKey) {
      showToast('Lengkapi Supabase URL & Key terlebih dahulu.', 'warn');
      return;
    }

    try {
      const payload = {
        id: getSyncId(),
        updated_at: new Date().toISOString(),
        state_json: sanitizeStateForCloud(state)
      };

      const res = await fetch(`${sbUrl}/rest/v1/terminal_sync?on_conflict=id`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: sbKey,
          Authorization: `Bearer ${sbKey}`,
          Prefer: 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      // Migrasi: timpa baris ID lama yang mudah ditebak dengan penanda
      // kosong tersanitasi agar snapshot lama (mungkin berisi rahasia
      // sebelum sanitasi) tidak lagi bisa dibaca siapa pun.
      if (getSyncId() !== LEGACY_SYNC_ID) {
        fetch(`${sbUrl}/rest/v1/terminal_sync?on_conflict=id`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: sbKey,
            Authorization: `Bearer ${sbKey}`,
            Prefer: 'resolution=merge-duplicates,return=minimal'
          },
          body: JSON.stringify({
            id: LEGACY_SYNC_ID,
            updated_at: new Date().toISOString(),
            state_json: { migrated: true }
          })
        }).catch(() => {});
      }
      showToast('☁️ Data berhasil di-push ke Supabase Cloud!', 'success');
    } catch (err) {
      showToast(`Sync Cloud gagal (${err.message}). Data tetap tersimpan aman di HP.`, 'warn');
    }
  }

  async function pullDataFromSupabase() {
    const sbUrl = (state.config.sbUrl || '').replace(/\/+$/, '');
    const sbKey = state.config.sbKey || '';
    if (!sbUrl || !sbKey) {
      showToast('Lengkapi Supabase URL & Key terlebih dahulu.', 'warn');
      return;
    }

    try {
      let res = await fetch(`${sbUrl}/rest/v1/terminal_sync?id=eq.${encodeURIComponent(getSyncId())}&select=state_json`, {
        headers: {
          apikey: sbKey,
          Authorization: `Bearer ${sbKey}`
        }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let rows = await res.json();
      if ((!Array.isArray(rows) || !rows[0]?.state_json || rows[0].state_json.migrated) && getSyncId() !== LEGACY_SYNC_ID) {
        const legacyRes = await fetch(`${sbUrl}/rest/v1/terminal_sync?id=eq.${LEGACY_SYNC_ID}&select=state_json`, {
          headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` }
        });
        if (legacyRes.ok) {
          const legacyRows = await legacyRes.json();
          if (Array.isArray(legacyRows) && legacyRows[0]?.state_json && !legacyRows[0].state_json.migrated) {
            rows = legacyRows;
            showToast('Data lama ditemukan. Ketuk Sync ke Cloud sekali untuk migrasi ke ID acak baru.', 'info');
          }
        }
      }
      if (Array.isArray(rows) && rows.length > 0 && rows[0].state_json) {
        const keepSecrets = localSecretsSnapshot();
        const merged = { ...createInitialState(), ...rows[0].state_json };
        merged.priceOffsets = sanitizeOffsets(rows[0].state_json.priceOffsets, merged.priceOffsets);
        merged.config = {
          ...createInitialState().config,
          ...(rows[0].state_json.config || {}),
          engineMasterActive:
            typeof rows[0].state_json.config?.engineMasterActive === 'boolean'
              ? rows[0].state_json.config.engineMasterActive
              : true
        };
        // Rahasia lokal tidak ditimpa snapshot cloud (snapshot baru tidak memuatnya).
        merged.config.tgToken = keepSecrets.tgToken;
        merged.config.tdApiKey = keepSecrets.tdApiKey;
        merged.config.sbKey = keepSecrets.sbKey || merged.config.sbKey;
        // Merge drawing per id: yang updatedAt lebih baru menang,
        // tombstone mencegah gambar terhapus hidup lagi.
        if (rows[0].state_json.chartDrawings && global.LiamChart &&
            global.LiamChart.importDrawings) {
          global.LiamChart.importDrawings(rows[0].state_json.chartDrawings);
        }
        delete merged.chartDrawings;
        state = merged;
        saveState();
        applyTheme();
        renderBroadcastBanner();
        renderHomeSection();
        renderPriceDisplays();
        recalculateAndRenderSignal(false);
        renderPerformanceAndLogs();
        populateProfileInputs();
        showToast('📥 Data terbaru berhasil dimuat dari Cloud!', 'success');
      } else {
        showToast('Belum ada snapshot tersimpan di Cloud.', 'info');
      }
    } catch (err) {
      showToast(`Gagal pull Cloud (${err.message}).`, 'warn');
    }
  }

  function exportBackupJson() {
    const blob = new Blob([JSON.stringify(sanitizeStateForCloud(state), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `liamvtrade-backup-${getWibDateKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup (.JSON) berhasil diunduh (tanpa token/API key)!', 'success');
  }

  function importBackupJson(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const keepSecrets = localSecretsSnapshot();
        state = {
          ...createInitialState(),
          ...parsed,
          priceOffsets: sanitizeOffsets(parsed.priceOffsets, createInitialState().priceOffsets),
          config: {
            ...createInitialState().config,
            ...(parsed.config || {}),
            engineMasterActive:
              typeof parsed.config?.engineMasterActive === 'boolean'
                ? parsed.config.engineMasterActive
                : true
          }
        };
        if (!state.config.tgToken) state.config.tgToken = keepSecrets.tgToken;
        if (!state.config.tdApiKey) state.config.tdApiKey = keepSecrets.tdApiKey;
        if (!state.config.sbKey) state.config.sbKey = keepSecrets.sbKey;
        if (parsed.chartDrawings && global.LiamChart && global.LiamChart.importDrawings) {
          global.LiamChart.importDrawings(parsed.chartDrawings);
        }
        delete state.chartDrawings;
        saveState();
        applyTheme();
        renderBroadcastBanner();
        renderHomeSection();
        renderPriceDisplays();
        recalculateAndRenderSignal(false);
        renderPerformanceAndLogs();
        populateProfileInputs();
        showToast('Backup (.JSON) berhasil dipulihkan!', 'success');
      } catch (_) {
        showToast('File JSON tidak valid!', 'error');
      }
    };
    reader.readAsText(file);
  }

  async function updatePushPermissionLabel() {
    const el = document.getElementById('push-permission-status');
    if (!el) return;
    if (!('Notification' in window)) {
      el.textContent = 'Status izin browser: TIDAK DIDUKUNG';
      return;
    }
    if (Notification.permission === 'granted' && 'serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          el.innerHTML = (global.olfIcon ? global.olfIcon('check') : '') + ' Push HP aktif! Sinyal masuk walau aplikasi tertutup.';
          // Daftarkan ulang ke worker tiap aplikasi dibuka: bila salinan
          // subscription di KV worker terhapus/kedaluwarsa (410), push
          // berhenti diam-diam walau langganan di HP masih ada.
          if (!updatePushPermissionLabel.resynced) {
            updatePushPermissionLabel.resynced = true;
            fetch(`${snapshotWorkerBaseUrl()}/push/subscribe`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ subscription: sub.toJSON() })
            }).catch(() => {});
          }
          return;
        }
      } catch (_) {}
    }
    el.textContent = `Status izin browser: ${Notification.permission.toUpperCase()}`;
  }

  const VAPID_PUBLIC_KEY = 'BEQAWa6L8N2A0HkpelRPdXxwqwStW9TD3577Brlzfzw3Pn13dXckyzr3smJbO56w3LILLqYUtIbptyfQDc0VBFw';
  const PUSH_WORKER_URL = (global.LiamNews && global.LiamNews.workerBaseUrl) || '';

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
    return out;
  }

  function setPushStatus(text) {
    const el = document.getElementById('push-permission-status');
    if (el) el.textContent = text;
  }

  async function requestNativePushPermission() {
    setPushStatus('Mendaftarkan push…');
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushStatus('Browser ini tidak mendukung Web Push. Install aplikasi ke layar utama dulu.');
      showToast('Browser ini tidak mendukung Web Push.', 'warn');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      setPushStatus(`Status izin browser: ${perm.toUpperCase()} — aktifkan izin notifikasi di pengaturan browser.`);
      return;
    }
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => setTimeout(() => reject(new Error('service worker tidak siap, muat ulang halaman')), 8000))
      ]);
      setPushStatus('Izin OK, membuat langganan push…');
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
        });
      }
      setPushStatus('Langganan dibuat, mengirim ke worker…');
      const res = await fetch(`${PUSH_WORKER_URL}/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: sub.toJSON() })
      });
      if (!res.ok) throw new Error(`worker HTTP ${res.status}`);
      setPushStatus('Push HP aktif! Sinyal masuk walau aplikasi tertutup.');
      showToast('🔔 Push HP aktif!', 'success');
    } catch (err) {
      setPushStatus(`Gagal: ${err.message}`);
      showToast(`Gagal mengaktifkan push: ${err.message}`, 'warn');
    }
  }

  function sendTestPushNotification() {
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      showToast('Aktifkan izin Alert HP terlebih dahulu!', 'warn');
      return;
    }
    const cal = getCalibratedPrice(state.signal.pair);
    new Notification('Liamvtrade Quant Terminal', {
      body: `Test Notifikasi HP aktif • ${state.signal.pair} @ ${cal !== null ? formatPriceSafe(state.signal.pair, cal) : '--'}`,
      icon: './icon-192.png'
    });
    showToast('Notifikasi tes dikirim ke perangkat!', 'success');
  }

  async function dispatchTelegramMessage(htmlText, showFeedback = true, fromQueue = false) {
    const token = (state.config.tgToken || '').trim();
    const chatId = (state.config.tgChatId || '').trim();

    if (!token || !chatId) {
      if (showFeedback) {
        showToast('Bot Token / Chat ID Telegram belum diisi di tab Profil.', 'warn');
      }
      return false;
    }

    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: htmlText,
          parse_mode: 'HTML',
          disable_web_page_preview: true
        })
      });
      const data = await res.json();
      if (data && data.ok) {
        if (showFeedback) showToast('📨 Pesan terkirim ke Telegram VIP!', 'success');
        return true;
      }
      if (showFeedback) showToast(`Telegram error: ${data.description || 'Gagal kirim'}`, 'error');
      return false;
    } catch (err) {
      if (!fromQueue) {
        enqueueNotificationJob({
          dedupeKey: '',
          cooldownMs: 0,
          tgHtml: htmlText,
          pushTitle: '⚠️ Antrean Notif Telegram',
          pushBody: stripHtmlToPlain(htmlText)
        });
      }
      if (showFeedback) showToast(`Koneksi Telegram gagal (${err.message}), masuk antrean kirim ulang.`, 'warn');
      return false;
    }
  }

  async function testTelegramVipBot() {
    const msg = [
      `🤖 <b>LIAMVTRADE QUANT BOT TEST</b>`,
      `Status: <b>ONLINE &amp; TERHUBUNG</b>`,
      `Waktu: <code>${escapeHtml(formatWibShortTime())}</code>`,
      `Akun Aktif: <b>${escapeHtml(getActiveAccount()?.name || '-')}</b>`
    ].join('\n');
    await dispatchTelegramMessage(msg, true);
  }

  function openGuideModal() {
    openModal('modal-guide');
  }

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  }

  function setVal(id, val) {
    const el = document.getElementById(id);
    if (el) el.value = String(val);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function formatWibShortTime() {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
    const wib = new Date(utcMs + 7 * 3600000);
    return `${String(wib.getHours()).padStart(2, '0')}:${String(wib.getMinutes()).padStart(2, '0')} WIB`;
  }


  // ===== Analitik: backtest, statistik jurnal, kalkulator, spread, health =====
  let lastBacktestResult = null;
  let backtestRunning = false;
  let dataSaverTick = 0;

  function getSpreadPips(pair) {
    const A = global.LiamAnalytics;
    const all = A ? A.normalizeSpreadPips(state.config.spreadPips) : {};
    return all[String(pair || 'XAUUSD').toUpperCase()];
  }

  function analyticsTableHtml(title, rows) {
    if (!rows || !rows.length) return '';
    const body = rows.map((r) => `<tr class="border-t border-slate-800">
      <td class="py-1 pr-2 font-bold text-slate-200">${escapeHtml(r.key)}</td>
      <td class="py-1 px-1 text-right">${r.count}</td>
      <td class="py-1 px-1 text-right">${r.winRate === null ? '--' : r.winRate + '%'}</td>
      <td class="py-1 px-1 text-right ${r.totalR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${r.totalR >= 0 ? '+' : ''}${r.totalR}R</td>
      <td class="py-1 pl-1 text-right">${r.avgR === null ? '--' : r.avgR + 'R'}</td></tr>`).join('');
    return `<div class="mt-2"><div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">${escapeHtml(title)}</div>
      <table class="w-full text-[11px] font-mono tabular-nums text-slate-300">
      <thead><tr class="text-slate-500"><th class="text-left font-semibold">Kelompok</th><th class="text-right font-semibold">n</th><th class="text-right font-semibold">WR</th><th class="text-right font-semibold">Total</th><th class="text-right font-semibold">Rata2</th></tr></thead>
      <tbody>${body}</tbody></table></div>`;
  }

  function rCurveSvg(curve, label) {
    if (!curve || curve.length < 2) {
      return `<div class="text-[11px] text-slate-500">Kurva R ${escapeHtml(label)}: belum cukup trade selesai.</div>`;
    }
    const vals = [0].concat(curve.map((p) => p.cumR));
    const min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    const span = (max - min) || 1;
    const pts = vals.map((v, i) =>
      `${(i / (vals.length - 1) * 100).toFixed(1)},${(34 - (v - min) / span * 30).toFixed(1)}`).join(' ');
    const zeroY = (34 - (0 - min) / span * 30).toFixed(1);
    const last = vals[vals.length - 1];
    return `<div><div class="flex justify-between text-[10px] font-mono text-slate-400">
      <span>Kurva R kumulatif — ${escapeHtml(label)}</span>
      <span class="${last >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${last >= 0 ? '+' : ''}${last}R</span></div>
      <svg viewBox="0 0 100 38" preserveAspectRatio="none" class="w-full h-14 mt-1" role="img" aria-label="Kurva R ${escapeHtml(label)}">
      <line x1="0" y1="${zeroY}" x2="100" y2="${zeroY}" stroke="#475569" stroke-width="0.4" stroke-dasharray="2 2"/>
      <polyline points="${pts}" fill="none" stroke="${last >= 0 ? '#34d399' : '#fb7185'}" stroke-width="1.2"/></svg></div>`;
  }

  function renderJournalDeepStats() {
    const el = document.getElementById('journal-deep-stats');
    const A = global.LiamAnalytics;
    if (!el || !A) return;
    const stats = A.journalStats(getPeriodFilteredLogs());
    const block = (title, b) => {
      const s = b.summary;
      return `<div class="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
        <div class="text-[11px] font-extrabold text-slate-200">${title}</div>
        <div class="text-[11px] font-mono text-slate-300 mt-0.5">${b.done} selesai dari ${b.total} sinyal` +
        `${b.unknown ? ` · tidak diketahui ${b.unknown}` : ''} · WR ${s.winRate === null ? '--' : s.winRate + '%'} · ` +
        `Total ${s.totalR >= 0 ? '+' : ''}${s.totalR}R · PF ${s.profitFactor === null ? 'tanpa loss' : s.profitFactor} · DD maks ${s.maxDrawdownR}R` +
        `${s.smallSample && b.done > 0 ? ' · sampel kecil, belum bisa disimpulkan' : ''}</div>
        ${rCurveSvg(b.curve, title)}
        ${analyticsTableHtml('Per metode', b.byMethod)}
        ${analyticsTableHtml('Per pair', b.byPair)}
        ${analyticsTableHtml('Per sesi (WIB)', b.bySession)}
        ${analyticsTableHtml('Per kelompok skor', b.byScore)}
      </div>`;
    };
    el.innerHTML = block('Diambil', stats.taken) + block('Tidak diambil', stats.notTaken);
    // Pengingat jurnal mingguan: Senin WIB, sekali per minggu, hanya banner.
    const rem = document.getElementById('journal-weekly-reminder');
    if (rem) {
      const wib = new Date(Date.now() + 7 * 3600000);
      const weekKey = `${wib.getUTCFullYear()}-W${Math.ceil((((wib - new Date(Date.UTC(wib.getUTCFullYear(), 0, 1))) / 86400000) + 1) / 7)}`;
      const show = wib.getUTCDay() === 1 && state.lastJournalReminderWeek !== weekKey;
      rem.classList.toggle('hidden', !show);
      if (show) {
        rem.innerHTML = `<span>Pengingat mingguan: cek statistik Diambil vs Tidak Diambil di bawah sebelum mengubah ambang skor. Keputusan dari data, bukan perasaan.</span>
          <button type="button" onclick="dismissJournalReminder('${weekKey}')" class="ml-2 underline font-bold">Sudah dicek</button>`;
      }
    }
  }

  function dismissJournalReminder(weekKey) {
    state.lastJournalReminderWeek = weekKey;
    saveState();
    renderJournalDeepStats();
  }

  function fillPositionCalcFromSignal() {
    const s = currentSignalObj;
    if (!s || s.isNoSetup) {
      showToast('Belum ada sinyal valid aktif untuk diisi otomatis.', 'warn');
      return;
    }
    const acc = getActiveAccount();
    setVal('poscalc-pair', s.pair);
    setVal('poscalc-entry', s.entryFmt);
    setVal('poscalc-sl', s.slFmt);
    if (acc) {
      setVal('poscalc-balance', Number(acc.equity !== undefined ? acc.equity : acc.balance) || '');
      setVal('poscalc-riskpct', Number(acc.riskPct) || 0.4);
    }
    const panel = document.getElementById('position-calc-panel');
    if (panel) { panel.open = true; panel.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    calculatePositionSizeUi();
  }

  function calculatePositionSizeUi() {
    const A = global.LiamAnalytics;
    const out = document.getElementById('poscalc-result');
    if (!A || !out) return;
    const val = (id) => {
      const el = document.getElementById(id);
      const n = el ? Number(el.value) : NaN;
      return Number.isFinite(n) && el.value !== '' ? n : null;
    };
    const input = {
      pair: document.getElementById('poscalc-pair')?.value || 'XAUUSD',
      balance: val('poscalc-balance'),
      riskPct: val('poscalc-riskpct'),
      riskAmount: val('poscalc-riskamount'),
      entry: val('poscalc-entry'),
      sl: val('poscalc-sl'),
      leverage: val('poscalc-leverage')
    };
    state.positionCalc = { ...state.positionCalc, ...input };
    saveState();
    const r = A.positionSize(input);
    if (!r.ok) {
      out.innerHTML = `<span class="text-amber-300">${escapeHtml(r.error)}</span>`;
      return;
    }
    out.innerHTML =
      `<div class="grid grid-cols-2 gap-1.5 font-mono tabular-nums">
        <div class="rounded-lg bg-slate-950/80 p-2"><span class="text-[9px] text-slate-400 block">LOT (${r.direction})</span><strong class="text-emerald-300 text-base">${r.lot.toFixed(2)}</strong></div>
        <div class="rounded-lg bg-slate-950/80 p-2"><span class="text-[9px] text-slate-400 block">RISIKO NYATA</span><strong class="text-rose-300 text-base">$${r.actualRisk.toFixed(2)}</strong>${r.actualRiskPct !== null ? `<span class="text-[10px] text-slate-400"> (${r.actualRiskPct}%)</span>` : ''}</div>
        <div class="rounded-lg bg-slate-950/80 p-2"><span class="text-[9px] text-slate-400 block">JARAK SL</span>${r.slPips} pip</div>
        <div class="rounded-lg bg-slate-950/80 p-2"><span class="text-[9px] text-slate-400 block">NILAI PER PIP</span>$${r.pipValue.toFixed(2)}</div>
        <div class="rounded-lg bg-slate-950/80 p-2"><span class="text-[9px] text-slate-400 block">UKURAN POSISI</span>${r.units} ${escapeHtml(r.unitLabel)}</div>
        <div class="rounded-lg bg-slate-950/80 p-2"><span class="text-[9px] text-slate-400 block">MARGIN PERKIRAAN</span>${r.marginEstimate === null ? 'isi leverage' : '$' + r.marginEstimate.toFixed(2)}</div>
      </div>` +
      (r.belowMinLot ? `<div class="text-amber-300 mt-1.5">Lot hasil hitung di bawah minimum 0.01 — risiko nyata di atas target. Pertimbangkan lewati setup ini.</div>` : '') +
      `<div class="text-[10px] text-slate-500 mt-1.5">${escapeHtml(r.assumptionNote)}</div>`;
  }

  async function runBacktestUi() {
    const A = global.LiamAnalytics;
    const out = document.getElementById('backtest-result');
    const bar = document.getElementById('backtest-progress');
    const btn = document.getElementById('btn-run-backtest');
    if (!A || !out || backtestRunning) return;
    const pair = document.getElementById('backtest-pair')?.value || 'XAUUSD';
    const tf = document.getElementById('backtest-tf')?.value || 'M15';
    const limit = Number(document.getElementById('backtest-limit')?.value) || 500;
    backtestRunning = true;
    if (btn) btn.disabled = true;
    out.innerHTML = skeletonState(3, 'Mengambil candle historis asli');
    if (bar) { bar.classList.remove('hidden'); bar.value = 2; }
    try {
      const fetchOpts = { apiKey: state.config.tdApiKey, limit, preferFree: true, instrumentScope: 'chart' };
      const main = await global.LiamCandles.fetchCandles(pair, tf, fetchOpts);
      const candles = (main && main.candles) || [];
      let h1 = tf === 'H1' ? candles : [];
      let h4 = tf === 'H4' ? candles : [];
      if (tf !== 'H1') {
        const r1 = await global.LiamCandles.fetchCandles(pair, 'H1', { apiKey: state.config.tdApiKey, limit: Math.min(limit, 500), preferFree: true, instrumentScope: 'chart' });
        h1 = (r1 && r1.candles) || [];
      }
      if (tf !== 'H4') {
        const r4 = await global.LiamCandles.fetchCandles(pair, 'H4', { apiKey: state.config.tdApiKey, limit: Math.min(limit, 500), preferFree: true, instrumentScope: 'chart' });
        h4 = (r4 && r4.candles) || [];
      }
      out.innerHTML = skeletonState(4, 'Menjalankan engine bar demi bar');
      const result = await A.runBacktest({
        pair, timeframe: tf, candles, h1Candles: h1, h4Candles: h4,
        buildSignalSetup: global.LiamMethods.buildSignalSetup,
        spreadPips: getSpreadPips(pair), minScore: scoreGateValue()
      }, (pct) => { if (bar) bar.value = pct; });
      lastBacktestResult = result;
      renderBacktestResult(result, main && main.source);
    } catch (err) {
      out.innerHTML = `<span class="text-rose-300">Backtest gagal: ${escapeHtml(err && err.message ? err.message : String(err))}</span>`;
    } finally {
      backtestRunning = false;
      if (btn) btn.disabled = false;
      if (bar) bar.classList.add('hidden');
    }
  }

  function renderBacktestResult(r, source) {
    const out = document.getElementById('backtest-result');
    if (!out) return;
    if (!r.ok) {
      out.innerHTML = `<span class="text-amber-300">${escapeHtml(r.error)}</span>`;
      return;
    }
    const s = r.summary;
    const fmtDate = (ts) => new Date(ts + 7 * 3600000).toISOString().slice(0, 10);
    out.innerHTML =
      `<div class="text-[11px] font-mono text-slate-300">${r.pair} ${r.timeframe} · ${r.candleCount} candle (${fmtDate(r.fromTs)} s.d. ${fmtDate(r.toTs)} WIB) · sumber ${escapeHtml(source || '-')} · spread ${r.spreadPips} pip · ambang skor ${r.minScore} · expiry entry ${r.entryExpiryBars} bar · umur trade maks ${r.tradeMaxBars} bar</div>
      <div class="grid grid-cols-3 gap-1.5 mt-2 text-center font-mono tabular-nums">
        <div class="rounded-lg bg-slate-950/80 p-2"><span class="text-[9px] text-slate-400 block">SINYAL / TERISI</span><strong>${r.signals} / ${r.filled}</strong></div>
        <div class="rounded-lg bg-slate-950/80 p-2"><span class="text-[9px] text-slate-400 block">WIN RATE</span><strong>${s.winRate === null ? '--' : s.winRate + '%'}</strong></div>
        <div class="rounded-lg bg-slate-950/80 p-2"><span class="text-[9px] text-slate-400 block">TOTAL R</span><strong class="${s.totalR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${s.totalR >= 0 ? '+' : ''}${s.totalR}R</strong></div>
        <div class="rounded-lg bg-slate-950/80 p-2"><span class="text-[9px] text-slate-400 block">R RATA-RATA</span>${s.avgR === null ? '--' : s.avgR + 'R'}</div>
        <div class="rounded-lg bg-slate-950/80 p-2"><span class="text-[9px] text-slate-400 block">PROFIT FACTOR</span>${s.profitFactor === null ? 'tanpa loss' : s.profitFactor}</div>
        <div class="rounded-lg bg-slate-950/80 p-2"><span class="text-[9px] text-slate-400 block">DD MAKS</span>${s.maxDrawdownR}R</div>
      </div>
      <div class="text-[11px] text-slate-400 mt-1.5">Terlewat sebelum entry: ${r.missed} · entry tidak terjemput: ${r.noFill}${s.smallSample ? ' · <span class="text-amber-300">sampel kecil (&lt;20 trade), belum bisa disimpulkan</span>' : ''}</div>
      <div class="mt-2">${rCurveSvg(r.curve, 'Backtest')}</div>
      ${analyticsTableHtml('Per metode', r.byMethod)}
      ${analyticsTableHtml('Per sesi (WIB)', r.bySession)}
      ${analyticsTableHtml('Per kelompok skor', r.byScore)}
      ${Array.isArray(r.sweepThresholds) ? `<div class="mt-2"><div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Sweep ambang skor (satu run)</div>
        <table class="w-full text-[11px] font-mono tabular-nums text-slate-300">
        <thead><tr class="text-slate-500"><th class="text-left font-semibold">Ambang</th><th class="text-right font-semibold">n</th><th class="text-right font-semibold">WR (IK95%)</th><th class="text-right font-semibold">Total R</th><th class="text-right font-semibold">PF</th><th class="text-right font-semibold">Rata2 (IK95%)</th></tr></thead>
        <tbody>${r.sweepThresholds.map((x) => `<tr class="border-t border-slate-800"><td class="py-1 pr-2 font-bold text-slate-200">≥${x.threshold}</td><td class="py-1 px-1 text-right">${x.n}</td><td class="py-1 px-1 text-right">${x.winRate === null ? '--' : x.winRate + '%'}${x.winRateCi95 ? ` (${x.winRateCi95.low}–${x.winRateCi95.high})` : ''}</td><td class="py-1 px-1 text-right ${x.totalR >= 0 ? 'text-emerald-300' : 'text-rose-300'}">${x.totalR >= 0 ? '+' : ''}${x.totalR}R</td><td class="py-1 px-1 text-right">${x.profitFactor === null ? 'tanpa loss' : x.profitFactor}</td><td class="py-1 pl-1 text-right">${x.avgR === null ? '--' : x.avgR + 'R'}${x.avgRCi95 ? ` (${x.avgRCi95.low} s.d. ${x.avgRCi95.high})` : ''}</td></tr>`).join('')}</tbody></table>
        <div class="text-[10px] text-amber-300 mt-1">${escapeHtml((r.sweepThresholds.find((x) => x.threshold === Math.round(r.minScore)) || r.sweepThresholds[0] || {}).sampleLabel || 'Sampel kecil belum bisa disimpulkan.')} Interval kepercayaan lebar = belum pasti.</div></div>` : ''}
      <div class="text-[10px] text-slate-500 mt-2">${escapeHtml(r.honestyNote)}</div>
      <button type="button" onclick="exportBacktestCsv()" class="mt-2 min-h-[38px] px-3 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs font-bold text-emerald-300">Export Backtest (.CSV)</button>`;
  }

  function exportBacktestCsv() {
    const r = lastBacktestResult;
    if (!r || !r.ok || !r.trades.length) {
      showToast('Belum ada hasil backtest untuk di-export.', 'warn');
      return;
    }
    const head = 'WaktuWIB,Pair,TF,Metode,Arah,Skor,KelompokSkor,Sesi,Entry,SL,TP1,TP2,TP3,Hasil,R';
    const rows = r.trades.map((t) => [
      new Date(t.ts + 7 * 3600000).toISOString().replace('T', ' ').slice(0, 16),
      t.pair, t.timeframe, t.method, t.direction, t.score, `"${scoreGroupLabel(t.score)}"`, t.session,
      t.entry, t.sl, t.tp1, t.tp2, t.tp3, t.outcome, t.r
    ].join(','));
    const blob = new Blob([[head].concat(rows).join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backtest-${r.pair}-${r.timeframe}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function saveSpreadSettings() {
    const raw = {};
    ['XAUUSD', 'US100', 'BTCUSDT', 'EURUSD'].forEach((p) => {
      const el = document.getElementById('spread-' + p);
      if (el && el.value !== '') raw[p] = Number(el.value);
    });
    state.config.spreadPips = global.LiamAnalytics
      ? global.LiamAnalytics.normalizeSpreadPips(raw) : raw;
    saveState();
    recalculateAndRenderSignal(false);
    showToast('Spread broker disimpan. RR net & backtest memakai angka ini. Untuk worker, tekan Simpan pengaturan Cloud.', 'success');
  }

  function toggleNewsPushVeryHigh(checked) {
    state.config.newsPushVeryHigh = Boolean(checked);
    const lead = document.getElementById('news-push-lead');
    state.config.newsPushLeadMin = lead ? Number(lead.value) || 15 : 15;
    saveState();
    showToast(state.config.newsPushVeryHigh
      ? 'Pengingat news Sangat Tinggi NYALA. Push latar belakang aktif setelah worker ter-deploy + Simpan Cloud; selama aplikasi terbuka pengingat lokal juga jalan.'
      : 'Pengingat news Sangat Tinggi dimatikan.', 'info');
    if (typeof saveCloudSettings === 'function') saveCloudSettings(true);
  }

  function toggleDataSaver(checked) {
    state.config.dataSaver = Boolean(checked);
    saveState();
    showToast(state.config.dataSaver
      ? 'Mode hemat data nyala: refresh harga/chart diperlambat saat tidak kritis.'
      : 'Mode hemat data mati.', 'info');
  }

  function checkLocalNewsReminders() {
    if (!state.config.newsPushVeryHigh || !global.LiamAnalytics) return;
    const events = getHighImpactEventsForEngine('');
    const due = global.LiamAnalytics.selectNewsReminders(
      events, Date.now(), state.config.newsPushLeadMin || 15);
    due.forEach((e) => {
      const key = `newsremind-${e.timestampMs}-${e.title}`;
      if (state.notifiedEventKeys[key]) return;
      state.notifiedEventKeys[key] = Date.now();
      saveState();
      showToast(`News Sangat Tinggi segera rilis: ${e.title}. News lock, hindari entry agresif.`, 'warn');
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification('News Sangat Tinggi segera rilis', { body: e.title }); } catch (_) {}
      }
    });
  }

  async function runDataHealthCheck() {
    const out = document.getElementById('data-health-result');
    if (!out) return;
    out.innerHTML = skeletonState(3, 'Memeriksa sumber data');
    const rows = [];
    const age = state.lastPriceSyncMs ? Math.round((Date.now() - state.lastPriceSyncMs) / 1000) : null;
    rows.push(['Feed harga', state.feedVerifiedLive ? 'live' : 'belum terverifikasi',
      `${state.priceSourceLabel || '-'}${age !== null ? ` · update ${age} dtk lalu` : ''}`]);
    rows.push(['Kuota TwelveData', `${state.tdQuotaUsed || 0}/800 tercatat lokal hari ini`,
      'harga+candle aplikasi; worker terpisah · est. gabungan ±62,5 kredit/jam']);
    ['XAUUSD', 'US100', 'BTCUSDT', 'EURUSD'].forEach((p) => {
      let info = 'cache candle kosong';
      try {
        const c = global.LiamCandles.getCachedCandles(p, 'M15', { allowStale: true, instrumentScope: 'spot' });
        if (c && c.candles && c.candles.length) {
          const lastTs = c.candles[c.candles.length - 1].ts;
          info = `${c.candles.length} candle M15 · terakhir ${Math.max(0, Math.round((Date.now() - lastTs) / 60000))} mnt lalu · ${c.instrumentLabel || c.source || '-'}`;
        }
      } catch (_) {}
      rows.push([`Candle ${p}`, info, p === 'US100' ? 'indeks, bukan CFD broker' : '']);
    });
    try {
      const t0 = Date.now();
      const res = await fetch('https://liamvtrade-scanner.ilhammaulananuralrasyid.workers.dev/news/calendar');
      const data = await res.json().catch(() => null);
      rows.push(['Worker news', res.ok ? `OK ${Date.now() - t0}ms` : `HTTP ${res.status}`,
        data && data.count ? `${data.count} event · ${data.source || ''}` : '']);
    } catch (err) {
      rows.push(['Worker news', 'gagal dihubungi', err && err.message ? err.message : '']);
    }
    rows.push(['Push HP', ('Notification' in window ? Notification.permission : 'tidak didukung'),
      'izin notifikasi browser']);
    out.innerHTML = rows.map(([a, b, c]) =>
      `<div class="flex justify-between gap-2 py-1 border-t border-slate-800">
        <span class="font-bold text-slate-200">${escapeHtml(a)}</span>
        <span class="text-right font-mono text-slate-300">${escapeHtml(b)}${c ? `<span class="block text-[10px] text-slate-500">${escapeHtml(c)}</span>` : ''}</span>
      </div>`).join('');
  }

  function renderAnalyticsSettings() {
    const spreads = global.LiamAnalytics
      ? global.LiamAnalytics.normalizeSpreadPips(state.config.spreadPips) : {};
    ['XAUUSD', 'US100', 'BTCUSDT', 'EURUSD'].forEach((p) => setVal('spread-' + p, spreads[p]));
    const np = document.getElementById('chk-news-push-very-high');
    if (np) np.checked = Boolean(state.config.newsPushVeryHigh);
    setVal('news-push-lead', state.config.newsPushLeadMin || 15);
    const ds = document.getElementById('chk-data-saver');
    if (ds) ds.checked = Boolean(state.config.dataSaver);
    const pc = state.positionCalc || {};
    if (pc.pair) setVal('poscalc-pair', pc.pair);
    ['balance', 'riskpct', 'riskamount', 'entry', 'sl', 'leverage'].forEach((k) => {
      const map = { balance: 'balance', riskpct: 'riskPct', riskamount: 'riskAmount', entry: 'entry', sl: 'sl', leverage: 'leverage' };
      if (pc[map[k]] !== null && pc[map[k]] !== undefined) setVal('poscalc-' + k, pc[map[k]]);
    });
  }


  global.__LIAM_TERMINAL_BRIDGE__ = {
    version: '3.9.1',
    getState: () => state,
    getCalibratedPrice,
    getPairSpecSafe,
    formatPriceSafe,
    getActiveAccount,
    getCurrentSignal: () => currentSignalObj,
    getCandlesForEngine,
    dispatchTelegramMessage,
    showToast
  };

  Object.assign(global, {
    switchMainTab,
    toggleThemeMode,
    toggleWeekendBtcMode,
    openCalibrationModal,
    applyBrokerPriceCalibration,
    resetBrokerPriceCalibration,
    openGuideModal,
    closeModal,
    copySignalField,
    copyTextValue,
    copyFullSignalSetup,
    toggleStandardFormatBox,
    takeSetupAndSendTelegram,
    sendCurrentSignalToTelegramOnly,
    switchActiveAccount,
    adjustAccountLimit,
    adjustAccountCounter,
    resetAllAccountsDailyTrackers,
    clearCooldownManual,
    toggleSopItem,
    addCustomSopItem,
    removeSopItem,
    resetSopChecklist,
    toggleAddAccountDrawer,
    saveNewPropAccount,
    openEditAccountModal,
    saveEditedAccount,
    deleteEditedAccount,
    setNewsPeriodFilter,
    setNewsImpactFilter,
    setNewsPairFilter,
    setNewsCurrencyFilter,
    openNewsEventDetail,
    closeNewsEventDetail,
    viewNewsEventOnChart,
    clearChartNewsEvent,
    syncNewsEngine,
    applyNewsEventToSignalTab,
    copyNewsEventPlan,
    executeNewsPlanToJournal,
    sendNewsEventToTelegram,
    selectSignalPair,
    selectSignalTimeframe,
    selectSignalMethod,
    forceRescanSignal,
    openMappingFromSignals,
    toggleSignalFilterDrawer,
    saveTerminalGuardPrefs,
    toggleTerminalFlag,
    toggleSignalAlertMode,
    toggleNewsLockWarning,
    toggleNewsSniperMode,
    dispatchNewsSniperTelegram,
    togglePoiEducationDrawer,
    applyManualTpHitForLog,
    moveActiveTradeToBreakeven,
    cutActiveTradeNow,
    flushNotificationQueue,
    setRecapPeriod,
    switchLogSubTab,
    setLogStatusFilter,
    setLogPairFilter,
    markTradeOutcome,
    resetTradeLogs,
    copyPerformanceRecap,
    exportJournalCsv,
    changeChartPair,
    focusChartTimeframe,
    renderLiamChart,
    drawSignalOnChart,
    goLiveLiamChart,
    resetLiamChartView,
    toggleLiamChartFullscreen,
    toggleLiamChartToolbarOverlay,
    setLiamChartTool,
    toggleLiamChartPanel,
    toggleLiamChartTheme,
    zoomLiamChart,
    toggleLiamChartIndicator,
    deleteLiamChartDrawing,
    clearLiamChartDrawings,
    setLiamChartType,
    toggleLiamChartMagnet,
    toggleLiamChartLock,
    applyLiamChartParams,
    resetLiamChartParams,
    setLiamMultiChartMode,
    setLiamMultiChartDensity,
    updateMultiPanel,
    focusMultiPanel,
    selectChartTf,
    toggleTfFavorite,
    toggleAllTimeframesPanel,
    toggleLiamChartAlert,
    startLiamChartReplay,
    stepLiamChartReplay,
    toggleLiamChartReplayPlay,
    exitLiamChartReplay,
    saveLiamChartTemplate,
    loadLiamChartTemplate,
    openTradingViewCompare,
    toggleTradingViewPanel,
    closeTradingViewPanel,
    syncMinScoreFromInput,
    downloadChartPng,
    sendChartToTelegram,
    scanChartStructure,
    runStrategyLabAudit,
    saveOwnerBroadcast,
    dismissBroadcastBanner,
    toggleSignalEngineMaster,
    toggleMemberCodeDrawer,
    generateCommercialMemberCode,
    saveApiAndCloudSettings,
    pushDataToSupabase,
    pullDataFromSupabase,
    setSyncIdFromInput,
    copySyncId,
    exportBackupJson,
    importBackupJson,
    fillPositionCalcFromSignal,
    calculatePositionSizeUi,
    runBacktestUi,
    exportBacktestCsv,
    saveSpreadSettings,
    toggleNewsPushVeryHigh,
    toggleDataSaver,
    runDataHealthCheck,
    dismissJournalReminder,
    requestNativePushPermission,
    sendTestPushNotification,
    testTelegramVipBot,
    loadBackgroundSnapshot,
    applyBackgroundSnapshot,
    mergeBackgroundSnapshotSignals,
    renderWorkerActiveSignals,
    toggleWorkerSignalsCard,
    loadMoreWorkerSignals,
    toggleSignalHistoryCard,
    loadMoreSignalHistory,
    workerSignalHistory,
    workerDisplayedSignals,
    openWorkerSignalOnChart,
    openWorkerSignalByKey,
    renderSignalHistory,
    collectSignalHistory,
    setSignalHistoryPairFilter,
    setSignalHistoryStatusFilter,
    openSignalHistoryOnChart,
    exportSignalHistoryCsv,
    formatSnapshotAge
  });

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme();
    // Langsung live tanpa menunggu: cache/snapshot tampil seketika, semua
    // fetch (snapshot, tick tercepat, news, WebSocket BTC) mulai paralel
    // SEBELUM render berat, yang menyusul di frame berikutnya.
    renderPriceDisplays();
    // Riwayat lokal tampil SEKETIKA dari localStorage sebelum snapshot tiba.
    renderSignalHistory();
    renderWorkerActiveSignals();
    applyCachedBackgroundSnapshot();
    loadBackgroundSnapshot(true);
    syncLiveMarketPrices(false);
    syncNewsEngine(false);
    startBtcWebSocket();
    const renderAll = () => {
      renderBroadcastBanner();
      syncFilterButtonsUI();
      renderHomeSection();
      recalculateAndRenderSignal(true);
      renderWorkerActiveSignals();
      renderSignalHistory();
      renderPerformanceAndLogs();
      renderNewsSection();
      populateProfileInputs();
      renderAnalyticsSettings();
      checkLocalNewsReminders();
      updateClockAndSessions();
      flushNotificationQueue(false);
      renderPriceDisplays();
      renderBackgroundSnapshotStrip();
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => setTimeout(renderAll, 0));
    } else setTimeout(renderAll, 0);

    setInterval(() => { updateClockAndSessions(); updateFeedIntegrityStrip(); }, 1000);
    (function schedulePriceSync() {
      const delay = document.hidden ? 30000
        : state.config.dataSaver ? 20000
        : state.activeTab === 'chart' ? 5000 : 15000;
      setTimeout(() => {
        if (!(state.config.dataSaver && document.hidden)) syncLiveMarketPrices(false);
        schedulePriceSync();
      }, delay);
    })();
    setInterval(checkLocalNewsReminders, 60000);
    setInterval(() => flushNotificationQueue(false), 30000);
  });

  window.addEventListener('online', () => {
    flushNotificationQueue(true);
    syncLiveMarketPrices(false);
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { loadBackgroundSnapshot(false); syncLiveMarketPrices(false); }
  });
})(window);
