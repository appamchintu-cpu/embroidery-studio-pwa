import {
  saveRootHandle,
  getRootHandle,
  putDesignIndex,
  deleteDesignIndex,
  replaceAllDesignsIndex,
  getAllDesignsIndex
} from './db.js';
import {
  isFileSystemAccessSupported,
  pickRootFolder,
  verifyPermission,
  sanitizeCode,
  saveDesignToFolder,
  updateDesignMetadata,
  collectDesignZipEntries,
  importZipEntriesToFolder,
  readDesignFile,
  deleteDesignFolder,
  scanRootFolder
} from './fs.js';
import { buildZipBlob, parseZipBlob } from './zip.js';

const state = {
  rootHandle: null,
  hasPermission: false,
  designs: [],
  section: 'all', // 'all' | 'social' | 'catalog'
  socialFilter: 'ready', // 'ready' | 'posted'
  activeCategory: 'All',
  sortOrder: 'newest', // 'newest' | 'oldest'
  searchQuery: '',
  selectMode: false,
  selectedCodes: new Set(),
  currentDetailCode: null,
  editingRecord: null,
  pendingRefFile: null,
  pendingCompFiles: [],
  removeCompNames: [],
  activeObjectUrls: new Set()
};

const els = {
  appTitle: document.getElementById('app-title'),
  btnTheme: document.getElementById('btn-theme'),
  iconThemeMoon: document.getElementById('icon-theme-moon'),
  iconThemeSun: document.getElementById('icon-theme-sun'),
  shopHeaderActions: document.getElementById('shop-header-actions'),
  customerHeaderActions: document.getElementById('customer-header-actions'),
  btnExitCustomer: document.getElementById('btn-exit-customer'),
  btnBackup: document.getElementById('btn-backup'),
  btnFolder: document.getElementById('btn-folder'),
  btnSetupFolder: document.getElementById('btn-setup-folder'),
  btnRescan: document.getElementById('btn-rescan'),
  folderStatus: document.getElementById('folder-status'),
  folderDot: document.getElementById('folder-dot'),
  folderStatusText: document.getElementById('folder-status-text'),
  unsupportedBanner: document.getElementById('unsupported-banner'),
  unsupportedMsg: document.getElementById('unsupported-msg'),
  setupCard: document.getElementById('setup-card'),
  viewBrowse: document.getElementById('view-browse'),
  viewUpload: document.getElementById('view-upload'),
  viewDetail: document.getElementById('view-detail'),
  viewBackup: document.getElementById('view-backup'),
  socialSubnav: document.getElementById('social-subnav'),
  socialTabReady: document.getElementById('social-tab-ready'),
  socialTabPosted: document.getElementById('social-tab-posted'),
  bottomNav: document.getElementById('bottom-nav'),
  navAll: document.getElementById('nav-all'),
  navSocial: document.getElementById('nav-social'),
  navCatalog: document.getElementById('nav-catalog'),
  navUpload: document.getElementById('nav-upload'),
  searchInput: document.getElementById('search-input'),
  btnSelectMode: document.getElementById('btn-select-mode'),
  selectionBar: document.getElementById('selection-bar'),
  selectionCount: document.getElementById('selection-count'),
  btnClearSelection: document.getElementById('btn-clear-selection'),
  btnInstagramSelected: document.getElementById('btn-instagram-selected'),
  btnShareSelected: document.getElementById('btn-share-selected'),
  categoryChips: document.getElementById('category-chips'),
  sortNewest: document.getElementById('sort-newest'),
  sortOldest: document.getElementById('sort-oldest'),
  categorySuggestions: document.getElementById('category-suggestions'),
  designCount: document.getElementById('design-count'),
  designGrid: document.getElementById('design-grid'),
  emptyState: document.getElementById('empty-state'),
  formTitle: document.getElementById('form-title'),
  designForm: document.getElementById('design-form'),
  inputCode: document.getElementById('input-code'),
  inputName: document.getElementById('input-name'),
  inputCat1: document.getElementById('input-cat1'),
  inputCat2: document.getElementById('input-cat2'),
  inputNotes: document.getElementById('input-notes'),
  refCamera: document.getElementById('ref-camera'),
  refGallery: document.getElementById('ref-gallery'),
  compCamera: document.getElementById('comp-camera'),
  compGallery: document.getElementById('comp-gallery'),
  refPreview: document.getElementById('ref-preview'),
  compPreview: document.getElementById('comp-preview'),
  uploadStatus: document.getElementById('upload-status'),
  btnCancelUpload: document.getElementById('btn-cancel-upload'),
  btnSaveDesign: document.getElementById('btn-save-design'),
  btnBack: document.getElementById('btn-back'),
  detailActionsShop: document.getElementById('detail-actions-shop'),
  detailActionsCustomer: document.getElementById('detail-actions-customer'),
  btnShareInstagram: document.getElementById('btn-share-instagram'),
  btnShareDesign: document.getElementById('btn-share-design'),
  btnExportOne: document.getElementById('btn-export-one'),
  btnEdit: document.getElementById('btn-edit'),
  btnDelete: document.getElementById('btn-delete'),
  btnCustomerShare: document.getElementById('btn-customer-share'),
  detailContent: document.getElementById('detail-content'),
  btnCloseBackup: document.getElementById('btn-close-backup'),
  btnExportAll: document.getElementById('btn-export-all'),
  inputImportZip: document.getElementById('input-import-zip'),
  backupStatus: document.getElementById('backup-status')
};

