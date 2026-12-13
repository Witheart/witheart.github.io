// Moments Studio IndexedDB 本地草稿持久化层
// 支持离线暂存多条待新增/修改/删除动态以及压缩后的 WebP Blob（不受 localStorage 5MB 上限限制）

const DB_NAME = 'moments-studio-db';
const DB_VERSION = 1;
const STORE_DRAFTS = 'drafts';
const STORE_BLOBS = 'blobs';

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB 请求失败'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB 事务失败'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB 事务中止'));
  });
}

export function openDraftDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        db.createObjectStore(STORE_DRAFTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('无法打开浏览器本地草稿库'));
  });
}

export async function loadAllDrafts() {
  const db = await openDraftDb();
  try {
    const tx = db.transaction([STORE_DRAFTS, STORE_BLOBS], 'readonly');
    const [draftRows, blobRows] = await Promise.all([
      reqToPromise(tx.objectStore(STORE_DRAFTS).getAll()),
      reqToPromise(tx.objectStore(STORE_BLOBS).getAll())
    ]);
    const draftsMap = new Map();
    for (const row of draftRows || []) {
      draftsMap.set(row.id, {
        op: row.op,
        updatedAt: row.updatedAt,
        data: row.data || null
      });
    }
    const blobsMap = new Map();
    for (const row of blobRows || []) {
      blobsMap.set(row.id, row);
    }
    return { draftsMap, blobsMap };
  } finally {
    db.close();
  }
}

export async function saveBlobRecord(blobId, record) {
  const db = await openDraftDb();
  try {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    tx.objectStore(STORE_BLOBS).put({ id: blobId, ...record });
    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function saveDraft(momentId, draftRecord, extraBlobs = []) {
  const db = await openDraftDb();
  try {
    const tx = db.transaction([STORE_DRAFTS, STORE_BLOBS], 'readwrite');
    const draftStore = tx.objectStore(STORE_DRAFTS);
    const blobStore = tx.objectStore(STORE_BLOBS);

    draftStore.put({
      id: momentId,
      op: draftRecord.op,
      updatedAt: draftRecord.updatedAt || Date.now(),
      data: draftRecord.data || null
    });

    for (const item of extraBlobs) {
      if (item && item.id) {
        blobStore.put(item);
      }
    }

    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function deleteDraft(momentId) {
  const db = await openDraftDb();
  try {
    const tx = db.transaction(STORE_DRAFTS, 'readwrite');
    tx.objectStore(STORE_DRAFTS).delete(momentId);
    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function gcOrphanBlobs(activeBlobIds) {
  const keep = activeBlobIds instanceof Set ? activeBlobIds : new Set();
  const db = await openDraftDb();
  try {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    const store = tx.objectStore(STORE_BLOBS);
    const keys = await reqToPromise(store.getAllKeys());
    for (const key of keys || []) {
      if (!keep.has(key)) {
        store.delete(key);
      }
    }
    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function clearAllDrafts() {
  const db = await openDraftDb();
  try {
    const tx = db.transaction([STORE_DRAFTS, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_DRAFTS).clear();
    tx.objectStore(STORE_BLOBS).clear();
    await txDone(tx);
  } finally {
    db.close();
  }
}
