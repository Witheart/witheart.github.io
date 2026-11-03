---
title: "02 ObjectMapper 与 Association"
date: 2026-11-01
last_modified_at: 2026-11-01
categories:
  - "BMC"
tags:
  - "BMC"
permalink: /bmc/02-objectmapper-与-association/
share_link: /s/8ZJ8y6/
redirect_from:
  - /s/8ZJ8y6/
toc: true
---

## 1. 一个问题引出整节课

`bmcweb` 收到一个请求：`GET /redfish/v1/Chassis/chassis`。

它要回答"这个机箱的资产信息是什么"，得去 D-Bus 上读某个对象的属性。但问题来了：

- 这个对象**由哪个服务提供**？`bmcweb` 事先并不知道；
- 就算知道，**怎么保证写死的服务名不会过时**？换一个平台、换一个厂商，提供者可能完全不同。

01 课里你手敲命令时，服务名是你从 `busctl list` 里查出来的。**程序不能这么干。**

于是 OpenBMC 有个专门的"服务发现"组件：**ObjectMapper**。

> 一句话：**不要问"这个对象属于谁"，要问 ObjectMapper："这个对象属于谁？"**

---

## 2. 它的位置与四个方法

| 项 | 值 |
| --- | --- |
| 服务名 | `xyz.openbmc_project.ObjectMapper` |
| 对象路径 | `/xyz/openbmc_project/object_mapper` |
| 实现者 | `phosphor-objmgr`（进程 `mapperx`） |
| 本质 | 维护一张"对象路径 ↔ 接口 ↔ 服务"的总索引，实时更新 |

四个核心方法：

| 方法 | 签名 | 回答什么问题 |
| --- | --- | --- |
| `GetObject` | `sas` | **这一个**对象，由哪个服务提供？ |
| `GetSubTree` | `sias` | 某目录下**所有**实现了指定接口的对象，分别由谁提供？ |
| `GetSubTreePaths` | `sias` | 同上，但**只要路径**，不要接口列表 |
| `GetAncestors` | `sas` | 这个对象**往上**有哪些父对象实现了指定接口？ |

参数含义：

```text
s    = 对象路径
i    = 搜索深度（0 表示不限层数）
as   = 接口名数组（空数组表示"任何接口"）
```

> 命令行有个更顺手的封装 `mapper`，常用的有 `mapper get-service <路径>`、`mapper get-sub-tree`、`mapper get-ancestors`。

---

## 3. 实战一：GetObject —— 精确定位一个对象

想知道"谁提供了某个对象"，有两种写法：命令行封装，和直接调用 D-Bus 方法。**下面两个例子用的是同一个路径**，便于对比输出差异。

**写法一：`mapper get-service`（给人看）**

```bash
mapper get-service /xyz/openbmc_project/sensors/fan_tach/fan0
# 输出只有一行服务名：
# xyz.openbmc_project.Hwmon-c802d5b0...badade2.Hwmon1
```

**写法二：直接调用 `GetObject`（给程序用）**

```bash
busctl call xyz.openbmc_project.ObjectMapper /xyz/openbmc_project/object_mapper \
    xyz.openbmc_project.ObjectMapper GetObject \
    sas /xyz/openbmc_project/sensors/fan_tach/fan0 1 xyz.openbmc_project.Sensor.Value
```

实测输出：

```text
a{sas} 1
  "xyz.openbmc_project.Hwmon-c802d5b0...badade2.Hwmon1"
  6 "org.freedesktop.DBus.Introspectable" "org.freedesktop.DBus.Peer"
    "org.freedesktop.DBus.Properties" "xyz.openbmc_project.Control.FanPwm"
    "xyz.openbmc_project.Sensor.Value"
    "xyz.openbmc_project.State.Decorator.OperationalStatus"
```

读法：**这个路径上只有 1 个服务，它实现了这 6 个接口**。

**两种写法的区别**

| 对比项 | `mapper get-service` | `busctl call ... GetObject` |
| --- | --- | --- |
| 本质 | `phosphor-objmgr` 自带的小工具，内部也是去问 ObjectMapper | **直接发起 D-Bus 方法调用**，最底层 |
| 能否按接口过滤 | **不能**，只能按路径问 | **能**，第二个参数就是接口数组 |
| 输出内容 | 只有服务名 | 服务名 + 该服务在此路径实现的**接口清单** |
| 输出格式 | 纯文本，一行一个 | GVariant（`a{sas}`），脚本需要解析 |
| 适用场景 | 人肉排查、快速确认 | 程序内部、需要精确匹配接口 |

