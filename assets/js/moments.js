// 光影时光 / 朋友圈时光轴页面逻辑 + 专属多图灯箱
(function () {
  var PAGE_SIZE = 15;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // 安全渲染简单 Markdown（加粗、斜体、行内代码、链接、段落换行）
  function renderText(raw) {
    if (!raw) return '';
    var text = escapeHtml(String(raw).trim());
    // 链接 [text](https://...)
    text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, function (_, label, url) {
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    });
    // 行内代码 `code`
    text = text.replace(/`([^`]+)`/g, '<code>$1</code>');
    // 加粗 **text**
    text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    // 斜体 *text*
    text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    // 段落与换行
    var paragraphs = text.split(/\n{2,}/);
    return paragraphs.map(function (p) {
      return '<p>' + p.replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }

  function joinBase(baseUrl, path) {
    if (!path) return '';
    if (/^https?:\/\//i.test(path)) return path;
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

  document.addEventListener('DOMContentLoaded', function () {
    var dataEl = document.getElementById('moments-data');
    var feedEl = document.getElementById('moments-feed');
    var statsEl = document.getElementById('moments-stats');
    var toolbarEl = document.getElementById('moments-toolbar');
    var tagFiltersEl = document.getElementById('moments-tag-filters');
    var yearSelectEl = document.getElementById('moments-year-select');
    var moreWrapEl = document.getElementById('moments-more-wrap');
    var moreBtnEl = document.getElementById('moments-more-btn');
    if (!dataEl || !feedEl) return;

    var cfg = window.__MOMENTS_CONFIG__ || {};
    var authorName = cfg.authorName || 'Witheart';
    var authorAvatar = cfg.authorAvatar || '/assets/images/bio.jpg';
    var baseUrl = cfg.baseUrl || '';

    var payload = null;
    try {
      payload = JSON.parse(dataEl.textContent || 'null');
    } catch (e) {
      payload = null;
    }

    var allItems = (payload && Array.isArray(payload.items)) ? payload.items : [];
    // 按时间倒序兜底排序
    allItems = allItems.slice().sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || ''));
    });

    // 统计信息
    var totalPhotos = 0;
    var locationSet = {};
    var tagCount = {};
    var yearSet = {};
    allItems.forEach(function (item) {
      var imgs = Array.isArray(item.images) ? item.images : [];
      totalPhotos += imgs.length;
      if (item.location) locationSet[item.location] = true;
      var y = getYear(item.date);
      if (y) yearSet[y] = true;
      (item.tags || []).forEach(function (tag) {
        tagCount[tag] = (tagCount[tag] || 0) + 1;
      });
    });

    var locationCount = Object.keys(locationSet).length;
    if (statsEl) {
      var parts = [
        '<span class="moments-stat"><strong>' + allItems.length + '</strong> 条动态</span>',
        '<span class="moments-stat"><strong>' + totalPhotos + '</strong> 张照片</span>'
      ];
      if (locationCount > 0) {
        parts.push('<span class="moments-stat"><strong>' + locationCount + '</strong> 个足迹</span>');
      }
      statsEl.innerHTML = parts.join('<span class="moments-stat-dot">·</span>');
    }

    var activeTag = 'ALL';
    var activeYear = 'ALL';
    var shownCount = PAGE_SIZE;

    // 渲染筛选栏
    var tags = Object.keys(tagCount).sort(function (a, b) {
      return tagCount[b] - tagCount[a] || a.localeCompare(b, 'zh-CN');
    });
    var years = Object.keys(yearSet).sort(function (a, b) { return b.localeCompare(a); });

    if (toolbarEl && (tags.length > 0 || years.length > 1)) {
      toolbarEl.hidden = false;
    }

    function syncTagActiveState() {
      if (!tagFiltersEl) return;
      var chips = tagFiltersEl.querySelectorAll('.moments-chip');
      for (var i = 0; i < chips.length; i++) {
        var isCur = (chips[i].getAttribute('data-tag') || 'ALL') === activeTag;
        chips[i].classList.toggle('is-active', isCur);
        chips[i].setAttribute('aria-pressed', isCur ? 'true' : 'false');
      }
    }

    function renderTagButtons() {
      if (!tagFiltersEl) return;
      if (tags.length === 0) {
        tagFiltersEl.innerHTML = '';
        return;
      }
      var html = '<button type="button" class="moments-chip' + (activeTag === 'ALL' ? ' is-active' : '') + '" data-tag="ALL" aria-pressed="' + (activeTag === 'ALL' ? 'true' : 'false') + '">全部 <span class="chip-count">' + allItems.length + '</span></button>';
      tags.forEach(function (tag) {
        var on = activeTag === tag;
        html += '<button type="button" class="moments-chip' + (on ? ' is-active' : '') + '" data-tag="' + escapeHtml(tag) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + escapeHtml(tag) + ' <span class="chip-count">' + tagCount[tag] + '</span></button>';
      });
      tagFiltersEl.innerHTML = html;
    }

    if (yearSelectEl && years.length > 1) {
      yearSelectEl.hidden = false;
      var yHtml = '<option value="ALL">全部年份</option>';
      years.forEach(function (y) {
        yHtml += '<option value="' + escapeHtml(y) + '">' + escapeHtml(y) + ' 年</option>';
      });
      yearSelectEl.innerHTML = yHtml;
      yearSelectEl.addEventListener('change', function () {
        activeYear = yearSelectEl.value;
        shownCount = PAGE_SIZE;
        renderFeed();
      });
    }

    if (tagFiltersEl) {
      tagFiltersEl.addEventListener('click', function (e) {
        var btn = e.target.closest('.moments-chip');
        if (!btn) return;
        activeTag = btn.getAttribute('data-tag') || 'ALL';
        shownCount = PAGE_SIZE;
        syncTagActiveState();
        renderFeed();
      });
    }

    function getFilteredItems() {
      return allItems.filter(function (item) {
        if (activeTag !== 'ALL') {
          var t = item.tags || [];
          if (t.indexOf(activeTag) === -1) return false;
        }
        if (activeYear !== 'ALL') {
          if (getYear(item.date) !== activeYear) return false;
        }
        return true;
      });
    }

    // 当前渲染项索引，用于灯箱关联
    var itemById = {};
    allItems.forEach(function (it) { itemById[it.id] = it; });

    function buildItemHtml(item) {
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
        '<article class="moment-card" data-id="' + escapeHtml(item.id) + '">' +
          '<div class="moment-rail" aria-hidden="true"><span class="moment-dot"></span></div>' +
          '<div class="moment-main">' +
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

    function renderFeed() {
      var filtered = getFilteredItems();
      if (filtered.length === 0) {
        feedEl.innerHTML = '<div class="moments-empty">这里暂时还没有动态，把照片放进本地 <code>moments/</code> 文件夹后运行 <code>node moments_sync.js</code> 就会出现在这里。</div>';
        if (moreWrapEl) moreWrapEl.hidden = true;
        return;
      }

      var slice = filtered.slice(0, shownCount);
      var html = '';
      var lastYear = '';
      slice.forEach(function (item) {
        var y = getYear(item.date);
        if (y && y !== lastYear) {
          html += '<div class="moments-year-divider"><span>' + escapeHtml(y) + '</span></div>';
          lastYear = y;
        }
        html += buildItemHtml(item);
      });
      feedEl.innerHTML = html;

      if (moreWrapEl && moreBtnEl) {
        if (filtered.length > shownCount) {
          moreWrapEl.hidden = false;
          moreBtnEl.textContent = '加载更多（剩余 ' + (filtered.length - shownCount) + ' 条）';
        } else {
          moreWrapEl.hidden = true;
        }
      }
    }

    if (moreBtnEl) {
      moreBtnEl.addEventListener('click', function () {
        shownCount += PAGE_SIZE;
        renderFeed();
      });
    }

    // ---- 专属多图灯箱 ----
    var lb = document.createElement('div');
    lb.id = 'moments-lightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', '照片预览');
    lb.innerHTML =
      '<div class="mlb-topbar">' +
        '<span class="mlb-counter" id="mlb-counter"></span>' +
        '<button type="button" class="mlb-close" aria-label="关闭">&times;</button>' +
      '</div>' +
      '<button type="button" class="mlb-nav mlb-prev" aria-label="上一张"><i class="fas fa-chevron-left" aria-hidden="true"></i></button>' +
      '<div class="mlb-stage">' +
        '<img id="mlb-img" src="" alt="">' +
      '</div>' +
      '<button type="button" class="mlb-nav mlb-next" aria-label="下一张"><i class="fas fa-chevron-right" aria-hidden="true"></i></button>' +
      '<div class="mlb-caption-bar" id="mlb-caption-bar">' +
        '<div class="mlb-caption" id="mlb-caption"></div>' +
        '<div class="mlb-submeta" id="mlb-submeta"></div>' +
      '</div>';
    document.body.appendChild(lb);

    var lbImg = document.getElementById('mlb-img');
    var lbCounter = document.getElementById('mlb-counter');
    var lbCaption = document.getElementById('mlb-caption');
    var lbSubmeta = document.getElementById('mlb-submeta');
    var lbPrev = lb.querySelector('.mlb-prev');
    var lbNext = lb.querySelector('.mlb-next');
    var lbClose = lb.querySelector('.mlb-close');

    var curItem = null;
    var curIdx = 0;
    var loadSeq = 0;

    function preloadImg(url) {
      if (!url) return;
      var i = new Image();
      i.src = url;
    }

    function updateLightbox() {
      if (!curItem || !curItem.images || !curItem.images.length) return;
      var imgs = curItem.images;
      var img = imgs[curIdx];
      var thumbUrl = joinBase(baseUrl, img.thumb || img.src);
      var fullUrl = joinBase(baseUrl, img.src);
      var seq = ++loadSeq;

      // 先即时展示已缓存的缩略图，避免高清图下载期间出现黑屏空白
      lbImg.alt = img.caption || curItem.title || '';
      if (thumbUrl && thumbUrl !== fullUrl) {
        lbImg.src = thumbUrl;
        var hi = new Image();
        hi.onload = function () {
          if (seq === loadSeq && lb.classList.contains('open')) {
            lbImg.src = fullUrl;
          }
        };
        hi.src = fullUrl;
      } else {
        lbImg.src = fullUrl;
      }

      lbCounter.textContent = (curIdx + 1) + ' / ' + imgs.length;

      var cap = img.caption || curItem.text || curItem.title || '';
      lbCaption.textContent = cap.replace(/\s+/g, ' ').trim();
      lbCaption.style.display = cap ? 'block' : 'none';

      var sub = [];
      if (curItem.date) sub.push(curItem.date);
      if (curItem.location) sub.push(curItem.location);
      lbSubmeta.textContent = sub.join(' · ');

      var multi = imgs.length > 1;
      lbPrev.style.display = multi ? 'flex' : 'none';
      lbNext.style.display = multi ? 'flex' : 'none';

      // 预加载相邻图片
      if (multi) {
        var nextImg = imgs[(curIdx + 1) % imgs.length];
        var prevImg = imgs[(curIdx - 1 + imgs.length) % imgs.length];
        if (nextImg) preloadImg(joinBase(baseUrl, nextImg.src));
        if (prevImg) preloadImg(joinBase(baseUrl, prevImg.src));
      }
    }

    function openLightbox(momentId, photoIdx) {
      var item = itemById[momentId];
      if (!item || !item.images || !item.images.length) return;
      curItem = item;
      curIdx = Math.max(0, Math.min(photoIdx, item.images.length - 1));
      updateLightbox();
      lb.classList.add('open');
      document.body.style.overflow = 'hidden';
    }

    function closeLightbox() {
      lb.classList.remove('open');
      document.body.style.overflow = '';
      curItem = null;
    }

    function stepLightbox(delta) {
      if (!curItem || !curItem.images || curItem.images.length <= 1) return;
      curIdx = (curIdx + delta + curItem.images.length) % curItem.images.length;
      updateLightbox();
    }

    // 点击缩略图或动态标签
    feedEl.addEventListener('click', function (e) {
      var tile = e.target.closest('.moment-photo-tile');
      if (tile) {
        e.preventDefault();
        openLightbox(tile.getAttribute('data-moment-id'), parseInt(tile.getAttribute('data-photo-idx'), 10) || 0);
        return;
      }
      var tagBtn = e.target.closest('.moment-tag');
      if (tagBtn) {
        var t = tagBtn.getAttribute('data-filter-tag');
        if (t) {
          activeTag = (activeTag === t) ? 'ALL' : t;
          shownCount = PAGE_SIZE;
          syncTagActiveState();
          renderFeed();
          if (toolbarEl) toolbarEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    });

    lbPrev.addEventListener('click', function (e) { e.stopPropagation(); stepLightbox(-1); });
    lbNext.addEventListener('click', function (e) { e.stopPropagation(); stepLightbox(1); });
    lbClose.addEventListener('click', function (e) { e.stopPropagation(); closeLightbox(); });
    lb.addEventListener('click', function (e) {
      if (e.target === lb || e.target.classList.contains('mlb-stage')) {
        closeLightbox();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (!lb.classList.contains('open')) return;
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') stepLightbox(-1);
      else if (e.key === 'ArrowRight') stepLightbox(1);
    });

    // 移动端左右滑动切图
    var touchStartX = 0;
    var touchStartY = 0;
    lb.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }, { passive: true });
    lb.addEventListener('touchend', function (e) {
      if (!lb.classList.contains('open') || e.changedTouches.length !== 1) return;
      var dx = e.changedTouches[0].clientX - touchStartX;
      var dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        stepLightbox(dx < 0 ? 1 : -1);
      }
    }, { passive: true });

    renderTagButtons();
    renderFeed();
  });
})();
