---
title: "窗口管理器SLiM (Simple Login Manager)简介"
date: 2026-08-11
last_modified_at: 2026-08-11
categories:
  - "Ubuntu 开发指南"
tags:
  - "Ubuntu 开发指南"
permalink: /ubuntu-开发指南/窗口管理器slim-simple-login-manager-简介/
share_link: /s/8Tmwm5/
redirect_from:
  - /s/8Tmwm5/
toc: true
---

## SLiM (Simple Login Manager) 简介

在一个3562智能音箱项目上看到了SLiM，不太了解，故查找了一些资料。

首先要澄清一个技术概念：**SLiM 并不是一个真正的“桌面环境”**（像 GNOME、KDE 或 XFCE 那样提供任务栏、文件管理器和桌面图标），它其实是一个**显示管理器（Display Manager）**。

它的核心作用是在 Linux 系统启动后、进入桌面之前，为你提供那个输入用户名和密码的**图形化登录界面**。当你登录成功后，SLiM 就会把控制权交接给你真正安装的桌面环境或窗口管理器。

### 核心特点

- **极致轻量：** SLiM 的设计初衷就是占用极少的内存和 CPU 资源。它没有任何臃肿的附加功能，非常适合老旧硬件或者追求极限运行速度的定制化系统。
- **无依赖性：** 与 GNOME 的 GDM 或 KDE 的 KDM 不同，SLiM 完全独立，不需要拉取任何特定桌面环境的庞大依赖库。
- **高度可定制：** 它的界面（主题）配置非常简单。通过修改简单的文本配置文件（通常在 `/etc/slim.conf`）并替换几张图片，你就能轻松自定义背景、输入框位置和字体样式。

### 黄金搭档

因为其轻量级的特性，SLiM 过去经常和那些同样追求极简的窗口管理器（Window Manager）搭配使用，例如：

- **i3-wm** 或 **bspwm** (平铺式窗口管理器)
- **Openbox** 或 **Fluxbox** (轻量级堆叠式窗口管理器)
- 定制化的轻量级 **XFCE** 环境

### 发展现状与替代方案

需要特别注意的是，**SLiM 项目目前已经基本处于停止维护（Abandoned）的状态**。

随着 Linux 技术的演进，SLiM 在处理现代系统特性时显得力不从心，例如它对 systemd 会话管理（logind）的支持不够完善，并且**不支持 Wayland** 显示服务器（仅支持传统的 X11）。

如果你现在正在折腾 Linux，需要为一个轻量级系统选择登录界面，社区目前的主流推荐是：

- **LightDM：** 目前最普及的轻量级替代方案，支持丰富的欢迎界面（Greeter），兼容性极佳。
- **SDDM：** 经常与 KDE 搭配，但也支持各种轻量级桌面，对 Wayland 有良好的支持。
- **Ly：** 如果你追求极致硬核，这是一个运行在终端控制台（TTY）里的轻量级显示管理器。