function trackUrl(blob) {
  const url = URL.createObjectURL(blob);
  state.activeObjectUrls.add(url);
  return url;
}

function revokeAllUrls() {
  for (const url of state.activeObjectUrls) {
    URL.revokeObjectURL(url);
  }
  state.activeObjectUrls.clear();
}

function showView(name) {
  revokeAllUrls();
  els.viewBrowse.classList.toggle('hidden', name !== 'browse');
  els.viewUpload.classList.toggle('hidden', name !== 'upload');
  els.viewDetail.classList.toggle('hidden', name !== 'detail');
  els.viewBackup.classList.toggle('hidden', name !== 'backup');

  const isCustomer = state.section === 'catalog';
  els.appTitle.textContent = isCustomer ? 'Embroidery Catalog' : 'Embroidery Studio';
  els.shopHeaderActions.classList.toggle('hidden', isCustomer);
  els.customerHeaderActions.classList.toggle('hidden', !isCustomer);
  els.folderStatus.classList.toggle('hidden', isCustomer);
  els.bottomNav.classList.toggle('hidden', !state.rootHandle || isCustomer);

  els.navAll.classList.toggle('active', (name === 'browse' || name === 'detail') && state.section === 'all');
  els.navSocial.classList.toggle('active', (name === 'browse' || name === 'detail') && state.section === 'social');
  els.navCatalog.classList.toggle('active', isCustomer);
  els.navUpload.classList.toggle('active', name === 'upload');
}

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  els.iconThemeMoon.classList.toggle('hidden', isDark);
  els.iconThemeSun.classList.toggle('hidden', !isDark);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', isDark ? '#17151A' : '#E83E78');
}

function initTheme() {
  const saved = localStorage.getItem('embroidery-theme') || 'light';
  applyTheme(saved);
}

function updateFolderUI() {
  if (!state.rootHandle) {
    els.folderDot.className = 'status-dot';
    els.folderStatusText.textContent = 'No phone folder connected yet.';
    els.btnFolder.textContent = 'Connect';
    els.btnRescan.classList.add('hidden');
    els.btnBackup.classList.add('hidden');
    els.setupCard.classList.remove('hidden');
    els.bottomNav.classList.add('hidden');
    return;
  }

  if (!state.hasPermission) {
    els.folderDot.className = 'status-dot pending';
    els.folderStatusText.textContent = `Folder "${state.rootHandle.name}" needs reconnect permission.`;
    els.btnFolder.textContent = 'Reconnect';
    els.btnRescan.classList.add('hidden');
    els.btnBackup.classList.add('hidden');
    els.setupCard.classList.add('hidden');
    els.bottomNav.classList.remove('hidden');
    return;
  }

  els.folderDot.className = 'status-dot connected';
  els.folderStatusText.textContent = `Connected to phone folder: ${state.rootHandle.name}`;
  els.btnFolder.textContent = 'Folder';
  els.btnRescan.classList.remove('hidden');
  els.btnBackup.classList.remove('hidden');
  els.setupCard.classList.add('hidden');
  if (state.section !== 'catalog') {
    els.bottomNav.classList.remove('hidden');
  }
}

async function handleConnectOrReconnect(forceNewPicker = false) {
  try {
    if (!forceNewPicker && state.rootHandle && !state.hasPermission) {
      const ok = await verifyPermission(state.rootHandle, true);
      state.hasPermission = ok;
      updateFolderUI();
      if (ok) await rescanAndRender();
      return;
    }

    const handle = await pickRootFolder();
    state.rootHandle = handle;
    state.hasPermission = true;
    await saveRootHandle(handle);
    updateFolderUI();
    showView('browse');
    await rescanAndRender();
  } catch (err) {
    if (err?.name !== 'AbortError') {
      alert(`Could not access folder: ${err.message}`);
    }
  }
}

async function rescanAndRender() {
  if (!state.rootHandle || !state.hasPermission) return;
  const scanned = await scanRootFolder(state.rootHandle);
  await replaceAllDesignsIndex(scanned);
  state.designs = scanned;
  renderBrowse();
  if (scanned.skippedFolders?.length) {
    els.folderStatusText.textContent = `Connected: ${state.rootHandle.name} (${scanned.skippedFolders.length} folder(s) had invalid design.json)`;
  }
}

