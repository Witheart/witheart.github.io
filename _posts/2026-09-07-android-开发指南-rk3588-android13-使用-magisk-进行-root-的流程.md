---
title: "RK3588 Android13 使用 Magisk 进行 root 的流程"
date: 2026-09-07
last_modified_at: 2026-09-07
categories:
  - "Android 开发指南"
tags:
  - "Android 开发指南"
permalink: /android-开发指南/rk3588-android13-使用-magisk-进行-root-的流程/
share_link: /s/DglCvZ/
redirect_from:
  - /s/DglCvZ/
toc: true
---

概要：本文记录在 RK3588 Android13 设备上使用 Magisk 获取 root 权限的完整流程，包括镜像准备、使用 Magisk App 修补 `boot.img`、通过 fastboot 刷入修补镜像、验证 root 是否成功，以及分区名、版本一致性、备份还原、解锁等注意事项。


## 1 准备

1. 板子能正常开机、能连 adb；PC 端装好 adb/fastboot 驱动。
2. 下载对应板子的官方/原厂固件，解出 `boot.img`（使用 rockdev 下的 `boot.img`）；或直接从设备上备份：

   ```bash
   adb root
   adb shell "ls /dev/block/by-name/ | grep -i boot"   # 确认分区名：boot / boot_a / boot_b
   adb shell "dd if=/dev/block/by-name/boot of=/sdcard/Download/boot.img bs=4096"
   adb pull /sdcard/boot.img
   ```

---

## 2 Patch

1. 板子上安装 **Magisk APK**，打开；并且将第一步得到的 `boot.img` 放到某个路径下，比如 `/sdcard/Download/`。
2. 点 **安装(Install)** → **选择并修补一个文件(Select and Patch a File)** → 选上面的 `boot.img`。
3. 修补完成后生成 `magisk_patched-<版本号>_<随机串>.img`。

---

## 3 刷入

1. 取出修补镜像：

   ```bash
   adb pull /sdcard/Download/magisk_patched-30700_loMGW.img
   ```

2. 进 loader/fastboot 模式：

   ```bash
   adb reboot bootloader        # 部分 RK 板要用 adb reboot loader
   ```

3. 刷入（分区名与备份时一致）：

   ```bash
   fastboot flash boot magisk_patched-30700_loMGW.img
   fastboot reboot
   ```

   若为 A/B 分区：`fastboot flash boot_a …`（刷完别直接 reboot，先 `fastboot set_active a` 或按提示）。

---

## 4 验证

1. 开机后打开 Magisk App → 主页应显示 **Installed: 30700**（版本号一致），且是"已安装/需要修复"任一正常状态。
2. 命令行验证 root：

   ```bash
   adb shell su -c id     # 输出 uid=0(root) 即成功
   ```

---

## 5 注意事项（记录用）

| 点                 | 说明                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| boot 分区名        | RK3588 通常是 `boot`（非 A/B）或 `boot_a/boot_b`，先 `ls /dev/block/by-name/` 确认，刷错分区会变砖     |
| 版本一致性         | Magisk App 版本与 patch 用的 APK 版本最好一致（30700 = Magisk v30.7 之类），版本不匹配会导致"安装异常" |
| 保留原始 boot.img  | 出问题可 `fastboot flash boot 原厂boot.img` 还原，先留存                                               |
| 解锁               | 若 fastboot 报权限/擦除失败，可能需先 `fastboot oem unlock` 或用厂商工具（rkdeveloptool）操作          |
| 不用 Magisk 的替代 | 若只需 configfs HID 也可用超级授权类方案，但本项目 App 依赖 MagiskSU 的 RootService，**需 Magisk**     |
