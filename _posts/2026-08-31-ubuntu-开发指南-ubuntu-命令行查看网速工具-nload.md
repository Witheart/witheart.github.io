---
title: "Ubuntu 命令行查看网速工具 —— nload"
date: 2026-08-31
last_modified_at: 2026-08-31
categories:
  - "Ubuntu 开发指南"
tags:
  - "Ubuntu 开发指南"
permalink: /ubuntu-开发指南/ubuntu-命令行查看网速工具-nload/
share_link: /s/GVoBfD/
redirect_from:
  - /s/GVoBfD/
toc: true
---

概要：记录在 Ubuntu 命令行下使用 `nload` 查看网卡实时流量的方法：包括 Debian/Ubuntu 与 CentOS/RHEL 的安装命令、查看所有网卡与指定网卡的常用参数，以及切换网卡、退出的按键操作。


## 1 `nload`：查看网卡整体流量

`nload` 是一个直观易用的工具，会以图形化方式显示每个网卡的实时流量。

- **安装**：Debian/Ubuntu 用 `sudo apt install nload`；CentOS/RHEL 用 `sudo yum install nload`。
- **使用**：
  - 查看所有网卡：`sudo nload -m`
  - 查看指定网卡（如 eth0）：`sudo nload eth0 -m`
  - 操作：按 `←`/`→` 键切换网卡，按 `q` 键退出。
