import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const renderer = require('../../assets/js/moments-renderer.js');

test('escapeHtml escapes special HTML characters', () => {
  assert.equal(
    renderer.escapeHtml(`<script>alert("x" & 'y')</script>`),
    '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;'
  );
});

test('renderText supports bold, italic, inline code, links, paragraphs, and escapes XSS', () => {
  const input = '**加粗** *斜体* `code` [博客](https://witheart.top)\n\n<img src=x onerror=alert(1)>';
  const html = renderer.renderText(input);
  assert.match(html, /<strong>加粗<\/strong>/);
  assert.match(html, /<em>斜体<\/em>/);
  assert.match(html, /<code>code<\/code>/);
  assert.match(html, /<a href="https:\/\/witheart\.top" target="_blank" rel="noopener noreferrer">博客<\/a>/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /<\/p><p>/);
});

test('joinBase preserves http(s), blob:, and data: URLs and joins relative paths', () => {
  assert.equal(renderer.joinBase('/blog', '/assets/a.webp'), '/blog/assets/a.webp');
  assert.equal(renderer.joinBase('', 'assets/a.webp'), '/assets/a.webp');
  assert.equal(renderer.joinBase('/blog', 'https://example.com/a.webp'), 'https://example.com/a.webp');
  assert.equal(renderer.joinBase('/blog', 'blob:https://witheart.top/123'), 'blob:https://witheart.top/123');
  assert.equal(renderer.joinBase('/blog', 'data:image/webp;base64,AAA'), 'data:image/webp;base64,AAA');
});

test('gridClassForCount maps image counts correctly', () => {
  assert.equal(renderer.gridClassForCount(1), 'grid-1');
  assert.equal(renderer.gridClassForCount(2), 'grid-2');
  assert.equal(renderer.gridClassForCount(3), 'grid-3');
  assert.equal(renderer.gridClassForCount(4), 'grid-4');
  assert.equal(renderer.gridClassForCount(5), 'grid-3');
  assert.equal(renderer.gridClassForCount(9), 'grid-3');
});

test('buildItemHtml renders single-image aspect ratio, tags, location, title, and optional header slot', () => {
  const html = renderer.buildItemHtml(
    {
      id: '2026-12-13-abc123',
      date: '2026-12-13 18:00',
      title: '日落',
      location: '深圳湾',
      tags: ['生活', '日落'],
      text: '今天很美',
      images: [
        { src: 'blob:full-1', thumb: 'blob:thumb-1', w: 800, h: 1200, caption: '海边' }
      ]
    },
    {
      authorName: 'Witheart',
      authorAvatar: '/assets/images/bio.jpg',
      baseUrl: '',
      extraCardClass: 'is-draft-create',
      topSlotHtml: '<div class="studio-badge">待新增</div>'
    }
  );
  assert.match(html, /class="moment-card is-draft-create"/);
  assert.match(html, /<div class="studio-badge">待新增<\/div>/);
  assert.match(html, /style="aspect-ratio:800\/1200"/);
  assert.match(html, /src="blob:thumb-1"/);
  assert.match(html, /data-full="blob:full-1"/);
  assert.match(html, /<h3 class="moment-title">日落<\/h3>/);
  assert.match(html, /#生活/);
  assert.match(html, /深圳湾/);
});

test('sortItems orders by date descending then id descending', () => {
  const sorted = renderer.sortItems([
    { id: 'a', date: '2026-10-01 10:00' },
    { id: 'c', date: '2026-12-01 10:00' },
    { id: 'b', date: '2026-12-01 10:00' }
  ]);
  assert.deepEqual(sorted.map((x) => x.id), ['c', 'b', 'a']);
});
