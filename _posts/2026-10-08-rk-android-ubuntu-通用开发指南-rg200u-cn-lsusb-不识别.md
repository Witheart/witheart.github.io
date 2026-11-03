---
title: "RG200U-CN lsusb 不识别"
date: 2026-10-08
last_modified_at: 2026-10-08
categories:
  - "RK (Android&Ubuntu) 通用开发指南"
tags:
  - "RK (Android&Ubuntu) 通用开发指南"
permalink: /rk-android-ubuntu-通用开发指南/rg200u-cn-lsusb-不识别/
share_link: /s/CfAGLi/
redirect_from:
  - /s/CfAGLi/
toc: true
---

概要：RG200U-CN 为 5G 模块，单独接入 USB2.0/USB3.0 都可以识别到。但由于 MPE 插槽的 USB3.0 和 PCIe 做了 co-lay，在 USB2.0 和 PCIe 同时接入的情况下，该模块无法用 `lsusb` 看到。


## 1 原因

该模块为 5G 模块，单独接入 USB2.0/USB3.0 都可以识别到。但是由于我司 MPE 插槽的 USB3.0 和 PCIe 做了 co-lay，在 USB2.0 和 PCIe 同时接入的情况下，该模块无法用 `lsusb` 看到。

---

## 2 解决方式

- **只使用 USB2.0**：可以屏蔽 PCIe 那几个引脚，如使用高温胶带屏蔽掉这几个引脚：

![使用高温胶带屏蔽 PCIe 引脚](/assets/images/rk-android-ubuntu-通用开发指南/rg200u-cn-lsusb-不识别/9cc60bd2-eca6-409b-937d-7fe383c624dc.png)

- 也可以接入 USB3.0。
