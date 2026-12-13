// GitHub REST & Git Data API 客户端：
// 1. 实时读取 master 最新 _data/moments.json
// 2. 将所有新增图片、删除旧图与 _data/moments.json 打包为严格 1 个原子 Commit
// 3. 并发防冲突：其他文章更新不打扰，线上 moments.json 被他人改动时精准拦截

const API_BASE = 'https://api.github.com';
const MOMENTS_JSON_PATH = '_data/moments.json';

export const DEFAULT_CONFIG = {
  owner: 'Witheart',
  repo: 'witheart.github.io',
  branch: 'master',
  token: ''
};

export function createApiError(message, code = 'GITHUB_ERROR', status = 0) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, sub);
  }
  return btoa(binary);
}

function base64ToUtf8(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

async function blobToBase64(blob) {
  const buf = await blob.arrayBuffer();
  return bytesToBase64(new Uint8Array(buf));
}

function utf8ToBase64(text) {
  return bytesToBase64(new TextEncoder().encode(text));
}

async function ghRequest(config, endpoint, options = {}, fetchImpl = globalThis.fetch) {
  const url = `${API_BASE}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}${endpoint}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  if (config.token) {
    headers.Authorization = `Bearer ${config.token.trim()}`;
  }
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  let res;
  try {
    res = await fetchImpl(url, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store'
    });
  } catch (err) {
    throw createApiError(`网络请求失败，请检查网络连接（${err.message || err}）`, 'NETWORK_ERROR', 0);
  }

  if (!res.ok) {
    let detail = '';
    try {
      const data = await res.json();
      detail = data && data.message ? data.message : '';
    } catch (_) {
      detail = '';
    }
    if (res.status === 401) {
      throw createApiError('GitHub Token 无效或已过期，请在设置中重新填写。', 'AUTH_ERROR', 401);
    }
    if (res.status === 403) {
      throw createApiError(
        `GitHub 拒绝访问（403）：请确认 Token 已授予 ${config.owner}/${config.repo} 的 Contents: Read and write 权限。${detail ? ' (' + detail + ')' : ''}`,
        'FORBIDDEN',
        403
      );
    }
    if (res.status === 404 && options.allowNotFound) {
      return null;
    }
    if (res.status === 422) {
      throw createApiError(
        `GitHub 拒绝提交（422），可能分支刚被更新，请刷新后重试。${detail ? ' (' + detail + ')' : ''}`,
        'UNPROCESSABLE',
        422
      );
    }
    throw createApiError(`GitHub API 请求失败（${res.status}）：${detail || '未知错误'}`, 'HTTP_ERROR', res.status);
  }

  return res.json();
}

export async function testConnection(config, fetchImpl = globalThis.fetch) {
  if (!config || !config.token || !config.token.trim()) {
    throw createApiError('请先填写 GitHub Personal Access Token', 'NO_TOKEN', 0);
  }
  const repoInfo = await ghRequest(config, '', { method: 'GET' }, fetchImpl);
  const canPush = Boolean(repoInfo && repoInfo.permissions && repoInfo.permissions.push);
  return {
    fullName: repoInfo.full_name,
    defaultBranch: repoInfo.default_branch,
    canPush
  };
}

export async function fetchRemoteMoments(config, fetchImpl = globalThis.fetch) {
  const branch = config.branch || DEFAULT_CONFIG.branch;
  const ref = await ghRequest(config, `/git/ref/heads/${encodeURIComponent(branch)}`, {}, fetchImpl);
  const baseCommitSha = ref && ref.object && ref.object.sha;
  if (!baseCommitSha) {
    throw createApiError(`未找到分支 ${branch}`, 'BRANCH_NOT_FOUND', 404);
  }

  const contentObj = await ghRequest(
    config,
    `/contents/${MOMENTS_JSON_PATH}?ref=${encodeURIComponent(baseCommitSha)}`,
    { allowNotFound: true },
    fetchImpl
  );

  if (!contentObj) {
    return {
      items: [],
      baseCommitSha,
      baseMomentsBlobSha: null,
      rawJson: { generatedAt: '', totalMoments: 0, totalPhotos: 0, items: [] }
    };
  }

  let parsed = { items: [] };
  if (contentObj.content) {
    parsed = JSON.parse(base64ToUtf8(contentObj.content));
  } else if (contentObj.sha) {
    // 文件大于 1MB 时 Contents API 不直接返回 content，改从 Git Blobs API 拉取
    const blob = await ghRequest(config, `/git/blobs/${contentObj.sha}`, {}, fetchImpl);
    parsed = JSON.parse(base64ToUtf8(blob.content));
  }

  return {
    items: Array.isArray(parsed.items) ? parsed.items : [],
    baseCommitSha,
    baseMomentsBlobSha: contentObj.sha || null,
    rawJson: parsed
  };
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;

  async function runner() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = [];
  const count = Math.min(concurrency, Math.max(1, items.length));
  for (let i = 0; i < count; i++) {
    workers.push(runner());
  }
  await Promise.all(workers);
  return results;
}

/**
 * 批量单 Commit 原子提交到 GitHub 仓库。
 */
export async function publishAtomicBatch({
  config,
  baseMomentsBlobSha,
  nextJson,
  uploads = [],
  deleteCandidates = [],
  commitMessage = 'moments: studio publish',
  onProgress = () => {},
  fetchImpl = globalThis.fetch
}) {
  if (!config || !config.token || !config.token.trim()) {
    throw createApiError('请先配置 GitHub Token 再发布', 'NO_TOKEN', 0);
  }

  const branch = config.branch || DEFAULT_CONFIG.branch;

  onProgress({ step: 'check', message: '检查远端最新状态…', percent: 5 });
  const ref = await ghRequest(config, `/git/ref/heads/${encodeURIComponent(branch)}`, {}, fetchImpl);
  const latestCommitSha = ref.object.sha;
  const latestCommit = await ghRequest(config, `/git/commits/${latestCommitSha}`, {}, fetchImpl);
  const latestTreeSha = latestCommit.tree.sha;

  // 并发防冲突检查：只比对 _data/moments.json 的 blob SHA
  if (baseMomentsBlobSha) {
    const latestMoments = await ghRequest(
      config,
      `/contents/${MOMENTS_JSON_PATH}?ref=${encodeURIComponent(latestCommitSha)}`,
      { allowNotFound: true },
      fetchImpl
    );
    const currentRemoteBlobSha = latestMoments ? latestMoments.sha : null;
    if (currentRemoteBlobSha && currentRemoteBlobSha !== baseMomentsBlobSha) {
      throw createApiError(
        '检测到线上 _data/moments.json 已被其他设备更新，为避免覆盖已暂停发布。请先拉取最新线上数据。',
        'MOMENTS_CONFLICT',
        409
      );
    }
  }

  // 若存在待删旧图，先核对远端 Tree 中确实存在的路径，避免 sha:null 触发 422
  let verifiedDeletes = [];
  if (deleteCandidates.length > 0) {
    onProgress({ step: 'tree-check', message: '核对待清理的旧图片…', percent: 12 });
    const remoteTree = await ghRequest(
      config,
      `/git/trees/${latestTreeSha}?recursive=1`,
      {},
      fetchImpl
    );
    const existingPaths = new Set(
      (remoteTree && Array.isArray(remoteTree.tree) ? remoteTree.tree : [])
        .filter((entry) => entry && entry.type === 'blob')
        .map((entry) => entry.path)
    );
    verifiedDeletes = deleteCandidates.filter((p) => existingPaths.has(p));
  }

  // 并发上传所有新增图片 Blobs（并发度 4）
  let uploadedCount = 0;
  const uploadedEntries = await runPool(uploads, 4, async (item) => {
    const b64 = await blobToBase64(item.blob);
    const created = await ghRequest(
      config,
      '/git/blobs',
      { method: 'POST', body: { content: b64, encoding: 'base64' } },
      fetchImpl
    );
    uploadedCount++;
    const pct = 15 + Math.round((uploadedCount / Math.max(1, uploads.length)) * 65);
    onProgress({
      step: 'upload',
      message: `正在上传图片 (${uploadedCount} / ${uploads.length})…`,
      percent: pct
    });
    return { path: item.path, mode: '100644', type: 'blob', sha: created.sha };
  });

  // 上传新的 _data/moments.json
  onProgress({ step: 'json', message: '正在写入 _data/moments.json…', percent: 84 });
  const jsonText = JSON.stringify(nextJson, null, 2) + '\n';
  const jsonBlob = await ghRequest(
    config,
    '/git/blobs',
    { method: 'POST', body: { content: utf8ToBase64(jsonText), encoding: 'base64' } },
    fetchImpl
  );

  // 组装原子 Tree
  const treeEntries = [
    ...uploadedEntries,
    { path: MOMENTS_JSON_PATH, mode: '100644', type: 'blob', sha: jsonBlob.sha },
    ...verifiedDeletes.map((p) => ({ path: p, mode: '100644', type: 'blob', sha: null }))
  ];

  onProgress({ step: 'commit', message: '正在打包为单次提交…', percent: 92 });
  const newTree = await ghRequest(
    config,
    '/git/trees',
    { method: 'POST', body: { base_tree: latestTreeSha, tree: treeEntries } },
    fetchImpl
  );

  const newCommit = await ghRequest(
    config,
    '/git/commits',
    {
      method: 'POST',
      body: {
        message: commitMessage,
        tree: newTree.sha,
        parents: [latestCommitSha]
      }
    },
    fetchImpl
  );

  await ghRequest(
    config,
    `/git/refs/heads/${encodeURIComponent(branch)}`,
    { method: 'PATCH', body: { sha: newCommit.sha, force: false } },
    fetchImpl
  );

  onProgress({ step: 'done', message: '发布成功！', percent: 100 });
  return {
    commitSha: newCommit.sha,
    momentsBlobSha: jsonBlob.sha,
    deletedCount: verifiedDeletes.length,
    uploadedCount: uploadedEntries.length
  };
}
