---
title: "ubuntu20.04 的chromium deb包下载(x86)"
date: 2026-10-08
last_modified_at: 2026-10-08
categories:
  - "Ubuntu 开发指南"
tags:
  - "Ubuntu 开发指南"
permalink: /ubuntu-开发指南/ubuntu20-04-的chromium-deb包下载-x86/
share_link: /s/AXf1jP/
redirect_from:
  - /s/AXf1jP/
toc: true
---

概要：在 Ubuntu 20.04 LTS（Focal Fossa）上安装原生 `.deb` 格式的现代浏览器，需要特别注意：**Ubuntu 官方源里的 `chromium-browser` 实际上是一个过渡空壳包（dummy/transitional package），直接运行 `apt install` 会强行通过 Snap 安装**。如果目标是**免 Snap、纯 deb 包、且尽可能保持新版本**，推荐以下几种可靠方案。


## 1 方案 1：直接安装官方 Google Chrome（推荐，最稳定且持续更新）

Google Chrome 基于 Chromium 开发，官方直接提供针对 Ubuntu 的独立 `.deb` 包，且在后台配置了自动更新源，这是在 Ubuntu 20.04 上获取最新 Chromium 内核最简单省心的方法。

在终端中执行以下命令：

```bash
# 1. 下载 Google Chrome 官方 64 位 deb 包
wget https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb

# 2. 安装软件包及其所需依赖
sudo apt install ./google-chrome-stable_current_amd64.deb

# 3. 清理下载包
rm google-chrome-stable_current_amd64.deb
```

---

## 2 方案 2：通过 xtradeb PPA 安装开源 Chromium（原生 deb）

如果你必须使用纯开源的 **Chromium**，可以使用知名的 `xtradeb/apps` PPA 仓库。该仓库为 Ubuntu 20.04 维护了原生 `.deb` 格式的高版本 Chromium，不会触发 snapd。

```bash
# 1. 添加 xtradeb PPA 源
sudo add-apt-repository ppa:xtradeb/apps
sudo apt update

# 2. 安装原生 deb 版 Chromium（注意包名是 chromium，而非 chromium-browser）
sudo apt install chromium
```

---

## 3 方案 3：下载 Ungoogled Chromium（预编译独立 deb 包）

[Ungoogled Chromium](https://github.com/ungoogled-software/ungoogled-chromium-binaries) 是移除了 Google 背景跟踪与同步服务的独立构建版本，它为各版本 Ubuntu 提供了直接打包好的 `.deb` 文件。

1. 打开 [Ungoogled Chromium Binaries 下载页](https://www.google.com/search?q=https://ungoogled-software.github.io/ungoogled-chromium-binaries/releases/ubuntu/)。
2. 选择适配 **Focal (20.04)** 或兼容的 amd64 `.deb` 包。
3. 下载后在终端中安装：

```bash
sudo apt install ./ungoogled-chromium*.deb
```

---

## 4 方案对比与建议

| 方案 | 格式 | 版本新鲜度 | 依赖与维护 | 适用场景 |
| --- | --- | --- | --- | --- |
| **Google Chrome 官方** | 原生 `.deb` | 始终最新（自动加入官方 APT 源） | 最稳健，兼容性最好 | 追求最新内核、日常主力办公使用 |
| **xtradeb PPA Chromium** | 原生 `.deb` | 较新 | 通过第三方 PPA 更新 | 坚持开源 Chromium、不想被强制装 Snap |
| **Ungoogled Chromium** | 原生 `.deb` | 较新 | 需手动下载 deb 或添加第三方源升级 | 注重隐私、不需要 Google 同步服务的用户 |

> **避坑提示：** 切勿直接执行 `sudo apt install chromium-browser`，否则系统仍会自动拉取 Snap 环境并后台下载容器化镜像。
