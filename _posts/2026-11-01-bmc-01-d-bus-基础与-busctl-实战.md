---
title: "01 D-Bus 基础与 busctl 实战"
date: 2026-11-01
last_modified_at: 2026-11-01
categories:
  - "BMC"
tags:
  - "BMC"
permalink: /bmc/01-d-bus-基础与-busctl-实战/
share_link: /s/51ZjGP/
redirect_from:
  - /s/51ZjGP/
toc: true
---

> 阶段一第 1 课。目标：把 D-Bus 从"听说过"变成"能查、能改、能追"。
> 前置：QEMU 里的 OpenBMC 已启动，能从串口或 ssh 登录 BMC（`root` / `0penBmc`）。

## 1. 为什么说 OpenBMC 是"D-Bus 拼出来的系统"

OpenBMC 不是一个单体程序，而是几十个独立守护进程（`phosphor-state-manager`、`dbus-sensors`、`entity-manager`、`bmcweb`、`ipmid`、`pldmd`……）各自负责一小块硬件或业务，**它们之间唯一的通信方式就是 D-Bus 系统总线**。

由此推出两条非常重要的结论：

1. **看 OpenBMC 的正确入口是 D-Bus 接口，不是源码目录。** 想知道系统提供了什么能力，`busctl tree` 比翻代码快得多。
2. **任何一个对外功能（Redfish / IPMI / WebUI）都只是 D-Bus 数据的"投影"。** 所以调 bug 的顺序永远是：先确认 D-Bus 上的值对不对，再怀疑上层翻译层。

## 2. 四个基本概念

| 概念 | 含义 | OpenBMC 中的例子 |
| --- | --- | --- |
| Bus Name（服务名） | 总线上一个进程的"域名"，通常等于它提供的主接口名 | `xyz.openbmc_project.State.Host` |
| Object Path（对象路径） | 该进程内部的一个对象，像文件路径 | `/xyz/openbmc_project/state/host0` |
| Interface（接口） | 对象上的一组能力，类似 C++ 的抽象基类 | `xyz.openbmc_project.State.Host` |
| Member（成员） | 接口里的方法 / 属性 / 信号 | 属性 `CurrentHostState` |

一次调用 = **服务名 + 对象路径 + 接口 + 成员**，四者缺一不可。`busctl` 的参数顺序就是这个顺序，记不住时可以想成"谁 → 哪个对象 → 哪组能力 → 哪个动作"。

## 3. OpenBMC 的命名约定

- 接口统一挂在 `xyz.openbmc_project` 域名下，按"名词.能力"分层，例如 `xyz.openbmc_project.Sensor.Value`、`xyz.openbmc_project.Control.Power.RestorePolicy`。
- 对象路径按功能分区，常用几个：

| 路径前缀 | 内容 |
| --- | --- |
| `/xyz/openbmc_project/sensors/<type>/<name>` | 传感器，`<type>` 如 `temperature` `fan` `voltage` `power` `current` |
| `/xyz/openbmc_project/state/host0` | **主机软件**状态（BIOS/OS 跑到哪一步、是否 Running） |
| `/xyz/openbmc_project/state/chassis0` | **整机电源**状态（Power On/Off） |
| `/xyz/openbmc_project/inventory/...` | 资产信息：整机、板卡、CPU、内存、PSU、FRU |
| `/xyz/openbmc_project/logging/entry/N` | 事件日志（SEL）单条记录 |
| `/xyz/openbmc_project/control/...` | 控制类：启动项、风扇、恢复策略 |

`host0` 与 `chassis0` 的区别是新手最容易混的一点：**chassis 是"有没有电"，host 是"软件跑起来没有"**。按电源键属于 chassis 动作，BIOS 自检进度属于 host 状态。

## 4. busctl 七个命令

`busctl` 是 systemd 自带工具，BMC 上一定存在，不需要额外安装。

| 命令 | 作用 | 用法 |
| --- | --- | --- |
| `busctl list` | 列出总线上所有服务名 | `busctl list` |
| `busctl status` | 看某服务的 PID / 连接数 | `busctl status xyz.openbmc_project.State.Host` |
| `busctl tree` | 列出服务暴露的对象树 | `busctl tree xyz.openbmc_project.State.Host` |
| `busctl introspect` | 看对象上所有接口/属性/方法/信号 | `busctl introspect xyz.openbmc_project.State.Host /xyz/openbmc_project/state/host0` |
| `busctl get-property` | 读属性 | `busctl get-property <svc> <path> <iface> <prop>` |
| `busctl set-property` | 写属性（**会真的动作**，如开机） | `busctl set-property <svc> <path> <iface> <prop> <签名> <值>` |
| `busctl call` | 调方法 | `busctl call <svc> <path> <iface> <method> [签名 参数...]` |
| `busctl monitor` | 抓信号，看谁在变 | `busctl monitor xyz.openbmc_project.State.Host` |