function getAllCategories() {
  const set = new Set();
  for (const d of state.designs) {
    for (const c of d.categories || []) {
      if (c) set.add(c);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function renderCategories() {
  const cats = getAllCategories();
  els.categorySuggestions.innerHTML = cats
    .map((c) => `<option value="${escapeHtml(c)}"></option>`)
    .join('');

  const allChips = ['All', ...cats];
  els.categoryChips.innerHTML = '';
  for (const cat of allChips) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `chip ${state.activeCategory === cat ? 'active' : ''}`;
    btn.textContent = cat;
    btn.addEventListener('click', () => {
      state.activeCategory = cat;
      renderBrowse();
    });
    els.categoryChips.appendChild(btn);
  }
}

const thumbObserver = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const thumbWrap = entry.target;
      thumbObserver.unobserve(thumbWrap);
      loadThumbnailIntoWrap(thumbWrap);
    }
  },
  { rootMargin: '150px' }
);

async function loadThumbnailIntoWrap(thumbWrap) {
  const { code, thumb, fallback } = thumbWrap.dataset;
  const img = thumbWrap.querySelector('img');
  const placeholder = thumbWrap.querySelector('.thumb-placeholder');
  if (!state.rootHandle || !state.hasPermission || !img) {
    if (placeholder) placeholder.textContent = 'Reconnect folder';
    return;
  }

  let file = thumb ? await readDesignFile(state.rootHandle, code, thumb) : null;
  if (!file && fallback && fallback !== thumb) {
    file = await readDesignFile(state.rootHandle, code, fallback);
  }

  if (!file) {
    if (placeholder) placeholder.textContent = 'No photo';
    return;
  }

  img.onload = () => {
    img.classList.remove('hidden');
    if (placeholder) placeholder.remove();
  };
  img.onerror = () => {
    if (placeholder) placeholder.textContent = 'Preview error';
  };
  img.src = trackUrl(file);
}

function getSectionDesigns() {
  if (state.section === 'social') {
    return state.designs.filter((d) =>
      state.socialFilter === 'posted' ? Boolean(d.socialPosted) : !d.socialPosted
    );
  }
  return state.designs;
}

function getFilteredSortedDesigns() {
  const q = state.searchQuery.trim().toLowerCase();
  const baseList = getSectionDesigns();
  return baseList
    .filter((d) => {
      const matchesCat =
        state.activeCategory === 'All' ||
        (d.categories || []).includes(state.activeCategory);
      const matchesQuery =
        !q ||
        d.code.toLowerCase().includes(q) ||
        (d.name || '').toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    })
    .sort((a, b) => {
      const da = a.updatedAt || a.createdAt || '';
      const db = b.updatedAt || b.createdAt || '';
      const cmp = state.sortOrder === 'oldest' ? da.localeCompare(db) : db.localeCompare(da);
      return cmp !== 0 ? cmp : a.code.localeCompare(b.code);
    });
}

function renderBrowse() {
  els.socialSubnav.classList.toggle('hidden', state.section !== 'social');
  els.socialTabReady.classList.toggle('active', state.socialFilter === 'ready');
  els.socialTabPosted.classList.toggle('active', state.socialFilter === 'posted');

  renderCategories();

  const filtered = getFilteredSortedDesigns();

  els.sortNewest.classList.toggle('active', state.sortOrder === 'newest');
  els.sortOldest.classList.toggle('active', state.sortOrder === 'oldest');

  els.designCount.textContent = `${filtered.length} design${filtered.length === 1 ? '' : 's'}`;
  els.btnSelectMode.textContent = state.selectMode ? 'Done' : 'Select';
  els.btnSelectMode.classList.toggle('btn-primary', state.selectMode);
  els.btnSelectMode.classList.toggle('btn-outline', !state.selectMode);
  els.selectionBar.classList.toggle('hidden', !state.selectMode);
  els.selectionCount.textContent = `${state.selectedCodes.size} selected`;
  els.btnInstagramSelected.disabled = state.selectedCodes.size === 0;
  els.btnShareSelected.disabled = state.selectedCodes.size === 0;

  els.designGrid.innerHTML = '';
  els.emptyState.classList.toggle('hidden', filtered.length > 0);

  for (const d of filtered) {
    const isSelected = state.selectedCodes.has(d.code);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `design-card ${state.selectMode && isSelected ? 'selected' : ''}`;

    let longPressTimer = null;
    let suppressNextClick = false;
    let startX = 0;
    let startY = 0;

    card.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      startX = e.clientX;
      startY = e.clientY;
      longPressTimer = setTimeout(() => {
        longPressTimer = null;
        suppressNextClick = true;
        state.selectMode = true;
        state.selectedCodes.add(d.code);
        navigator.vibrate?.(20);
        renderBrowse();
      }, 450);
    });

    card.addEventListener('pointermove', (e) => {
      if (!longPressTimer) return;
      if (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    });

    const cancelPress = () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };
    card.addEventListener('pointerup', cancelPress);
    card.addEventListener('pointercancel', cancelPress);
    card.addEventListener('contextmenu', (e) => e.preventDefault());

    card.addEventListener('click', () => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      if (state.selectMode) {
        if (state.selectedCodes.has(d.code)) {
          state.selectedCodes.delete(d.code);
        } else {
          state.selectedCodes.add(d.code);
        }
        renderBrowse();
        return;
      }
      openDetail(d.code);
    });

    if (state.selectMode) {
      const badge = document.createElement('span');
      badge.className = 'select-badge';
      badge.textContent = isSelected ? '✓' : '';
      card.appendChild(badge);
    }

    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'thumb-wrap';

    const fallbackName = d.referenceFile || d.completedFiles?.[0] || '';
    const thumbName = d.thumbnailFile || fallbackName;
    if (thumbName && state.hasPermission) {
      const img = document.createElement('img');
      img.alt = d.code;
      img.className = 'hidden';
      const ph = document.createElement('span');
      ph.className = 'thumb-placeholder';
      ph.textContent = 'Loading...';
      thumbWrap.dataset.code = d.code;
      thumbWrap.dataset.thumb = thumbName;
      thumbWrap.dataset.fallback = fallbackName;
      thumbWrap.append(img, ph);
      thumbObserver.observe(thumbWrap);
    } else {
      const ph = document.createElement('span');
      ph.className = 'thumb-placeholder';
      ph.textContent = state.hasPermission ? 'No photo' : 'Reconnect folder';
      thumbWrap.appendChild(ph);
    }

    const body = document.createElement('div');
    body.className = 'card-body';
    const socialIndicator =
      state.section === 'social'
        ? `<span class="card-status"><span class="card-status-dot ${d.socialPosted ? 'posted' : ''}"></span>${d.socialPosted ? 'Posted' : 'Ready'}</span>`
        : '';
    const catPills = (d.categories || [])
      .map((c) => `<span class="cat-pill">${escapeHtml(c)}</span>`)
      .join('');
    body.innerHTML = `
      <div class="card-top">
        <div class="card-code">${escapeHtml(d.code)}</div>
        ${socialIndicator}
      </div>
      ${d.name ? `<div class="card-name">${escapeHtml(d.name)}</div>` : ''}
      <div class="card-cats">${catPills}</div>
    `;

    card.append(thumbWrap, body);
    els.designGrid.appendChild(card);
  }
}

