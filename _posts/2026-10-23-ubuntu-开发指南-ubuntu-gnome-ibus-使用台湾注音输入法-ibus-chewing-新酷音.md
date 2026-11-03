---
title: "Ubuntu Gnome ibus 使用台湾注音输入法(ibus-chewing 新酷音)"
date: 2026-10-23
last_modified_at: 2026-10-23
categories:
  - "Ubuntu 开发指南"
tags:
  - "Ubuntu 开发指南"
permalink: /ubuntu-开发指南/ubuntu-gnome-ibus-使用台湾注音输入法-ibus-chewing-新酷音/
share_link: /s/6qXAi0/
redirect_from:
  - /s/6qXAi0/
toc: true
---

概要：介绍在 Ubuntu Gnome 桌面下通过 ibus 安装并添加「新酷音（ibus-chewing）」台湾注音输入法的步骤，并给出大千键盘布局的键位映射验证方法与中英混输测试方法。


## 1 安装 ibus-chewing

执行以下命令更新软件源并安装新酷音输入法：

```bash
sudo apt update
sudo apt install ibus-chewing
```

安装完成后，重启电脑。

---

## 2 添加注音输入源

### 2.1 打开区域和语言设置

进入系统「设置」->「区域和语言」，在「输入源」部分点击「+」号添加。

![输入源点击加号](/assets/images/ubuntu-开发指南/ubuntu-gnome-ibus-使用台湾注音输入法-ibus-chewing-新酷音/PixPin_2026-10-23_14-15-50.png)

### 2.2 选择更多输入法

点击「...」。

![点击省略号](/assets/images/ubuntu-开发指南/ubuntu-gnome-ibus-使用台湾注音输入法-ibus-chewing-新酷音/PixPin_2026-10-23_14-16-27.png)

选择「其他」（会卡顿一会）。

![选择其他](/assets/images/ubuntu-开发指南/ubuntu-gnome-ibus-使用台湾注音输入法-ibus-chewing-新酷音/PixPin_2026-10-23_14-16-53.png)

### 2.3 搜索并添加 chewing

在搜索框中输入 `chewing`，选择添加。

![搜索 chewing 并添加](/assets/images/ubuntu-开发指南/ubuntu-gnome-ibus-使用台湾注音输入法-ibus-chewing-新酷音/PixPin_2026-10-23_14-17-21.png)

---

## 3 输入测试

### 3.1 键盘映射测试（大千布局）

- **声母验证**：敲击键盘上的 `1`，屏幕应该出现 ㄅ。
- **韵母验证**：敲击 `q` 出现 ㄆ，敲击 `a` 出现 ㄇ。
- **介音验证**：敲击 `j` 出现 ㄨ。

> 如果打出来的符号不对，说明软件没有正确识别注音键盘的 KeyCode。

### 3.2 中英混输测试

- **切英文**：在注音模式下，直接按 `Shift` 键（或者 `Caps Lock`），看是否能顺畅切换到英文输入字母。
- **切回注音**：输入英文后，再按 `Shift` 切回注音，看状态是否正常。

### 3.3 输入「台湾」示例

要打的「台湾」（ㄊㄞˊ ㄨㄢ），对应的完整按键序列是：

```text
W 9 6 J 0 空格
```

以下是具体的拆解过程，可以对照着键盘试一下。

#### 3.3.1 拆解按键

打出「台」（ㄊㄞˊ）：

- 敲键盘上的 `W` 键（输入声母 ㄊ）
- 敲键盘上的 `9` 键（输入韵母 ㄞ）
- 敲键盘上的 `6` 键（输入二声 ˊ）

打出「湾」（ㄨㄢ）：

- 敲键盘上的 `J` 键（输入介音 ㄨ）
- 敲键盘上的 `0` 键（输入韵母 ㄢ）
- 敲一下 `空格` 键（输入一声，注音里一声通常按空格）
