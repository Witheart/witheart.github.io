// Moments Studio 纯逻辑状态合并与发布计划生成引擎（无 DOM 依赖）

const MOMENTS_IMG_PREFIX = 'assets/images/moments/';

function stripLeadingSlash(p) {
  return String(p || '').replace(/^\/+/, '');
}

function isManagedMomentImage(repoPath) {
  return stripLeadingSlash(repoPath).startsWith(MOMENTS_IMG_PREFIX);
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

export function formatNowDateTime(now = new Date()) {
  return (
    now.getFullYear() + '-' +
    pad2(now.getMonth() + 1) + '-' +
    pad2(now.getDate()) + ' ' +
    pad2(now.getHours()) + ':' +
    pad2(now.getMinutes())
  );
}

export function generateMomentId(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4}-\d{2}-\d{2})/);
  const prefix = m ? m[1] : formatNowDateTime().slice(0, 10);
  const chars = '0123456789abcdefghijklmnopqrstuvwxyz';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}-${suffix}`;
}

export function generatePhotoStem(index) {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 5);
  return `p_${ts}${rand}_${index + 1}`;
}

export function sortMomentsDesc(items) {
  return (Array.isArray(items) ? items : []).slice().sort((a, b) => {
    return (
      String((b && b.date) || '').localeCompare(String((a && a.date) || '')) ||
      String((b && b.id) || '').localeCompare(String((a && a.id) || ''))
    );
  });
}

function normalizeItemForOutput(raw, resolvedImages) {
  const out = {
    id: String(raw.id).trim(),
    date: String(raw.date || '').trim(),
    text: String(raw.text || '').trim(),
    images: resolvedImages
  };
  const title = String(raw.title || '').trim();
  const location = String(raw.location || '').trim();
  const tags = Array.isArray(raw.tags)
    ? raw.tags.map((t) => String(t).trim()).filter(Boolean)
    : [];
  if (title) out.title = title;
  if (location) out.location = location;
  if (tags.length > 0) out.tags = tags;
  return out;
}

/**
 * 合并线上数据、本地草稿队列与当前正在左栏编辑的实时条目，用于右侧所见即所得预览。
 * @param {Array} remoteItems
 * @param {Map<string, {op: 'create'|'update'|'delete', data?: object}>} draftsMap
 * @param {{ id: string, mode: 'create'|'edit', item: object } | null} liveEdit
 */
export function mergeMomentsWithDrafts(remoteItems, draftsMap, liveEdit = null) {
  const drafts = draftsMap instanceof Map ? draftsMap : new Map();
  const byId = new Map();

  for (const item of Array.isArray(remoteItems) ? remoteItems : []) {
    byId.set(item.id, { item, status: 'clean', draft: null });
  }

  for (const [id, draft] of drafts.entries()) {
    if (!draft) continue;
    if (draft.op === 'create' && draft.data) {
      byId.set(id, { item: draft.data, status: 'create', draft });
    } else if (draft.op === 'update' && draft.data) {
      byId.set(id, { item: draft.data, status: 'update', draft });
    } else if (draft.op === 'delete') {
      const existing = byId.get(id);
      if (existing) {
        byId.set(id, { item: existing.item, status: 'delete', draft });
      }
    }
  }

  if (liveEdit && liveEdit.item && liveEdit.id) {
    const isHasContent =
      Boolean(String(liveEdit.item.text || '').trim()) ||
      Boolean(String(liveEdit.item.title || '').trim()) ||
      (Array.isArray(liveEdit.item.images) && liveEdit.item.images.length > 0);
    if (liveEdit.mode === 'edit') {
      const prev = byId.get(liveEdit.id);
      byId.set(liveEdit.id, {
        item: liveEdit.item,
        status: prev && prev.status === 'create' ? 'editing-new' : 'editing-existing',
        draft: prev ? prev.draft : null
      });
    } else if (isHasContent) {
      byId.set(liveEdit.id, {
        item: liveEdit.item,
        status: 'editing-new',
        draft: null
      });
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    return (
      String((b.item && b.item.date) || '').localeCompare(String((a.item && a.item.date) || '')) ||
      String((b.item && b.item.id) || '').localeCompare(String((a.item && a.item.id) || ''))
    );
  });
}

/**
 * 计算单次原子发布的最终 JSON、待上传文件清单、待清理旧图路径及提交说明。
 */
export function buildPublishPlan({ remoteItems, draftsMap, blobsMap, nowIso = new Date().toISOString() }) {
  const remoteList = Array.isArray(remoteItems) ? remoteItems : [];
  const drafts = draftsMap instanceof Map ? draftsMap : new Map();
  const blobs = blobsMap instanceof Map ? blobsMap : new Map();

  const remoteImagePaths = new Set();
  for (const item of remoteList) {
    for (const img of Array.isArray(item.images) ? item.images : []) {
      if (img && img.src && isManagedMomentImage(img.src)) {
        remoteImagePaths.add(stripLeadingSlash(img.src));
      }
      if (img && img.thumb && isManagedMomentImage(img.thumb)) {
        remoteImagePaths.add(stripLeadingSlash(img.thumb));
      }
    }
  }

  const nextById = new Map();
  for (const item of remoteList) {
    nextById.set(item.id, item);
  }

  let createdCount = 0;
  let updatedCount = 0;
  let deletedCount = 0;
  const uploads = [];

  for (const [id, draft] of drafts.entries()) {
    if (!draft) continue;
    if (draft.op === 'delete') {
      if (nextById.has(id)) {
        nextById.delete(id);
        deletedCount++;
      }
      continue;
    }

    if (!draft.data) continue;
    const isCreate = draft.op === 'create' || !nextById.has(id);
    if (isCreate) createdCount++;
    else updatedCount++;

    const rawImages = Array.isArray(draft.data.images) ? draft.data.images : [];
    const resolvedImages = [];

    for (let i = 0; i < rawImages.length; i++) {
      const img = rawImages[i];
      if (!img) continue;
      if (img.localBlobId) {
        const blobRec = blobs.get(img.localBlobId);
        if (!blobRec || !blobRec.fullBlob || !blobRec.thumbBlob) {
          throw new Error(`找不到本地待上传图片数据（${img.localBlobId}），请重新选择照片`);
        }
        const ext = blobRec.ext || img.ext || 'webp';
        const stem = generatePhotoStem(i);
        const fullRepoPath = `${MOMENTS_IMG_PREFIX}${id}/${stem}.${ext}`;
        const thumbRepoPath = `${MOMENTS_IMG_PREFIX}${id}/${stem}_thumb.${ext}`;

        uploads.push({ path: fullRepoPath, blob: blobRec.fullBlob });
        uploads.push({ path: thumbRepoPath, blob: blobRec.thumbBlob });

        const meta = {
          src: '/' + fullRepoPath,
          thumb: '/' + thumbRepoPath,
          w: blobRec.w || img.w || 0,
          h: blobRec.h || img.h || 0
        };
        const caption = String(img.caption || '').trim();
        if (caption) meta.caption = caption;
        resolvedImages.push(meta);
      } else if (img.src) {
        const meta = {
          src: img.src,
          thumb: img.thumb || img.src,
          w: img.w || 0,
          h: img.h || 0
        };
        const caption = String(img.caption || '').trim();
        if (caption) meta.caption = caption;
        resolvedImages.push(meta);
      }
    }

    nextById.set(id, normalizeItemForOutput({ ...draft.data, id }, resolvedImages));
  }

  const finalItems = sortMomentsDesc(Array.from(nextById.values()));
  const keptImagePaths = new Set();
  let totalPhotos = 0;
  for (const item of finalItems) {
    for (const img of Array.isArray(item.images) ? item.images : []) {
      totalPhotos++;
      if (img.src && isManagedMomentImage(img.src)) {
        keptImagePaths.add(stripLeadingSlash(img.src));
      }
      if (img.thumb && isManagedMomentImage(img.thumb)) {
        keptImagePaths.add(stripLeadingSlash(img.thumb));
      }
    }
  }

  const deleteCandidates = [];
  for (const oldPath of remoteImagePaths) {
    if (!keptImagePaths.has(oldPath)) {
      deleteCandidates.push(oldPath);
    }
  }

  const parts = [];
  if (createdCount > 0) parts.push(`+${createdCount}`);
  if (updatedCount > 0) parts.push(`~${updatedCount}`);
  if (deletedCount > 0) parts.push(`-${deletedCount}`);
  const commitMessage = parts.length > 0
    ? `moments: studio publish (${parts.join(' ')})`
    : 'moments: studio sync';

  return {
    nextJson: {
      generatedAt: nowIso,
      totalMoments: finalItems.length,
      totalPhotos,
      items: finalItems
    },
    uploads,
    deleteCandidates,
    summary: { created: createdCount, updated: updatedCount, deleted: deletedCount },
    commitMessage
  };
}

export function extractSuggestions(items) {
  const tagCounts = new Map();
  const locationSet = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    if (item && item.location) {
      const loc = String(item.location).trim();
      if (loc) locationSet.add(loc);
    }
    for (const t of Array.isArray(item && item.tags) ? item.tags : []) {
      const clean = String(t).trim();
      if (!clean) continue;
      tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
    }
  }
  const tags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
    .map(([t]) => t);
  return { tags, locations: Array.from(locationSet) };
}
