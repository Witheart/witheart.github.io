---
title: "Github自动构建和发布 —— Github Action"
date: 2026-08-27
last_modified_at: 2026-08-27
categories:
  - "Git 与 Gitblit使用"
tags:
  - "Git 与 Gitblit使用"
permalink: /git-与-gitblit使用/github自动构建和发布-github-action/
share_link: /s/2xGnas/
redirect_from:
  - /s/2xGnas/
toc: true
---

概要：介绍如何借助 GitHub Actions（GitHub 内置的 CI/CD 工具）实现 GitHub Pages 的自动构建与发布：先梳理事件触发、读取工作流、分配 Runner、执行构建、自动部署五个核心运作步骤；随后给出一个基于 Node.js 的 `.github/workflows/deploy.yml` 完整配置示例；最后说明 `uses:` 复用现成动作、`secrets.GITHUB_TOKEN` 以及仓库 Workflow permissions 等关键配置点。


GitHub Pages 能够在你推送（Push）代码后自动执行构建和发布任务，其背后的核心技术是 **GitHub Actions**。这是 GitHub 内置的 CI/CD（持续集成/持续部署）工具。

整个自动化过程是通过监听 Git 事件来触发预设的脚本完成的。以下是它的具体工作原理和配置方式：

## 1 核心运作流程

1. **事件触发 (Event)**：当你将本地的 Markdown 文件或源代码通过 `git push` 推送到 GitHub 仓库（通常是 `main` 或 `master` 分支）时，GitHub 会捕捉到这个 `push` 事件。
2. **读取工作流 (Workflow)**：GitHub 会检查你仓库根目录下的 `.github/workflows/` 文件夹。如果里面有 `.yml` 或 `.yaml` 配置文件，并且触发条件匹配当前事件，就会启动任务。
3. **分配运行环境 (Runner)**：GitHub 会在云端为你分配一台临时的虚拟机（通常是 Ubuntu，由配置决定），这台机器被称为 Runner。
4. **执行构建任务 (Steps)**：Runner 会严格按照 YAML 文件中定义的步骤执行操作，比如克隆代码、安装环境（Node.js/Python 等）、安装依赖包、执行编译命令（生成静态 HTML 文件）。
5. **自动部署 (Deploy)**：构建完成后，脚本会自动将生成的静态文件（如 `public` 或 `dist` 文件夹的内容）推送到一个专门用于展示的分支（通常是 `gh-pages` 分支），或者直接通过 GitHub Pages 的 API 进行部署。

---

## 2 一个典型的配置文件示例

要让这个过程跑起来，你只需要在仓库中创建一个文件，例如 `.github/workflows/deploy.yml`。

以下是一个通用的自动构建并部署博客（假设基于 Node.js，如 Hexo 或 VuePress）的配置示例：

```yaml
name: Deploy Blog

# 1. 触发条件
on:
  push:
    branches:
      - main # 当代码推送到 main 分支时触发

# 2. 定义任务
jobs:
  build-and-deploy:
    runs-on: ubuntu-latest # 3. 指定运行环境为最新版 Ubuntu

    steps:
      # 步骤 1：拉取仓库代码
      - name: Checkout repository
        uses: actions/checkout@v3

      # 步骤 2：配置 Node.js 环境
      - name: Setup Node.js
        uses: actions/setup-node@v3
        with:
          node-version: "18"

      # 步骤 3：安装依赖并执行构建命令
      - name: Install and Build
        run: |
          npm install
          npm run build  # 这里的命令会把 Markdown 等源码编译成静态页面，存放在例如 ./public 目录

      # 步骤 4：将构建产物推送到 gh-pages 分支
      - name: Deploy to GitHub Pages
        uses: peaceiris/actions-gh-pages@v3
        with:
          github_token: ${{ secrets.GITHUB_TOKEN }} # GitHub 自动提供的权限令牌
          publish_dir: ./public # 要发布的静态文件目录
```

---

## 3 关键配置点

- **`uses:`**：这是 GitHub Actions 的一大特色。你可以直接调用别人写好的“现成动作”。比如 `actions/checkout@v3` 用来拉取代码，`peaceiris/actions-gh-pages@v3` 用来处理推送到 `gh-pages` 分支的繁琐 Git 命令。
- **`secrets.GITHUB_TOKEN`**：你不需要手动配置密码，GitHub 会在每次运行 Action 时临时生成这个 Token，赋予脚本向你仓库推送静态文件的权限。
- **仓库权限设置**：为了让 Action 能够成功推送到 `gh-pages` 分支，通常需要进入仓库的 **Settings -> Actions -> General**，将 **Workflow permissions** 设置为 `Read and write permissions`。