**最容易忽略的语义差异**：同一个路径上可能同时挂着多个服务，各管一部分接口。`get-service` 不管谁实现了什么，**只要路径"有人"就返回**；`GetObject` 带上接口数组之后，**只返回真正实现了该接口的服务**。写自动化脚本必须用后者，否则可能拿到无关的服务名，读属性时才撞上 `UnknownInterface`。

注意那个服务名 `Hwmon-<一串哈希>.Hwmon1`——**哈希是运行时算出来的，每个平台、每次配置都不一样**。这正是不能写死服务名的原因：代码里写死它，换块板子就废了。

---

## 4. 实战二：GetSubTree —— 列出一类对象

"所有实现了 `Sensor.Value` 接口的对象分别在哪些路径、由谁提供？"

```bash
busctl call xyz.openbmc_project.ObjectMapper /xyz/openbmc_project/object_mapper \
    xyz.openbmc_project.ObjectMapper GetSubTree \
    sias /xyz/openbmc_project/sensors 0 1 xyz.openbmc_project.Sensor.Value
```

实测输出（节选）：

```text
a{sa{sas}} 6
  "/xyz/openbmc_project/sensors/fan_tach"
  "/xyz/openbmc_project/sensors/fan_tach/fan0"
  "/xyz/openbmc_project/sensors/fan_tach/fan1"
  "/xyz/openbmc_project/sensors/fan_tach/fan2"
  ...
```

注意返回了 **6 个路径**，比实际传感器（3 个）多——因为 `fan_tach` 这个**父目录节点**也带着接口条目被算进去了。这是 `GetSubTree` 的常见"多一层"现象，写代码时要自己过滤掉父节点。

> `bmcweb` 生成 Redfish 的 `Sensors` 集合时，用的就是这个调用。

---

## 5. 实战三：GetSubTreePaths —— 只要路径

只想拿到一串路径（不需要每个服务的接口清单）时用它，返回更省事：

```bash
busctl call xyz.openbmc_project.ObjectMapper /xyz/openbmc_project/object_mapper \
    xyz.openbmc_project.ObjectMapper GetSubTreePaths \
    sias /xyz/openbmc_project/inventory 0 0
```

实测输出：

```text
as 9
  "/xyz/openbmc_project/inventory/system"
  "/xyz/openbmc_project/inventory/system/chassis"
  "/xyz/openbmc_project/inventory/system/chassis/motherboard"
  "/xyz/openbmc_project/inventory/system/chassis/motherboard/fan0"
  "/xyz/openbmc_project/inventory/system/chassis/motherboard/fan0/fan0"
  ...
```

第三个参数的接口数组这里给的是 `0`（空），表示**不管什么接口，全都列出来**。

---

## 6. 实战四：GetAncestors —— 往上看

想知道"这个对象往上有没有父对象实现了某接口"（典型用途：找到它挂在哪个板卡上）：

```bash
busctl call xyz.openbmc_project.ObjectMapper /xyz/openbmc_project/object_mapper \
    xyz.openbmc_project.ObjectMapper GetAncestors \
    sas /xyz/openbmc_project/sensors/fan_tach/fan0 1 xyz.openbmc_project.Sensor.Value
```

实测输出：

```text
a{sa{sas}} 0
```

**空结果**——因为这个镜像里，传感器的父路径上没有对象实现 `Sensor.Value`。在真机上通常能看到 `/xyz/openbmc_project/inventory/.../motherboard` 之类的父对象。

> 空结果不是命令写错了，是"确实没有"。**在 BMC 里，空返回比报错更常见，要学会区分"没有"和"错了"。**

---

## 7. Association：对象之间的"关系表"

ObjectMapper 解决"路径 → 服务"，Association 解决"**对象 → 对象**"。

传感器和板卡之间是什么关系？一台 BMC 有几十个传感器，`bmcweb` 要靠什么把它们组织到对应的 `Chassis` 下面？

靠一个三元组构成的关联：

```text
[ 正向名 , 反向名 , 目标路径 ]
```

举例（真机上的典型形态）：