`set-property` / `call` 最后的"签名"是 D-Bus 类型编码：`s`=字符串、`b`=布尔、`i`=int32、`u`=uint32、`d`=double、`as`=字符串数组、`a(sss)`=三元组数组。

## 5. 实战一：系统里有多少东西在跑

```bash
# 服务总数
busctl list | wc -l

# 只看状态相关的服务
busctl list | grep -i state

# 传感器的提供者
busctl list | grep -i -E "sensor|EntityManager"
```

要建立的直觉：**一个功能 = 一个服务**。你想加功能，本质就是"再加一个服务，往总线上挂对象"。

## 6. 实战二：读懂电源状态机

```bash
# 1. 这个服务有哪些对象
busctl tree xyz.openbmc_project.State.Host

# 2. host0 上挂了什么接口
busctl introspect xyz.openbmc_project.State.Host /xyz/openbmc_project/state/host0

# 3. 当前主机状态
busctl get-property xyz.openbmc_project.State.Host /xyz/openbmc_project/state/host0 \
    xyz.openbmc_project.State.Host CurrentHostState
```

预期结果形如：

```text
s "xyz.openbmc_project.State.Host.HostState.Off"
```

`introspect` 的输出里会同时出现两个关键属性：`CurrentHostState`（只读，当前值）和 `RequestedHostTransition`（可写，请求动作）。这是 OpenBMC 状态机的通用范式：**一个属性读现状，一个属性写意图**，中间由守护进程完成转换并发出信号。

顺带看一眼整机电源：

```bash
busctl introspect xyz.openbmc_project.State.Chassis /xyz/openbmc_project/state/chassis0
busctl get-property xyz.openbmc_project.State.Chassis /xyz/openbmc_project/state/chassis0 \
    xyz.openbmc_project.State.Chassis CurrentPowerState
```

## 7. 实战三：请求开机，并"看见"状态变化

开两个终端。终端 A 抓信号：

```bash
busctl monitor xyz.openbmc_project.State.Host
```

终端 B 请求开机：

```bash
busctl set-property xyz.openbmc_project.State.Host /xyz/openbmc_project/state/host0 \
    xyz.openbmc_project.State.Host RequestedHostTransition \
    s xyz.openbmc_project.State.Host.Transition.On
```

终端 A 里应当看到 `PropertiesChanged` 信号，`CurrentHostState` 从 `Off` 变到 `TransitioningToRunning`。

> QEMU 环境没有真实 Host，状态可能停在 `TransitioningToRunning` 或很快回落。**看到信号就是成功**，不必强求跑到 `Running`。
> 这条链路正是 `bmcweb` 处理 `ComputerSystem.Reset` 的内部实现，回头对照你 `demo/` 里那篇 Redfish 笔记看，会发现完全吻合。

**实测记录（20261101，romulus QEMU）**

轮询 `get-property` 看到的状态迁移：

| 时刻 | `CurrentHostState` | 含义 |
| --- | --- | --- |
| 初始 | `Off` | 主机未上电 |
| 请求 `Transition.Off` 后 | `TransitioningToOff` | 中间态，状态机正在跑关机流程 |
| 继续轮询 | `Quiesced` | host 固件已停，但 BMC 仍认为"主机占用中" |
| 再多次请求 `Transition.On` | 最终回到 `Off` | QEMU 没有真实 host，起不来就回落 |

两个结论：

- **`RequestedHostTransition` 只是"意图"，`CurrentHostState` 才是"结果"**，两者之间隔着若干个中间态；
- **中间态一闪而过**，只发请求不轮询，就完全看不到变化——新手常因此误判"命令没用"。

**观察技巧（重要，本镜像踩过的坑）**

`busctl monitor xyz.openbmc_project.State.Host` 在这个镜像（systemd 259）上**过滤不生效**，会刷出整条总线的流量（systemd 的 unit 属性、`Hello`、`NameOwnerChanged` 混在一起，动辄上万行）。改用精确匹配：

