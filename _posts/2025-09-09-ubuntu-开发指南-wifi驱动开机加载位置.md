---
title: "WiFi驱动开机加载位置"
date: 2025-09-09
last_modified_at: 2025-09-09
categories:
  - "Ubuntu 开发指南"
tags:
  - "Ubuntu 开发指南"
permalink: /ubuntu-开发指南/wifi驱动开机加载位置/
share_link: /s/7nWaZo/
redirect_from:
  - /s/7nWaZo/
toc: true
---

.ko文件，请放置在/lib/modules
dhd-cyw43430.ko

驱动的 bin 文件和 txt 文件：
/vendor/etc/firmware
cyfmac43430-sdio.bin
cyfmac43430-sdio.txt