```text
传感器 /sensors/temperature/PCH_Temp 上：
  Associations = [["all_sensors", "sensors", "/inventory/system/chassis/motherboard"]]

含义：从"我"出发，用 all_sensors 这个方向能找到那块主板；
     从主板出发，用 sensors 这个方向能找到所有挂在它下面的传感器。
```

两个方向都登记，是为了**双向可查**：既可以从传感器找到板卡（上卷），也可以从板卡列出所有传感器（下钻）。`bmcweb` 渲染 `/Chassis/xxx` 下的 `Sensors` 列表时，用的就是反向那一条。

### 7.1 本镜像的实测情况（重要）

```bash
# 哪些对象实现了 Association？
busctl call xyz.openbmc_project.ObjectMapper /xyz/openbmc_project/object_mapper \
    xyz.openbmc_project.ObjectMapper GetSubTree \
    sias /xyz/openbmc_project 0 1 xyz.openbmc_project.Association.Definitions
```

实测返回 **125 个对象**，几乎全是 `/xyz/openbmc_project/logging/entry/*`（日志条目）。但再去看内容：

```bash
busctl get-property xyz.openbmc_project.Logging /xyz/openbmc_project/logging/entry/1 \
    xyz.openbmc_project.Association.Definitions Associations
# 输出：a(sss) 0     ← 空的
```

而传感器对象上**根本没有** `Association.Definitions` 接口（`introspect` 里看不到），所以第 6 节的 `GetAncestors` 才是空的。

**结论**：这个精简镜像没有配置任何关联关系。Association 这一节目前只能理解模型，无法在 QEMU 里做完整实验——真机或完整机型（如配置了 `entity-manager` 的平台）才有。

---

## 8. 把链路串起来：一次 Redfish 请求的全过程

```text
客户端 GET /redfish/v1/Chassis/chassis
    ↓
bmcweb 解析 URL，知道要的是"机箱 chassis"
    ↓
① 向 ObjectMapper 发 GetObject / GetSubTree，问：
   "/xyz/openbmc_project/inventory/system/chassis 上谁实现了 Inventory.Item？"
    ↓
② 得到服务名（实测：xyz.openbmc_project.Inventory.Manager）
    ↓
③ 向该服务读属性（Property.GetAll）
    ↓
④ 如果还要列传感器：顺着 Association 的反向名 sensors，找出挂在上面的对象
    ↓
⑤ 组装成 Redfish JSON 返回
```

**这就是"为什么改一行 Redfish 字段要先懂 D-Bus"的原因**：上层只是翻译，真正的路由和寻址发生在这三步。

---

## 9. 自测清单

- [ ] 用 `mapper get-service` 查出 `host0`、`chassis0`、某个传感器分别由谁提供
- [ ] 用 `GetSubTree` 列出所有实现 `Sensor.Value` 的对象，数一数返回几个（实测 6 个，含父节点）
- [ ] 解释为什么 `GetSubTree` 会多返回一个 `fan_tach` 父节点
- [ ] 用 `GetSubTreePaths` 列出所有 inventory 对象（实测 9 个）
- [ ] 用 `GetAncestors` 查某个传感器的上级，并解释为什么返回空
- [ ] 说出 `sias` 三个参数各是什么含义
- [ ] 解释为什么代码里**不能**写死 `Hwmon-<hash>.Hwmon1` 这种服务名
- [ ] 用一句话说清 Association 三元组的正向/反向分别给谁用

---

## 10. 常见错误

| 现象 | 原因 |
| --- | --- |
| `Unknown object` / `UnknownMethod` | 路径或方法名写错；ObjectMapper 的方法名是 `GetSubTree`，不是 `GetSubtree` |
| `a{sa{sas}} 0`（空结果） | 该目录下确实没有实现这个接口的对象，或接口名拼错（大小写敏感） |
| 返回比预期多一条 | `GetSubTree` 会把符合接口的父节点也带出来，需要自行过滤 |
| `mapper: command not found` | `phosphor-objmgr` 未安装（精简镜像可能没有），改用 `busctl call` 原始调用 |
| 服务名变了导致脚本失效 | 写死了 `Hwmon-<hash>` 之类的动态名，应该改成"查 ObjectMapper" |

---

## 11. 下一课

03 课：`entity-manager` 与配置驱动 —— 板卡配置文件怎么描述"我有哪些传感器、挂在哪"，以及它如何自动实例化出这一整套 D-Bus 对象。
