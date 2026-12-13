---
title: "足迹工作台"
permalink: /moments-studio/
layout: single
classes: wide
author_profile: false
noindex: true
sitemap: false
comments: false
share: false
related: false
---

<link rel="stylesheet" href="{{ '/assets/css/moments-studio.css' | relative_url }}?v=4">

<div class="ms-studio" id="ms-studio" data-mobile-tab="editor">
  <!-- 吸顶工作栏 + 进度条 + 状态横幅（不随页面滚动消失） -->
  <div class="ms-sticky-header" id="ms-sticky-header">
    <header class="ms-topbar">
      <div class="ms-topbar-left">
        <a class="ms-back-link" href="{{ '/moments/' | relative_url }}" title="返回公开足迹页">
          <i class="fas fa-arrow-left" aria-hidden="true"></i>
          <span>足迹</span>
        </a>
        <span class="ms-sync-pill" id="ms-sync-status">加载中…</span>
        <button type="button" class="ms-icon-btn" id="ms-refresh-btn" title="从 GitHub 刷新最新线上动态" aria-label="刷新线上动态">
          <i class="fas fa-sync-alt" aria-hidden="true"></i>
        </button>
      </div>

      <div class="ms-topbar-right">
        <button type="button" class="ms-btn ms-btn-ghost" id="ms-settings-btn">
          <span class="ms-dot" id="ms-token-dot"></span>
          <span>GitHub 设置</span>
        </button>
        <button type="button" class="ms-btn ms-btn-primary" id="ms-publish-all-btn" disabled>
          <i class="fas fa-cloud-upload-alt" aria-hidden="true"></i>
          <span id="ms-publish-all-label">发布全部变更</span>
        </button>
      </div>
    </header>

    <div class="ms-progress-wrap" id="ms-progress-wrap" hidden>
      <div class="ms-progress-meta">
        <span id="ms-progress-text">准备发布…</span>
        <span id="ms-progress-pct">0%</span>
      </div>
      <div class="ms-progress-track">
        <div class="ms-progress-bar" id="ms-progress-bar" style="width:0%"></div>
      </div>
    </div>

    <div class="ms-banner" id="ms-banner" hidden></div>
  </div>

  <!-- 移动端双 Tab -->
  <nav class="ms-mobile-tabs" aria-label="视图切换">
    <button type="button" class="ms-tab-btn is-active" data-tab="editor">
      <i class="fas fa-pen" aria-hidden="true"></i> 写动态
    </button>
    <button type="button" class="ms-tab-btn" data-tab="preview">
      <i class="fas fa-eye" aria-hidden="true"></i> 预览与管理 <span class="ms-tab-badge" id="ms-pending-badge" hidden>0</span>
    </button>
  </nav>

  <!-- 主工作区：桌面左右分栏 / 手机单栏切换 -->
  <div class="ms-workspace">
    <!-- 左栏：编辑器 -->
    <section class="ms-editor-pane" aria-label="动态编辑器">
      <div class="ms-card">
        <div class="ms-editor-head">
          <div class="ms-mode-label" id="ms-mode-label">新建动态</div>
          <button type="button" class="ms-link-btn" id="ms-cancel-edit-btn" hidden>取消编辑，回到新建</button>
        </div>

        <div class="ms-editor-scroll">
        <!-- 正文与轻量 Markdown 工具条 -->
        <div class="ms-field">
          <div class="ms-field-head">
            <label for="ms-text">这一刻的想法</label>
            <div class="ms-md-tools" role="toolbar" aria-label="文字格式">
              <button type="button" data-md="bold" title="加粗 **文字**"><strong>B</strong></button>
              <button type="button" data-md="italic" title="斜体 *文字*"><em>I</em></button>
              <button type="button" data-md="code" title="行内代码 `代码`">&lt;/&gt;</button>
              <button type="button" data-md="link" title="插入链接"><i class="fas fa-link" aria-hidden="true"></i></button>
              <button type="button" id="ms-emoji-btn" title="插入 Emoji 表情" aria-expanded="false" aria-controls="ms-emoji-panel">😀</button>
            </div>
          </div>
          <div class="ms-emoji-panel" id="ms-emoji-panel" hidden>
            <div class="ms-emoji-tabs" id="ms-emoji-tabs" role="tablist"></div>
            <div class="ms-emoji-grid" id="ms-emoji-grid"></div>
          </div>
          <textarea id="ms-text" rows="4" placeholder="写下此刻的文字描述…… 支持 **加粗**、*斜体*、`代码`、[链接](https://...)"></textarea>
        </div>

        <!-- 照片拖拽上传与排序区 -->
        <div class="ms-field">
          <div class="ms-field-head">
            <label>照片 <span class="ms-hint" id="ms-photo-count">（0 张，自动转 WebP 并清除 GPS 隐私）</span></label>
          </div>
          <div class="ms-dropzone" id="ms-dropzone" tabindex="0" role="button" aria-label="点击或拖拽照片到此处上传">
            <input type="file" id="ms-file-input" accept="image/*" multiple hidden>
            <i class="fas fa-images" aria-hidden="true"></i>
            <span>点击选图 / 拍照，或直接把照片拖到这里</span>
          </div>
          <div class="ms-photo-list" id="ms-photo-list"></div>
        </div>

        <!-- 时间与 EXIF 提示 -->
        <div class="ms-field-row">
          <div class="ms-field">
            <div class="ms-field-head">
              <label for="ms-date">时间</label>
              <button type="button" class="ms-link-btn" id="ms-now-date-btn" title="填入当前时间">设为现在</button>
            </div>
            <input type="text" id="ms-date" placeholder="YYYY-MM-DD HH:mm" autocomplete="off">
            <div class="ms-exif-tip" id="ms-exif-tip" hidden>
              <span>检测到拍摄时间 <strong id="ms-exif-date-val"></strong></span>
              <button type="button" class="ms-link-btn" id="ms-use-exif-btn">一键填入</button>
            </div>
          </div>
          <div class="ms-field">
            <label for="ms-location">地点（可选）</label>
            <input type="text" id="ms-location" list="ms-location-suggestions" placeholder="例如：深圳 · 深圳湾公园" autocomplete="off">
            <datalist id="ms-location-suggestions"></datalist>
          </div>
        </div>

        <!-- 标签 -->
        <div class="ms-field">
          <label for="ms-tag-input">标签</label>
          <div class="ms-tag-box" id="ms-tag-box">
            <div class="ms-selected-tags" id="ms-selected-tags"></div>
            <input type="text" id="ms-tag-input" placeholder="输入标签按回车添加，或点下方历史标签" autocomplete="off">
          </div>
          <div class="ms-suggested-tags" id="ms-suggested-tags"></div>
        </div>

        <!-- 可选标题折叠 -->
        <details class="ms-more-options" id="ms-more-options">
          <summary>更多选项（可选标题）</summary>
          <div class="ms-field" style="margin-top:0.65em">
            <label for="ms-title">标题（不填则像朋友圈一样直接展示正文）</label>
            <input type="text" id="ms-title" placeholder="例如：川西四日游记" autocomplete="off">
          </div>
        </details>
        </div>

        <!-- 底部提交操作（固定在左侧卡片底部，始终可见可点） -->
        <div class="ms-editor-footer">
          <div class="ms-editor-actions">
            <button type="button" class="ms-btn ms-btn-secondary" id="ms-stage-btn">
              <i class="fas fa-inbox" aria-hidden="true"></i> 暂存到待发布
            </button>
            <button type="button" class="ms-btn ms-btn-primary" id="ms-stage-publish-btn">
              <i class="fas fa-paper-plane" aria-hidden="true"></i> 暂存并立即发布
            </button>
          </div>
          <div class="ms-editor-foot-tip">
            <i class="fas fa-shield-alt" aria-hidden="true"></i>
            草稿保存在当前浏览器本地（刷新不丢）；可连续暂存多条，再统一打包成 1 次提交以节省构建时间。
          </div>
        </div>
      </div>
    </section>

    <!-- 右栏：所见即所得时间轴预览与管理 -->
    <section class="ms-preview-pane" aria-label="所见即所得预览">
      <div class="ms-preview-bar">
        <div class="ms-preview-title">
          <strong>所见即所得预览</strong>
          <span class="ms-preview-stats" id="ms-preview-stats"></span>
        </div>
        <div class="ms-preview-filters">
          <button type="button" class="ms-filter-pill is-active" data-filter="all">全部</button>
          <button type="button" class="ms-filter-pill" data-filter="pending">仅看变更 (<span id="ms-filter-pending-count">0</span>)</button>
        </div>
      </div>

      <div class="moments-page ms-preview-stage">
        <div class="moments-feed" id="ms-preview-feed" aria-live="polite"></div>
      </div>
    </section>

  </div>

  <!-- GitHub 设置弹窗（置于 .ms-studio 内继承主题变量与表单样式） -->
  <div class="ms-modal-backdrop" id="ms-settings-modal" hidden>
      <div class="ms-modal" role="dialog" aria-modal="true" aria-labelledby="ms-modal-title">
        <div class="ms-modal-head">
          <h2 id="ms-modal-title">GitHub 发布配置</h2>
          <button type="button" class="ms-icon-btn" id="ms-modal-close" aria-label="关闭">&times;</button>
        </div>
        <div class="ms-modal-body">
          <div class="ms-field">
            <label for="ms-cfg-token">Fine-grained Personal Access Token</label>
            <div class="ms-token-input-wrap">
              <input type="text" id="ms-cfg-token" class="ms-token-masked" name="gh_pat_token" placeholder="github_pat_..." autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true">
              <button type="button" class="ms-icon-btn" id="ms-toggle-token-vis" aria-label="显示或隐藏 Token">
                <i class="fas fa-eye" aria-hidden="true"></i>
              </button>
            </div>
            <p class="ms-field-help">Token 仅保存在你当前设备的浏览器本地，不会上传到任何第三方服务器。</p>
          </div>

          <div class="ms-field-row ms-field-row-3">
            <div class="ms-field">
              <label for="ms-cfg-owner">Owner</label>
              <input type="text" id="ms-cfg-owner" value="Witheart" autocomplete="off">
            </div>
            <div class="ms-field">
              <label for="ms-cfg-repo">Repo</label>
              <input type="text" id="ms-cfg-repo" value="witheart.github.io" autocomplete="off">
            </div>
            <div class="ms-field">
              <label for="ms-cfg-branch">Branch</label>
              <input type="text" id="ms-cfg-branch" value="master" autocomplete="off">
            </div>
          </div>

          <details class="ms-token-guide">
            <summary>如何获取仅授权本仓库的安全 Token？（3 步）</summary>
            <ol>
              <li>打开 GitHub 右上角头像 → <strong>Settings</strong> → 左侧最底 <strong>Developer settings</strong> → <strong>Personal access tokens</strong> → <strong>Fine-grained tokens</strong> → <strong>Generate new token</strong>。</li>
              <li><strong>Repository access</strong> 选择 <em>Only select repositories</em>，只勾选 <code>Witheart/witheart.github.io</code>。</li>
              <li>展开 <strong>Repository permissions</strong>，仅将 <strong>Contents</strong> 设为 <em>Read and write</em>，点击生成并粘贴到上方即可。</li>
            </ol>
          </details>

          <div class="ms-modal-msg" id="ms-modal-msg" hidden></div>
        </div>
        <div class="ms-modal-foot">
          <button type="button" class="ms-btn ms-btn-danger-ghost" id="ms-clear-token-btn">清除本机 Token</button>
          <div class="ms-modal-foot-right">
            <button type="button" class="ms-btn ms-btn-ghost" id="ms-test-conn-btn">测试连接</button>
            <button type="button" class="ms-btn ms-btn-primary" id="ms-save-cfg-btn">保存并同步</button>
          </div>
      </div>
    </div>

  </div>
</div>

<script type="application/json" id="ms-fallback-data">{{ site.data.moments | jsonify }}</script>
<script>
  window.__MOMENTS_STUDIO_CONFIG__ = {
    authorName: {{ site.author.name | default: site.title | jsonify }},
    authorAvatar: {{ site.author.avatar | default: '/assets/images/bio.jpg' | relative_url | jsonify }},
    baseUrl: {{ '' | relative_url | jsonify }},
    momentsUrl: {{ '/moments/' | relative_url | jsonify }},
    repository: {{ site.repository | default: 'Witheart/witheart.github.io' | jsonify }}
  };
</script>
<script src="{{ '/assets/js/moments-renderer.js' | relative_url }}?v=1"></script>
<script type="module" src="{{ '/assets/js/moments-studio/app.js' | relative_url }}?v=5"></script>