async function openDetail(code) {
  const record = state.designs.find((d) => d.code === code);
  if (!record) return;

  state.currentDetailCode = code;
  const isCustomer = state.section === 'catalog';
  showView('detail');

  els.detailActionsShop.classList.toggle('hidden', isCustomer);
  els.detailActionsCustomer.classList.toggle('hidden', !isCustomer);

  els.detailContent.innerHTML = `
    <div class="detail-meta">
      <h2 class="detail-code">${escapeHtml(record.code)}</h2>
      ${record.name ? `<p class="detail-name">${escapeHtml(record.name)}</p>` : ''}
      <div class="detail-tags">
        ${(record.categories || []).map((c) => `<span class="tag">${escapeHtml(c)}</span>`).join('')}
        ${!isCustomer && record.socialPosted ? '<span class="tag tag-success">Posted to Social</span>' : ''}
      </div>
      ${record.notes && !isCustomer ? `<p class="detail-notes">${escapeHtml(record.notes)}</p>` : ''}
      ${!isCustomer ? `<p class="detail-dates">Created: ${formatDate(record.createdAt)} | Updated: ${formatDate(record.updatedAt)}</p>` : ''}
      <div id="detail-social-bar" class="social-bar ${isCustomer ? 'hidden' : ''}"></div>
    </div>
  `;

  if (!isCustomer) {
    const bar = document.getElementById('detail-social-bar');
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn btn-sm btn-outline';
    toggleBtn.textContent = record.socialPosted ? 'Unmark Social Posted' : 'Mark Posted to Social';
    toggleBtn.addEventListener('click', () => toggleSocialPosted(record));
    bar.appendChild(toggleBtn);
  }

  if (!state.hasPermission) {
    const warn = document.createElement('div');
    warn.className = 'banner banner-warn';
    warn.textContent = 'Tap "Reconnect Folder" at the top to view full-resolution photos from your phone.';
    els.detailContent.appendChild(warn);
    return;
  }

  if (record.referenceFile) {
    await appendPhotoGroup('Supplier / Reference Photo', [record.referenceFile], record.code);
  }
  if (record.completedFiles?.length) {
    await appendPhotoGroup('Completed Embroidery Photos', record.completedFiles, record.code);
  }
}

async function toggleSocialPosted(record) {
  if (!state.rootHandle || !state.hasPermission) return;
  const updated = await updateDesignMetadata(state.rootHandle, {
    ...record,
    socialPosted: !record.socialPosted,
    socialPostedAt: !record.socialPosted ? new Date().toISOString() : null
  });
  await putDesignIndex(updated);
  const idx = state.designs.findIndex((d) => d.code === updated.code);
  if (idx >= 0) state.designs[idx] = updated;
  openDetail(updated.code);
}

function getDesignUrl(code) {
  return `${window.location.origin}${window.location.pathname}#design=${encodeURIComponent(code)}`;
}

