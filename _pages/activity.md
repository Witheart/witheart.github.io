---
title: "笔耕日历"
permalink: /activity/
layout: single
---

{% assign act = site.data.activity %}

<h2 class="activity-title">这一年，笔没有停。</h2>

<div class="activity-stats">
  <div class="stat">
    <span class="stat-num">{{ act.totalPosts }}</span>
    <span class="stat-label">篇文章</span>
  </div>
  <div class="stat">
    <span class="stat-num">{{ act.totalUpdates }}</span>
    <span class="stat-label">次更新</span>
  </div>
  <div class="stat">
    <span class="stat-num">{{ act.activeDays }}</span>
    <span class="stat-label">天在写</span>
  </div>
  <div class="stat">
    <span class="stat-num">{{ act.maxCount }}</span>
    <span class="stat-label">单日最高</span>
    <span class="stat-sub">{{ act.maxDay }}</span>
  </div>
</div>

<div class="activity-heatmap-wrap">
  <div id="activity-heatmap"></div>
</div>

<div class="activity-legend">
  <span>偶尔记一笔</span>
  <span class="sw l0"></span><span class="sw l1"></span><span class="sw l2"></span>
  <span class="sw l3"></span><span class="sw l4"></span>
  <span>笔耕不辍</span>
</div>

<p style="color: #57606a; font-size: 0.9em; margin-top: 1.2em;">
  数据取自每篇文章的更新时间。留白的格子，可能在摸鱼吧。
</p>

<script type="application/json" id="activity-data">{{ site.data.activity | jsonify }}</script>
<script src="{{ '/assets/js/activity.js' | relative_url }}"></script>
