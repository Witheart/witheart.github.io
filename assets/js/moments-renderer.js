// 共享「足迹 / 时光轴」卡片渲染纯函数模块
// 同时支持浏览器全局 window.MomentsRenderer 与 Node.js CommonJS 导入
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MomentsRenderer = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // 安全渲染轻量 Markdown（加粗、斜体、行内代码、链接、段落换行）
  function renderText(raw) {
    if (!raw) return '';
    var text = escapeHtml(String(raw).trim());
    text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, function (_, label, url) {
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    });
    text = text.replace(/`([^`]+)`/g, '<code>$1</code>');
    text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    var paragraphs = text.split(/\n{2,}/);
    return paragraphs
      .map(function (p) {
        return '<p>' + p.replace(/\n/g, '<br>') + '</p>';
      })
      .join('');
  }

  function joinBase(baseUrl, path) {
    if (!path) return '';
    if (/^(https?:\/\/|blob:|data:)/i.test(path)) return path;
    var b = (baseUrl || '').replace(/\/+$/, '');
    var p = path.charAt(0) === '/' ? path : '/' + path;
    return b + p;
  }

  function formatDateDisplay(dateStr) {
    if (!dateStr) return '';
    return String(dateStr).trim();
  }

  function getYear(dateStr) {
    var m = String(dateStr || '').match(/^(\d{4})/);
    return m ? m[1] : '';
  }

  function gridClassForCount(n) {
    if (n <= 1) return 'grid-1';
    if (n === 2) return 'grid-2';
    if (n === 4) return 'grid-4';
    return 'grid-3';
  }

  function sortItems(items) {
    return (Array.isArray(items) ? items : []).slice().sort(function (a, b) {
      return (
        String((b && b.date) || '').localeCompare(String((a && a.date) || '')) ||
        String((b && b.id) || '').localeCompare(String((a && a.id) || ''))
      );
    });
  }

  function computeStats(items) {
    var list = Array.isArray(items) ? items : [];
    var totalPhotos = 0;
    var locationSet = {};
    var tagCount = {};
    var yearSet = {};
    list.forEach(function (item) {
      var imgs = Array.isArray(item.images) ? item.images : [];
      totalPhotos += imgs.length;
      if (item.location) locationSet[item.location] = true;
      var y = getYear(item.date);
      if (y) yearSet[y] = true;
      (item.tags || []).forEach(function (tag) {
        tagCount[tag] = (tagCount[tag] || 0) + 1;
      });
    });
    return {
      totalMoments: list.length,
      totalPhotos: totalPhotos,
      locationCount: Object.keys(locationSet).length,
      tagCount: tagCount,
      years: Object.keys(yearSet).sort(function (a, b) { return b.localeCompare(a); })
    };
  }

  function buildItemHtml(item, opts) {
    var options = opts || {};
    var authorName = options.authorName || 'Witheart';
    var authorAvatar = options.authorAvatar || '/assets/images/bio.jpg';
    var baseUrl = options.baseUrl || '';
    var extraCardClass = options.extraCardClass ? ' ' + options.extraCardClass : '';
    var topSlotHtml = options.topSlotHtml || '';

    var imgs = Array.isArray(item.images) ? item.images : [];
    var tagsHtml = (item.tags || []).map(function (t) {
      return '<button type="button" class="moment-tag" data-filter-tag="' + escapeHtml(t) + '">#' + escapeHtml(t) + '</button>';
    }).join('');

    var bodyHtml = renderText(item.text);

    var mediaHtml = '';
    if (imgs.length > 0) {
      var gClass = gridClassForCount(imgs.length);
      var tiles = imgs.map(function (img, idx) {
        var thumbSrc = joinBase(baseUrl, img.thumb || img.src);
        var fullSrc = joinBase(baseUrl, img.src);
        var alt = escapeHtml(img.caption || item.title || '照片');
        var styleAttr = '';
        var dimAttrs = '';
        if (img.w && img.h) {
          dimAttrs = ' width="' + img.w + '" height="' + img.h + '"';
        }
        if (imgs.length === 1 && img.w && img.h) {
          styleAttr = ' style="aspect-ratio:' + img.w + '/' + img.h + '"';
        }
        return (
          '<button type="button" class="moment-photo-tile" data-moment-id="' + escapeHtml(item.id) + '" data-photo-idx="' + idx + '" aria-label="查看大图 ' + (idx + 1) + '/' + imgs.length + '"' + styleAttr + '>' +
            '<img src="' + escapeHtml(thumbSrc) + '" data-full="' + escapeHtml(fullSrc) + '" alt="' + alt + '"' + dimAttrs + ' loading="lazy" decoding="async">' +
          '</button>'
        );
      }).join('');
      mediaHtml = '<div class="moment-grid ' + gClass + '">' + tiles + '</div>';
    }

    var footerParts = [];
    if (item.location) {
      footerParts.push('<span class="moment-location"><i class="fas fa-map-marker-alt" aria-hidden="true"></i> ' + escapeHtml(item.location) + '</span>');
    }
    var footerHtml = footerParts.length > 0 ? '<footer class="moment-footer">' + footerParts.join('') + '</footer>' : '';

    var titleHtml = item.title ? '<h3 class="moment-title">' + escapeHtml(item.title) + '</h3>' : '';

    return (
      '<article class="moment-card' + extraCardClass + '" data-id="' + escapeHtml(item.id) + '">' +
        '<div class="moment-rail" aria-hidden="true"><span class="moment-dot"></span></div>' +
        '<div class="moment-main">' +
          topSlotHtml +
          '<header class="moment-header">' +
            '<img class="moment-avatar" src="' + escapeHtml(authorAvatar) + '" alt="' + escapeHtml(authorName) + '" width="38" height="38">' +
            '<div class="moment-meta">' +
              '<div class="moment-author">' + escapeHtml(authorName) + '</div>' +
              '<time class="moment-date">' + escapeHtml(formatDateDisplay(item.date)) + '</time>' +
            '</div>' +
            (tagsHtml ? '<div class="moment-tags">' + tagsHtml + '</div>' : '') +
          '</header>' +
          titleHtml +
          (bodyHtml ? '<div class="moment-text">' + bodyHtml + '</div>' : '') +
          mediaHtml +
          footerHtml +
        '</div>' +
      '</article>'
    );
  }

  return {
    escapeHtml: escapeHtml,
    renderText: renderText,
    joinBase: joinBase,
    formatDateDisplay: formatDateDisplay,
    getYear: getYear,
    gridClassForCount: gridClassForCount,
    sortItems: sortItems,
    computeStats: computeStats,
    buildItemHtml: buildItemHtml
  };
});