async function collectShareFiles(records) {
  const files = [];
  if (!state.rootHandle || !state.hasPermission) return files;
  if (records.length === 1) {
    const r = records[0];
    const names = [...(r.completedFiles || []), r.referenceFile].filter(Boolean);
    for (const fname of names.slice(0, 10)) {
      const f = await readDesignFile(state.rootHandle, r.code, fname);
      if (f) files.push(f);
    }
  } else {
    for (const r of records.slice(0, 10)) {
      const fname = r.completedFiles?.[0] || r.referenceFile || r.thumbnailFile;
      if (fname) {
        const f = await readDesignFile(state.rootHandle, r.code, fname);
        if (f) files.push(f);
      }
    }
  }
  return files;
}

async function normalizeFileForInstagram(file, fallbackName = 'design.jpg') {
  const name = file.name || fallbackName;
  const lower = name.toLowerCase();
  let mime = file.type;
  if (!mime) {
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mime = 'image/jpeg';
    else if (lower.endsWith('.png')) mime = 'image/png';
  }
  if (mime === 'image/jpeg' || mime === 'image/png') {
    if (file.type === mime) return file;
    return new File([file], name, { type: mime, lastModified: file.lastModified });
  }
  // Convert WebP/HEIC/other formats to a temporary JPEG for Instagram (disk original stays untouched)
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
    if (blob) {
      const jpgName = name.replace(/\.[^.]+$/, '') + '.jpg';
      return new File([blob], jpgName, { type: 'image/jpeg' });
    }
  } catch {
    // Fall back to original file if browser cannot decode it
  }
  return file;
}

