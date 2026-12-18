/* LiamvTrade OLF UI: modal kaca pengganti alert/prompt bawaan browser,
   ikon SVG satu keluarga, keadaan kosong & skeleton loading.
   Nilai rahasia (ADMIN_SECRET) tidak dicatat/dikirim ke mana pun oleh file ini;
   hanya dikembalikan ke pemanggil seperti prompt() sebelumnya. */
(function (global) {
  'use strict';

  var PATHS = {
    send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
    bolt: '<path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z"/>',
    shield: '<path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
    bell: '<path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/>',
    bellOff: '<path d="M6 9a6 6 0 0 1 10.5-4M18 9c0 6 2.5 7 2.5 7H9"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/><path d="M4 4l16 16"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    sunrise: '<path d="M6 18a6 6 0 0 1 12 0"/><path d="M12 6V3M4.9 10.9 3 9M19.1 10.9 21 9M3 21h18M2 18h2M20 18h2"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    edit: '<path d="M17 3a2.8 2.8 0 1 1 4 4L8 20l-5 1 1-5z"/>',
    cut: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8 7.5 20 19M8 16.5 20 5"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4"/>',
    chart: '<path d="M4 4v16h16"/><path d="M8 15l3.5-4 3 2.5L19 7"/>',
    ruler: '<rect x="2.5" y="9" width="19" height="6.5" rx="1.5" transform="rotate(-18 12 12)"/><path d="M8 8.5l1 2M12 7l1 2M16 5.5l1 2"/>',
    book: '<path d="M5 4h13a1 1 0 0 1 1 1v15H6a1 1 0 0 1-1-1z"/><path d="M5 19a1 1 0 0 1 1-1h13"/>',
    warn: '<path d="M12 4 2.8 20h18.4z"/><path d="M12 10v4.5M12 17.4v.1"/>',
    stop: '<circle cx="12" cy="12" r="9"/><path d="M8 8h8v8H8z"/>',
    snow: '<path d="M12 3v18M5 7l14 10M19 7 5 17M12 3l-2 2.5M12 3l2 2.5M12 21l-2-2.5M12 21l2-2.5"/>',
    cloud: '<path d="M7 18h10a4 4 0 0 0 .8-7.9A6 6 0 0 0 6.2 12 3.5 3.5 0 0 0 7 18z"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5"/><path d="M4 20h16"/>',
    save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h8V4M8 20v-6h8v6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    doc: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
    brain: '<path d="M9 4a3.5 3.5 0 0 0-3.5 3.5c-1.7.6-2.5 2-2.5 3.7 0 1.2.6 2.3 1.5 3A4 4 0 0 0 9 20z"/><path d="M15 4a3.5 3.5 0 0 1 3.5 3.5c1.7.6 2.5 2 2.5 3.7 0 1.2-.6 2.3-1.5 3A4 4 0 0 1 15 20z"/><path d="M12 4v16"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/>',
    flask: '<path d="M10 3h4M10 3v6l-5.5 10a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 9V3"/><path d="M7.5 15h9"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    key: '<circle cx="8" cy="15" r="4.5"/><path d="M11.5 11.5 20 3M16 7l3 3M13.5 9.5l2.5 2.5"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>',
    map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 3v5h-5"/>',
    sliders: '<path d="M5 7h9M18 7h1M5 17h3M12 17h7"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/>',
    scale: '<path d="M12 4v16M6 20h12M12 6 6 6m6 0 6 0"/><path d="M6 6 3.5 12a3.4 3.4 0 0 0 5 0zM18 6l-2.5 6a3.4 3.4 0 0 0 5 0z"/>',
    news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2z"/><path d="M17 9h2a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2M7 9h7M7 13h7M7 17h4"/>',
    health: '<path d="M4 12h4l2.5-6 4 12L17 12h3"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/>',
    moon: '<path d="M20 13.5A8.5 8.5 0 1 1 10.5 4a7 7 0 0 0 9.5 9.5z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    pin: '<path d="M12 21s-6.5-5.3-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.7 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.3"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 1 3.6 10.8c-.6.5-1.1 1.2-1.3 2.2H9.7c-.2-1-.7-1.7-1.3-2.2A6 6 0 0 1 12 3z"/>',
    mega: '<path d="M4 11v3l3 .5V10.5z"/><path d="M7 10.5 19 5v13l-12-3.5M9 15.5V19a1.5 1.5 0 0 0 3 0v-2.6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.8v.1"/>',
    eye: '<path d="M3 12s3.2-5.5 9-5.5S21 12 21 12s-3.2 5.5-9 5.5S3 12 3 12z"/><circle cx="12" cy="12" r="3"/>'
  };

  function olfIcon(name, cls) {
    var p = PATHS[name] || PATHS.info;
    return '<svg class="olf-ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* Keadaan kosong seragam: kaca + ikon OLF */
  function olfEmpty(title, body, icon) {
    return '<div class="olf-empty" role="status">' +
      '<div class="olf-empty-ic">' + olfIcon(icon || 'eye') + '</div>' +
      '<div class="olf-empty-title">' + esc(title) + '</div>' +
      (body ? '<p class="olf-empty-body">' + esc(body) + '</p>' : '') +
      '</div>';
  }

  /* Skeleton loading halus */
  function olfSkeleton(rows, label) {
    var n = Math.max(1, Math.min(6, rows || 3)), out = '';
    for (var i = 0; i < n; i++) {
      out += '<div class="olf-skel-row"><span class="olf-skel olf-skel-a"></span><span class="olf-skel olf-skel-b"></span></div>';
    }
    return '<div class="olf-skel-wrap" role="status" aria-label="' + esc(label || 'Memuat') + '">' + out +
      '<span class="olf-skel-label">' + esc(label || 'Memuat…') + '</span></div>';
  }

  /* ---------- Modal kaca promise-based ---------- */
  var queue = [], open = false;

  function reducedMotion() {
    try {
      var t = document.documentElement.getAttribute('data-motion-tier');
      return t === 'off' || (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) { return false; }
  }

  function showNext() {
    if (open || !queue.length) return;
    open = true;
    var job = queue.shift();
    var prevFocus = document.activeElement;

    var wrap = document.createElement('div');
    wrap.className = 'olf-dialog-backdrop';
    var tone = job.tone || 'info';
    var iconName = job.icon || (tone === 'error' ? 'warn' : tone === 'success' ? 'check' : job.input ? 'key' : 'info');
    wrap.innerHTML =
      '<div class="olf-dialog" role="' + (job.input ? 'dialog' : 'alertdialog') + '" aria-modal="true" aria-label="' + esc(job.title || 'LiamvTrade') + '">' +
        '<div class="olf-dialog-ic olf-tone-' + esc(tone) + '">' + olfIcon(iconName) + '</div>' +
        (job.title ? '<div class="olf-dialog-title">' + esc(job.title) + '</div>' : '') +
        '<p class="olf-dialog-msg">' + esc(job.message) + '</p>' +
        (job.input
          ? '<input class="olf-dialog-input" type="' + (job.password ? 'password' : 'text') + '" ' +
            'placeholder="' + esc(job.placeholder || '') + '" autocomplete="off" autocapitalize="off" spellcheck="false" />'
          : '') +
        '<div class="olf-dialog-actions">' +
          (job.input || job.cancelText
            ? '<button type="button" class="olf-btn olf-btn-ghost" data-olf-cancel>' + esc(job.cancelText || 'Batal') + '</button>'
            : '') +
          '<button type="button" class="olf-btn olf-btn-main" data-olf-ok>' + esc(job.okText || 'OK') + '</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(wrap);
    var input = wrap.querySelector('.olf-dialog-input');
    var okBtn = wrap.querySelector('[data-olf-ok]');
    var cancelBtn = wrap.querySelector('[data-olf-cancel]');

    requestAnimationFrame(function () { wrap.classList.add('show'); });
    setTimeout(function () { try { (input || okBtn).focus(); } catch (_) {} }, reducedMotion() ? 0 : 60);

    var done = false;
    function finish(value) {
      if (done) return;
      done = true;
      if (input) input.value = ''; /* jangan tinggalkan rahasia di DOM */
      wrap.classList.remove('show');
      document.removeEventListener('keydown', onKey, true);
      setTimeout(function () {
        wrap.remove();
        open = false;
        try { if (prevFocus && prevFocus.focus) prevFocus.focus(); } catch (_) {}
        job.resolve(value);
        showNext();
      }, reducedMotion() ? 0 : 180);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); finish(job.input ? null : undefined); }
      else if (e.key === 'Enter' && (!input || document.activeElement === input || document.activeElement === okBtn)) {
        e.preventDefault();
        finish(job.input ? (input.value || '') : undefined);
      }
    }
    document.addEventListener('keydown', onKey, true);
    okBtn.addEventListener('click', function () { finish(job.input ? (input.value || '') : undefined); });
    if (cancelBtn) cancelBtn.addEventListener('click', function () { finish(job.input ? null : undefined); });
    wrap.addEventListener('pointerdown', function (e) {
      if (e.target === wrap) finish(job.input ? null : undefined);
    });
  }

  function enqueue(job) {
    return new Promise(function (resolve) {
      job.resolve = resolve;
      queue.push(job);
      showNext();
    });
  }

  /* Pengganti alert(): olfAlert(pesan, {title, tone, icon, okText}) -> Promise<void> */
  function olfAlert(message, opts) {
    opts = opts || {};
    return enqueue({ message: message, title: opts.title, tone: opts.tone, icon: opts.icon, okText: opts.okText });
  }

  /* Pengganti prompt(): olfPrompt(pesan, {title, password, placeholder}) -> Promise<string|null> */
  function olfPrompt(message, opts) {
    opts = opts || {};
    return enqueue({
      message: message, title: opts.title, tone: opts.tone, icon: opts.icon,
      okText: opts.okText || 'Simpan', cancelText: opts.cancelText,
      input: true, password: !!opts.password, placeholder: opts.placeholder
    });
  }

  global.olfIcon = olfIcon;
  global.olfEmpty = olfEmpty;
  global.olfSkeleton = olfSkeleton;
  global.olfAlert = olfAlert;
  global.olfPrompt = olfPrompt;
})(window);
