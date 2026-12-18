/**
 * ui-picker.js — Custom Bottom-Sheet Option Picker
 * Menggantikan <select> pop-up bawaan Android dengan UI Sheet modern yang rapi,
 * kompak, dan mendukung Dark/Light mode tanpa mengubah logika <select> asli.
 */
(function () {
  'use strict';

  const TARGET_SELECT_IDS = [
    'active-account-select', 'signal-method-select', 'chart-pair-select',
    'news-stage-lock-select', 'sel-sltp-mode', 'poscalc-pair',
    'backtest-pair', 'backtest-tf', 'backtest-limit',
    'sel-ui-theme', 'sel-motion-tier'
  ];
  const SELECT_TITLES = {
    'active-account-select': 'PILIH AKUN PROP FIRM AKTIF',
    'signal-method-select': 'PILIH METODE ANALISIS ICT / SMC',
    'chart-pair-select': 'PILIH PAIR LIVE CHART',
    'news-stage-lock-select': 'MODE TAHAP NEWS',
    'sel-sltp-mode': 'MODE KALKULASI SL / TP',
    'poscalc-pair': 'PAIR KALKULATOR LOT',
    'backtest-pair': 'PAIR BACKTEST',
    'backtest-tf': 'TIMEFRAME BACKTEST',
    'backtest-limit': 'RIWAYAT BACKTEST',
    'sel-ui-theme': 'TEMA VISUAL',
    'sel-motion-tier': 'KUALITAS ANIMASI'
  };
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function ensurePickerStyles() {
    if (document.getElementById('custom-picker-styles')) return;
    const styleEl = document.createElement('style');
    styleEl.id = 'custom-picker-styles';
    styleEl.textContent = `
      @keyframes fadeSlideIn {
        0% {
          opacity: 0;
          transform: translateY(14px) scale(0.98);
        }
        100% {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }
      .picker-sheet-anim {
        animation: fadeSlideIn 0.18s cubic-bezier(0.22, 1, 0.36, 1) forwards;
      }
    `;
    document.head.appendChild(styleEl);
  }

  function ensureSheetModal() {
    ensurePickerStyles();
    let modal = document.getElementById('custom-option-sheet');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'custom-option-sheet';
    modal.className = 'hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end justify-center p-3';
    modal.innerHTML = `
      <div class="olf-sheet glass-card w-full max-w-md p-4 space-y-2.5 picker-sheet-anim">
        <div class="flex items-center justify-between pb-1 border-b border-slate-200 dark:border-slate-800">
          <span id="custom-sheet-title" class="text-xs font-extrabold uppercase tracking-wider text-sky-600 dark:text-sky-400">PILIH OPSI</span>
          <button type="button" id="custom-sheet-close" class="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold">✕</button>
        </div>
        <div id="custom-sheet-list" class="max-h-[55vh] overflow-y-auto space-y-1.5 pr-0.5"></div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
    document.getElementById('custom-sheet-close').addEventListener('click', () => {
      modal.classList.add('hidden');
    });

    return modal;
  }

  function openSheetForSelect(selectEl, titleText) {
    const modal = ensureSheetModal();
    const titleEl = document.getElementById('custom-sheet-title');
    const listEl = document.getElementById('custom-sheet-list');
    if (!titleEl || !listEl) return;

    titleEl.textContent = titleText || 'PILIH OPSI';
    const options = Array.from(selectEl.options);

    listEl.innerHTML = options
      .map((opt) => {
        const isSelected = opt.value === selectEl.value;
        return `
          <button type="button" data-opt-val="${esc(opt.value)}" aria-pressed="${isSelected}"
            class="olf-opt ${isSelected ? 'olf-selected' : ''} w-full min-h-[44px] text-left px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2">
            <span class="leading-snug">${esc(opt.textContent)}</span>
            ${isSelected ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" class="shrink-0"><path d="M4 12.5l5 5L20 6.5"/></svg>' : ''}
          </button>
        `;
      })
      .join('');

    listEl.querySelectorAll('button[data-opt-val]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-opt-val');
        selectEl.value = val;
        selectEl.dispatchEvent(new Event('change', { bubbles: true }));
        syncTriggerLabel(selectEl);
        modal.classList.add('hidden');
      });
    });

    modal.classList.remove('hidden');
  }

  function syncTriggerLabel(selectEl) {
    const btn = document.getElementById(`trigger-${selectEl.id}`);
    if (!btn) return;
    const selectedOpt = selectEl.options[selectEl.selectedIndex];
    const labelSpan = btn.querySelector('.picker-label-text');
    if (labelSpan && selectedOpt) {
      labelSpan.textContent = selectedOpt.textContent;
    }
  }

  function enhanceSelect(selectId, titleText) {
    const selectEl = document.getElementById(selectId);
    if (!selectEl || selectEl.dataset.enhanced === '1') return;

    selectEl.dataset.enhanced = '1';
    selectEl.classList.add('hidden');

    const triggerBtn = document.createElement('button');
    triggerBtn.type = 'button';
    triggerBtn.id = `trigger-${selectId}`;
    triggerBtn.className = selectEl.className.replace('hidden', '') + ' olf-select-trigger flex items-center justify-between gap-2 text-left cursor-pointer';
    triggerBtn.setAttribute('aria-haspopup', 'listbox');
    triggerBtn.innerHTML = `
      <span class="picker-label-text truncate">${esc(selectEl.options[selectEl.selectedIndex]?.textContent || 'Pilih...')}</span>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" class="shrink-0 opacity-80"><path d="M6 9l6 6 6-6"/></svg>
    `;

    triggerBtn.addEventListener('click', () => openSheetForSelect(selectEl, titleText));
    selectEl.parentNode.insertBefore(triggerBtn, selectEl.nextSibling);

    // Pantau perubahan option dinamis (seperti daftar akun Prop Firm)
    const observer = new MutationObserver(() => syncTriggerLabel(selectEl));
    observer.observe(selectEl, { childList: true, subtree: true, attributes: true });
  }

  function initCustomPickers() {
    TARGET_SELECT_IDS.forEach((id) => enhanceSelect(id, SELECT_TITLES[id] || 'PILIH OPSI'));
    // select dinamis yang muncul belakangan tetap ter-enhance
    document.querySelectorAll('select[id]').forEach((el) => enhanceSelect(el.id, SELECT_TITLES[el.id] || 'PILIH OPSI'));

    setInterval(() => {
      TARGET_SELECT_IDS.forEach((id) => {
        const el = document.getElementById(id);
        if (el) syncTriggerLabel(el);
      });
    }, 800);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCustomPickers);
  } else {
    initCustomPickers();
  }
})();