async function shareToInstagram(records) {
  const list = Array.isArray(records) ? records.filter(Boolean) : [records].filter(Boolean);
  if (list.length === 0) return;

  const rawFiles = await collectShareFiles(list);
  if (rawFiles.length === 0) {
    alert('No photos found to share. Make sure your embroidery folder is connected.');
    return;
  }

  const files = await Promise.all(
    rawFiles.map((f, idx) => normalizeFileForInstagram(f, `design-${idx + 1}.jpg`))
  );

  if (navigator.share && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  const codes = list.map((r) => r.code).join(', ');
  const folderName = state.rootHandle?.name || 'Embroidery';
  if (confirm(`Direct Instagram share from the browser is unavailable here.\n\nYour original photo(s) are already in "${folderName}/${codes}" (no duplicate needed).\n\nOpen Instagram now?`)) {
    window.open('https://www.instagram.com/', '_blank', 'noopener');
  }
}

async function shareDesigns(records, customerMode = false) {
  const list = Array.isArray(records) ? records.filter(Boolean) : [records].filter(Boolean);
  if (list.length === 0) return;

  const lines = list.map((r) => {
    const label = `${r.code}${r.name ? ` (${r.name})` : ''}`;
    return `• ${label}\n  ${getDesignUrl(r.code)}`;
  });

  const header = customerMode
    ? 'Hi, I am interested in these embroidery design(s):'
    : 'Embroidery Design(s):';
  const text = `${header}\n${lines.join('\n')}`;

  const files = await collectShareFiles(list);

  // Copy text silently as backup in case WhatsApp strips caption on multi-image shares
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }

  if (navigator.share && files.length > 0 && navigator.canShare?.({ files })) {
    try {
      await navigator.share({
        title: list.length === 1 ? `Design ${list[0].code}` : `${list.length} Embroidery Designs`,
        text,
        files
      });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  // Direct WhatsApp URL fallback (carries design codes + website URLs)
  const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(waUrl, '_blank', 'noopener');
}

async function shareDesign(record, customerMode = false) {
  return shareDesigns([record], customerMode);
}

async function exportSingleDesignZip(record) {
  if (!record || !state.rootHandle || !state.hasPermission) return;
  const entries = await collectDesignZipEntries(state.rootHandle, record);
  const blob = await buildZipBlob(entries);
  triggerDownload(blob, `${record.code}.zip`);
}

async function exportFullCatalogZip() {
  if (!state.rootHandle || !state.hasPermission) {
    alert('Connect your Embroidery folder first.');
    return;
  }
  els.backupStatus.classList.remove('hidden');
  els.backupStatus.textContent = `Packing ${state.designs.length} designs...`;
  try {
    const allEntries = [];
    for (const rec of state.designs) {
      const entries = await collectDesignZipEntries(state.rootHandle, rec);
      allEntries.push(...entries);
    }
    const blob = await buildZipBlob(allEntries);
    const dateStr = new Date().toISOString().slice(0, 10);
    triggerDownload(blob, `embroidery-catalog-${dateStr}.zip`);
    els.backupStatus.textContent = `Exported ${state.designs.length} designs (${formatBytes(blob.size)}).`;
  } catch (err) {
    els.backupStatus.textContent = `Export failed: ${err.message}`;
  }
}

async function handleImportZip(file) {
  if (!file || !state.rootHandle || !state.hasPermission) return;
  els.backupStatus.classList.remove('hidden');
  els.backupStatus.textContent = 'Reading ZIP backup...';

  try {
    const zipFiles = await parseZipBlob(file);
    const existingSet = new Set(state.designs.map((d) => d.code));

    const incomingCodes = new Set();
    for (const f of zipFiles) {
      const parts = f.path.replace(/^\/+/, '').split('/').filter(Boolean);
      if (parts.length >= 2) {
        incomingCodes.add(sanitizeCode(parts[parts.length - 2]));
      }
    }
    const conflicts = Array.from(incomingCodes).filter((c) => existingSet.has(c));
    let overwrite = false;
    if (conflicts.length > 0) {
      overwrite = confirm(
        `${conflicts.length} design(s) already exist (${conflicts.slice(0, 5).join(', ')}${conflicts.length > 5 ? '...' : ''}).\n\nOK = Overwrite existing designs\nCancel = Skip existing designs`
      );
    }

    els.backupStatus.textContent = 'Writing original files to phone folder...';
    const { imported, skipped } = await importZipEntriesToFolder(
      state.rootHandle,
      zipFiles,
      existingSet,
      overwrite
    );

    await rescanAndRender();
    els.backupStatus.textContent = `Imported ${imported.length} design(s).${skipped.length ? ` Skipped: ${skipped.length}.` : ''}`;
  } catch (err) {
    els.backupStatus.textContent = `Import failed: ${err.message}`;
  }
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function appendPhotoGroup(title, filenames, code) {
  const group = document.createElement('div');
  group.className = 'photo-group';
  group.innerHTML = `<h3>${escapeHtml(title)}</h3><div class="photo-list"></div>`;
  const list = group.querySelector('.photo-list');
  els.detailContent.appendChild(group);

  for (const fname of filenames) {
    const file = await readDesignFile(state.rootHandle, code, fname);
    if (!file) continue;
    const card = document.createElement('div');
    card.className = 'full-photo-card';
    const img = document.createElement('img');
    img.src = trackUrl(file);
    img.alt = `${code} - ${fname}`;
    img.loading = 'lazy';
    const cap = document.createElement('div');
    cap.className = 'full-photo-caption';
    cap.innerHTML = `<span>${escapeHtml(fname)}</span><span>${formatBytes(file.size)}</span>`;
    card.append(img, cap);
    list.appendChild(card);
  }
}

function openUploadForm(editRecord = null) {
  if (!state.rootHandle || !state.hasPermission) {
    alert('Please connect or reconnect your Embroidery folder first.');
    return;
  }

  state.editingRecord = editRecord;
  state.pendingRefFile = null;
  state.pendingCompFiles = [];
  state.removeCompNames = [];

  els.designForm.reset();
  els.uploadStatus.classList.add('hidden');
  els.uploadStatus.textContent = '';

  if (editRecord) {
    els.formTitle.textContent = `Edit ${editRecord.code}`;
    els.inputCode.value = editRecord.code;
    els.inputCode.disabled = true;
    els.inputName.value = editRecord.name || '';
    els.inputCat1.value = editRecord.categories?.[0] || '';
    els.inputCat2.value = editRecord.categories?.[1] || '';
    els.inputNotes.value = editRecord.notes || '';
    els.btnSaveDesign.textContent = 'Save Changes';
  } else {
    els.formTitle.textContent = 'New Design';
    els.inputCode.disabled = false;
    els.btnSaveDesign.textContent = 'Save Design to Phone';
  }

  renderFormPreviews();
  showView('upload');
}

async function renderFormPreviews() {
  els.refPreview.innerHTML = '';
  els.compPreview.innerHTML = '';

  if (state.pendingRefFile) {
    addPreviewThumb(els.refPreview, trackUrl(state.pendingRefFile), () => {
      state.pendingRefFile = null;
      renderFormPreviews();
    });
  } else if (state.editingRecord?.referenceFile) {
    const file = await readDesignFile(
      state.rootHandle,
      state.editingRecord.code,
      state.editingRecord.referenceFile
    );
    if (file) {
      addPreviewThumb(els.refPreview, trackUrl(file), null);
    }
  }

  if (state.editingRecord?.completedFiles) {
    for (const fname of state.editingRecord.completedFiles) {
      if (state.removeCompNames.includes(fname)) continue;
      const file = await readDesignFile(state.rootHandle, state.editingRecord.code, fname);
      if (!file) continue;
      addPreviewThumb(els.compPreview, trackUrl(file), () => {
        if (confirm(`Remove "${fname}" from this design?`)) {
          state.removeCompNames.push(fname);
          renderFormPreviews();
        }
      });
    }
  }

  state.pendingCompFiles.forEach((file, idx) => {
    addPreviewThumb(els.compPreview, trackUrl(file), () => {
      state.pendingCompFiles.splice(idx, 1);
      renderFormPreviews();
    });
  });
}

function addPreviewThumb(container, src, onRemove) {
  const item = document.createElement('div');
  item.className = 'preview-item';
  const img = document.createElement('img');
  img.src = src;
  item.appendChild(img);

  if (onRemove) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preview-remove';
    btn.textContent = '×';
    btn.addEventListener('click', onRemove);
    item.appendChild(btn);
  }
  container.appendChild(item);
}

async function handleFormSubmit(e) {
  e.preventDefault();
  const code = sanitizeCode(els.inputCode.value);
  if (!code) {
    alert('Please enter a valid Design Code (e.g. JC001).');
    return;
  }

  const cat1 = els.inputCat1.value.trim();
  const cat2 = els.inputCat2.value.trim();
  if (!cat1) {
    alert('Please enter at least one Category.');
    return;
  }

  if (!state.editingRecord) {
    const duplicate = state.designs.find((d) => d.code === code);
    if (duplicate) {
      const overwrite = confirm(`Design "${code}" already exists. Update/overwrite it?`);
      if (!overwrite) return;
      state.editingRecord = duplicate;
    }
  }

  if (
    !state.editingRecord &&
    !state.pendingRefFile &&
    state.pendingCompFiles.length === 0
  ) {
    alert('Please add at least one photograph (Reference or Completed).');
    return;
  }

  els.btnSaveDesign.disabled = true;
  els.uploadStatus.classList.remove('hidden');
  els.uploadStatus.textContent = 'Writing original photographs to phone folder...';

  try {
    const record = await saveDesignToFolder(state.rootHandle, {
      code,
      name: els.inputName.value,
      categories: [cat1, cat2].filter(Boolean),
      notes: els.inputNotes.value,
      refFile: state.pendingRefFile,
      compFiles: state.pendingCompFiles,
      existingRecord: state.editingRecord,
      removeCompNames: state.removeCompNames
    });

    await putDesignIndex(record);
    const idx = state.designs.findIndex((d) => d.code === record.code);
    if (idx >= 0) {
      state.designs[idx] = record;
    } else {
      state.designs.unshift(record);
    }

    showView('browse');
    renderBrowse();
  } catch (err) {
    alert(`Save failed: ${err.message}`);
  } finally {
    els.btnSaveDesign.disabled = false;
    els.uploadStatus.classList.add('hidden');
  }
}

async function handleDeleteCurrent() {
  const code = state.currentDetailCode;
  if (!code) return;
  if (!state.hasPermission) {
    alert('Reconnect folder first to delete files.');
    return;
  }
  const ok = confirm(`Delete design "${code}" and all its photos from your phone folder? This cannot be undone.`);
  if (!ok) return;

  try {
    await deleteDesignFolder(state.rootHandle, code);
    await deleteDesignIndex(code);
    state.selectedCodes.delete(code);
    state.designs = state.designs.filter((d) => d.code !== code);
    showView('browse');
    renderBrowse();
  } catch (err) {
    alert(`Delete failed: ${err.message}`);
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString();
  } catch {
    return iso;
  }
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function switchSection(sec) {
  state.section = sec;
  state.activeCategory = 'All';
  state.selectMode = false;
  state.selectedCodes.clear();
  showView('browse');
  renderBrowse();
}

// Event wiring
els.btnTheme.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  localStorage.setItem('embroidery-theme', next);
  applyTheme(next);
});

els.btnFolder.addEventListener('click', () =>
  handleConnectOrReconnect(state.hasPermission)
);
els.btnSetupFolder.addEventListener('click', () => handleConnectOrReconnect(true));
els.btnRescan.addEventListener('click', rescanAndRender);
els.btnBackup.addEventListener('click', () => {
  els.backupStatus.classList.add('hidden');
  showView('backup');
});
els.btnCloseBackup.addEventListener('click', () => {
  showView('browse');
  renderBrowse();
});
els.btnExportAll.addEventListener('click', exportFullCatalogZip);
els.inputImportZip.addEventListener('change', (e) => {
  if (e.target.files?.[0]) handleImportZip(e.target.files[0]);
  e.target.value = '';
});

els.navAll.addEventListener('click', () => switchSection('all'));
els.navSocial.addEventListener('click', () => switchSection('social'));
els.navCatalog.addEventListener('click', () => switchSection('catalog'));
els.btnExitCustomer.addEventListener('click', () => switchSection('all'));
els.navUpload.addEventListener('click', () => openUploadForm(null));

els.socialTabReady.addEventListener('click', () => {
  state.socialFilter = 'ready';
  renderBrowse();
});
els.socialTabPosted.addEventListener('click', () => {
  state.socialFilter = 'posted';
  renderBrowse();
});

els.btnCancelUpload.addEventListener('click', () => {
  showView('browse');
  renderBrowse();
});

els.searchInput.addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  renderBrowse();
});

