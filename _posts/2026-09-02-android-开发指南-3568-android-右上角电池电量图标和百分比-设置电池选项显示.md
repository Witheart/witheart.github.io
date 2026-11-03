---
title: "3568 Android 右上角电池电量图标和百分比、设置电池选项显示"
date: 2026-09-02
last_modified_at: 2026-09-02
categories:
  - "Android 开发指南"
tags:
  - "Android 开发指南"
permalink: /android-开发指南/3568-android-右上角电池电量图标和百分比-设置电池选项显示/
share_link: /s/DtRn4m/
redirect_from:
  - /s/DtRn4m/
toc: true
---

概要：RK3568 / Android 11 设备刷机后状态栏无电池图标、设置中也找不到电池选项。本文通过反编译 `SystemUI.apk` 与对照源码提交记录，定位到根因是两个历史遗留的定制提交（`BatteryMeterView.java` 注释掉 `addView(mBatteryIconView, mlp)`、`config_show_top_level_battery` 改为 `false`），并给出 revert / 直接改源码两种恢复方式、单独编译与 adb 替换步骤，以及电量百分比开关的设置项 key 与开关命令。


注意，本文只涉及图标/百分比如何显示、设置电池选项如何出现，不涉及电量校准、节点绑定等。

---

## 1 背景与现象

设备（RK3568 / Android 11）刷机后出现三个现象：

1. 状态栏右上角**没有电池图标**；
2. 用 `adb shell settings put system status_bar_show_battery_percent 1` 能调出**电量百分比**，但**图标仍不显示**；
3. **设置应用中没有任何电池相关选项**（一级页面无"电池"，因此也没有"电池百分比"开关入口）。

---

## 2 根因分析

排查过程：

- 反编译设备上 `SystemUI.apk`：`status_bar.xml` → `system_icons` 布局中 `@id/battery`（`BatteryMeterView`）存在且 `visibility` 正常，问题不在布局而在代码；
- 对照源码仓库 `git log`，定位到两个由 arm（厂商）在 SDK 基线上直接添加的定制提交，随版本一直带到产品分支，属于**历史遗留的"去除"定制**：

| 提交 | 文件 | 改动 | 影响 |
| --- | --- | --- | --- |
| `d7a3bf10be`（2022-09-07）去除右上角电池图标 | `frameworks/base/packages/SystemUI/src/com/android/systemui/BatteryMeterView.java` | 注释掉 `addView(mBatteryIconView, mlp)` | 电池图标不显示；但 `updateShowPercent()` 逻辑保留，百分比文本仍可单独显示 |
| `706b6528c6`（2022-11-23）设置一级页面去除电池选项 | `packages/apps/Settings/res/values/config.xml` | `config_show_top_level_battery` 由 `true` 改为 `false` | 设置首页"电池"条目整体消失 |

机制说明：

- **百分比开关**：key 为 `Settings.System.SHOW_BATTERY_PERCENT`（即 `status_bar_show_battery_percent`），`BatteryMeterView.updateShowPercent()` 读取该值决定是否动态添加 `mBatteryPercentView`（位于图标右侧），**与图标是否添加相互独立**；
- **设置项显隐**：由 `TopLevelBatteryPreferenceController.getAvailabilityStatus()` 读取 `R.bool.config_show_top_level_battery` 决定，为 `false` 时返回 `UNSUPPORTED_ON_DEVICE`，整项被过滤，所以设置里"找不到电池选项"。

---

## 3 恢复方法（本次采用）

```bash
cd /home/hw/hdd/rk3568_test/rk3568/rk3568_rk_android11.0_sdk
git revert d7a3bf10be   # 生成 0069d2fd1e，恢复右上角电池图标
git revert 706b6528c6   # 生成 21e6018041，恢复设置电池选项
```

两个提交均为单文件单行改动，revert 无冲突。若不用 git，也可直接改源码：

- `BatteryMeterView.java` 第 160 行改回 `addView(mBatteryIconView, mlp);`
- `packages/apps/Settings/res/values/config.xml` 第 406 行改回 `<bool name="config_show_top_level_battery">true</bool>`

之后**分别单独编译** SystemUI 与 Settings 并替换到设备（见下文），即完成恢复。

