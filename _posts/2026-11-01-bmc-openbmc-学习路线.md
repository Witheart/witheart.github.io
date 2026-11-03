---
title: "OpenBMC 学习路线"
date: 2026-11-01
last_modified_at: 2026-11-01
categories:
  - "BMC"
tags:
  - "BMC"
permalink: /bmc/openbmc-学习路线/
share_link: /s/21SuX3/
redirect_from:
  - /s/21SuX3/
toc: true
---

## 0. 出发点与切入点

已有基础：QEMU 跑通 OpenBMC（`romulus-bmc`，AST2500，官方 Jenkins 预编译镜像）、用 Redfish 查过硬件信息、了解 bmcweb 的 D-Bus 转换逻辑、读过 IPMI 协议。

身份背景：参与服务器开发，但 BMC 不是本人负责的模块。

由此确定的策略：

- **跳过"BMC 是什么"**，直接从架构理解切入。
- **优势在带内（Host）/ 带外（BMC）边界**：BMC 为什么能看到温度、风扇、PSU、PCIe、SEL，BIOS 怎么和 BMC 对话。这块服务器侧的人比纯 BMC 固件工程师更有判断力。
- 主线顺序：**架构理解 → 平台配置 → 带内带外接口 → 改功能**。

## 1. 三层心智模型

任何 OpenBMC 问题先套这三层，迷路时按层定位：

| 层次 | 内容 | 典型工作 |
| --- | --- | --- |
| 数据层 | 硬件 → 内核驱动（i2c / hwmon / peci）→ `entity-manager` + `dbus-sensors` | 加传感器、改阈值、加 FRU |
| 服务层 | D-Bus + `phosphor-*` 守护进程（state-manager、logging、pid-control） | 上下电状态机、SEL、风扇策略 |
| 接口层 | `bmcweb`（Redfish / WebUI）、`phosphor-ipmi-host`、`pldm` | 对外暴露与协议转换 |

核心只有一条数据链，需要背下来：

```text
硬件
 └→ 内核驱动 (i2c / hwmon / peci)
     └→ dbus-sensors / entity-manager
         └→ D-Bus  (xyz.openbmc_project.*)
             ├→ bmcweb  → Redfish / WebUI
             ├→ ipmid   → IPMI (ipmitool)
             └→ pldm    → BIOS / host firmware
```

关键认知：**`bmcweb` 绝不直接读硬件，只做 D-Bus → JSON 的翻译**。所以任何"Redfish 里数据不对"的问题，先下沉一层查 D-Bus，再下沉一层查 hwmon。

## 2. 四阶段路线

| 阶段 | 预估时间 | 目标 | 关键动作 | 验收标准 |
| --- | --- | --- | --- | --- |
| 阶段 0 环境 | 1 周 | 能快速改代码并验证 | 补 `devtool modify` + `bitbake -c compile -f` 增量编译流程 | 改一行 `bmcweb` 源码，5 分钟内出镜像并在 QEMU 中看到行为变化 |
| 阶段 1 D-Bus | 2~3 周 | 建立 D-Bus 世界观 | `busctl` 全套命令、对象路径设计、`phosphor-dbus-interfaces` YAML→代码、ObjectMapper 服务发现、`sdbusplus` | 不看源码，仅用 `busctl` 从"当前 CPU 温度"一路查到具体 i2c 设备地址 |
| 阶段 2 平台配置 | 3~4 周 | 会配一台机器 | `entity-manager` JSON、`dbus-sensors` 各传感器来源、FRU(EEPROM)、风扇 `phosphor-pid-control` | 加一个虚拟传感器：JSON → D-Bus 对象 → Redfish `Thermal` 可见 → 风扇策略可引用 |
| 阶段 3 带内带外接口 | 4 周 | 打通 Host↔BMC | IPMI(KCS/BT)、PLDM over MCTP、PECI、PMBus、NC-SI、POST code(80h)、电源时序 | 完整说清"BIOS 改一个启动项 → BMC 怎么收到 → Redfish 怎么体现" |
| 阶段 4 改功能 | 持续 | 能独立交付 | `sdbusplus`+`meson` 写最小 daemon 并进 image recipe；给 Redfish 加 OEM 属性 | 代码进 layer、镜像里跑起来、Redfish 能读到 |

各阶段详细内容见同目录 `阶段一 D-Bus/` 等子目录下的课程笔记。

## 3. 资料清单（少而准）

| 资料 | 用法 |
| --- | --- |
| `github.com/openbmc/docs` | 最权威一手材料。重点 `CHEATSHEET.md`、`architecture/`、`rest-api.md` |
| DMTF `redfish.dmtf.org` | Redfish 规范 + Schema 浏览器，查字段含义 |
| DMTF DSP0240 / DSP0236 / DSP0248 | PLDM Base、MCTP Base、PLDM Platform Monitoring & Control |
| IPMI v2.0 规范 | 只当字典查，不背 |
| ASPEED AST2600 datasheet | 只看 i2c / PECI / NC-SI / Video 章节 |
| 参考机型 `witherspoon` / `romulus` | IBM 系，社区维护最久、配置最完整，当"教科书"读 |
| `meta-facebook` / `meta-quanta` / `meta-inspur` 等 | 了解厂商层差异，不作为入门读物 |

源码阅读顺序（不要乱读）：`entity-manager` → `dbus-sensors` → `phosphor-state-manager` → `bmcweb` → `pldm`。

## 4. 常见坑

1. **别一开始读全量源码**。OpenBMC 是 200+ 仓库拼装体，从 D-Bus 接口反推实现比顺着目录读快 10 倍。
2. **没有 LTS 概念**。上游跟 master + 各厂商分支，公司必然锁定某个 tag/commit。学之前先问清基线版本，别拿 master 的文档对照老代码。
3. **`meta-<vendor>` 差异巨大**。同一功能在 IBM / Facebook / Quanta 层里实现方式可能完全不同，先学 `meta-phosphor` 通用层。
4. **调试三件套**：BMC 串口（`obmc-console` / SOL）、`journalctl -u <service> -f`、`busctl`。90% 的问题在这三个里能定位。
5. **Yocto 是隐形门槛**。多数人卡在"改完不生效"，实为 recipe 覆盖 / `SRC_URI` 问题，`devtool` 流程必须练熟。

## 5. 节奏建议

- 每天 1~1.5 小时：**30 分钟读文档/规范，60 分钟在 QEMU 上敲命令验证**。
- 纯看文档学不会 OpenBMC，它的知识全在运行时状态里。
- 时间预期：3 个月到"看懂架构 + 改平台配置"，6 个月能独立加功能。
- 额外建议：找 BMC 团队要一次整机联调机会跟看，重点看 SEL 上报、上下电异常、BIOS 设置同步。从服务器侧提问题（"这个故障为什么没进 SEL"、"这个传感器值为什么不对"）是最好的学习入口。

## 6. 关联笔记

`46. BMC` 下按分类索引：

- **概念与功能**：`什么是bmcweb/`、`什么是edgeBMC（eBMC）/`、`什么是KVM over IP（BMC）/`、`BMC软件实际应用功能 —— 以xFusion iBMC软件为例/`
- **协议与接口**：`什么是 D-Bus —— Linux 的进程间通信总线/`、`什么是 RESTful API、Redfish 和 Redfish API？/`、`IPMI协议/`
- **环境与实战**：`OpenBMC Yocto 编译环境配置/`、`Linux 搭建ARM架构 BMC 仿真环境/`、`demo/OpenBMC_尝试使用Redfish API查询底层硬件信息/`
- **进度跟踪**：同目录 `OpenBMC 学习进度.md`