els.sortNewest.addEventListener('click', () => {
  state.sortOrder = 'newest';
  renderBrowse();
});

els.sortOldest.addEventListener('click', () => {
  state.sortOrder = 'oldest';
  renderBrowse();
});

els.btnSelectMode.addEventListener('click', () => {
  state.selectMode = !state.selectMode;
  if (!state.selectMode) state.selectedCodes.clear();
  renderBrowse();
});

els.btnClearSelection.addEventListener('click', () => {
  state.selectedCodes.clear();
  renderBrowse();
});

els.btnInstagramSelected.addEventListener('click', () => {
  const selected = state.designs.filter((d) => state.selectedCodes.has(d.code));
  shareToInstagram(selected);
});

els.btnShareSelected.addEventListener('click', () => {
  const selected = state.designs.filter((d) => state.selectedCodes.has(d.code));
  shareDesigns(selected, state.section === 'catalog');
});

els.refCamera.addEventListener('change', (e) => {
  if (e.target.files?.[0]) {
    state.pendingRefFile = e.target.files[0];
    renderFormPreviews();
  }
  e.target.value = '';
});
els.refGallery.addEventListener('change', (e) => {
  if (e.target.files?.[0]) {
    state.pendingRefFile = e.target.files[0];
    renderFormPreviews();
  }
  e.target.value = '';
});