```bash
# 1. 只抓 host 状态机的信号
dbus-monitor --system "type='signal',interface='xyz.openbmc_project.State.Host'"

# 2. 或者边发请求边轮询（最直观，不需要终端 1）
i=0; while [ $i -lt 12 ]; do
  busctl get-property xyz.openbmc_project.State.Host /xyz/openbmc_project/state/host0 \
      xyz.openbmc_project.State.Host CurrentHostState | cut -d'"' -f2
  sleep 1; i=$((i+1))
done
```

> 通用套路：**先按接口/路径精确匹配，再 grep 关键字**，不要肉眼看全量输出。后面查 SEL、查传感器、查 PLDM 都是这一招。

**解剖这个服务：它到底是谁**

命令里那个 `xyz.openbmc_project.State.Host` 背后是一个真实进程，可以顺着查出来：

```bash
mapper get-service /xyz/openbmc_project/state/host0
#   输出：xyz.openbmc_project.State.Host

ps w | grep host-state
#   /usr/libexec/phosphor-state-manager/phosphor-host-state-manager --host 0
```

`--host 0` 这个参数，就是对象路径里 `host0` 的来源；多主机平台会有 `host1`、`host2`。

它负责**主机（CPU/BIOS/OS）的软件状态**，不管整机有没有电——那是 `phosphor-chassis-state-manager` 的事（`chassis0`）。

**一条 set-property 触发了什么**

`phosphor-host-state-manager` 自己不碰 GPIO、不碰电源芯片，它只做一件事：**启动对应的 systemd 目标**。

```text
set-property RequestedHostTransition = Transition.On
      ↓
启动 obmc-host-start@0.target
      ↓
目标里拉起的服务去真正给主机上电（GPIO / CPLD / 电源芯片）
      ↓
状态机更新 CurrentHostState，并发出 PropertiesChanged 信号
```

实测这台机器上活跃的目标（`systemctl list-units --all | grep obmc-host`）：

```text
obmc-host-starting@0.target      active    Host0 (Starting)
obmc-host-started@0.target       active    Host0 (Started)
obmc-host-quiesce@0.target       active    Quiesce Target     ← 停在这里
```

**为什么停在 Quiesced**

QEMU 里没有真实 CPU 和 BIOS：上电流程执行了，但没有主机固件配合继续往前走，状态机最终进入 `obmc-host-quiesce@0.target`，状态即 `Quiesced`——含义是"主机固件已停机，但 BMC 仍认为主机被占用"。

所以现象是：**请求被接受、流程跑了、没有真实的 Host 来完成它**。

> 这就是"命令返回 ≠ 动作完成"的完整解释：`set-property` 返回的是"请求已提交"，`CurrentHostState` 反映的是"状态机执行到哪一步"。

## 8. 实战四：传感器对象

先确认这个镜像里到底有什么传感器——**不同镜像差别极大，不要照抄别人的路径**：

```bash
busctl list | grep -i sensor
busctl call xyz.openbmc_project.ObjectMapper /xyz/openbmc_project/object_mapper \
    xyz.openbmc_project.ObjectMapper GetSubTree sias /xyz/openbmc_project/sensors 0 0
```

实测：romulus 的 QEMU 镜像里**没有温度传感器**，只有风扇转速（`fan_tach`），服务名是 `xyz.openbmc_project.Hwmon-<一串哈希>.Hwmon1`，对象有三个：

```text
/xyz/openbmc_project/sensors/fan_tach/fan0
/xyz/openbmc_project/sensors/fan_tach/fan1
/xyz/openbmc_project/sensors/fan_tach/fan2
```

```bash
# 服务名用 busctl list | grep Hwmon 取，形如 xyz.openbmc_project.Hwmon-<hash>.Hwmon1
busctl introspect xyz.openbmc_project.Hwmon-<hash>.Hwmon1 /xyz/openbmc_project/sensors/fan_tach/fan0
```

实测输出（节选）：

| 接口 | 属性 | 实测值 |
| --- | --- | --- |
| `xyz.openbmc_project.Sensor.Value` | `Value` | `-110` |
| | `Unit` | `...Unit.RPMS` |
| | `MaxValue` / `MinValue` | `inf` / `-inf` |
| `xyz.openbmc_project.Control.FanPwm` | `Target` | `255` |
| `xyz.openbmc_project.State.Decorator.OperationalStatus` | `Functional` | `true` |

> **`-110` 不是"负转速"**，而是读硬件失败时的标志值：QEMU 里没有真实风扇，对应的 `/sys/class/hwmon/hwmon0/fan9_input` 直接报 `Connection timed out`。记住这个现象——真机上"传感器值异常"多半也是读取失败，而不是数值算错。

## 9. 实战五：同一份数据，三个视角

这是阶段一最重要的练习——**把 D-Bus 值和它的上下两端对上**。

