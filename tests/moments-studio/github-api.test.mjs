import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchRemoteMoments,
  publishAtomicBatch,
  testConnection
} from '../../assets/js/moments-studio/github-api.js';

function jsonRes(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return body; },
    async text() { return JSON.stringify(body); }
  };
}

function encodeUtf8Base64(str) {
  return Buffer.from(str, 'utf8').toString('base64');
}

test('fetchRemoteMoments decodes UTF-8 moments.json and returns commit & blob SHAs', async () => {
  const sample = {
    generatedAt: '2026-12-11T00:00:00.000Z',
    totalMoments: 1,
    totalPhotos: 0,
    items: [{ id: '2026-12-11-aaa111', date: '2026-12-11 12:00', text: '中文足迹测试', images: [] }]
  };

  const mockFetch = async (url) => {
    if (url.endsWith('/git/ref/heads/master')) {
      return jsonRes({ object: { sha: 'commit-sha-1' } });
    }
    if (url.includes('/contents/_data/moments.json?ref=commit-sha-1')) {
      return jsonRes({
        sha: 'moments-blob-sha-1',
        content: encodeUtf8Base64(JSON.stringify(sample))
      });
    }
    throw new Error('Unexpected URL: ' + url);
  };

  const res = await fetchRemoteMoments(
    { owner: 'Witheart', repo: 'witheart.github.io', branch: 'master', token: 'ghp_test' },
    mockFetch
  );
  assert.equal(res.baseCommitSha, 'commit-sha-1');
  assert.equal(res.baseMomentsBlobSha, 'moments-blob-sha-1');
  assert.equal(res.items[0].text, '中文足迹测试');
});

test('publishAtomicBatch creates single commit with uploads, verified deletions, and handles unrelated master advance', async () => {
  const calls = [];
  let blobSeq = 0;

  const mockFetch = async (url, init = {}) => {
    const method = (init.method || 'GET').toUpperCase();
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ method, url, body });

    if (method === 'GET' && url.endsWith('/git/ref/heads/master')) {
      return jsonRes({ object: { sha: 'latest-commit-2' } });
    }
    if (method === 'GET' && url.endsWith('/git/commits/latest-commit-2')) {
      return jsonRes({ sha: 'latest-commit-2', tree: { sha: 'latest-tree-2' } });
    }
    if (method === 'GET' && url.includes('/contents/_data/moments.json?ref=latest-commit-2')) {
      // moments.json 没变，说明只是其他笔记推进了 master
      return jsonRes({ sha: 'moments-blob-sha-1', content: '' });
    }
    if (method === 'GET' && url.includes('/git/trees/latest-tree-2?recursive=1')) {
      return jsonRes({
        tree: [
          { path: 'assets/images/moments/old-1/01.webp', type: 'blob', sha: 'x1' },
          { path: '_data/moments.json', type: 'blob', sha: 'moments-blob-sha-1' }
        ]
      });
    }
    if (method === 'POST' && url.endsWith('/git/blobs')) {
      blobSeq++;
      return jsonRes({ sha: `new-blob-${blobSeq}` }, 201);
    }
    if (method === 'POST' && url.endsWith('/git/trees')) {
      return jsonRes({ sha: 'new-tree-sha' }, 201);
    }
    if (method === 'POST' && url.endsWith('/git/commits')) {
      return jsonRes({ sha: 'new-commit-sha' }, 201);
    }
    if (method === 'PATCH' && url.endsWith('/git/refs/heads/master')) {
      return jsonRes({ object: { sha: 'new-commit-sha' } });
    }
    throw new Error(`Unexpected call: ${method} ${url}`);
  };

  const fakeBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/webp' });
  const result = await publishAtomicBatch({
    config: { owner: 'Witheart', repo: 'witheart.github.io', branch: 'master', token: 'ghp_test' },
    baseMomentsBlobSha: 'moments-blob-sha-1',
    nextJson: { generatedAt: '2026-12-13T10:00:00Z', totalMoments: 1, totalPhotos: 1, items: [] },
    uploads: [{ path: 'assets/images/moments/m1/p_1.webp', blob: fakeBlob }],
    deleteCandidates: [
      'assets/images/moments/old-1/01.webp',
      'assets/images/moments/already-gone/02.webp' // 远端已不存在，应被过滤掉不发 sha:null
    ],
    commitMessage: 'moments: studio publish (+1 -1)',
    fetchImpl: mockFetch
  });

  assert.equal(result.commitSha, 'new-commit-sha');
  const treeCall = calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/trees'));
  assert.equal(treeCall.body.base_tree, 'latest-tree-2');
  assert.deepEqual(
    treeCall.body.tree.map((e) => ({ path: e.path, deleted: e.sha === null })),
    [
      { path: 'assets/images/moments/m1/p_1.webp', deleted: false },
      { path: '_data/moments.json', deleted: false },
      { path: 'assets/images/moments/old-1/01.webp', deleted: true }
    ]
  );

  const refCall = calls.find((c) => c.method === 'PATCH' && c.url.endsWith('/git/refs/heads/master'));
  assert.equal(refCall.body.force, false);
  assert.equal(refCall.body.sha, 'new-commit-sha');
});

test('publishAtomicBatch aborts with MOMENTS_CONFLICT when remote moments.json changed', async () => {
  const mockFetch = async (url) => {
    if (url.endsWith('/git/ref/heads/master')) return jsonRes({ object: { sha: 'commit-2' } });
    if (url.endsWith('/git/commits/commit-2')) return jsonRes({ sha: 'commit-2', tree: { sha: 'tree-2' } });
    if (url.includes('/contents/_data/moments.json?ref=commit-2')) {
      return jsonRes({ sha: 'different-blob-sha-999', content: '' });
    }
    throw new Error('Should not upload blobs after conflict');
  };

  await assert.rejects(
    () =>
      publishAtomicBatch({
        config: { owner: 'Witheart', repo: 'witheart.github.io', branch: 'master', token: 'ghp_test' },
        baseMomentsBlobSha: 'moments-blob-sha-1',
        nextJson: { items: [] },
        uploads: [],
        deleteCandidates: [],
        commitMessage: 'test',
        fetchImpl: mockFetch
      }),
    (err) => err && err.code === 'MOMENTS_CONFLICT'
  );
});

test('testConnection translates 401 into clear Chinese error message', async () => {
  const mockFetch = async () => jsonRes({ message: 'Bad credentials' }, 401);
  await assert.rejects(
    () => testConnection({ owner: 'Witheart', repo: 'witheart.github.io', branch: 'master', token: 'bad' }, mockFetch),
    /Token 无效或已过期/
  );
});
