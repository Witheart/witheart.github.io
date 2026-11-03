---
title: "mksh和bash的区别"
date: 2026-10-08
last_modified_at: 2026-10-08
categories:
  - "Linux 基础知识"
tags:
  - "Linux 基础知识"
permalink: /linux-基础知识/mksh和bash的区别/
share_link: /s/AQIwSD/
redirect_from:
  - /s/AQIwSD/
toc: true
---

概要：**mksh**（MirBSD Korn Shell）和 **Bash**（Bourne Again Shell）都是遵循 POSIX 标准并支持高级特性的 Unix Shell，但它们在**设计哲学、体积资源占用、兼容标准和应用场景**上有显著区别。**Android 通常使用 mksh。**


## 1 核心差异对比

| 维度 | mksh (MirBSD Korn Shell) | Bash (Bourne Again Shell) |
| --- | --- | --- |
| **设计血统** | 源自 OpenBSD pdksh，遵循 Korn Shell (ksh88/ksh93) 规范 | 源自 GNU 项目，基于 Bourne Shell (sh) 并融合了 csh/tcsh/ksh 特性 |
| **体积与资源** | **极度轻量**（二进制通常几百 KB，内存占用极小） | **体量较大**（二进制数 MB，常驻内存与开销相对明显） |
| **启动速度** | 极快，适合频繁启动子进程的环境 | 相对较慢，启动和加载配置文件的开销较高 |
| **默认应用平台** | Android（Android 4.0 至较新版本的默认 `/system/bin/sh`）、MirOS BSD、嵌入式系统 | 大多数 Linux 发行版（Ubuntu、Debian、Fedora 等）的默认交互 Shell |
| **脚本特性支持** | 支持 POSIX 规范和大部分 ksh88 语法，支持少量 bash 特性 | 拥有庞大复杂的扩展生态（Bashism），如关联数组、进程替换、复杂调试工具等 |
| **交互功能** | 基础且精简，支持 vi/emacs 键位绑定，但不具备高级补全框架 | 交互体验极佳，支持高级 Tab 补全（bash-completion）、历史记录扩展和丰富的 Prompt 定制 |
| **许可证** | MirOS Licence（宽松的开源协议，类似 BSD/ISC） | GPLv3（严格的传染性开源协议） |

---

## 2 关键区别展开

### 2.1 设计目标与适用场景

- **mksh**：核心目标是**紧凑、安全、稳固、可移植**。它去除了大量冗余代码，适合资源受限的嵌入式设备、恢复救援环境（Rescue Shell），以及对启动速度要求严苛的脚本运行环境。这也是 Android 早期选择用 mksh 替代原精简 sh 的核心原因之一。
- **Bash**：核心目标是**功能完备的用户交互与强大的脚本环境**。它是目前桌面和服务器端事实上的标准，生态成熟度最高。

### 2.2 语法特性与 “Bashism”

- **数组支持**：
  - Bash 原生支持索引数组（Indexed Arrays）和关联数组（Associative Arrays，字典）。
  - mksh 支持一维数字索引数组，但**不原生支持关联数组**（ksh93 支持，但 mksh 基于 pdksh 分支开发，刻意保持了代码精简）。

- **进程替换（Process Substitution）**：
  - Bash 广泛支持 `<(command)` 和 `>(command)` 语法。
  - mksh 也支持进程替换，但依赖于系统底层对 `/dev/fd/` 或 FIFO 的支持机制。

- **非标准扩展**：很多编写带有 “Bash 专有语法”（如 `[[ ... ]]` 复杂正则表达式匹配、特定参数扩展操作）的脚本，在未加修改的情况下直接交给 mksh 运行可能会报错。

### 2.3 许可证差异（商业与嵌入式考量）

- **mksh 使用宽松的 MirOS/BSD 风格许可证**，硬件厂商和移动系统厂商可以自由集成并闭源定制，无须公开派生代码。
- **Bash 使用 GPLv3**，其对专利授权和消费级设备固件修改权（防 “Tivo 化”）有严格限制，这导致很多商业嵌入式系统（如 Apple macOS 在很早前就弃用 Bash 转投 Zsh）避开使用最新版的 Bash。

---

## 3 总结与选型建议

- **选择或使用 mksh**：运行在资源敏感环境（如嵌入式 Linux、Android 底层开发、精简容器镜像）、需要极致启动速度与低内存占用、或编写严格遵循 POSIX/ksh 标准的轻量脚本。
- **选择或使用 Bash**：日常桌面/服务器的交互式终端操作、重度依赖丰富的 Tab 自动补全功能、编写复杂的系统运维与部署脚本。
