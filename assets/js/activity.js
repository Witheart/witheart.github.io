(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function readData() {
    var el = $('activity-data');
    if (!el || !el.textContent.trim()) return null;
    try { return JSON.parse(el.textContent); } catch (e) { return null; }
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }

  // 0..4 五档绿色，按当前窗口内最大值做相对分档（接近 GitHub 的观感）
  function level(count, max) {
    if (!count || !max) return 0;
    var r = count / max;
    if (r <= 0.25) return 1;
    if (r <= 0.5) return 2;
    if (r <= 0.75) return 3;
    return 4;
  }

  // 生成覆盖窗口的完整周网格（从窗口起始日所在周的周日起，到结束日所在周的周六止）
  function gridSpan(data) {
    var start = parseYmd(data.windowStart);
    var end = parseYmd(data.windowEnd);
    var first = addDays(start, -start.getDay());
    var last = addDays(end, 6 - end.getDay());
    var weeks = Math.round((last.getTime() - first.getTime()) / 86400000 / 7) + 1;
    return { first: first, weeks: weeks };
  }

  // 有更新/无更新 的提示文案
  function tipFor(count, key, full) {
    if (count > 0) { return key + ' · 更新 ' + count + ' 篇'; }
    return full ? (key + ' · 这天与文字暂别') : (key + ' · 无更新');
  }

  // ============ 完整版（/activity） ============
  function renderFull(root, data) {
    var days = data.days || {};
    var cell = 11, gap = 3;
    var weekH = cell + gap;
    var left = 34, top = 20; // 留出星期标签和月份标签
    var span = gridSpan(data);
    var first = span.first, weeks = span.weeks;
    var max = data.maxCount || 0;
    var w = weeks * weekH - gap;
    var h = 7 * weekH - gap;

    root.innerHTML = '';
    root.style.position = 'relative';
    root.style.width = (left + w) + 'px';
    root.style.height = (top + h) + 'px';

    // 星期标签：一 / 三 / 五（对应周一、周三、周五，即 dow=1,3,5）
    ['一', '三', '五'].forEach(function (t, idx) {
      var dow = [1, 3, 5][idx];
      var lab = document.createElement('span');
      lab.className = 'activity-weekday';
      lab.textContent = t;
      lab.style.position = 'absolute';
      lab.style.left = '0';
      lab.style.width = (left - 8) + 'px';
      lab.style.top = (top + dow * weekH - 3) + 'px';
      lab.style.lineHeight = cell + 'px';
      root.appendChild(lab);
    });

    // 月份标签：在「某月 1 号」落在的那一周列上方显示
    for (var wk = 0; wk < weeks; wk++) {
      var colStart = addDays(first, wk * 7);
      var labelMonth = -1;
      for (var d = 0; d < 7; d++) {
        var dt = addDays(colStart, d);
        if (dt.getDate() === 1) { labelMonth = dt.getMonth(); break; }
      }
      if (labelMonth >= 0) {
        var ml = document.createElement('span');
        ml.className = 'activity-month';
        ml.textContent = (labelMonth + 1) + '月';
        ml.style.position = 'absolute';
        ml.style.left = (left + wk * weekH - 2) + 'px';
        ml.style.top = '0';
        ml.style.lineHeight = (top - 2) + 'px';
        root.appendChild(ml);
      }
    }

    // 悬浮提示（滚轮定位在 body 上）
    var tip = document.createElement('div');
    tip.className = 'activity-tooltip';
    document.body.appendChild(tip);

    for (var wk2 = 0; wk2 < weeks; wk2++) {
      for (var dd = 0; dd < 7; dd++) {
        var date = addDays(first, wk2 * 7 + dd);
        var key = ymd(date);
        var inWindow = key >= data.windowStart && key <= data.windowEnd;
        var cnt = inWindow ? (days[key] || 0) : 0;
        var el = document.createElement('div');
        el.className = 'activity-cell' + (inWindow ? ' lv' + level(cnt, max) : ' out');
        el.style.position = 'absolute';
        el.style.left = (left + wk2 * weekH) + 'px';
        el.style.top = (top + dd * weekH) + 'px';
        el.style.width = cell + 'px';
        el.style.height = cell + 'px';
        el.style.borderRadius = '2px';
        if (inWindow) {
          (function (cellEl, c, k) {
            cellEl.addEventListener('mouseenter', function () {
              tip.textContent = tipFor(c, k, true);
              var r = cellEl.getBoundingClientRect();
              tip.style.left = (r.left + r.width / 2) + 'px';
              tip.style.top = (r.top - 6) + 'px';
              tip.style.transform = 'translate(-50%, -100%)';
              tip.classList.add('show');
            });
            cellEl.addEventListener('mouseleave', function () { tip.classList.remove('show'); });
          })(el, cnt, key);
        }
        root.appendChild(el);
      }
    }
  }

  // ============ 迷你版（首页） ============
  function renderStrip(root, data) {
    var days = data.days || {};
    var cell = 9, gap = 2;
    var weekH = cell + gap;
    var span = gridSpan(data);
    var first = span.first, weeks = span.weeks;
    var max = data.maxCount || 0;
    var w = weeks * weekH - gap;
    var h = 7 * weekH - gap;

    root.innerHTML = '';
    root.style.position = 'relative';
    root.style.width = w + 'px';
    root.style.height = h + 'px';

    for (var wk = 0; wk < weeks; wk++) {
      for (var dd = 0; dd < 7; dd++) {
        var date = addDays(first, wk * 7 + dd);
        var key = ymd(date);
        var inWindow = key >= data.windowStart && key <= data.windowEnd;
        var cnt = inWindow ? (days[key] || 0) : 0;
        var el = document.createElement('div');
        el.className = 'activity-cell' + (inWindow ? ' lv' + level(cnt, max) : ' out');
        el.style.position = 'absolute';
        el.style.left = (wk * weekH) + 'px';
        el.style.top = (dd * weekH) + 'px';
        el.style.width = cell + 'px';
        el.style.height = cell + 'px';
        el.style.borderRadius = '2px';
        if (inWindow) { el.title = tipFor(cnt, key, false); }
        root.appendChild(el);
      }
    }
  }

  function init() {
    var data = readData();
    if (!data) return;
    var full = $('activity-heatmap');
    if (full) renderFull(full, data);
    var strip = $('activity-strip');
    if (strip) renderStrip(strip, data);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
