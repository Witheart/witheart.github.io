---
title: "RK3588 Android OTG USB口 作为其他电脑的 HID 键鼠"
date: 2026-09-07
last_modified_at: 2026-09-07
categories:
  - "Android 开发指南"
tags:
  - "Android 开发指南"
permalink: /android-开发指南/rk3588-android-otg-usb口-作为其他电脑的-hid-键鼠/
share_link: /s/7BPtjT/
redirect_from:
  - /s/7BPtjT/
toc: true
---

概要：本文记录将 RK3588 Android 设备的 OTG USB 口通过 configfs USB gadget 的 `f_hid` 功能模拟成 HID 键鼠，从而控制另一台电脑的完整流程，包括硬件连接、板端前置条件、内核 configfs 配置逐项核对、App 启用 HID 的内部动作与目标电脑侧识别要点，并给出常见故障对照表与板端到 PC 的快速验证方法。


## 1 参考链接

- **Android-hid-client**：https://github.com/Arian04/android-hid-client
- **Magisk**：https://github.com/topjohnwu/Magisk

---

## 2 硬件连接

1. 板子 **OTG 口**（Type-C，本机为 `fc000000.usb` 控制器）用 OTG 线/公头线接到**目标电脑**的 USB 口。
2. 目标电脑那头必须是普通 USB-A/Type-C host 口，**中间不要串 hub、不要用劣质线**。
3. 板子上另接的 USB 键鼠（普通 host 口）与 OTG 无关，不影响，仅作为板子自身的输入。

---

## 3 板端前置条件

1. 已 root（Magisk），已安装 `android-hid-client` App（`me.arianb.usb_hid_client`）。（root 可参考《RK3588 Android13 使用 Magisk 进行 root 的流程》）
2. 内核需支持 configfs USB gadget + `f_hid`（RK3588 默认支持，已验证）。

---

## 4 内核配置逐项核对结果

> 核对对象：SDK `rk3588_NK` / Android13 / `kernel-5.10`

| 要求                                       | 你的 SDK（rk3588_NK / Android13 / kernel-5.10）             | 状态             |
| ------------------------------------------ | ----------------------------------------------------------- | ---------------- |
| Android 13 系统                            | `rk_android13` 标准 SDK                                     | 满足             |
| root（Magisk/KernelSU）                    | 属系统层面，SDK 编译 USERDEBUG/用户版本后自行刷入即可       | 不涉及 SDK       |
| `CONFIG_USB_GADGET=y`                      | `.config:4815`                                              | 满足             |
| `CONFIG_USB_CONFIGFS=y`                    | `.config:4858`                                              | 满足             |
| `CONFIG_USB_CONFIGFS_F_FS=y`（ADB functionfs） | `.config:4870`                                          | 满足             |
| **`CONFIG_USB_CONFIGFS_F_HID=y`**          | `.config:4877` → **`# CONFIG_USB_CONFIGFS_F_HID is not set`** | **不满足**     |
| dwc3 控制器 / OTG                          | `CONFIG_USB_DWC3=y` + `CONFIG_USB_DWC3_DUAL_ROLE=y`（`.config:4692/4695`） | 满足 |
| 内核可导出配置供验证                       | `CONFIG_IKCONFIG_PROC=y`（`.config:128`）                   | 满足             |
| f_hid 驱动源码存在                         | `drivers/usb/gadget/function/f_hid.c`                       | 满足（只是没编进去） |

> 结论：除 `CONFIG_USB_CONFIGFS_F_HID` 未开启外其余均满足，需在内核配置中启用该项并重新编译内核，`f_hid.c` 源码已具备。

---

## 5 启用 HID（App 内部动作，root 执行）

### 5.1 App 开启开关后自动完成的动作

1. `echo "" > /config/usb_gadget/g1/UDC` — 先卸载 gadget（避免 busy）。
2. 创建并配置两个 function：
   - **键盘**：`functions/hid.keyboard`，`protocol=1`（Boot）、`report_length=4` → 生成 `/dev/hidg0`
   - **触摸板**：`functions/hid.touchpad`，`protocol=2`、`report_length=12` → 生成 `/dev/hidg1`
3. 把两者软链进配置：

```bash
ln -s …/functions/hid.keyboard  /config/usb_gadget/g1/configs/b.1/
ln -s …/functions/hid.touchpad  /config/usb_gadget/g1/configs/b.1/
```

4. 重新绑定：

```bash
echo fc000000.usb > /config/usb_gadget/g1/UDC
```

### 5.2 启用后自检

```bash
ls -l /config/usb_gadget/g1/configs/b.1/   # 应含 f1(adb)、hid.keyboard、hid.touchpad
cat /sys/class/udc/*/state                  # configured
ls -l /dev/hidg*                            # 存在
```

### 5.3 demo测试手段

- 先开下鼠标跨屏
```bash
setprop sys.mouse.presentation 1
```

- 使用异显的方式，一个屏幕打开hid-client apk，另一个屏幕打开hdmiin
hid-client打开方式：
```bash
am start --display 2 -n me.arianb.usb_hid_client/.MainActivity

# 使用下面的命令停止
am force-stop me.arianb.usb_hid_client
```

- 在另一个屏幕手动打开hdmiin软件即可（hdmiin软件可用win键退出）

---

## 6 目标电脑侧识别（关键点，本次已踩坑）

1. 正常应枚举为 **VID_2207 / PID_0006** 的复合设备：USB Composite + 一个 ADB 接口 + **HID 键盘 + HID 触摸板/鼠标**。
2. **必须在没有 Rockchip/ADB 驱动的干净机器上测试**（本次在干净 x86 上键鼠正常）。
3. 若插到装了 Rockchip ADB/RNDIS 驱动的开发机，ADB 驱动会抢走复合设备 → 设备管理器里**只见 ADB、没有 HID 子节点** → 这不是板子坏了，是驱动抢占。
   - **解决办法**：给 `VID_2207&PID_0006` 装不含 ADB 绑定的通用驱动（如 Zadig 换成 WinUSB，或卸载/禁用 adb 驱动对该 PID 的接管），或固定用干净 PC。

**注意有时候会hid-client一直显示有线缆问题，保持x86不关机，保持otg线连接，断电3588几次即可，原理未知。**

---

## 7 常见故障与恢复

| 现象                              | 原因                                                    | 处理                                    |
| --------------------------------- | ------------------------------------------------------- | --------------------------------------- |
| 插上后 Windows 只有 ADB，无 HID   | 驱动抢占（同 6.3）                                      | 换干净 PC 或换驱动                      |
| 之前 HID 好用，某次拔插后只剩 adb | Android usb 服务把 gadget 重置成 adb-only，App 链接被踢 | 到 App 里关闭再开启开关，让它重新挂 HID |
| 写 `/dev/hidg0` 返回 `-108`       | HID 端点未配置/未被 host 轮询                           | 确认第 5 节自检项                       |
| 枚举异常/不稳定                   | 供电不足或串了 hub/烂线                                 | 直连、换线、保证供电                    |

---

## 8 快速验证法（板端→PC）

- **键盘**：`echo 报告字节 > /dev/hidg0`（如发 A 键按下/抬起组合），看 PC 是否收到。
- **鼠标/触摸板**：`echo 报告字节 > /dev/hidg1`，看 PC 光标是否移动。
- **对照时机**：两边对照时务必看**同一时刻**的状态（Windows 设备管理器 vs 板端 configfs），别隔太久。
