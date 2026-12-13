import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateMomentId,
  mergeMomentsWithDrafts,
  buildPublishPlan,
  extractSuggestions
} from '../../assets/js/moments-studio/state.js';

test('generateMomentId creates ASCII URL-safe id prefixed with date', () => {
  const id = generateMomentId('2026-12-13 18:20');
  assert.match(id, /^2026-12-13-[a-z0-9]{6}$/);
});

test('mergeMomentsWithDrafts merges create/update/delete drafts and live editing preview', () => {
  const remote = [
    { id: '2026-10-01-aaa111', date: '2026-10-01 10:00', text: '旧动态1', images: [], tags: ['生活'] },
    { id: '2026-11-01-bbb222', date: '2026-11-01 10:00', text: '旧动态2', images: [], tags: ['旅游'] }
  ];
  const drafts = new Map([
    [
      '2026-12-13-ccc333',
      {
        op: 'create',
        data: { id: '2026-12-13-ccc333', date: '2026-12-13 12:00', text: '新动态', images: [], tags: ['日落'] }
      }
    ],
    [
      '2026-11-01-bbb222',
      {
        op: 'update',
        data: { id: '2026-11-01-bbb222', date: '2026-11-01 10:00', text: '改过的动态2', images: [], tags: ['旅游'] }
      }
    ],
    [
      '2026-10-01-aaa111',
      { op: 'delete' }
    ]
  ]);

  const merged = mergeMomentsWithDrafts(remote, drafts, {
    id: '2026-12-13-live01',
    mode: 'create',
    item: { id: '2026-12-13-live01', date: '2026-12-13 19:00', text: '正在打字...', images: [] }
  });

  assert.equal(merged.length, 4);
  assert.equal(merged[0].item.id, '2026-12-13-live01');
  assert.equal(merged[0].status, 'editing-new');
  assert.equal(merged[1].item.id, '2026-12-13-ccc333');
  assert.equal(merged[1].status, 'create');
  assert.equal(merged[2].item.text, '改过的动态2');
  assert.equal(merged[2].status, 'update');
  assert.equal(merged[3].item.id, '2026-10-01-aaa111');
  assert.equal(merged[3].status, 'delete');
});

test('buildPublishPlan creates uploads, preserves untouched remote images, and computes exact safe deletions', () => {
  const remote = [
    {
      id: '2026-11-01-bbb222',
      date: '2026-11-01 10:00',
      text: '原动态',
      images: [
        { src: '/assets/images/moments/2026-11-01-bbb222/01.webp', thumb: '/assets/images/moments/2026-11-01-bbb222/01_thumb.webp', w: 1200, h: 800 },
        { src: '/assets/images/moments/2026-11-01-bbb222/02.webp', thumb: '/assets/images/moments/2026-11-01-bbb222/02_thumb.webp', w: 1200, h: 800 }
      ]
    },
    {
      id: '2026-10-01-aaa111',
      date: '2026-10-01 10:00',
      text: '要删的动态',
      images: [
        { src: '/assets/images/moments/2026-10-01-aaa111/01.webp', thumb: '/assets/images/moments/2026-10-01-aaa111/01_thumb.webp', w: 800, h: 600 },
        // 非 moments 目录的路径不应进入删除清单
        { src: '/assets/images/bio.jpg', thumb: '/assets/images/bio.jpg', w: 200, h: 200 }
      ]
    }
  ];

  const fakeFullBlob = { size: 100 };
  const fakeThumbBlob = { size: 30 };
  const blobsMap = new Map([
    ['blob-1', { fullBlob: fakeFullBlob, thumbBlob: fakeThumbBlob, ext: 'webp', w: 1600, h: 1200 }]
  ]);

  const drafts = new Map([
    [
      '2026-11-01-bbb222',
      {
        op: 'update',
        data: {
          id: '2026-11-01-bbb222',
          date: '2026-11-01 10:00',
          text: '删了第2张，新增1张',
          location: '上海',
          tags: ['城市'],
          images: [
            { src: '/assets/images/moments/2026-11-01-bbb222/01.webp', thumb: '/assets/images/moments/2026-11-01-bbb222/01_thumb.webp', w: 1200, h: 800, caption: '保留图' },
            { localBlobId: 'blob-1', w: 1600, h: 1200, ext: 'webp', caption: '新增图' }
          ]
        }
      }
    ],
    [
      '2026-10-01-aaa111',
      { op: 'delete' }
    ]
  ]);

  const plan = buildPublishPlan({
    remoteItems: remote,
    draftsMap: drafts,
    blobsMap,
    nowIso: '2026-12-13T10:30:00.000Z'
  });

  assert.equal(plan.nextJson.generatedAt, '2026-12-13T10:30:00.000Z');
  assert.equal(plan.nextJson.totalMoments, 1);
  assert.equal(plan.nextJson.totalPhotos, 2);
  assert.equal(plan.nextJson.items[0].images[0].src, '/assets/images/moments/2026-11-01-bbb222/01.webp');
  assert.equal(plan.nextJson.items[0].images[0].caption, '保留图');
  assert.match(plan.nextJson.items[0].images[1].src, /^\/assets\/images\/moments\/2026-11-01-bbb222\/p_[a-z0-9]+_2\.webp$/);
  assert.equal(plan.nextJson.items[0].images[1].caption, '新增图');

  // 上传 2 个文件（1 大图 + 1 缩略图）
  assert.equal(plan.uploads.length, 2);
  assert.equal(plan.uploads[0].blob, fakeFullBlob);
  assert.equal(plan.uploads[1].blob, fakeThumbBlob);

  // 删除清单精确包含 bbb222/02 + aaa111/01，且不包含 bio.jpg
  assert.deepEqual(plan.deleteCandidates.sort(), [
    'assets/images/moments/2026-10-01-aaa111/01.webp',
    'assets/images/moments/2026-10-01-aaa111/01_thumb.webp',
    'assets/images/moments/2026-11-01-bbb222/02.webp',
    'assets/images/moments/2026-11-01-bbb222/02_thumb.webp'
  ]);
  assert.equal(plan.commitMessage, 'moments: studio publish (~1 -1)');
});

test('extractSuggestions aggregates unique tags by frequency and unique locations', () => {
  const { tags, locations } = extractSuggestions([
    { tags: ['生活', '日落'], location: '深圳湾' },
    { tags: ['生活', '咖啡'], location: '南山' },
    { tags: ['生活'], location: '深圳湾' }
  ]);
  assert.equal(tags[0], '生活');
  assert.equal(tags.length, 3);
  assert.deepEqual(locations, ['深圳湾', '南山']);
});
