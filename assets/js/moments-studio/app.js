// Moments Studio 主控制器：协调编辑器、实时所见即所得预览、IndexedDB 草稿箱、灯箱与 GitHub 原子发布
import {
  formatNowDateTime,
  generateMomentId,
  mergeMomentsWithDrafts,
  buildPublishPlan,
  extractSuggestions
} from './state.js';
import { processImageFile, formatBytes } from './image-processor.js';
import {
  loadAllDrafts,
  saveDraft,
  deleteDraft,
  clearAllDrafts,
  gcOrphanBlobs
} from './draft-store.js';
import {
  DEFAULT_CONFIG,
  testConnection,
  fetchRemoteMoments,
  publishAtomicBatch
} from './github-api.js';

const STORAGE_CONFIG_KEY = 'moments_studio_config_v1';
const STORAGE_RECENT_EMOJI_KEY = 'moments_studio_recent_emoji_v1';
const R = window.MomentsRenderer;

const EMOJI_GROUPS = [
  {
    key: 'recent',
    label: '常用',
    items: []
  },
  {
    key: 'face',
    label: '表情',
    items: [
      '😀','😄','😁','😆','😅','😂','🤣','😊','😇','🙂','😉','😌','😍','🥰','😘','😋',
      '😜','🤪','😎','🥳','😏','😒','😔','😴','🤯','🥺','😢','😭','😤','😠','😱','🤔',
      '🫡','🤝','👍','👎','👏','🙌','🫶','✌️','👌','❤️','🧡','💛','💚','💙','💜','🖤',
      '🤍','✨','🔥','🎉','💯','🌟','💫','🎵'
    ]
  },
  {
    key: 'nature',
    label: '风景',
    items: [
      '☀️','🌤️','⛅','🌥️','🌦️','🌧️','⛈️','🌈','❄️','🌊','🌅','🌄','🌃','🌌','🏔️','⛰️',
      '🌋','🏕️','🏖️','🏜️','🏝️','🌲','🌳','🌴','🌸','🌺','🌻','🍁','🍂','🌿','🌙','⭐'
    ]
  },
  {
    key: 'life',
    label: '生活',
    items: [
      '☕','🍵','🧋','🍺','🍷','🥂','🍰','🧁','🍦','🍩','🍪','🍜','🍣','🍔','🍕','🍟',
      '🥗','🍓','🍑','🍉','🍒','🥑','📸','🎞️','🎬','🎧','📚','💻','🎮','✈️','🚄','🚗',
      '🚲','⛵','🏠','🛏️','🏃','🚶','🧳','🗺️'
    ]
  }
];

function loadRecentEmojis() {
  try {
    const raw = localStorage.getItem(STORAGE_RECENT_EMOJI_KEY);
    const list = JSON.parse(raw || '[]');
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string' && x) : [];
  } catch (_) {
    return [];
  }
}

function recordRecentEmoji(emoji) {
  const prev = loadRecentEmojis().filter((e) => e !== emoji);
  const next = [emoji, ...prev].slice(0, 16);
  try {
    localStorage.setItem(STORAGE_RECENT_EMOJI_KEY, JSON.stringify(next));
  } catch (_) {}
  return next;
}

function loadConfig() {
  const pageCfg = window.__MOMENTS_STUDIO_CONFIG__ || {};
  const repoParts = String(pageCfg.repository || 'Witheart/witheart.github.io').split('/');
  const base = {
    owner: repoParts[0] || DEFAULT_CONFIG.owner,
    repo: repoParts[1] || DEFAULT_CONFIG.repo,
    branch: DEFAULT_CONFIG.branch,
    token: ''
  };
  try {
    const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      return { ...base, ...saved };
    }
  } catch (_) {}
  return base;
}

function saveConfig(cfg) {
  localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(cfg));
}

function parseFallbackItems() {
  const el = document.getElementById('ms-fallback-data');
  if (!el) return [];
  try {
    const data = JSON.parse(el.textContent || 'null');
    return data && Array.isArray(data.items) ? data.items : [];
  } catch (_) {
    return [];
  }
}