els.compCamera.addEventListener('change', (e) => {
  if (e.target.files?.[0]) {
    state.pendingCompFiles.push(e.target.files[0]);
    renderFormPreviews();
  }
  e.target.value = '';
});
els.compGallery.addEventListener('change', (e) => {
  if (e.target.files?.length) {
    state.pendingCompFiles.push(...Array.from(e.target.files));
    renderFormPreviews();
  }
  e.target.value = '';
});

els.designForm.addEventListener('submit', handleFormSubmit);
els.btnBack.addEventListener('click', () => {
  showView('browse');
  renderBrowse();
});
els.btnEdit.addEventListener('click', () => {
  const rec = state.designs.find((d) => d.code === state.currentDetailCode);
  if (rec) openUploadForm(rec);
});
els.btnDelete.addEventListener('click', handleDeleteCurrent);
els.btnShareInstagram.addEventListener('click', () => {
  const rec = state.designs.find((d) => d.code === state.currentDetailCode);
  shareToInstagram(rec);
});

els.btnShareDesign.addEventListener('click', () => {
  const rec = state.designs.find((d) => d.code === state.currentDetailCode);
  shareDesign(rec, false);
});
els.btnCustomerShare.addEventListener('click', () => {
  const rec = state.designs.find((d) => d.code === state.currentDetailCode);
  shareDesign(rec, true);
});
els.btnExportOne.addEventListener('click', () => {
  const rec = state.designs.find((d) => d.code === state.currentDetailCode);
  exportSingleDesignZip(rec);
});

// Pinterest-style horizontal swipe in Design Detail (swipe right -> next design, swipe left -> previous)
let detailTouchStartX = 0;
let detailTouchStartY = 0;
els.detailContent.addEventListener(
  'touchstart',
  (e) => {
    if (e.touches.length !== 1) return;
    detailTouchStartX = e.touches[0].clientX;
    detailTouchStartY = e.touches[0].clientY;
  },
  { passive: true }
);

els.detailContent.addEventListener(
  'touchend',
  (e) => {
    if (e.changedTouches.length !== 1 || !state.currentDetailCode) return;
    const dx = e.changedTouches[0].clientX - detailTouchStartX;
    const dy = e.changedTouches[0].clientY - detailTouchStartY;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;

    const list = getFilteredSortedDesigns();
    const idx = list.findIndex((d) => d.code === state.currentDetailCode);
    if (idx === -1) return;

    const nextIdx = dx > 0 ? idx + 1 : idx - 1;
    if (nextIdx >= 0 && nextIdx < list.length) {
      openDetail(list[nextIdx].code);
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  },
  { passive: true }
);

function handleHashRoute() {
  const match = window.location.hash.match(/^#design=(.+)$/);
  if (!match) return;
  let code;
  try {
    code = decodeURIComponent(match[1]);
  } catch {
    return;
  }
  if (state.designs.some((d) => d.code === code)) {
    openDetail(code);
  }
}

window.addEventListener('hashchange', handleHashRoute);

async function init() {
  initTheme();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  if (!isFileSystemAccessSupported()) {
    els.unsupportedBanner.classList.remove('hidden');
    els.unsupportedMsg.textContent = !window.isSecureContext
      ? 'This page must be served over HTTPS or http://localhost to access phone folders.'
      : 'Your browser does not support showDirectoryPicker(). Use Chrome for Android (132+) or Samsung Internet (29+).';
    els.setupCard.classList.add('hidden');
    return;
  }

  state.rootHandle = await getRootHandle();
  if (state.rootHandle) {
    state.hasPermission = await verifyPermission(state.rootHandle, false);
    state.designs = await getAllDesignsIndex();
    updateFolderUI();
    showView('browse');
    renderBrowse();
    handleHashRoute();
    if (state.hasPermission) {
      await rescanAndRender();
      handleHashRoute();
    }
  } else {
    updateFolderUI();
  }
}

init();
