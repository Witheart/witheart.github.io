---
title: "Bash —— 用户权限检测（要求以root sudo身份运行）"
date: 2026-08-26
last_modified_at: 2026-08-26
categories:
  - "Linux 基础知识"
tags:
  - "Linux 基础知识"
permalink: /linux-基础知识/bash-用户权限检测-要求以root-sudo身份运行/
share_link: /s/DbDa4z/
redirect_from:
  - /s/DbDa4z/
toc: true
---

```bash
# 1. 检查是否以 root 权限运行
if [ "$EUID" -ne 0 ]; then
  echo -e "\033[31m[错误] 请使用 sudo 或 root 用户运行此脚本。\033[0m"
  exit 1
fi
```

- $EUID: 代表“有效用户ID”(Effective User ID)。0 代表 root 权限。
- -ne: 不等于（Not Equal）。
