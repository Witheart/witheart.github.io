---
title: "rk Ubuntu自定义开机Logo出现上下左右完全镜像问题"
date: 2025-04-07
last_modified_at: 2025-04-07
categories:
  - "Ubuntu 开发指南"
tags:
  - "Ubuntu 开发指南"
permalink: /ubuntu-开发指南/rk-ubuntu自定义开机logo出现上下左右完全镜像问题/
share_link: /s/3n3QjT/
redirect_from:
  - /s/3n3QjT/
toc: true
---

概要：本文探讨了在rk Ubuntu系统中自定义开机Logo时出现的上下左右完全镜像的问题，分析了可能的原因并提供了相关的测试结果。


## 1. 问题描述  

### 1.1 现象  
- 自定义开机Logo在启动时出现上下左右完全镜像的现象。

### 1.2 测试环境  
- 使用的屏幕类型：LVDS S24  
- 系统：rk Ubuntu  

---

## 2. 原因分析  

### 2.1 图片位深影响  
- 实测发现，bmp图片的位深对此问题有显著影响：
  - **24位位深**：没有问题  
  - **32位位深**：出现问题  

### 2.2 兼容性  
- 不确定是否与屏幕本身有关
- 在Android系统中也曾出现过类似的问题。

---

## 3. 解决方案  

### 3.1 建议  
- 尝试将bmp图片转换为24位位深，以避免镜像问题。
