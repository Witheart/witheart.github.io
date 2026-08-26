---
title: "桌面下切换到tty终端"
date: 2025-08-11
last_modified_at: 2025-08-11
categories:
  - "Ubuntu 开发指南"
tags:
  - "Ubuntu 开发指南"
permalink: /ubuntu-开发指南/桌面下切换到tty终端/
share_link: /s/DDMgDt/
redirect_from:
  - /s/DDMgDt/
toc: true
---

## 切换方法

### 方法一：快捷键切换
- **操作**：`Ctrl + Alt + (F1-F6)`
- **说明**：同时按下这三个键可以切换到对应的TTY终端（tty1到tty6）

### 方法二：命令切换
- **操作**：`sudo chvt (1~6)`
- **说明**：需要管理员权限，可以指定切换到1-6号终端中的任意一个

## 返回图形界面
- **操作**：`Ctrl + Alt + F7`
- **说明**：在TTY终端中按下这组快捷键可返回图形桌面环境

## 注意事项
1. 通常F1-F6对应tty1-tty6，F7对应图形界面
2. 在某些Linux发行版中，图形界面可能使用不同的F键（如F1或F8）
3. 使用命令切换时需要sudo权限
