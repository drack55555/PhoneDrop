'use strict';

(() => {
  const state = {
    info: null,
    dir: '',
    type: 'all',
    sort: 'newest',
    q: '',
    view: localStorage.getItem('phonedrop_view') || 'grid',
    items: [],
    previewable: [],
    previewIndex: -1,
    uploading: false,
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    pinScreen: $('pinScreen'),
    pinForm: $('pinForm'),
    pinInput: $('pinInput'),
    pinError: $('pinError'),
    homeBtn: $('homeBtn'),
    folderMeta: $('folderMeta'),
    qrBtn: $('qrBtn'),
    uploadBtn: $('uploadBtn'),
    fileInput: $('fileInput'),
    refreshBtn: $('refreshBtn'),
    helpBtn: $('helpBtn'),
    searchInput: $('searchInput'),
    clearSearchBtn: $('clearSearchBtn'),
    sortSelect: $('sortSelect'),
    viewToggleBtn: $('viewToggleBtn'),
    viewIconList: $('viewIconList'),
    viewIconGrid: $('viewIconGrid'),
    pills: Array.from(document.querySelectorAll('.pill')),
    localBanner: $('localBanner'),
    localPathText: $('localPathText'),
    copyPathBtn: $('copyPathBtn'),
    bannerQrBtn: $('bannerQrBtn'),
    breadcrumbs: $('breadcrumbs'),
    uploadProgress: $('uploadProgress'),
    uploadLabel: $('uploadLabel'),
    uploadPct: $('uploadPct'),
    uploadFill: $('uploadFill'),
    fileContainer: $('fileContainer'),
    emptyState: $('emptyState'),
    emptyTitle: $('emptyTitle'),
    emptyDesc: $('emptyDesc'),
    dropOverlay: $('dropOverlay'),
    previewModal: $('previewModal'),
    previewTitle: $('previewTitle'),
    previewSub: $('previewSub'),
    previewStage: $('previewStage'),
    previewDownloadBtn: $('previewDownloadBtn'),
    previewOpenBtn: $('previewOpenBtn'),
    previewTip: $('previewTip'),
    prevMediaBtn: $('prevMediaBtn'),
    nextMediaBtn: $('nextMediaBtn'),
    qrModal: $('qrModal'),
    qrImage: $('qrImage'),
    urlList: $('urlList'),
    helpModal: $('helpModal'),
    toast: $('toast'),
  };

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2600);
  }

  function encodePath(relPath) {
    return relPath.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const val = bytes / Math.pow(1024, i);
    return `${val >= 100 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
  }

  function formatDate(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    const now = new Date();
    const sameYear = d.getFullYear() === now.getFullYear();
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      ...(sameYear ? {} : { year: 'numeric' }),
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const ICONS = {
    folder: `<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z"/></svg>`,
    video: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2.5"/><path d="M10 9l5 3-5 3V9z" fill="currentColor" stroke="none"/></svg>`,
    play: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`,
    image: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2.5"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>`,
    audio: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
    doc: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`,
    other: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
    download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  };

  const INLINE_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.bmp', '.svg']);

  function applyViewMode() {
    const isList = state.view === 'list';
    els.fileContainer.className = isList ? 'file-list' : 'file-grid';
    els.viewIconList.classList.toggle('hidden', isList);
    els.viewIconGrid.classList.toggle('hidden', !isList);
  }

  function renderBreadcrumbs() {
    if (!state.dir) {
      els.breadcrumbs.classList.add('hidden');
      els.breadcrumbs.innerHTML = '';
      return;
    }
    const parts = state.dir.split('/').filter(Boolean);
    const html = [];
    html.push(`<button class="crumb" type="button" data-dir="">Home</button>`);
    let acc = '';
    parts.forEach((p, idx) => {
      acc = acc ? `${acc}/${p}` : p;
      const isLast = idx === parts.length - 1;
      html.push(`<span class="crumb-sep">/</span>`);
      html.push(
        `<button class="crumb ${isLast ? 'current' : ''}" type="button" data-dir="${escapeHtml(acc)}">${escapeHtml(p)}</button>`
      );
    });
    els.breadcrumbs.innerHTML = html.join('');
    els.breadcrumbs.classList.remove('hidden');
  }

  function renderFiles(stats) {
    const countParts = [];
    if (stats.totalFolders > 0) countParts.push(`${stats.totalFolders} folder${stats.totalFolders === 1 ? '' : 's'}`);
    countParts.push(`${stats.totalFiles} file${stats.totalFiles === 1 ? '' : 's'}`);
    if (stats.totalSize > 0) countParts.push(formatBytes(stats.totalSize));
    els.folderMeta.textContent = countParts.join(' · ');

    if (!state.items.length) {
      els.fileContainer.innerHTML = '';
      els.emptyState.classList.remove('hidden');
      if (state.q || state.type !== 'all') {
        els.emptyTitle.textContent = 'No matching files';
        els.emptyDesc.textContent = 'Try clearing your search or choosing "All".';
      } else {
        els.emptyTitle.textContent = 'No files here yet';
        els.emptyDesc.textContent = state.info?.isLocal
          ? `Copy any videos or files into ${state.info.localPath} and tap Refresh.`
          : 'Drop any videos or files into the shared folder on your PC, then tap Refresh.';
      }
      return;
    }

    els.emptyState.classList.add('hidden');
    state.previewable = state.items.filter((i) => !i.isDir);

    const html = state.items.map((item) => {
      if (item.isDir) {
        return `
          <article class="card">
            <button class="card-main" type="button" data-open-dir="${escapeHtml(item.path)}">
              <div class="card-thumb cat-folder">
                ${ICONS.folder}
                <span class="type-badge">Folder</span>
              </div>
              <div class="card-body">
                <div class="card-title">${escapeHtml(item.name)}</div>
                <div class="card-sub">Open folder</div>
              </div>
            </button>
          </article>
        `;
      }

      const encoded = encodePath(item.path);
      const streamUrl = `/stream/${encoded}`;
      const dlUrl = `/download/${encoded}`;
      const badge = (item.ext || '').replace('.', '').toUpperCase() || 'FILE';
      const showImgThumb = item.category === 'image' && INLINE_IMAGE_EXTS.has(item.ext);
      const thumbInner = showImgThumb
        ? `<img src="${streamUrl}" alt="${escapeHtml(item.name)}" loading="lazy" />`
        : `${ICONS[item.category] || ICONS.other}${item.category === 'video' ? `<span class="play-pill">${ICONS.play}</span>` : ''}`;

      const subParts = [formatBytes(item.size), formatDate(item.mtime)];
      if (item.path.includes('/') && (state.q || state.type !== 'all')) {
        const folder = item.path.slice(0, item.path.lastIndexOf('/'));
        subParts.push(folder);
      }

      return `
        <article class="card">
          <button class="card-main" type="button" data-preview-path="${escapeHtml(item.path)}">
            <div class="card-thumb cat-${item.category}">
              ${thumbInner}
              <span class="type-badge">${escapeHtml(badge)}</span>
            </div>
            <div class="card-body">
              <div class="card-title" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
              <div class="card-sub">${escapeHtml(subParts.filter(Boolean).join(' · '))}</div>
            </div>
          </button>
          <div class="card-actions">
            <a class="card-dl" href="${dlUrl}" download="${escapeHtml(item.name)}">
              ${ICONS.download}
              <span>Download</span>
            </a>
          </div>
        </article>
      `;
    });

    els.fileContainer.innerHTML = html.join('');
  }

  async function loadInfo() {
    const res = await fetch('/api/info', { cache: 'no-store' });
    const data = await res.json();
    state.info = data;

    if (data.authRequired && !data.authenticated) {
      els.pinScreen.classList.remove('hidden');
      els.pinInput.focus();
      return false;
    }

    els.pinScreen.classList.add('hidden');
    els.uploadBtn.classList.toggle('hidden', !data.allowUpload);

    const hasLan = Array.isArray(data.lanUrls) && data.lanUrls.length > 0;
    els.qrBtn.classList.toggle('hidden', !hasLan);

    if (data.isLocal && data.localPath) {
      els.localPathText.textContent = data.localPath;
      els.localBanner.classList.remove('hidden');
      els.bannerQrBtn.classList.toggle('hidden', !hasLan);
    } else {
      els.localBanner.classList.add('hidden');
    }
    return true;
  }

  async function loadFiles() {
    const params = new URLSearchParams({
      dir: state.dir,
      sort: state.sort,
      type: state.type,
      q: state.q,
    });
    const res = await fetch(`/api/files?${params.toString()}`, { cache: 'no-store' });
    if (res.status === 401) {
      els.pinScreen.classList.remove('hidden');
      return;
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(err.error || 'Could not load folder');
      if (state.dir) {
        state.dir = '';
        await loadFiles();
      }
      return;
    }
    const data = await res.json();
    state.items = data.items || [];
    renderBreadcrumbs();
    renderFiles(data.stats || { totalFiles: 0, totalFolders: 0, totalSize: 0 });
  }

  function openPreview(item) {
    const idx = state.previewable.findIndex((i) => i.path === item.path);
    state.previewIndex = idx;

    const encoded = encodePath(item.path);
    const streamUrl = `/stream/${encoded}`;
    const dlUrl = `/download/${encoded}`;

    els.previewTitle.textContent = item.name;
    els.previewSub.textContent = `${formatBytes(item.size)} · ${formatDate(item.mtime)}`;
    els.previewDownloadBtn.href = dlUrl;
    els.previewDownloadBtn.setAttribute('download', item.name);
    els.previewOpenBtn.href = streamUrl;
    els.previewTip.classList.toggle('hidden', item.category !== 'video');

    els.prevMediaBtn.disabled = idx <= 0;
    els.nextMediaBtn.disabled = idx < 0 || idx >= state.previewable.length - 1;

    els.previewStage.innerHTML = '';
    if (item.category === 'video') {
      const video = document.createElement('video');
      video.src = streamUrl;
      video.controls = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.preload = 'metadata';
      video.autoplay = true;
      video.onerror = () => {
        els.previewStage.innerHTML = `<div class="preview-fallback"><p>Your browser can't stream this video format (${escapeHtml(item.ext)}) inline.</p><p>Tap <strong>Download</strong> to save it directly to your device.</p></div>`;
      };
      els.previewStage.appendChild(video);
    } else if (item.category === 'image' && INLINE_IMAGE_EXTS.has(item.ext)) {
      const img = document.createElement('img');
      img.src = streamUrl;
      img.alt = item.name;
      els.previewStage.appendChild(img);
    } else if (item.category === 'audio') {
      const audio = document.createElement('audio');
      audio.src = streamUrl;
      audio.controls = true;
      audio.autoplay = true;
      els.previewStage.appendChild(audio);
    } else if (item.ext === '.pdf') {
      const iframe = document.createElement('iframe');
      iframe.src = streamUrl;
      iframe.style.width = '100%';
      iframe.style.height = '60vh';
      iframe.style.border = 'none';
      els.previewStage.appendChild(iframe);
    } else {
      els.previewStage.innerHTML = `<div class="preview-fallback"><p>No inline preview for <strong>${escapeHtml(item.ext || 'this file')}</strong>.</p><p>Tap <strong>Download</strong> to save it to your iPhone.</p></div>`;
    }

    els.previewModal.classList.remove('hidden');
  }

  function closeModal(id) {
    const modal = $(id);
    if (!modal) return;
    modal.classList.add('hidden');
    if (id === 'previewModal') {
      // Stop playback immediately so audio doesn't linger
      els.previewStage.innerHTML = '';
    }
  }

  function openQrModal() {
    const urls = state.info?.lanUrls || [];
    if (!urls.length) {
      showToast('Connect this PC to Wi-Fi first');
      return;
    }
    const primary = urls[0].url;
    if (state.info.hasQr) {
      els.qrImage.src = `/api/qr?url=${encodeURIComponent(primary)}`;
      els.qrImage.parentElement.classList.remove('hidden');
    } else {
      els.qrImage.parentElement.classList.add('hidden');
    }

    els.urlList.innerHTML = urls
      .map(
        (u) => `
          <div class="url-item">
            <div>
              <code>${escapeHtml(u.url)}</code>
              <div class="muted" style="font-size:0.75rem">${escapeHtml(u.interface)}</div>
            </div>
            <button class="btn btn-sm" type="button" data-copy="${escapeHtml(u.url)}">Copy</button>
          </div>
        `
      )
      .join('');
    els.qrModal.classList.remove('hidden');
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied!');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast('Copied!');
    }
  }

  function uploadSingleFile(file, index, total) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const params = new URLSearchParams({ dir: state.dir, filename: file.name });
      xhr.open('POST', `/upload?${params.toString()}`);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');

      xhr.upload.onprogress = (ev) => {
        if (!ev.lengthComputable) return;
        const pct = Math.round((ev.loaded / ev.total) * 100);
        els.uploadLabel.textContent = total > 1
          ? `Uploading ${index + 1}/${total}: ${file.name}`
          : `Uploading: ${file.name}`;
        els.uploadPct.textContent = `${pct}%`;
        els.uploadFill.style.width = `${pct}%`;
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else {
          let msg = 'Upload failed';
          try { msg = JSON.parse(xhr.responseText).error || msg; } catch {}
          reject(new Error(msg));
        }
      };
      xhr.onerror = () => reject(new Error('Network error during upload'));
      xhr.send(file);
    });
  }

  async function handleUploads(fileList) {
    if (!state.info?.allowUpload || state.uploading) return;
    const files = Array.from(fileList || []);
    if (!files.length) return;

    state.uploading = true;
    els.uploadProgress.classList.remove('hidden');
    els.uploadFill.style.width = '0%';
    let uploaded = 0;

    try {
      for (let i = 0; i < files.length; i++) {
        await uploadSingleFile(files[i], i, files.length);
        uploaded++;
      }
      showToast(`Saved ${uploaded} file${uploaded === 1 ? '' : 's'} to PC`);
      await loadFiles();
    } catch (err) {
      showToast(err.message || 'Upload failed');
      if (uploaded > 0) await loadFiles();
    } finally {
      state.uploading = false;
      els.uploadProgress.classList.add('hidden');
      els.fileInput.value = '';
    }
  }

  // Events
  els.pinForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.pinError.classList.add('hidden');
    const res = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: els.pinInput.value }),
    });
    if (!res.ok) {
      els.pinError.textContent = 'Incorrect PIN. Please try again.';
      els.pinError.classList.remove('hidden');
      return;
    }
    els.pinInput.value = '';
    await loadInfo();
    await loadFiles();
  });

  els.homeBtn.addEventListener('click', () => {
    state.dir = '';
    state.q = '';
    els.searchInput.value = '';
    els.clearSearchBtn.classList.add('hidden');
    loadFiles();
  });

  els.refreshBtn.addEventListener('click', async () => {
    await loadFiles();
    showToast('Folder refreshed');
  });

  els.qrBtn.addEventListener('click', openQrModal);
  els.bannerQrBtn.addEventListener('click', openQrModal);
  els.helpBtn.addEventListener('click', () => els.helpModal.classList.remove('hidden'));
  els.copyPathBtn.addEventListener('click', () => {
    if (state.info?.localPath) copyText(state.info.localPath);
  });

  els.uploadBtn.addEventListener('click', () => els.fileInput.click());
  els.fileInput.addEventListener('change', (e) => handleUploads(e.target.files));

  let searchTimer = null;
  els.searchInput.addEventListener('input', () => {
    state.q = els.searchInput.value;
    els.clearSearchBtn.classList.toggle('hidden', !state.q);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadFiles, 180);
  });

  els.clearSearchBtn.addEventListener('click', () => {
    state.q = '';
    els.searchInput.value = '';
    els.clearSearchBtn.classList.add('hidden');
    loadFiles();
  });

  els.sortSelect.addEventListener('change', () => {
    state.sort = els.sortSelect.value;
    loadFiles();
  });

  els.viewToggleBtn.addEventListener('click', () => {
    state.view = state.view === 'grid' ? 'list' : 'grid';
    localStorage.setItem('phonedrop_view', state.view);
    applyViewMode();
  });

  els.pills.forEach((pill) => {
    pill.addEventListener('click', () => {
      els.pills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      state.type = pill.dataset.type;
      loadFiles();
    });
  });

  els.breadcrumbs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-dir]');
    if (!btn) return;
    state.dir = btn.dataset.dir;
    loadFiles();
  });

  els.fileContainer.addEventListener('click', (e) => {
    const dirBtn = e.target.closest('[data-open-dir]');
    if (dirBtn) {
      state.dir = dirBtn.dataset.openDir;
      state.q = '';
      els.searchInput.value = '';
      els.clearSearchBtn.classList.add('hidden');
      loadFiles();
      return;
    }
    const prevBtn = e.target.closest('[data-preview-path]');
    if (prevBtn) {
      const item = state.items.find((i) => i.path === prevBtn.dataset.previewPath);
      if (item) openPreview(item);
    }
  });

  els.prevMediaBtn.addEventListener('click', () => {
    if (state.previewIndex > 0) openPreview(state.previewable[state.previewIndex - 1]);
  });

  els.nextMediaBtn.addEventListener('click', () => {
    if (state.previewIndex < state.previewable.length - 1) {
      openPreview(state.previewable[state.previewIndex + 1]);
    }
  });

  document.addEventListener('click', (e) => {
    const closeTarget = e.target.closest('[data-close]');
    if (closeTarget) {
      closeModal(closeTarget.dataset.close);
      return;
    }
    const copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) {
      copyText(copyBtn.dataset.copy);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal('previewModal');
      closeModal('qrModal');
      closeModal('helpModal');
    } else if (!els.previewModal.classList.contains('hidden')) {
      if (e.key === 'ArrowLeft' && !els.prevMediaBtn.disabled) els.prevMediaBtn.click();
      if (e.key === 'ArrowRight' && !els.nextMediaBtn.disabled) els.nextMediaBtn.click();
    }
  });

  // Drag & drop upload support
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    if (!state.info?.allowUpload || !e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragDepth++;
    els.dropOverlay.classList.remove('hidden');
  });
  window.addEventListener('dragover', (e) => {
    if (!state.info?.allowUpload || !e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) els.dropOverlay.classList.add('hidden');
  });
  window.addEventListener('drop', (e) => {
    if (!state.info?.allowUpload || !e.dataTransfer?.files?.length) return;
    e.preventDefault();
    dragDepth = 0;
    els.dropOverlay.classList.add('hidden');
    handleUploads(e.dataTransfer.files);
  });

  // Init
  applyViewMode();
  (async () => {
    try {
      const ok = await loadInfo();
      if (ok) await loadFiles();
    } catch {
      els.folderMeta.textContent = 'Connection error';
      showToast('Could not connect to PhoneDrop server');
    }
  })();
})();
