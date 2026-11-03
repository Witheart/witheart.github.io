---
title: "Ubuntu 用户目录文件夹语言手动更改（桌面 改 Desktop）"
date: 2026-10-16
last_modified_at: 2026-10-16
categories:
  - "对外文档"
tags:
  - "对外文档"
permalink: /对外文档/ubuntu-用户目录文件夹语言手动更改-桌面-改-desktop/
share_link: /s/Ez0eHF/
redirect_from:
  - /s/Ez0eHF/
toc: true
---

本指南介绍在 Ubuntu 系统中手动修改用户目录文件夹语言的方法。当已经勾选过“不再提醒”，常规方式无法触发 `xdg-user-dirs-gtk-update` 弹窗时，可按以下步骤手动操作。


## 1. 英文改成中文

### 1.1 重命名文件夹

```bash
mv Desktop 桌面
mv Documents 文档
mv Downloads 下载
mv Music 音乐
mv Pictures 图片
mv Public 公共的
mv Templates 模板
mv Videos 视频
```

### 1.2 修改配置文件

编辑 `user-dirs.dirs` 文件：

```bash
vim ~/.config/user-dirs.dirs
```

修改为以下内容：

```bash
# This file is written by xdg-user-dirs-update
XDG_DESKTOP_DIR="$HOME/桌面"
XDG_DOWNLOAD_DIR="$HOME/下载"
XDG_TEMPLATES_DIR="$HOME/模板"
XDG_PUBLICSHARE_DIR="$HOME/公共的"
XDG_DOCUMENTS_DIR="$HOME/文档"
XDG_MUSIC_DIR="$HOME/音乐"
XDG_PICTURES_DIR="$HOME/图片"
XDG_VIDEOS_DIR="$HOME/视频"
```

### 1.3 完成修改

- 重启系统
- 打开文件管理器，删除侧边栏指向不存在目录的英文映射

---

## 2. 中文改成英文

与第 1 章方向相反，步骤完全一致，只需把目录名与配置项反过来写。

### 2.1 重命名文件夹

```bash
mv 桌面 Desktop
mv 文档 Documents
mv 下载 Downloads
mv 音乐 Music
mv 图片 Pictures
mv 公共的 Public
mv 模板 Templates
mv 视频 Videos
```

### 2.2 修改配置文件

编辑 `user-dirs.dirs` 文件：

```bash
vim ~/.config/user-dirs.dirs
```

修改为以下内容：

```bash
# This file is written by xdg-user-dirs-update
XDG_DESKTOP_DIR="$HOME/Desktop"
XDG_DOWNLOAD_DIR="$HOME/Downloads"
XDG_TEMPLATES_DIR="$HOME/Templates"
XDG_PUBLICSHARE_DIR="$HOME/Public"
XDG_DOCUMENTS_DIR="$HOME/Documents"
XDG_MUSIC_DIR="$HOME/Music"
XDG_PICTURES_DIR="$HOME/Pictures"
XDG_VIDEOS_DIR="$HOME/Videos"
```

### 2.3 完成修改

- 重启系统
- 打开文件管理器，删除侧边栏指向不存在目录的中文映射