---

## 4 右上角电池图标

控制点即 `BatteryMeterView.java` 构造函数：

```diff
         mlp.setMargins(0, 0, 0,
                 getResources().getDimensionPixelOffset(R.dimen.battery_margin_bottom));
-        addView(mBatteryIconView, mlp);
+        //addView(mBatteryIconView, mlp);   // 注释掉即隐藏图标（commit d7a3bf10be 的做法）
```

- **隐藏图标**：注释掉 `addView(mBatteryIconView, mlp)`（不影响百分比显示）；
- **恢复图标**：`git revert d7a3bf10be` 或去掉注释。

单独编译 SystemUI：

```bash
cd /home/hw/hdd/rk3568_test/rk3568/rk3568_rk_android11.0_sdk
source build/envsetup.sh
lunch TKUN_MEKT_T3568I-userdebug
mmm frameworks/base/packages/SystemUI -j$(nproc)
```

替换到设备：

```bash
# 本机执行
adb root
adb remount
adb push out/target/product/TKUN_MEKT_T3568I/system_ext/priv-app/SystemUI/SystemUI.apk /system_ext/priv-app/SystemUI/SystemUI.apk
adb shell pkill -f com.android.systemui    # 重启 SystemUI 生效
```

![电池图标恢复效果](/assets/images/android-开发指南/3568-android-右上角电池电量图标和百分比-设置电池选项显示/0e62a457bea0a26313deb9c74d2a28c6_compress.jpg)

---

## 5 右上角电量百分比

- **设置项 key**：`status_bar_show_battery_percent`（`Settings.System.SHOW_BATTERY_PERCENT`，System 级私有项，普通第三方应用不可写，shell 可用）；
- **代码逻辑**：`BatteryMeterView.updateShowPercent()` 读该设置，为 1 且图标状态非未知时动态加载并添加 `mBatteryPercentView`（百分比文本，显示在图标右侧）。

开启 / 关闭 / 查询：

```bash
adb shell settings put system status_bar_show_battery_percent 1   # 开启
adb shell settings put system status_bar_show_battery_percent 0   # 关闭
adb shell settings get system status_bar_show_battery_percent     # 查询
```

注意：

- 百分比与图标相互独立：即使图标被注释（如原 `d7a3bf10be` 状态），百分比仍可通过该命令显示；
- 出厂若关闭了该开关，设置里又没有入口，先用上述命令临时开启；恢复设置"电池"选项后，即可在 **设置 > 电池 > 电池百分比** 中开关（该开关即写 `status_bar_show_battery_percent`）。

---

## 6 设置中电池选项

控制点即 `packages/apps/Settings/res/values/config.xml`：

```xml
<!-- Whether top_level_battery should be shown or not. -->
<bool name="config_show_top_level_battery">true</bool>   <!-- 由 false 恢复为 true，commit 706b6528c6 曾改为 false -->
```

- **代码消费方**：`TopLevelBatteryPreferenceController.getAvailabilityStatus()`，`true` → `AVAILABLE`（首页显示"电池"），`false` → `UNSUPPORTED_ON_DEVICE`（整项隐藏）；
- **恢复方式**：`git revert 706b6528c6` 或直接改回 `true`。

单独编译 Settings：

```bash
cd /home/hw/hdd/rk3568_test/rk3568/rk3568_rk_android11.0_sdk
source build/envsetup.sh
lunch TKUN_MEKT_T3568I-userdebug
mmm packages/apps/Settings -j$(nproc)
```

替换到设备：

```bash
# 本机执行
adb root
adb remount
adb push out/target/product/TKUN_MEKT_T3568I/system_ext/priv-app/Settings/Settings.apk /system_ext/priv-app/Settings/Settings.apk
adb shell rm -rf /system_ext/priv-app/Settings/oat          # 清缓存，避免 dexopt 异常（可选）
adb shell am force-stop com.android.settings               # 重启设置应用生效
```

![设置电池选项恢复效果](/assets/images/android-开发指南/3568-android-右上角电池电量图标和百分比-设置电池选项显示/c928a0ca2f67a55685422bd3f4711c9b_compress.jpg)
