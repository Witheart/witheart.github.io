---
title: "足迹"
permalink: /moments/
layout: single
classes: wide
author_profile: true
---

<div class="moments-page">
  <div class="moments-hero">
    <div class="moments-hero-top">
      <p class="moments-subtitle">记录生活碎片、旅途光影与当下的心情。</p>
      <a class="moments-studio-link" href="{{ '/moments-studio/' | relative_url }}" title="打开足迹工作台" aria-label="打开足迹工作台">
        <i class="fas fa-pen-nib" aria-hidden="true"></i>
      </a>
    </div>
    <div class="moments-stats" id="moments-stats"></div>
  </div>

  <div class="moments-toolbar" id="moments-toolbar" hidden>
    <div class="moments-filters" id="moments-tag-filters" role="group" aria-label="按标签筛选"></div>
    <select class="moments-year-select" id="moments-year-select" aria-label="按年份筛选" hidden></select>
  </div>

  <div class="moments-feed" id="moments-feed" aria-live="polite"></div>

  <div class="moments-more-wrap" id="moments-more-wrap" hidden>
    <button type="button" class="moments-more-btn" id="moments-more-btn">加载更多动态</button>
  </div>
</div>

<script type="application/json" id="moments-data">{{ site.data.moments | jsonify }}</script>
<script>
  window.__MOMENTS_CONFIG__ = {
    authorName: {{ site.author.name | default: site.title | jsonify }},
    authorAvatar: {{ site.author.avatar | default: '/assets/images/bio.jpg' | relative_url | jsonify }},
    baseUrl: {{ '' | relative_url | jsonify }}
  };
</script>
<script src="{{ '/assets/js/moments-renderer.js' | relative_url }}?v=1"></script>
<script src="{{ '/assets/js/moments.js' | relative_url }}?v=3"></script>
