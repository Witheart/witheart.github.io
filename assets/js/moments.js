// 光影时光 / 朋友圈时光轴页面逻辑 + 专属多图灯箱
(function () {
  var PAGE_SIZE = 15;
  var R = window.MomentsRenderer;
  if (!R) return;
  var escapeHtml = R.escapeHtml;
  var joinBase = R.joinBase;
  var getYear = R.getYear;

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

    var allItems = R.sortItems((payload && Array.isArray(payload.items)) ? payload.items : []);

    // 统计信息
    var stats = R.computeStats(allItems);
    var totalPhotos = stats.totalPhotos;
    var locationCount = stats.locationCount;
    var tagCount = stats.tagCount;
    var years = stats.years;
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
      return R.buildItemHtml(item, {
        authorName: authorName,
        authorAvatar: authorAvatar,
        baseUrl: baseUrl
      });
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
