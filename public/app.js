'use strict';

(() => {
  const savedTheme = localStorage.getItem('phonedrop_theme');
  const prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;

  const state = {
    info: null,
    dir: '',
    type: 'all',
    sort: localStorage.getItem('phonedrop_sort') || 'newest',
    q: '',
    view: localStorage.getItem('phonedrop_view') || 'grid',
    theme: savedTheme || (prefersLight ? 'light' : 'dark'),
    items: [],
    previewable: [],
    previewIndex: -1,
    activePreviewItem: null,
    activeMediaEl: null,
    playbackRate: 1,
    selectMode: false,
    selected: new Set(),
    uploading: false,
    uploadXhr: null,
    uploadCancelled: false,
    eventSource: null,
    loadedOnce: false,
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    themeColorMeta: $('themeColorMeta'),
    pinScreen: $('pinScreen'),
    pinForm: $('pinForm'),
    pinInput: $('pinInput'),
    pinError: $('pinError'),
    homeBtn: $('homeBtn'),
    liveDot: $('liveDot'),
    folderMeta: $('folderMeta'),
    qrBtn: $('qrBtn'),
    newFolderBtn: $('newFolderBtn'),
    uploadBtn: $('uploadBtn'),
    fileInput: $('fileInput'),
    themeBtn: $('themeBtn'),
    themeIconSun: $('themeIconSun'),
    themeIconMoon: $('themeIconMoon'),
    refreshBtn: $('refreshBtn'),
    helpBtn: $('helpBtn'),
    moreMenuBtn: $('moreMenuBtn'),
    moreMenu: $('moreMenu'),
    menuNewFolder: $('menuNewFolder'),
    menuQr: $('menuQr'),
    menuTheme: $('menuTheme'),
    menuHelp: $('menuHelp'),
    searchInput: $('searchInput'),
    clearSearchBtn: $('clearSearchBtn'),
    selectModeBtn: $('selectModeBtn'),
    sortSelect: $('sortSelect'),
    viewToggleBtn: $('viewToggleBtn'),
    viewIconList: $('viewIconList'),
    viewIconGrid: $('viewIconGrid'),
    pills: Array.from(document.querySelectorAll('.pill')),
    pillCounts: Array.from(document.querySelectorAll('.pill-count')),
    standaloneNotice: $('standaloneNotice'),
    dismissNoticeBtn: $('dismissNoticeBtn'),
    localBanner: $('localBanner'),
    localPathText: $('localPathText'),
    diskSpaceText: $('diskSpaceText'),
    openFolderBtn: $('openFolderBtn'),
    copyPathBtn: $('copyPathBtn'),
    bannerQrBtn: $('bannerQrBtn'),
    navRow: $('navRow'),
    breadcrumbs: $('breadcrumbs'),
    folderZipBtn: $('folderZipBtn'),
    uploadProgress: $('uploadProgress'),
    uploadLabel: $('uploadLabel'),
    uploadSpeed: $('uploadSpeed'),
    uploadPct: $('uploadPct'),
    uploadFill: $('uploadFill'),
    cancelUploadBtn: $('cancelUploadBtn'),
    fileContainer: $('fileContainer'),
    emptyState: $('emptyState'),
    emptyTitle: $('emptyTitle'),
    emptyDesc: $('emptyDesc'),
    emptyActions: $('emptyActions'),
    selectionBar: $('selectionBar'),
    selectionCount: $('selectionCount'),
    selectionSize: $('selectionSize'),
    selectAllBtn: $('selectAllBtn'),
    downloadSelectedBtn: $('downloadSelectedBtn'),
    clearSelectionBtn: $('clearSelectionBtn'),
    dropOverlay: $('dropOverlay'),
    previewModal: $('previewModal'),
    previewTitle: $('previewTitle'),
    previewSub: $('previewSub'),
    previewStage: $('previewStage'),
    speedBar: $('speedBar'),
    speedBtns: Array.from(document.querySelectorAll('.speed-btn')),
    previewDownloadBtn: $('previewDownloadBtn'),
    copyStreamLinkBtn: $('copyStreamLinkBtn'),
    previewOpenBtn: $('previewOpenBtn'),
    previewTip: $('previewTip'),
    prevMediaBtn: $('prevMediaBtn'),
    nextMediaBtn: $('nextMediaBtn'),
    manageBar: $('manageBar'),
    renameItemBtn: $('renameItemBtn'),
    deleteItemBtn: $('deleteItemBtn'),
    folderModal: $('folderModal'),
    folderForm: $('folderForm'),
    folderNameInput: $('folderNameInput'),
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
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2700);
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
    check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  };

  const INLINE_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.bmp', '.svg']);
  const NON_SAFARI_VIDEO_EXTS = new Set(['.mkv', '.avi', '.wmv', '.flv']);

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    const isLight = state.theme === 'light';
    els.themeIconSun.classList.toggle('hidden', isLight);
    els.themeIconMoon.classList.toggle('hidden', !isLight);
    els.themeColorMeta.setAttribute('content', isLight ? '#f3f6fb' : '#0b0f19');
  }

  function applyViewMode() {
    const isList = state.view === 'list';
    els.fileContainer.className = isList ? 'file-list' : 'file-grid';
    els.viewIconList.classList.toggle('hidden', isList);
    els.viewIconGrid.classList.toggle('hidden', !isList);
  }

  function showSkeletons() {
    els.emptyState.classList.add('hidden');
    els.fileContainer.innerHTML = Array.from({ length: 6 }, () => '<div class="skeleton"></div>').join('');
  }

  function updateCategoryCounts(counts) {
    if (!counts) return;
    els.pillCounts.forEach((el) => {
      const key = el.dataset.count;
      const n = counts[key] ?? 0;
      el.textContent = n > 0 ? String(n) : '';
    });
  }

  function updateSelectionBar() {
    els.selectModeBtn.classList.toggle('active', state.selectMode);
    const showBar = state.selectMode;
    els.selectionBar.classList.toggle('hidden', !showBar);
    if (!showBar) return;

    const count = state.selected.size;
    let totalBytes = 0;
    for (const item of state.items) {
      if (state.selected.has(item.path) && !item.isDir) {
        totalBytes += item.size;
      }
    }
    els.selectionCount.textContent = `${count} selected`;
    els.selectionSize.textContent = totalBytes > 0 ? formatBytes(totalBytes) : (count > 0 ? 'Includes folder(s)' : 'Tap items to select');
    els.downloadSelectedBtn.disabled = count === 0;
    els.selectAllBtn.textContent = count > 0 && count === state.items.length ? 'Deselect all' : 'Select all';
  }

  function exitSelectMode() {
    state.selectMode = false;
    state.selected.clear();
    updateSelectionBar();
    document.querySelectorAll('.card.selected').forEach((c) => c.classList.remove('selected'));
    document.querySelectorAll('.select-check').forEach((c) => c.classList.add('hidden'));
  }

  function renderBreadcrumbs() {
    const showNav = Boolean(state.dir) || state.items.some((i) => !i.isDir);
    if (!state.dir) {
      els.breadcrumbs.innerHTML = '';
      if (showNav && state.items.length > 0 && !state.q && state.type === 'all') {
        els.navRow.classList.remove('hidden');
        els.breadcrumbs.innerHTML = `<span class="crumb current">Home</span>`;
        els.folderZipBtn.href = `/download-zip/`;
      } else {
        els.navRow.classList.add('hidden');
      }
      return;
    }

    const parts = state.dir.split('/').filter(Boolean);
    const html = [`<button class="crumb" type="button" data-dir="">Home</button>`];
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
    els.folderZipBtn.href = `/download-zip/${encodePath(state.dir)}`;
    els.navRow.classList.remove('hidden');
  }

  function renderFiles(stats, counts) {
    updateCategoryCounts(counts);

    const countParts = [];
    if (stats.totalFolders > 0) countParts.push(`${stats.totalFolders} folder${stats.totalFolders === 1 ? '' : 's'}`);
    countParts.push(`${stats.totalFiles} file${stats.totalFiles === 1 ? '' : 's'}`);
    if (stats.totalSize > 0) countParts.push(formatBytes(stats.totalSize));
    els.folderMeta.textContent = countParts.join(' · ');

    // Remove stale selected paths
    const validPaths = new Set(state.items.map((i) => i.path));
    for (const p of Array.from(state.selected)) {
      if (!validPaths.has(p)) state.selected.delete(p);
    }

    if (!state.items.length) {
      els.fileContainer.innerHTML = '';
      els.emptyState.classList.remove('hidden');
      els.emptyActions.innerHTML = '';
      if (state.q || state.type !== 'all') {
        els.emptyTitle.textContent = 'No matching files';
        els.emptyDesc.textContent = 'Try clearing your search or switching back to "All".';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'btn btn-sm';
        resetBtn.textContent = 'Reset filters';
        resetBtn.onclick = () => {
          state.q = '';
          state.type = 'all';
          els.searchInput.value = '';
          els.clearSearchBtn.classList.add('hidden');
          els.pills.forEach((p) => p.classList.toggle('active', p.dataset.type === 'all'));
          loadFiles();
        };
        els.emptyActions.appendChild(resetBtn);
      } else {
        els.emptyTitle.textContent = 'No files here yet';
        els.emptyDesc.textContent = state.info?.isLocal
          ? `Drop any videos or files into ${state.info.localPath} — they appear here automatically.`
          : 'Drop any videos or files into the shared folder on your PC — they appear here automatically.';
        if (state.info?.canOpenFolder) {
          const openBtn = document.createElement('button');
          openBtn.type = 'button';
          openBtn.className = 'btn btn-sm btn-primary';
          openBtn.textContent = 'Open folder on PC';
          openBtn.onclick = openHostFolder;
          els.emptyActions.appendChild(openBtn);
        }
      }
      updateSelectionBar();
      return;
    }

    els.emptyState.classList.add('hidden');
    state.previewable = state.items.filter((i) => !i.isDir);

    const html = state.items.map((item) => {
      const isSelected = state.selected.has(item.path);
      const checkHtml = `<span class="select-check ${state.selectMode ? '' : 'hidden'}">${ICONS.check}</span>`;

      if (item.isDir) {
        const countLabel = typeof item.itemCount === 'number'
          ? `${item.itemCount} item${item.itemCount === 1 ? '' : 's'}`
          : 'Open folder';
        const zipUrl = `/download-zip/${encodePath(item.path)}`;
        return `
          <article class="card ${isSelected ? 'selected' : ''}" data-card-path="${escapeHtml(item.path)}">
            ${checkHtml}
            <button class="card-main" type="button" data-open-dir="${escapeHtml(item.path)}">
              <div class="card-thumb cat-folder">
                ${ICONS.folder}
                <span class="type-badge">Folder</span>
              </div>
              <div class="card-body">
                <div class="card-title">${escapeHtml(item.name)}</div>
                <div class="card-sub">${escapeHtml(countLabel)}</div>
              </div>
            </button>
            <div class="card-actions">
              <a class="card-dl" href="${zipUrl}" target="_blank" rel="noopener" download="${escapeHtml(item.name)}.zip">
                ${ICONS.download}
                <span>ZIP</span>
              </a>
            </div>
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
        <article class="card ${isSelected ? 'selected' : ''}" data-card-path="${escapeHtml(item.path)}">
          ${checkHtml}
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
            <a class="card-dl" href="${dlUrl}" target="_blank" rel="noopener" download="${escapeHtml(item.name)}">
              ${ICONS.download}
              <span>Download</span>
            </a>
          </div>
        </article>
      `;
    });

    els.fileContainer.innerHTML = html.join('');
    updateSelectionBar();
  }

  function startLiveSync() {
    if (state.eventSource) {
      state.eventSource.close();
      state.eventSource = null;
    }
    if (!window.EventSource) return;

    const es = new EventSource('/api/events');
    state.eventSource = es;

    es.addEventListener('connected', () => {
      els.liveDot.classList.remove('hidden');
    });
    es.addEventListener('change', () => {
      if (!state.uploading) {
        loadFiles({ silent: true });
      }
    });
    es.onerror = () => {
      els.liveDot.classList.add('hidden');
    };
  }

  async function openHostFolder() {
    try {
      const res = await fetch('/api/open-folder', { method: 'POST' });
      if (!res.ok) throw new Error();
      showToast('Opened folder in File Explorer');
    } catch {
      showToast('Could not open folder');
    }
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
    els.newFolderBtn.classList.toggle('hidden', !data.allowUpload);
    els.menuNewFolder.classList.toggle('hidden', !data.allowUpload);

    const hasLan = Array.isArray(data.lanUrls) && data.lanUrls.length > 0;
    els.qrBtn.classList.toggle('hidden', !hasLan);
    els.menuQr.classList.toggle('hidden', !hasLan);

    if (data.isLocal && data.localPath) {
      els.localPathText.textContent = data.localPath;
      els.openFolderBtn.classList.toggle('hidden', !data.canOpenFolder);
      els.bannerQrBtn.classList.toggle('hidden', !hasLan);
      if (data.diskFreeBytes) {
        const free = formatBytes(data.diskFreeBytes);
        const total = data.diskTotalBytes ? ` of ${formatBytes(data.diskTotalBytes)}` : '';
        els.diskSpaceText.textContent = `${free} free${total} on this drive`;
        els.diskSpaceText.classList.remove('hidden');
      } else {
        els.diskSpaceText.classList.add('hidden');
      }
      els.localBanner.classList.remove('hidden');
    } else {
      els.localBanner.classList.add('hidden');
    }

    startLiveSync();
    return true;
  }

  async function loadFiles({ silent = false } = {}) {
    if (!state.loadedOnce && !silent) {
      showSkeletons();
    }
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
    state.loadedOnce = true;
    state.items = data.items || [];
    renderBreadcrumbs();
    renderFiles(
      data.stats || { totalFiles: 0, totalFolders: 0, totalSize: 0 },
      data.counts || { all: 0, video: 0, image: 0, audio: 0, doc: 0, other: 0 }
    );
  }

  function applyPlaybackSpeed(rate) {
    state.playbackRate = rate;
    els.speedBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.speed) === rate));
    if (state.activeMediaEl) {
      state.activeMediaEl.playbackRate = rate;
    }
  }

  async function openPreview(item) {
    const idx = state.previewable.findIndex((i) => i.path === item.path);
    state.previewIndex = idx;
    state.activePreviewItem = item;
    state.activeMediaEl = null;

    const encoded = encodePath(item.path);
    const streamUrl = `/stream/${encoded}`;
    const dlUrl = `/download/${encoded}`;

    const posLabel = idx >= 0 ? ` · ${idx + 1} / ${state.previewable.length}` : '';
    els.previewTitle.textContent = item.name;
    els.previewSub.textContent = `${formatBytes(item.size)} · ${formatDate(item.mtime)}${posLabel}`;
    els.previewDownloadBtn.href = dlUrl;
    els.previewDownloadBtn.setAttribute('download', item.name);
    els.previewOpenBtn.href = streamUrl;
    els.previewOpenBtn.classList.toggle('hidden', isIosStandalone);

    const showSpeed = item.category === 'video' || item.category === 'audio';
    els.speedBar.classList.toggle('hidden', !showSpeed);

    if (item.category === 'video' && NON_SAFARI_VIDEO_EXTS.has(item.ext)) {
      els.previewTip.innerHTML = `Safari may not decode <strong>${escapeHtml(item.ext.toUpperCase())}</strong> natively. Tap <strong>Copy link</strong> and paste into <strong>VLC</strong> or <strong>Infuse</strong> on iPhone, or tap <strong>Download</strong>.`;
      els.previewTip.classList.remove('hidden');
    } else if (item.category === 'video') {
      els.previewTip.innerHTML = `iPhone tip: after tapping <strong>Download</strong>, open in <strong>Files</strong> &rarr; <strong>Share</strong> &rarr; <strong>Save Video</strong>. Swipe left/right to jump between files.`;
      els.previewTip.classList.remove('hidden');
    } else {
      els.previewTip.classList.add('hidden');
    }

    const canRename = Boolean(state.info?.allowRename);
    const canDelete = Boolean(state.info?.allowDelete);
    els.renameItemBtn.classList.toggle('hidden', !canRename);
    els.deleteItemBtn.classList.toggle('hidden', !canDelete);
    els.manageBar.classList.toggle('hidden', !canRename && !canDelete);

    els.prevMediaBtn.disabled = idx <= 0;
    els.nextMediaBtn.disabled = idx < 0 || idx >= state.previewable.length - 1;

    els.previewStage.innerHTML = '';
    if (item.category === 'video') {
      const video = document.createElement('video');
      video.src = streamUrl;
      video.controls = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.preload = 'metadata';
      video.autoplay = true;
      video.playbackRate = state.playbackRate;
      video.onerror = () => {
        els.previewStage.innerHTML = `<div class="preview-fallback"><p>Your browser can't stream <strong>${escapeHtml(item.ext)}</strong> inline.</p><p>Tap <strong>Copy link</strong> (open in VLC/Infuse) or <strong>Download</strong>.</p></div>`;
      };
      state.activeMediaEl = video;
      els.previewStage.appendChild(video);
    } else if (item.category === 'image' && INLINE_IMAGE_EXTS.has(item.ext)) {
      const img = document.createElement('img');
      img.src = streamUrl;
      img.alt = item.name;
      img.title = 'Tap to zoom';
      img.onclick = () => img.classList.toggle('zoomed');
      els.previewStage.appendChild(img);
    } else if (item.category === 'audio') {
      const audio = document.createElement('audio');
      audio.src = streamUrl;
      audio.controls = true;
      audio.autoplay = true;
      audio.playbackRate = state.playbackRate;
      state.activeMediaEl = audio;
      els.previewStage.appendChild(audio);
    } else if (item.textPreview) {
      const pre = document.createElement('pre');
      pre.textContent = 'Loading preview…';
      els.previewStage.appendChild(pre);
      try {
        const res = await fetch(`/api/text/${encoded}`);
        if (!res.ok) throw new Error();
        const data = await res.json();
        pre.textContent = data.content;
      } catch {
        els.previewStage.innerHTML = `<div class="preview-fallback"><p>Could not load text preview. Tap <strong>Download</strong> instead.</p></div>`;
      }
    } else if (item.ext === '.pdf') {
      const iframe = document.createElement('iframe');
      iframe.src = streamUrl;
      iframe.style.width = '100%';
      iframe.style.height = '58vh';
      iframe.style.border = 'none';
      els.previewStage.appendChild(iframe);
    } else {
      els.previewStage.innerHTML = `<div class="preview-fallback"><p>No inline preview for <strong>${escapeHtml(item.ext || 'this file')}</strong>.</p><p>Tap <strong>Download</strong> to save it directly to your iPhone.</p></div>`;
    }

    els.previewModal.classList.remove('hidden');
  }

  function closeModal(id) {
    const modal = $(id);
    if (!modal) return;
    modal.classList.add('hidden');
    if (id === 'previewModal') {
      els.previewStage.innerHTML = '';
      state.activeMediaEl = null;
      state.activePreviewItem = null;
    }
  }

  function openQrModal() {
    const urls = state.info?.lanUrls || [];
    const list = [...urls];
    if (state.info?.mdnsUrl) {
      list.push({ url: state.info.mdnsUrl, interface: 'Friendly local name (mDNS)' });
    }
    if (!list.length) {
      showToast('Connect this PC to Wi-Fi first');
      return;
    }
    const primary = list[0].url;
    if (state.info.hasQr) {
      els.qrImage.src = `/api/qr?url=${encodeURIComponent(primary)}`;
      els.qrImage.parentElement.classList.remove('hidden');
    } else {
      els.qrImage.parentElement.classList.add('hidden');
    }

    els.urlList.innerHTML = list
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

  async function copyText(text, label = 'Copied!') {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(label);
    }
  }

  function uploadSingleFile(file, index, total, aggregate) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      state.uploadXhr = xhr;
      const params = new URLSearchParams({ dir: state.dir, filename: file.name });
      xhr.open('POST', `/upload?${params.toString()}`);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');

      xhr.upload.onprogress = (ev) => {
        if (!ev.lengthComputable) return;
        const doneBytes = aggregate.completedBytes + ev.loaded;
        const pct = Math.min(100, Math.round((doneBytes / Math.max(1, aggregate.totalBytes)) * 100));
        const elapsedSec = Math.max(0.25, (performance.now() - aggregate.startTime) / 1000);
        const speedMB = (doneBytes / (1024 * 1024)) / elapsedSec;
        const remainingSec = speedMB > 0.01 ? Math.max(0, (aggregate.totalBytes - doneBytes) / (speedMB * 1024 * 1024)) : 0;

        els.uploadLabel.textContent = total > 1
          ? `Uploading ${index + 1}/${total}: ${file.name}`
          : `Uploading: ${file.name}`;
        els.uploadPct.textContent = `${pct}%`;
        els.uploadSpeed.textContent = remainingSec >= 2
          ? `${speedMB.toFixed(1)} MB/s · ~${Math.ceil(remainingSec)}s`
          : `${speedMB.toFixed(1)} MB/s`;
        els.uploadFill.style.width = `${pct}%`;
      };

      xhr.onload = () => {
        state.uploadXhr = null;
        if (xhr.status >= 200 && xhr.status < 300) {
          aggregate.completedBytes += file.size;
          resolve();
        } else {
          let msg = 'Upload failed';
          try { msg = JSON.parse(xhr.responseText).error || msg; } catch {}
          reject(new Error(msg));
        }
      };
      xhr.onabort = () => {
        state.uploadXhr = null;
        reject(new Error('ABORTED'));
      };
      xhr.onerror = () => {
        state.uploadXhr = null;
        reject(new Error('Network error during upload'));
      };
      xhr.send(file);
    });
  }

  async function handleUploads(fileList) {
    if (!state.info?.allowUpload || state.uploading) return;
    const files = Array.from(fileList || []);
    if (!files.length) return;

    state.uploading = true;
    state.uploadCancelled = false;
    els.uploadProgress.classList.remove('hidden');
    els.uploadFill.style.width = '0%';
    els.uploadSpeed.textContent = '';

    const aggregate = {
      completedBytes: 0,
      totalBytes: files.reduce((sum, f) => sum + (f.size || 0), 0),
      startTime: performance.now(),
    };
    let uploaded = 0;

    try {
      for (let i = 0; i < files.length; i++) {
        if (state.uploadCancelled) break;
        await uploadSingleFile(files[i], i, files.length, aggregate);
        uploaded++;
      }
      if (state.uploadCancelled) {
        showToast(uploaded > 0 ? `Cancelled (saved ${uploaded} file${uploaded === 1 ? '' : 's'})` : 'Upload cancelled');
      } else {
        showToast(`Saved ${uploaded} file${uploaded === 1 ? '' : 's'} to PC`);
      }
      await loadFiles({ silent: true });
    } catch (err) {
      if (err.message === 'ABORTED') {
        showToast(uploaded > 0 ? `Cancelled (saved ${uploaded} file${uploaded === 1 ? '' : 's'})` : 'Upload cancelled');
      } else {
        showToast(err.message || 'Upload failed');
      }
      if (uploaded > 0) await loadFiles({ silent: true });
    } finally {
      state.uploading = false;
      state.uploadXhr = null;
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
    exitSelectMode();
    loadFiles();
  });

  els.refreshBtn.addEventListener('click', async () => {
    els.refreshBtn.classList.add('spinning');
    try {
      await loadFiles({ silent: true });
      showToast('Folder refreshed');
    } finally {
      setTimeout(() => els.refreshBtn.classList.remove('spinning'), 350);
    }
  });

  els.themeBtn.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('phonedrop_theme', state.theme);
    applyTheme();
  });

  els.qrBtn.addEventListener('click', openQrModal);
  els.bannerQrBtn.addEventListener('click', openQrModal);
  els.openFolderBtn.addEventListener('click', openHostFolder);
  els.helpBtn.addEventListener('click', () => els.helpModal.classList.remove('hidden'));

  // Mobile "More" menu
  function closeMoreMenu() {
    els.moreMenu.classList.add('hidden');
    els.moreMenuBtn.setAttribute('aria-expanded', 'false');
  }
  els.moreMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = els.moreMenu.classList.toggle('hidden');
    els.moreMenuBtn.setAttribute('aria-expanded', String(!isHidden));
  });
  els.menuNewFolder.addEventListener('click', () => {
    closeMoreMenu();
    els.newFolderBtn.click();
  });
  els.menuQr.addEventListener('click', () => {
    closeMoreMenu();
    openQrModal();
  });
  els.menuTheme.addEventListener('click', () => {
    closeMoreMenu();
    els.themeBtn.click();
  });
  els.menuHelp.addEventListener('click', () => {
    closeMoreMenu();
    els.helpModal.classList.remove('hidden');
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.more-wrap')) closeMoreMenu();
  });
  els.copyPathBtn.addEventListener('click', () => {
    if (state.info?.localPath) copyText(state.info.localPath, 'Folder path copied!');
  });

  els.newFolderBtn.addEventListener('click', () => {
    els.folderNameInput.value = '';
    els.folderModal.classList.remove('hidden');
    setTimeout(() => els.folderNameInput.focus(), 50);
  });

  els.folderForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = els.folderNameInput.value.trim();
    if (!name) return;
    const res = await fetch('/api/mkdir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir: state.dir, name }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error || 'Could not create folder');
      return;
    }
    closeModal('folderModal');
    showToast(`Created folder "${data.name}"`);
    await loadFiles({ silent: true });
  });

  els.uploadBtn.addEventListener('click', () => els.fileInput.click());
  els.fileInput.addEventListener('change', (e) => handleUploads(e.target.files));
  els.cancelUploadBtn.addEventListener('click', () => {
    state.uploadCancelled = true;
    if (state.uploadXhr) state.uploadXhr.abort();
  });

  els.selectModeBtn.addEventListener('click', () => {
    if (state.selectMode) {
      exitSelectMode();
      return;
    }
    state.selectMode = true;
    document.querySelectorAll('.select-check').forEach((c) => c.classList.remove('hidden'));
    updateSelectionBar();
  });

  els.selectAllBtn.addEventListener('click', () => {
    if (state.selected.size === state.items.length) {
      state.selected.clear();
      document.querySelectorAll('.card.selected').forEach((c) => c.classList.remove('selected'));
    } else {
      state.items.forEach((i) => state.selected.add(i.path));
      document.querySelectorAll('.card').forEach((c) => c.classList.add('selected'));
    }
    updateSelectionBar();
  });

  els.clearSelectionBtn.addEventListener('click', exitSelectMode);

  els.downloadSelectedBtn.addEventListener('click', () => {
    if (!state.selected.size) return;
    const params = new URLSearchParams();
    for (const p of state.selected) params.append('path', p);
    const label = state.dir ? state.dir.split('/').pop() : 'PhoneDrop-selected';
    params.set('name', label);
    const a = document.createElement('a');
    a.href = `/api/zip?${params.toString()}`;
    a.target = '_blank';
    a.rel = 'noopener';
    a.download = `${label}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`Downloading ${state.selected.size} item${state.selected.size === 1 ? '' : 's'} as ZIP`);
  });

  let searchTimer = null;
  els.searchInput.addEventListener('input', () => {
    state.q = els.searchInput.value;
    els.clearSearchBtn.classList.toggle('hidden', !state.q);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadFiles({ silent: true }), 180);
  });

  els.clearSearchBtn.addEventListener('click', () => {
    state.q = '';
    els.searchInput.value = '';
    els.clearSearchBtn.classList.add('hidden');
    loadFiles({ silent: true });
  });

  els.sortSelect.value = state.sort;
  els.sortSelect.addEventListener('change', () => {
    state.sort = els.sortSelect.value;
    localStorage.setItem('phonedrop_sort', state.sort);
    loadFiles({ silent: true });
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
      loadFiles({ silent: true });
    });
  });

  els.breadcrumbs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-dir]');
    if (!btn) return;
    state.dir = btn.dataset.dir;
    exitSelectMode();
    loadFiles();
  });

  els.fileContainer.addEventListener('click', (e) => {
    const card = e.target.closest('.card[data-card-path]');
    if (state.selectMode && card) {
      e.preventDefault();
      const p = card.dataset.cardPath;
      if (state.selected.has(p)) {
        state.selected.delete(p);
        card.classList.remove('selected');
      } else {
        state.selected.add(p);
        card.classList.add('selected');
      }
      updateSelectionBar();
      return;
    }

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

  els.speedBtns.forEach((btn) => {
    btn.addEventListener('click', () => applyPlaybackSpeed(Number(btn.dataset.speed)));
  });

  els.copyStreamLinkBtn.addEventListener('click', () => {
    if (!state.activePreviewItem) return;
    const url = `${location.origin}/stream/${encodePath(state.activePreviewItem.path)}`;
    copyText(url, 'Direct link copied (paste in VLC / Infuse)');
  });

  els.renameItemBtn.addEventListener('click', async () => {
    const item = state.activePreviewItem;
    if (!item || !state.info?.allowRename) return;
    const newName = window.prompt('Enter new name:', item.name);
    if (!newName || newName.trim() === item.name) return;
    const res = await fetch('/api/rename', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: item.path, newName: newName.trim() }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error || 'Rename failed');
      return;
    }
    showToast(`Renamed to "${data.name}"`);
    closeModal('previewModal');
    loadFiles({ silent: true });
  });

  els.deleteItemBtn.addEventListener('click', async () => {
    const item = state.activePreviewItem;
    if (!item || !state.info?.allowDelete) return;
    if (!window.confirm(`Permanently delete "${item.name}" from your PC?`)) return;
    const res = await fetch('/api/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: item.path }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error || 'Delete failed');
      return;
    }
    showToast(`Deleted "${item.name}"`);
    closeModal('previewModal');
    loadFiles({ silent: true });
  });

  // Swipe left/right inside preview modal on iPhone
  let touchStartX = null;
  let touchStartY = null;
  els.previewStage.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const img = els.previewStage.querySelector('img.zoomed');
    if (img) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });
  els.previewStage.addEventListener('touchend', (e) => {
    if (touchStartX === null || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    touchStartX = null;
    touchStartY = null;
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0 && !els.nextMediaBtn.disabled) els.nextMediaBtn.click();
      if (dx > 0 && !els.prevMediaBtn.disabled) els.prevMediaBtn.click();
    }
  }, { passive: true });

  document.addEventListener('click', (e) => {
    const closeTarget = e.target.closest('[data-close]');
    if (closeTarget) {
      closeModal(closeTarget.dataset.close);
      return;
    }
    const copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) copyText(copyBtn.dataset.copy);
  });

  document.addEventListener('keydown', (e) => {
    const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (e.key === 'Escape') {
      closeModal('previewModal');
      closeModal('qrModal');
      closeModal('helpModal');
      closeModal('folderModal');
      return;
    }
    if (!els.previewModal.classList.contains('hidden')) {
      if (e.key === 'ArrowLeft' && !els.prevMediaBtn.disabled) els.prevMediaBtn.click();
      if (e.key === 'ArrowRight' && !els.nextMediaBtn.disabled) els.nextMediaBtn.click();
      if (e.key === ' ' && state.activeMediaEl && !inInput) {
        e.preventDefault();
        if (state.activeMediaEl.paused) state.activeMediaEl.play();
        else state.activeMediaEl.pause();
      }
      if ((e.key === 'f' || e.key === 'F') && state.activeMediaEl?.requestFullscreen && !inInput) {
        state.activeMediaEl.requestFullscreen().catch(() => {});
      }
      return;
    }
    if (e.key === '/' && !inInput) {
      e.preventDefault();
      els.searchInput.focus();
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

  // Detect legacy iOS full-screen Home Screen icon (apple-mobile-web-app-capable)
  const isIosStandalone = window.navigator.standalone === true;
  if (isIosStandalone && els.standaloneNotice) {
    els.standaloneNotice.classList.remove('hidden');
    els.dismissNoticeBtn?.addEventListener('click', () => {
      els.standaloneNotice.classList.add('hidden');
    });
  }

  // Init
  applyTheme();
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