**上游（硬件）：**

```bash
cat /sys/class/hwmon/hwmon0/name          # 实测：aspeed_pwm_tacho
ls /sys/class/hwmon/hwmon0/ | grep fan   # fan9_input ~ fan15_input
cat /sys/class/hwmon/hwmon0/fan9_input   # QEMU 下报 Connection timed out
```

**中间（D-Bus）**：`Sensor.Value` 的 `Value` 属性（实测 `-110`，读失败标志值）。

**下游（Redfish）**：从宿主机（QEMU 外）执行：

```bash
curl -k -u root:0penBmc https://127.0.0.1:2443/redfish/v1/Chassis
curl -k -u root:0penBmc https://127.0.0.1:2443/redfish/v1/Systems/system
```

**实测坑点**：这个镜像**没有 `/Chassis/chassis/Thermal` 资源**（访问返回 `ResourceNotFound`），风扇转速只存在于 D-Bus 上。这本身就是一课——**Redfish 里查不到，不代表数据不存在**，先下沉到 D-Bus。

真正能对齐的一组是电源状态：`Systems/system` 的 `PowerState` 应当与 `host0` 的 `CurrentHostState` 一致（实测两边都是 `Off`）。

做完这一步，"Redfish 数据不对"这类问题你就有了固定的三层排查路径，而不是凭猜。

## 10. ObjectMapper：OpenBMC 的服务发现

不要让代码硬编码"这个路径属于哪个服务"。正确做法是问 `ObjectMapper`：

```bash
# 命令行封装（phosphor-objmgr 提供）
mapper get-service /xyz/openbmc_project/state/host0

# 原始调用：列出某目录下所有实现了指定接口的对象及其服务
busctl call xyz.openbmc_project.ObjectMapper /xyz/openbmc_project/object_mapper \
    xyz.openbmc_project.ObjectMapper GetSubTree \
    sias "/xyz/openbmc_project/sensors" 0 1 "xyz.openbmc_project.Sensor.Value"
```

返回结构是 `{路径: {服务名: [接口...]}}`。看懂这个返回，你就理解了 `bmcweb` 为什么能"凭空"知道哪里有传感器——它从来不维护列表，全靠 ObjectMapper 现查。

## 11. 自测清单

全部做完并写下实际结果，阶段一第 1 课才算完成：

- [x] `busctl list | wc -l` 的实际数字：**92**
- [x] `host0` 与 `chassis0` 各自当前状态：**HostState.Off** / **PowerState.Off**
- [x] 用 `set-property` 触发状态切换，观察到 `Off → TransitioningToOff → Quiesced` 的迁移（`busctl monitor` 未生效，改用 `dbus-monitor` 精确匹配）
- [x] 传感器：路径 **/xyz/openbmc_project/sensors/fan_tach/fan0**、`Value` **-110（读失败标志）**、`Unit` **RPMS**、无阈值接口
- [x] 对应 hwmon 文件与原始值：**hwmon0 = aspeed_pwm_tacho，fan9_input 读取超时**
- [x] Redfish：`Thermal` **不存在**；`Systems/system` 的 `PowerState` = **Off**（与 D-Bus 一致）
- [x] `GetSubTree` 返回的传感器对象数：**3 个（fan0 / fan1 / fan2）**
- [ ] 用一句话解释：`bmcweb` 如何在不读硬件的前提下拿到数据

> 记录时间：20261101，环境为 QEMU `romulus-bmc`（AST2500）+ 官方预编译镜像。换镜像或上真机后，传感器部分需要重新按 `busctl list | grep -i sensor` 确认。

## 12. 常见报错对照

| 报错 | 原因 | 处理 |
| --- | --- | --- |
| `Unknown object '/xxx'` | 路径不存在或服务没起 | `busctl tree <svc>` 确认实际路径 |
| `UnknownMethod` / `UnknownInterface` | 接口/方法名拼错，或该版本没有 | `busctl introspect` 抄准确名字，注意大小写 |
| `Access denied` | 属性只允许 root 或特定用户写 | 用 root 登录再试 |
| `UnknownProperty` | 属性名错误 | 同上，以 introspect 输出为准 |
| `Failed to connect to bus` | 不在 BMC 里（在宿主机上执行了） | 先 ssh / 串口进 BMC |

## 13. 下一课

02 课：ObjectMapper、Association 与对象建模 —— 搞清传感器如何"挂"到板卡/芯片上，以及为什么 `bmcweb` 能从 `Chassis` 一路遍历到 `Sensors`。