function makeLocalBlobId() {
  return 'b_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

function createEmptyEditorState() {
  return {
    mode: 'create',
    id: generateMomentId(formatNowDateTime()),
    date: formatNowDateTime(),
    dateTouchedByUser: false,
    title: '',
    location: '',
    tags: [],
    text: '',
    images: [],
    pendingExifDate: null
  };
}

document.addEventListener('DOMContentLoaded', () => {
  if (!R) return;
  const root = document.getElementById('ms-studio');
  if (!root) return;

  const pageCfg = window.__MOMENTS_STUDIO_CONFIG__ || {};
  const authorName = pageCfg.authorName || 'Witheart';
  const authorAvatar = pageCfg.authorAvatar || '/assets/images/bio.jpg';
  const baseUrl = pageCfg.baseUrl || '';
  const momentsUrl = pageCfg.momentsUrl || '/moments/';

  // DOM 引用
  const els = {
    syncStatus: document.getElementById('ms-sync-status'),
    refreshBtn: document.getElementById('ms-refresh-btn'),
    settingsBtn: document.getElementById('ms-settings-btn'),
    tokenDot: document.getElementById('ms-token-dot'),
    publishAllBtn: document.getElementById('ms-publish-all-btn'),
    publishAllLabel: document.getElementById('ms-publish-all-label'),
    banner: document.getElementById('ms-banner'),
    progressWrap: document.getElementById('ms-progress-wrap'),
    progressText: document.getElementById('ms-progress-text'),
    progressPct: document.getElementById('ms-progress-pct'),
    progressBar: document.getElementById('ms-progress-bar'),
    pendingBadge: document.getElementById('ms-pending-badge'),

    modeLabel: document.getElementById('ms-mode-label'),
    cancelEditBtn: document.getElementById('ms-cancel-edit-btn'),
    textInput: document.getElementById('ms-text'),
    emojiBtn: document.getElementById('ms-emoji-btn'),
    emojiPanel: document.getElementById('ms-emoji-panel'),
    emojiTabs: document.getElementById('ms-emoji-tabs'),
    emojiGrid: document.getElementById('ms-emoji-grid'),
    photoCount: document.getElementById('ms-photo-count'),
    dropzone: document.getElementById('ms-dropzone'),
    fileInput: document.getElementById('ms-file-input'),
    photoList: document.getElementById('ms-photo-list'),
    dateInput: document.getElementById('ms-date'),
    nowDateBtn: document.getElementById('ms-now-date-btn'),
    exifTip: document.getElementById('ms-exif-tip'),
    exifDateVal: document.getElementById('ms-exif-date-val'),
    useExifBtn: document.getElementById('ms-use-exif-btn'),
    locationInput: document.getElementById('ms-location'),
    locationList: document.getElementById('ms-location-suggestions'),
    tagInput: document.getElementById('ms-tag-input'),
    selectedTags: document.getElementById('ms-selected-tags'),
    suggestedTags: document.getElementById('ms-suggested-tags'),
    moreOptions: document.getElementById('ms-more-options'),
    titleInput: document.getElementById('ms-title'),
    stageBtn: document.getElementById('ms-stage-btn'),
    stagePublishBtn: document.getElementById('ms-stage-publish-btn'),

    previewStats: document.getElementById('ms-preview-stats'),
    previewFeed: document.getElementById('ms-preview-feed'),
    filterPendingCount: document.getElementById('ms-filter-pending-count'),

    modal: document.getElementById('ms-settings-modal'),
    modalClose: document.getElementById('ms-modal-close'),
    cfgToken: document.getElementById('ms-cfg-token'),
    toggleTokenVis: document.getElementById('ms-toggle-token-vis'),
    cfgOwner: document.getElementById('ms-cfg-owner'),
    cfgRepo: document.getElementById('ms-cfg-repo'),
    cfgBranch: document.getElementById('ms-cfg-branch'),
    modalMsg: document.getElementById('ms-modal-msg'),
    clearTokenBtn: document.getElementById('ms-clear-token-btn'),
    testConnBtn: document.getElementById('ms-test-conn-btn'),
    saveCfgBtn: document.getElementById('ms-save-cfg-btn')
  };

  // 运行态状态
  const state = {
    config: loadConfig(),
    remoteItems: parseFallbackItems(),
    baseCommitSha: null,
    baseMomentsBlobSha: null,
    draftsMap: new Map(),
    blobsMap: new Map(),
    blobUrls: new Map(), // localBlobId -> { fullUrl, thumbUrl }
    recentPublishedUrls: new Map(), // '/assets/images/moments/...' -> local objectURL (防刚发布1分钟内短暂裂图)
    editor: createEmptyEditorState(),
    previewFilter: 'all',
    isPublishing: false,
    isCompressing: false,
    renderedItemMap: new Map(),
    dragPhotoIdx: -1
  };

  // ---- Blob 预览 URL 缓存管理 ----
  function getBlobUrls(localBlobId) {
    if (state.blobUrls.has(localBlobId)) {
      return state.blobUrls.get(localBlobId);
    }
    const rec = state.blobsMap.get(localBlobId);
    if (!rec || !rec.fullBlob || !rec.thumbBlob) return null;
    const urls = {
      fullUrl: URL.createObjectURL(rec.fullBlob),
      thumbUrl: URL.createObjectURL(rec.thumbBlob)
    };
    state.blobUrls.set(localBlobId, urls);
    return urls;
  }

  function resolveImagesForDisplay(images) {
    return (Array.isArray(images) ? images : []).map((img) => {
      if (img && img.localBlobId) {
        const urls = getBlobUrls(img.localBlobId);
        return {
          src: urls ? urls.fullUrl : '',
          thumb: urls ? urls.thumbUrl : '',
          w: img.w || 0,
          h: img.h || 0,
          caption: img.caption || ''
        };
      }
      if (img && img.src) {
        const localFull = state.recentPublishedUrls.get(img.src);
        const localThumb = state.recentPublishedUrls.get(img.thumb || img.src);
        if (localFull || localThumb) {
          return {
            ...img,
            src: localFull || img.src,
            thumb: localThumb || localFull || img.thumb || img.src
          };
        }
      }
      return img;
    });
  }

  function collectActiveBlobIds() {
    const keep = new Set();
    for (const draft of state.draftsMap.values()) {
      if (draft && draft.data && Array.isArray(draft.data.images)) {
        for (const img of draft.data.images) {
          if (img && img.localBlobId) keep.add(img.localBlobId);
        }
      }
    }
    for (const img of state.editor.images) {
      if (img && img.localBlobId) keep.add(img.localBlobId);
    }
    return keep;
  }

  // ---- 横幅与进度提示 ----
  function showBanner(type, htmlContent) {
    els.banner.className = `ms-banner is-${type}`;
    els.banner.innerHTML =
      htmlContent +
      '<button type="button" class="ms-icon-btn ms-banner-close" aria-label="关闭提示" title="关闭">&times;</button>';
    els.banner.hidden = false;
  }

  els.banner.addEventListener('click', (e) => {
    if (e.target.closest('.ms-banner-close')) {
      hideBanner();
    }
  });

  function hideBanner() {
    els.banner.hidden = true;
    els.banner.innerHTML = '';
  }

  function setProgress(visible, text = '', percent = 0) {
    els.progressWrap.hidden = !visible;
    if (visible) {
      els.progressText.textContent = text;
      els.progressPct.textContent = `${Math.round(percent)}%`;
      els.progressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    }
  }

  // ---- 编辑器与表单同步 ----
  function editorHasContent() {
    return (
      Boolean(state.editor.text.trim()) ||
      Boolean(state.editor.title.trim()) ||
      state.editor.images.length > 0
    );
  }

  function getSuggestedExifDate() {
    for (const img of state.editor.images) {
      if (img && img.exifDate) return img.exifDate;
    }
    return null;
  }

  function refreshExifTip() {
    const suggested = getSuggestedExifDate();
    const curDate = (state.editor.date || '').trim();
    if (suggested && suggested !== curDate) {
      state.editor.pendingExifDate = suggested;
      els.exifDateVal.textContent = suggested;
      els.exifTip.hidden = false;
    } else {
      state.editor.pendingExifDate = null;
      els.exifTip.hidden = true;
    }
  }

  function syncFormFromEditor() {
    const ed = state.editor;
    if (ed.mode === 'edit') {
      els.modeLabel.textContent = `正在编辑：${ed.date || ed.id}`;
      els.cancelEditBtn.hidden = false;
      els.stageBtn.innerHTML = '<i class="fas fa-check" aria-hidden="true"></i> 保存修改到待发布';
    } else {
      els.modeLabel.textContent = '新建动态';
      els.cancelEditBtn.hidden = true;
      els.stageBtn.innerHTML = '<i class="fas fa-inbox" aria-hidden="true"></i> 暂存到待发布';
    }

    els.textInput.value = ed.text;
    els.dateInput.value = ed.date;
    els.locationInput.value = ed.location;
    els.titleInput.value = ed.title;
    els.moreOptions.open = Boolean(ed.title);

    refreshExifTip();
    renderSelectedTags();
    renderSuggestedMeta();
    renderPhotoEditorList();
  }

  function renderSelectedTags() {
    els.selectedTags.innerHTML = state.editor.tags
      .map(
        (tag) =>
          `<span class="ms-tag-pill">#${R.escapeHtml(tag)} <button type="button" data-remove-tag="${R.escapeHtml(tag)}" aria-label="移除标签 ${R.escapeHtml(tag)}">&times;</button></span>`
      )
      .join('');
  }

  function renderSuggestedMeta() {
    const allItems = mergeMomentsWithDrafts(state.remoteItems, state.draftsMap, null).map((x) => x.item);
    const { tags, locations } = extractSuggestions(allItems);

    els.locationList.innerHTML = locations
      .map((loc) => `<option value="${R.escapeHtml(loc)}"></option>`)
      .join('');

    const picked = new Set(state.editor.tags);
    els.suggestedTags.innerHTML = tags
      .slice(0, 16)
      .map(
        (t) =>
          `<button type="button" class="ms-suggest-chip${picked.has(t) ? ' is-picked' : ''}" data-toggle-tag="${R.escapeHtml(t)}">#${R.escapeHtml(t)}</button>`
      )
      .join('');
  }

  function renderPhotoEditorList() {
    const imgs = state.editor.images;
    els.photoCount.textContent = `（${imgs.length} 张，自动转 WebP 并清除 GPS 隐私）`;

    if (imgs.length === 0) {
      els.photoList.innerHTML = '';
      return;
    }

    els.photoList.innerHTML = imgs
      .map((img, idx) => {
        const displaySrc = img.localBlobId
          ? (getBlobUrls(img.localBlobId)?.thumbUrl || '')
          : R.joinBase(baseUrl, img.thumb || img.src);
        const badgeText = img.compressedSize
          ? `${formatBytes(img.originalSize)} → ${formatBytes(img.compressedSize)}`
          : '线上已有';
        return (
          `<div class="ms-photo-item" draggable="true" data-photo-idx="${idx}">` +
            `<div class="ms-photo-thumb-wrap">` +
              `<img src="${R.escapeHtml(displaySrc)}" alt="照片 ${idx + 1}">` +
              `<span class="ms-photo-size-badge">${R.escapeHtml(badgeText)}</span>` +
            `</div>` +
            `<div class="ms-photo-ops">` +
              `<div class="ms-photo-ops-group">` +
                `<button type="button" class="ms-photo-op-btn" data-move-photo="${idx}" data-dir="-1" ${idx === 0 ? 'disabled' : ''} title="前移">&larr;</button>` +
                `<button type="button" class="ms-photo-op-btn" data-move-photo="${idx}" data-dir="1" ${idx === imgs.length - 1 ? 'disabled' : ''} title="后移">&rarr;</button>` +
              `</div>` +
              `<button type="button" class="ms-photo-op-btn is-del" data-del-photo="${idx}" title="移除照片"><i class="fas fa-trash-alt" aria-hidden="true"></i></button>` +
            `</div>` +
            `<input type="text" class="ms-photo-caption" data-caption-idx="${idx}" value="${R.escapeHtml(img.caption || '')}" placeholder="单图灯箱说明（可选）">` +
          `</div>`
        );
      })
      .join('');
  }

  // ---- 顶栏按钮与实时所见即所得预览 ----
  function updateTopbarState() {
    const connected = Boolean(state.config.token && state.config.token.trim());
    els.tokenDot.classList.toggle('is-connected', connected);

    const pendingCount = state.draftsMap.size;
    els.filterPendingCount.textContent = String(pendingCount);
    els.pendingBadge.textContent = String(pendingCount);
    els.pendingBadge.hidden = pendingCount === 0;

    els.publishAllBtn.disabled = state.isPublishing || (pendingCount === 0 && !editorHasContent());
    if (pendingCount > 0) {
      els.publishAllLabel.textContent = `发布全部变更 (${pendingCount})`;
    } else if (editorHasContent()) {
      els.publishAllLabel.textContent = '发布当前动态';
    } else {
      els.publishAllLabel.textContent = '发布全部变更';
    }
  }

  function buildCardTopSlot(entry) {
    const id = R.escapeHtml(entry.item.id);
    let statusBadge = '<span class="ms-status-tag is-clean">线上已发布</span>';
    let actions =
      `<button type="button" class="ms-card-act-btn" data-act="edit" data-id="${id}">编辑</button>` +
      `<button type="button" class="ms-card-act-btn is-danger" data-act="delete" data-id="${id}">删除</button>`;

    if (entry.status === 'editing-new' || entry.status === 'editing-existing') {
      statusBadge = '<span class="ms-status-tag is-editing"><i class="fas fa-pen" aria-hidden="true"></i> 实时预览中</span>';
      actions = '<span style="color:var(--ms-muted)">左栏编辑即时生效</span>';
    } else if (entry.status === 'create') {
      statusBadge = '<span class="ms-status-tag is-create">待新增</span>';
      actions =
        `<button type="button" class="ms-card-act-btn" data-act="edit" data-id="${id}">编辑</button>` +
        `<button type="button" class="ms-card-act-btn is-danger" data-act="revert" data-id="${id}">移除草稿</button>`;
    } else if (entry.status === 'update') {
      statusBadge = '<span class="ms-status-tag is-update">已修改</span>';
      actions =
        `<button type="button" class="ms-card-act-btn" data-act="edit" data-id="${id}">编辑</button>` +
        `<button type="button" class="ms-card-act-btn" data-act="revert" data-id="${id}">撤销修改</button>` +
        `<button type="button" class="ms-card-act-btn is-danger" data-act="delete" data-id="${id}">删除</button>`;
    } else if (entry.status === 'delete') {
      statusBadge = '<span class="ms-status-tag is-delete">待删除</span>';
      actions = `<button type="button" class="ms-card-act-btn" data-act="revert" data-id="${id}">恢复动态</button>`;
    }

    return `<div class="ms-card-bar">${statusBadge}<div class="ms-card-actions">${actions}</div></div>`;
  }

  function renderPreview() {
    updateTopbarState();

    const liveEdit = {
      id: state.editor.id,
      mode: state.editor.mode,
      item: {
        id: state.editor.id,
        date: state.editor.date || formatNowDateTime(),
        title: state.editor.title.trim(),
        location: state.editor.location.trim(),
        tags: state.editor.tags.slice(),
        text: state.editor.text,
        images: state.editor.images.slice()
      }
    };

    const merged = mergeMomentsWithDrafts(state.remoteItems, state.draftsMap, liveEdit);
    const activeItems = merged.filter((e) => e.status !== 'delete').map((e) => e.item);
    const stats = R.computeStats(activeItems);
    els.previewStats.textContent = `${stats.totalMoments} 条动态 · ${stats.totalPhotos} 张照片`;

    const visible = state.previewFilter === 'pending'
      ? merged.filter((e) => e.status !== 'clean')
      : merged;

    state.renderedItemMap.clear();

    if (visible.length === 0) {
      els.previewFeed.innerHTML =
        state.previewFilter === 'pending'
          ? '<div class="moments-empty">当前没有待发布的草稿变更。</div>'
          : '<div class="moments-empty">还没有任何动态，在左侧写下第一条吧。</div>';
      return;
    }

    let html = '';
    let lastYear = '';
    for (const entry of visible) {
      const displayItem = {
        ...entry.item,
        images: resolveImagesForDisplay(entry.item.images)
      };
      state.renderedItemMap.set(displayItem.id, displayItem);

      const y = R.getYear(displayItem.date);
      if (y && y !== lastYear) {
        html += `<div class="moments-year-divider"><span>${R.escapeHtml(y)}</span></div>`;
        lastYear = y;
      }

      let extraClass = '';
      if (entry.status === 'editing-new' || entry.status === 'editing-existing') extraClass = 'ms-state-editing';
      else if (entry.status === 'delete') extraClass = 'ms-state-delete';

      html += R.buildItemHtml(displayItem, {
        authorName,
        authorAvatar,
        baseUrl,
        extraCardClass: extraClass,
        topSlotHtml: buildCardTopSlot(entry)
      });
    }

    els.previewFeed.innerHTML = html;
  }

  // ---- 图片上传与压缩 ----
  async function handleFilesSelected(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && f.type.startsWith('image/'));
    if (files.length === 0) return;

    state.isCompressing = true;
    els.dropzone.classList.add('is-dragover');
    const errors = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      els.photoCount.textContent = `（正在压缩第 ${i + 1}/${files.length} 张…）`;
      try {
        const result = await processImageFile(file);
        const blobId = makeLocalBlobId();
        state.blobsMap.set(blobId, {
          id: blobId,
          fullBlob: result.fullBlob,
          thumbBlob: result.thumbBlob,
          mime: result.mime,
          ext: result.ext,
          w: result.w,
          h: result.h
        });
        state.editor.images.push({
          localBlobId: blobId,
          w: result.w,
          h: result.h,
          ext: result.ext,
          caption: '',
          originalSize: result.originalSize,
          compressedSize: result.compressedSize,
          exifDate: result.exifDate || null
        });
      } catch (err) {
        errors.push(`${file.name}: ${err.message || err}`);
      }
    }

    state.isCompressing = false;
    els.dropzone.classList.remove('is-dragover');
    els.fileInput.value = '';
    syncFormFromEditor();
    renderPreview();

    if (errors.length > 0) {
      showBanner('error', `<span>部分图片处理失败：${R.escapeHtml(errors.join('；'))}</span>`);
    }
  }

  // ---- 暂存草稿到 IndexedDB ----
  async function stageCurrentEditor() {
    if (!editorHasContent()) {
      showBanner('error', '<span>请至少输入文字或添加一张照片再暂存。</span>');
      return false;
    }

    const ed = state.editor;
    const isExistingRemote = state.remoteItems.some((it) => it.id === ed.id);
    const prevDraft = state.draftsMap.get(ed.id);
    const op = isExistingRemote ? 'update' : (prevDraft ? prevDraft.op : 'create');

    const cleanData = {
      id: ed.id,
      date: ed.date.trim() || formatNowDateTime(),
      title: ed.title.trim(),
      location: ed.location.trim(),
      tags: ed.tags.slice(),
      text: ed.text.trim(),
      images: ed.images.map((img) => ({ ...img }))
    };

    const extraBlobs = [];
    for (const img of cleanData.images) {
      if (img.localBlobId && state.blobsMap.has(img.localBlobId)) {
        extraBlobs.push(state.blobsMap.get(img.localBlobId));
      }
    }

    const record = { op, updatedAt: Date.now(), data: cleanData };
    await saveDraft(ed.id, record, extraBlobs);
    state.draftsMap.set(ed.id, record);

    state.editor = createEmptyEditorState();
    syncFormFromEditor();
    renderPreview();
    await gcOrphanBlobs(collectActiveBlobIds());
    return true;
  }

  // ---- 编辑已有动态 / 删除 / 撤销 ----
  function startEditMoment(id) {
    const draft = state.draftsMap.get(id);
    const remote = state.remoteItems.find((it) => it.id === id);
    const source = draft && draft.data ? draft.data : remote;
    if (!source) return;

    state.editor = {
      mode: 'edit',
      id: source.id,
      date: source.date || formatNowDateTime(),
      dateTouchedByUser: true,
      title: source.title || '',
      location: source.location || '',
      tags: Array.isArray(source.tags) ? source.tags.slice() : [],
      text: source.text || '',
      images: Array.isArray(source.images) ? source.images.map((img) => ({ ...img })) : [],
      pendingExifDate: null
    };
    syncFormFromEditor();
    renderPreview();
    setMobileTab('editor');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function markDeleteMoment(id) {
    const isRemote = state.remoteItems.some((it) => it.id === id);
    if (!isRemote) {
      await revertMomentDraft(id);
      return;
    }
    const record = { op: 'delete', updatedAt: Date.now(), data: null };
    await saveDraft(id, record, []);
    state.draftsMap.set(id, record);
    if (state.editor.mode === 'edit' && state.editor.id === id) {
      state.editor = createEmptyEditorState();
      syncFormFromEditor();
    }
    renderPreview();
  }

  async function revertMomentDraft(id) {
    await deleteDraft(id);
    state.draftsMap.delete(id);
    if (state.editor.mode === 'edit' && state.editor.id === id) {
      state.editor = createEmptyEditorState();
      syncFormFromEditor();
    }
    renderPreview();
    await gcOrphanBlobs(collectActiveBlobIds());
  }

  // ---- 拉取线上最新数据 ----
  async function refreshFromGitHub(silent = false) {
    if (!state.config.token || !state.config.token.trim()) {
      els.syncStatus.textContent = `离线预览（${state.remoteItems.length} 条）`;
      updateTopbarState();
      renderPreview();
      return;
    }

    els.syncStatus.textContent = '同步线上数据中…';
    try {
      const remote = await fetchRemoteMoments(state.config);
      state.remoteItems = remote.items;
      state.baseCommitSha = remote.baseCommitSha;
      state.baseMomentsBlobSha = remote.baseMomentsBlobSha;
      const hhmm = formatNowDateTime().slice(11);
      els.syncStatus.textContent = `已同步 ${hhmm}`;
      if (!silent) {
        showBanner('info', `<span>已拉取 GitHub 最新线上数据（共 ${remote.items.length} 条动态）。</span>`);
      }
    } catch (err) {
      els.syncStatus.textContent = '同步失败（使用缓存）';
      if (!silent) {
        showBanner('error', `<span>${R.escapeHtml(err.message || err)}</span>`);
      }
    }
    syncFormFromEditor();
    renderPreview();
  }

  // ---- 批量原子发布 ----
  async function executePublish() {
    if (state.isPublishing) return;

    // 若左栏有尚未点暂存的内容，先自动暂存避免漏发
    if (editorHasContent()) {
      const ok = await stageCurrentEditor();
      if (!ok) return;
    }

    if (state.draftsMap.size === 0) {
      showBanner('info', '<span>当前没有需要发布的变更。</span>');
      return;
    }

    if (!state.config.token || !state.config.token.trim()) {
      showBanner('info', '<span>你的草稿已安全保存在本地！请先配置 GitHub Token 即可一键发布。</span>');
      openSettingsModal();
      return;
    }

    state.isPublishing = true;
    hideBanner();
    updateTopbarState();
    setProgress(true, '正在准备变更清单…', 2);

    try {
      const plan = buildPublishPlan({
        remoteItems: state.remoteItems,
        draftsMap: state.draftsMap,
        blobsMap: state.blobsMap
      });

      const result = await publishAtomicBatch({
        config: state.config,
        baseMomentsBlobSha: state.baseMomentsBlobSha,
        nextJson: plan.nextJson,
        uploads: plan.uploads,
        deleteCandidates: plan.deleteCandidates,
        commitMessage: plan.commitMessage,
        onProgress: ({ message, percent }) => setProgress(true, message, percent)
      });

      // 在当前会话临时保留刚上传图片的本地 URL，避免 GitHub Pages 部署完成的 1 分钟内预览图短暂裂开
      for (const up of plan.uploads) {
        if (up && up.path && up.blob) {
          const publicPath = up.path.startsWith('/') ? up.path : '/' + up.path;
          const prevUrl = state.recentPublishedUrls.get(publicPath);
          if (prevUrl) URL.revokeObjectURL(prevUrl);
          state.recentPublishedUrls.set(publicPath, URL.createObjectURL(up.blob));
        }
      }

      // 成功后清空已发布草稿并更新线上基线
      await clearAllDrafts();
      state.draftsMap.clear();
      state.blobsMap.clear();
      for (const u of state.blobUrls.values()) {
        URL.revokeObjectURL(u.fullUrl);
        URL.revokeObjectURL(u.thumbUrl);
      }
      state.blobUrls.clear();

      state.remoteItems = plan.nextJson.items;
      state.baseCommitSha = result.commitSha;
      state.baseMomentsBlobSha = result.momentsBlobSha;

      const actionsUrl = `https://github.com/${encodeURIComponent(state.config.owner)}/${encodeURIComponent(state.config.repo)}/actions`;
      showBanner(
        'success',
        `<span><strong>发布成功！</strong>已打包为 1 次提交（上传 ${result.uploadedCount} 个图片文件，清理 ${result.deletedCount} 个旧文件）。GitHub Pages 通常在 1~2 分钟内构建上线。</span>` +
          `<div class="ms-banner-actions">` +
            `<a class="ms-btn ms-btn-ghost" href="${actionsUrl}" target="_blank" rel="noopener noreferrer">查看构建进度</a>` +
            `<a class="ms-btn ms-btn-primary" href="${R.escapeHtml(momentsUrl)}" target="_blank" rel="noopener noreferrer">打开足迹页</a>` +
          `</div>`
      );
      const hhmm = formatNowDateTime().slice(11);
      els.syncStatus.textContent = `已发布 ${hhmm}`;
    } catch (err) {
      if (err && err.code === 'MOMENTS_CONFLICT') {
        showBanner(
          'error',
          `<span>${R.escapeHtml(err.message)}</span>` +
            `<div class="ms-banner-actions">` +
              `<button type="button" class="ms-btn ms-btn-secondary" id="ms-resolve-conflict-btn">拉取最新线上数据（保留待新增草稿）</button>` +
            `</div>`
        );
        const btn = document.getElementById('ms-resolve-conflict-btn');
        if (btn) {
          btn.addEventListener('click', async () => {
            await refreshFromGitHub(true);
            showBanner('info', '<span>已同步最新线上足迹，请核对后重新点击「发布全部变更」。</span>');
          });
        }
      } else {
        showBanner('error', `<span>发布失败（本地草稿未丢失，可随时重试）：${R.escapeHtml(err.message || err)}</span>`);
      }
    } finally {
      state.isPublishing = false;
      setProgress(false);
      syncFormFromEditor();
      renderPreview();
    }
  }

  // ---- 设置弹窗 ----
  function openSettingsModal() {
    els.cfgToken.value = state.config.token || '';
    els.cfgOwner.value = state.config.owner || DEFAULT_CONFIG.owner;
    els.cfgRepo.value = state.config.repo || DEFAULT_CONFIG.repo;
    els.cfgBranch.value = state.config.branch || DEFAULT_CONFIG.branch;
    els.modalMsg.hidden = true;
    els.modal.hidden = false;
  }

  function closeSettingsModal() {
    els.modal.hidden = true;
  }

  function getModalConfig() {
    return {
      owner: els.cfgOwner.value.trim() || DEFAULT_CONFIG.owner,
      repo: els.cfgRepo.value.trim() || DEFAULT_CONFIG.repo,
      branch: els.cfgBranch.value.trim() || DEFAULT_CONFIG.branch,
      token: els.cfgToken.value.trim()
    };
  }

  function showModalMsg(ok, text) {
    els.modalMsg.className = `ms-modal-msg ${ok ? 'is-ok' : 'is-err'}`;
    els.modalMsg.textContent = text;
    els.modalMsg.hidden = false;
  }

  // ---- 移动端 Tab 切换 ----
  function setMobileTab(tab) {
    root.setAttribute('data-mobile-tab', tab);
    root.querySelectorAll('.ms-tab-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-tab') === tab);
    });
  }

  // ---- 预览灯箱（复用全站 #moments-lightbox 样式） ----
  const lb = document.createElement('div');
  lb.id = 'moments-lightbox';
  lb.setAttribute('role', 'dialog');
  lb.setAttribute('aria-modal', 'true');
  lb.innerHTML =
    '<div class="mlb-topbar">' +
      '<span class="mlb-counter" id="ms-lb-counter"></span>' +
      '<button type="button" class="mlb-close" aria-label="关闭">&times;</button>' +
    '</div>' +
    '<button type="button" class="mlb-nav mlb-prev" aria-label="上一张"><i class="fas fa-chevron-left" aria-hidden="true"></i></button>' +
    '<div class="mlb-stage"><img class="mlb-img" id="ms-lb-img" alt=""></div>' +
    '<button type="button" class="mlb-nav mlb-next" aria-label="下一张"><i class="fas fa-chevron-right" aria-hidden="true"></i></button>' +
    '<div class="mlb-footer">' +
      '<div class="mlb-caption" id="ms-lb-caption"></div>' +
      '<div class="mlb-submeta" id="ms-lb-submeta"></div>' +
    '</div>';
  document.body.appendChild(lb);

  const lbImg = document.getElementById('ms-lb-img');
  const lbCounter = document.getElementById('ms-lb-counter');
  const lbCaption = document.getElementById('ms-lb-caption');
  const lbSubmeta = document.getElementById('ms-lb-submeta');
  const lbPrev = lb.querySelector('.mlb-prev');
  const lbNext = lb.querySelector('.mlb-next');
  const lbClose = lb.querySelector('.mlb-close');
  let lbItem = null;
  let lbIdx = 0;

  function updateLb() {
    if (!lbItem || !lbItem.images || !lbItem.images.length) return;
    const img = lbItem.images[lbIdx];
    lbImg.src = R.joinBase(baseUrl, img.src || img.thumb);
    lbImg.alt = img.caption || lbItem.title || '';
    lbCounter.textContent = `${lbIdx + 1} / ${lbItem.images.length}`;
    const cap = img.caption || lbItem.text || lbItem.title || '';
    lbCaption.textContent = cap.replace(/\s+/g, ' ').trim();
    lbCaption.style.display = cap ? 'block' : 'none';
    const sub = [];
    if (lbItem.date) sub.push(lbItem.date);
    if (lbItem.location) sub.push(lbItem.location);
    lbSubmeta.textContent = sub.join(' · ');
    const multi = lbItem.images.length > 1;
    lbPrev.style.display = multi ? 'flex' : 'none';
    lbNext.style.display = multi ? 'flex' : 'none';
  }

  function openLb(id, idx) {
    const item = state.renderedItemMap.get(id);
    if (!item || !item.images || !item.images.length) return;
    lbItem = item;
    lbIdx = Math.max(0, Math.min(idx, item.images.length - 1));
    updateLb();
    lb.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeLb() {
    lb.classList.remove('open');
    document.body.style.overflow = '';
    lbItem = null;
  }

  lbPrev.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!lbItem) return;
    lbIdx = (lbIdx - 1 + lbItem.images.length) % lbItem.images.length;
    updateLb();
  });
  lbNext.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!lbItem) return;
    lbIdx = (lbIdx + 1) % lbItem.images.length;
    updateLb();
  });
  lbClose.addEventListener('click', (e) => { e.stopPropagation(); closeLb(); });
  lb.addEventListener('click', (e) => {
    if (e.target === lb || e.target.classList.contains('mlb-stage')) closeLb();
  });
  document.addEventListener('keydown', (e) => {
    if (!lb.classList.contains('open')) return;
    if (e.key === 'Escape') closeLb();
    else if (e.key === 'ArrowLeft') lbPrev.click();
    else if (e.key === 'ArrowRight') lbNext.click();
  });

  // ---- 事件绑定 ----
  els.textInput.addEventListener('input', () => {
    state.editor.text = els.textInput.value;
    renderPreview();
  });
  els.dateInput.addEventListener('input', () => {
    state.editor.date = els.dateInput.value;
    state.editor.dateTouchedByUser = true;
    refreshExifTip();
    renderPreview();
  });
  els.nowDateBtn.addEventListener('click', () => {
    state.editor.date = formatNowDateTime();
    state.editor.dateTouchedByUser = true;
    syncFormFromEditor();
    renderPreview();
  });
  els.useExifBtn.addEventListener('click', () => {
    if (!state.editor.pendingExifDate) return;
    state.editor.date = state.editor.pendingExifDate;
    state.editor.dateTouchedByUser = true;
    syncFormFromEditor();
    renderPreview();
  });
  els.locationInput.addEventListener('input', () => {
    state.editor.location = els.locationInput.value;
    renderPreview();
  });
  els.titleInput.addEventListener('input', () => {
    state.editor.title = els.titleInput.value;
    renderPreview();
  });

  // Markdown 快捷按钮
  root.querySelectorAll('.ms-md-tools button[data-md]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.getAttribute('data-md');
      const ta = els.textInput;
      const start = ta.selectionStart || 0;
      const end = ta.selectionEnd || 0;
      const selected = ta.value.slice(start, end) || '文字';
      let insert = selected;
      if (kind === 'bold') insert = `**${selected}**`;
      else if (kind === 'italic') insert = `*${selected}*`;
      else if (kind === 'code') insert = `\`${selected}\``;
      else if (kind === 'link') insert = `[${selected}](https://)`;
      ta.value = ta.value.slice(0, start) + insert + ta.value.slice(end);
      ta.focus();
      ta.setSelectionRange(start, start + insert.length);
      state.editor.text = ta.value;
      renderPreview();
    });
  });

  // Emoji 选择器
  let activeEmojiGroup = loadRecentEmojis().length > 0 ? 'recent' : 'face';

  function renderEmojiPicker() {
    const recent = loadRecentEmojis();
    const groups = EMOJI_GROUPS.filter((g) => g.key !== 'recent' || recent.length > 0);
    if (!groups.some((g) => g.key === activeEmojiGroup)) {
      activeEmojiGroup = groups[0].key;
    }

    els.emojiTabs.innerHTML = groups
      .map(
        (g) =>
          `<button type="button" class="ms-emoji-tab${g.key === activeEmojiGroup ? ' is-active' : ''}" data-emoji-group="${g.key}">${g.label}</button>`
      )
      .join('');

    const currentItems = activeEmojiGroup === 'recent'
      ? recent
      : (EMOJI_GROUPS.find((g) => g.key === activeEmojiGroup)?.items || []);

    els.emojiGrid.innerHTML = currentItems
      .map((em) => `<button type="button" class="ms-emoji-item" data-emoji="${em}" title="插入 ${em}">${em}</button>`)
      .join('');
  }

  function closeEmojiPanel() {
    els.emojiPanel.hidden = true;
    els.emojiBtn.classList.remove('is-active');
    els.emojiBtn.setAttribute('aria-expanded', 'false');
  }

  els.emojiBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = els.emojiPanel.hidden;
    if (opening) {
      renderEmojiPicker();
      els.emojiPanel.hidden = false;
      els.emojiBtn.classList.add('is-active');
      els.emojiBtn.setAttribute('aria-expanded', 'true');
    } else {
      closeEmojiPanel();
    }
  });

  // 点击 Emoji 面板内部（含切换分类 Tab、选表情）阻止冒泡，防止触发 document 的关闭监听
  els.emojiPanel.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  els.emojiTabs.addEventListener('click', (e) => {
    e.stopPropagation();
    const tab = e.target.closest('[data-emoji-group]');
    if (!tab) return;
    activeEmojiGroup = tab.getAttribute('data-emoji-group');
    renderEmojiPicker();
  });

  els.emojiGrid.addEventListener('click', (e) => {
    e.stopPropagation();
    const btn = e.target.closest('[data-emoji]');
    if (!btn) return;
    const emoji = btn.getAttribute('data-emoji');
    if (!emoji) return;
    const ta = els.textInput;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    ta.value = ta.value.slice(0, start) + emoji + ta.value.slice(end);
    const nextPos = start + emoji.length;
    ta.focus();
    ta.setSelectionRange(nextPos, nextPos);
    state.editor.text = ta.value;
    recordRecentEmoji(emoji);
    renderPreview();
  });

  document.addEventListener('click', (e) => {
    if (
      !els.emojiPanel.hidden &&
      !els.emojiPanel.contains(e.target) &&
      !e.target.closest('#ms-emoji-btn')
    ) {
      closeEmojiPanel();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.emojiPanel.hidden) {
      closeEmojiPanel();
    }
  });

  // 标签输入与快捷切换
  function addTag(raw) {
    const clean = String(raw || '').trim().replace(/^#+/, '');
    if (!clean || state.editor.tags.includes(clean)) return;
    state.editor.tags.push(clean);
    renderSelectedTags();
    renderSuggestedMeta();
    renderPreview();
  }

  els.tagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
      e.preventDefault();
      addTag(els.tagInput.value);
      els.tagInput.value = '';
    } else if (e.key === 'Backspace' && !els.tagInput.value && state.editor.tags.length > 0) {
      state.editor.tags.pop();
      renderSelectedTags();
      renderSuggestedMeta();
      renderPreview();
    }
  });
  els.tagInput.addEventListener('blur', () => {
    if (els.tagInput.value.trim()) {
      addTag(els.tagInput.value);
      els.tagInput.value = '';
    }
  });

  els.selectedTags.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-tag]');
    if (!btn) return;
    const tag = btn.getAttribute('data-remove-tag');
    state.editor.tags = state.editor.tags.filter((t) => t !== tag);
    renderSelectedTags();
    renderSuggestedMeta();
    renderPreview();
  });

  els.suggestedTags.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-toggle-tag]');
    if (!btn) return;
    const tag = btn.getAttribute('data-toggle-tag');
    if (state.editor.tags.includes(tag)) {
      state.editor.tags = state.editor.tags.filter((t) => t !== tag);
    } else {
      state.editor.tags.push(tag);
    }
    renderSelectedTags();
    renderSuggestedMeta();
    renderPreview();
  });

  // 照片上传与拖拽
  els.dropzone.addEventListener('click', () => els.fileInput.click());
  els.dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      els.fileInput.click();
    }
  });
  els.fileInput.addEventListener('change', (e) => handleFilesSelected(e.target.files));
  els.dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.dropzone.classList.add('is-dragover');
  });
  els.dropzone.addEventListener('dragleave', () => els.dropzone.classList.remove('is-dragover'));
  els.dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    els.dropzone.classList.remove('is-dragover');
    if (e.dataTransfer && e.dataTransfer.files) {
      handleFilesSelected(e.dataTransfer.files);
    }
  });

  // 照片列表操作（移动、删除、单图说明、拖拽排序）
  els.photoList.addEventListener('click', (e) => {
    const moveBtn = e.target.closest('[data-move-photo]');
    if (moveBtn) {
      const idx = parseInt(moveBtn.getAttribute('data-move-photo'), 10);
      const dir = parseInt(moveBtn.getAttribute('data-dir'), 10);
      const target = idx + dir;
      if (target >= 0 && target < state.editor.images.length) {
        const tmp = state.editor.images[idx];
        state.editor.images[idx] = state.editor.images[target];
        state.editor.images[target] = tmp;
        refreshExifTip();
        renderPhotoEditorList();
        renderPreview();
      }
      return;
    }
    const delBtn = e.target.closest('[data-del-photo]');
    if (delBtn) {
      const idx = parseInt(delBtn.getAttribute('data-del-photo'), 10);
      state.editor.images.splice(idx, 1);
      refreshExifTip();
      renderPhotoEditorList();
      renderPreview();
    }
  });

  els.photoList.addEventListener('input', (e) => {
    const capInput = e.target.closest('[data-caption-idx]');
    if (!capInput) return;
    const idx = parseInt(capInput.getAttribute('data-caption-idx'), 10);
    if (state.editor.images[idx]) {
      state.editor.images[idx].caption = capInput.value;
      renderPreview();
    }
  });

  els.photoList.addEventListener('dragstart', (e) => {
    const card = e.target.closest('.ms-photo-item');
    if (!card) return;
    state.dragPhotoIdx = parseInt(card.getAttribute('data-photo-idx'), 10);
    card.classList.add('is-dragging');
  });
  els.photoList.addEventListener('dragend', (e) => {
    const card = e.target.closest('.ms-photo-item');
    if (card) card.classList.remove('is-dragging');
    els.photoList.querySelectorAll('.is-drop-target').forEach((el) => el.classList.remove('is-drop-target'));
    state.dragPhotoIdx = -1;
  });
  els.photoList.addEventListener('dragover', (e) => {
    if (state.dragPhotoIdx < 0) return;
    e.preventDefault();
    const card = e.target.closest('.ms-photo-item');
    els.photoList.querySelectorAll('.is-drop-target').forEach((el) => el.classList.remove('is-drop-target'));
    if (card) card.classList.add('is-drop-target');
  });
  els.photoList.addEventListener('drop', (e) => {
    if (state.dragPhotoIdx < 0) return;
    e.preventDefault();
    const card = e.target.closest('.ms-photo-item');
    if (!card) return;
    const targetIdx = parseInt(card.getAttribute('data-photo-idx'), 10);
    if (targetIdx !== state.dragPhotoIdx && targetIdx >= 0) {
      const [moved] = state.editor.images.splice(state.dragPhotoIdx, 1);
      state.editor.images.splice(targetIdx, 0, moved);
      refreshExifTip();
      renderPhotoEditorList();
      renderPreview();
    }
    state.dragPhotoIdx = -1;
  });

  // 编辑器底部动作
  els.cancelEditBtn.addEventListener('click', () => {
    state.editor = createEmptyEditorState();
    syncFormFromEditor();
    renderPreview();
  });

  els.stageBtn.addEventListener('click', async () => {
    const ok = await stageCurrentEditor();
    if (ok) {
      showBanner('info', `<span>已暂存到本地待发布队列（当前共 ${state.draftsMap.size} 项待发布变更）。可继续编辑或点右上角统一发布。</span>`);
    }
  });

  els.stagePublishBtn.addEventListener('click', () => executePublish());
  els.publishAllBtn.addEventListener('click', () => executePublish());
  els.refreshBtn.addEventListener('click', () => refreshFromGitHub(false));

  // 预览区操作（卡片按钮 + 点击图片灯箱）
  els.previewFeed.addEventListener('click', (e) => {
    const actBtn = e.target.closest('[data-act]');
    if (actBtn) {
      const act = actBtn.getAttribute('data-act');
      const id = actBtn.getAttribute('data-id');
      if (act === 'edit') startEditMoment(id);
      else if (act === 'delete') markDeleteMoment(id);
      else if (act === 'revert') revertMomentDraft(id);
      return;
    }
    const tile = e.target.closest('.moment-photo-tile');
    if (tile) {
      e.preventDefault();
      openLb(tile.getAttribute('data-moment-id'), parseInt(tile.getAttribute('data-photo-idx'), 10) || 0);
    }
  });

  // 预览筛选
  root.querySelectorAll('.ms-filter-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      state.previewFilter = pill.getAttribute('data-filter') || 'all';
      root.querySelectorAll('.ms-filter-pill').forEach((p) => {
        p.classList.toggle('is-active', p === pill);
      });
      renderPreview();
    });
  });

  // 移动端 Tab
  root.querySelectorAll('.ms-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => setMobileTab(btn.getAttribute('data-tab')));
  });

  // 设置弹窗交互
  els.settingsBtn.addEventListener('click', openSettingsModal);
  els.modalClose.addEventListener('click', closeSettingsModal);
  els.modal.addEventListener('click', (e) => {
    if (e.target === els.modal) closeSettingsModal();
  });
  els.toggleTokenVis.addEventListener('click', () => {
    const isMasked = els.cfgToken.classList.toggle('ms-token-masked');
    els.toggleTokenVis.innerHTML = isMasked
      ? '<i class="fas fa-eye" aria-hidden="true"></i>'
      : '<i class="fas fa-eye-slash" aria-hidden="true"></i>';
  });
  els.testConnBtn.addEventListener('click', async () => {
    showModalMsg(true, '正在测试连接…');
    try {
      const info = await testConnection(getModalConfig());
      if (info.canPush) {
        showModalMsg(true, `连接成功：${info.fullName}（具备写入权限）`);
      } else {
        showModalMsg(false, `已连上 ${info.fullName}，但 Token 缺少 Contents 写入权限`);
      }
    } catch (err) {
      showModalMsg(false, err.message || String(err));
    }
  });
  els.saveCfgBtn.addEventListener('click', async () => {
    state.config = getModalConfig();
    saveConfig(state.config);
    closeSettingsModal();
    await refreshFromGitHub(false);
  });
  els.clearTokenBtn.addEventListener('click', () => {
    state.config.token = '';
    saveConfig(state.config);
    els.cfgToken.value = '';
    updateTopbarState();
    showModalMsg(true, '已清除本机保存的 GitHub Token。');
  });

  // ---- 启动初始化 ----
  (async function init() {
    try {
      const { draftsMap, blobsMap } = await loadAllDrafts();
      state.draftsMap = draftsMap;
      state.blobsMap = blobsMap;
    } catch (err) {
      showBanner('error', `<span>本地草稿库初始化失败：${R.escapeHtml(err.message || err)}</span>`);
    }
    syncFormFromEditor();
    renderPreview();
    await refreshFromGitHub(true);
  })();
});
