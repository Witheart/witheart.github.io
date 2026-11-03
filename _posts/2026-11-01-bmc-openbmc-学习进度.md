---
title: "OpenBMC 学习进度"
date: 2026-11-01
last_modified_at: 2026-11-01
categories:
  - "BMC"
tags:
  - "BMC"
permalink: /bmc/openbmc-学习进度/
share_link: /s/77qQLg/
redirect_from:
  - /s/77qQLg/
toc: true
---

> 记录规则：**没在环境里跑出结果的不算完成**。每日学习结束更新本文件，只写"做了什么 + 看到什么 + 卡在哪"。

## 1. 当前状态

| 项 | 内容 |
| --- | --- |
| 当前阶段 | 阶段一（D-Bus）进行中 |
| 当前课 | `阶段一 D-Bus/02 ObjectMapper 与 Association.md` |
| 环境 | VMware + Ubuntu 24.04 内运行 QEMU `romulus-bmc`（AST2500，预编译镜像）；端口转发 2222(ssh)/2443(https)/2080(http)/2623(ipmi)；**已启动并可用密钥直连 BMC** |
| 累计投入 | 约 7 小时（含 SSH 打通与 BMC 启动） |
| 下一步 | 做 02 课自测清单的 8 项（重点是四个 ObjectMapper 调用），然后进 03 课（entity-manager 与配置驱动） |

## 2. 阶段总览

- [ ] **阶段 0 环境**：补增量编译流程（`devtool modify` + `bitbake -c compile -f`）
  - [x] 主机依赖安装
  - [x] clone openbmc 源码
  - [x] QEMU `romulus-bmc` 启动（AST2500）
  - [x] Redfish 能访问（`root` / `0penBmc`）
  - [ ] 改代码 → 增量重编 → 验证行为变化
- [ ] **阶段 1 D-Bus**：见下方细化清单
- [ ] **阶段 2 平台配置**：entity-manager / dbus-sensors / FRU / 风扇 PID
- [ ] **阶段 3 带内带外接口**：IPMI / PLDM over MCTP / PECI / PMBus / NC-SI
- [ ] **阶段 4 改功能**：写 daemon、加 Redfish OEM 属性

## 3. 阶段一细化清单

- [x] D-Bus 四个基本概念：bus name / object path / interface / member，能自己举例
- [x] `busctl list | tree | introspect | get-property | set-property | call | monitor` 全部用过一遍（`monitor` 过滤不生效，已改用 `dbus-monitor` 精确匹配）
- [x] 说出 OpenBMC 的命名约定：服务名、对象路径 `/xyz/openbmc_project/...`、接口名
- [x] 找到 `host0` 与 `chassis0` 的区别（实测都是 Off，但含义不同：软件状态 vs 整机电源）
- [x] 用 `set-property RequestedHostTransition` 触发状态切换，观察到 `Off → TransitioningToOff → Quiesced → Off` 的完整迁移
- [x] 找到至少 3 个传感器对象（本镜像只有 `fan_tach`，fan0/fan1/fan2），读出 `Value` = **-110**、`Unit` = **RPMS**
- [x] 确认本镜像**没有 Association 实例**（传感器对象无 `Association.Definitions` 接口；125 个实现该接口的对象几乎全是日志条目，且关联为空），模型已在 02 课记录，待真机验证
- [x] 用 `ObjectMapper.GetSubTree` 一次性列出所有传感器及其所属服务（服务名形如 `xyz.openbmc_project.Hwmon-<hash>.Hwmon1`）
- [x] 把 D-Bus 值与 `/sys/class/hwmon/*` 对上（`hwmon0 = aspeed_pwm_tacho`，`fan9_input` 读取超时 → 解释了 `-110`）
- [x] 对照 Redfish（**`Thermal` 资源在此镜像不存在**；改用 `Systems/system` 的 `PowerState` 与 `host0` 对齐）
- [x] 能画出 `bmcweb → ObjectMapper → 目标服务 → 属性` 的一次完整请求链路（见 02 课第 8 节）
- [ ] 读 `phosphor-dbus-interfaces` 中 `Sensor/Value.interface.yaml`，理解 YAML→代码生成

## 4. 学习日志

### 2026-11-01

- 梳理整体路线，确定"带内/带外边界"为切入点，产出 `OpenBMC 学习路线.md`。
- 复盘已有笔记：Yocto 环境、QEMU 仿真、Redfish 查询，确认阶段 0 只剩增量编译未验证。
- 开始阶段一，产出第 01 课（D-Bus 基础 + busctl 实战），练习待执行。
- 打通 Windows → VMware(Ubuntu) → QEMU(BMC) 两条 SSH 链路：VM 密钥登录、BMC 密钥登录（记录：BMC 上 root 家目录是 `/home/root`，dropbear 只读该目录，且 `authorized_keys` 行首不能有空格）。
- 在 `~/bmc/` 找到旧的 QEMU 与 romulus 镜像并启动（`-M romulus-bmc`，hostfwd 2222/2443/2080/2623），串口正常出现 `romulus login:`。
- 实测记录：服务总数 **92**；`host0` = `HostState.Off`；`chassis0` = `PowerState.Off`；传感器只有 `fan_tach/fan0~2`（服务 `xyz.openbmc_project.Hwmon-<hash>.Hwmon1`），`Value` = **-110**、`Unit` = **RPMS**、`FanPwm.Target` = 255；`hwmon0` 是 `aspeed_pwm_tacho`，`fan9_input` 读取超时。
- 反常识发现：该镜像**没有 `/redfish/v1/Chassis/chassis/Thermal` 资源**（`ResourceNotFound`），风扇数据只在 D-Bus 上；`Processors` 为空集合。
- 按实测修正第 01 课：温度传感器假设 → 风扇转速；Redfish 下游改为 `Systems/system` 对照。
- 卡点：镜像无温度传感器、无 Redfish Thermal，阶段 2「加虚拟传感器」会依赖这一点，后续可能需要在真机或换镜像（如 `ast2600-evb`）上做。
- 完成「实战三」：用 `set-property RequestedHostTransition` 触发状态切换，轮询观察到 `Off → TransitioningToOff → Quiesced → Off`。
- 踩坑记录：`busctl monitor <服务名>` 在本镜像（systemd 259）**过滤不生效**，刷出上万行总线全量流量；改用 `dbus-monitor --system "type='signal',interface=..."` 精确匹配，或用「边发请求边轮询」的 while 循环。
- 认知收获：`RequestedHostTransition` 是意图、`CurrentHostState` 是结果，中间态一闪而过，不轮询就会误判"命令没生效"；`Quiesced` 是 QEMU 无真实 host 时的典型终点。
- 整理出通用排查套路：**先按接口/路径精确匹配，再 grep 关键字**，不看全量输出。
- 顺着 `host0` 查清了服务与进程的对应关系：`mapper get-service` → `phosphor-host-state-manager --host 0`；并确认它是靠启动 systemd 目标（`obmc-host-start@0.target`）来驱动动作，`Quiesced` 来自 `obmc-host-quiesce@0.target`。已补进第 01 课「解剖这个服务」一节。
- 把 `46. BMC` 下的笔记按「概念与功能 / 协议与接口 / 环境与实战 / 学习路线」四类整理完毕（用 `git mv`，历史保留）。
- 新建 `46. BMC/README.md` 作为交接页：环境地址与登录命令、当前进度、已确认事实与踩坑、笔记索引、协作约定、给新对话的开场白。
- 产出 02 课（ObjectMapper 与 Association），全部用本机实测数据写成：`GetObject` 查到 fan0 由 `Hwmon-<hash>.Hwmon1` 提供、实现 6 个接口；`GetSubTree` 查 `Sensor.Value` 返回 6 条（含 `fan_tach` 父节点，比实际 3 个传感器多）；`GetSubTreePaths` 查 inventory 返回 9 条；`GetAncestors` 返回空。
- 新发现：**本镜像没有任何 Association 实例**——传感器对象上没有 `Association.Definitions` 接口，125 个实现该接口的对象几乎全是日志条目且关联为空。所以"从传感器追到板卡"这项只能理解模型，要到真机才能验证。

## 5. 待确认信息（问 BMC 团队）

- [ ] 公司用的 BMC SoC 型号（AST2500 / AST2600 / AST2700 / 其他）
- [ ] 基线版本：锁定哪个 tag 或 commit，对应 Yocto release
- [ ] 是否有可用的 BMC EVB 或整机板子可上手
- [ ] 厂商 meta layer 名称（`meta-<vendor>`）
- [ ] Host↔BMC 主通道：IPMI KCS，还是 PLDM over MCTP（或两者并存）

## 6. 开发环境与 AI 协作方式

### 6.1 现状

- Windows 主机（workspace：`f:/notes`，AI 工具在此执行命令）
- VMware 虚拟机：Ubuntu 24.04，承载 Yocto 编译与 QEMU 仿真
- QEMU Guest：OpenBMC `romulus-bmc`（AST2500，256MB）

即链路为：**Windows → SSH → VMware(Ubuntu) → SSH `-p 2222` → OpenBMC(QEMU)**。

### 6.2 打通方式（SSH 是关键）

VM 内：

```bash
sudo apt update && sudo apt install -y openssh-server
sudo systemctl enable --now ssh
ip -4 addr show | grep inet      # 记录 VM 的 IP
```

VMware 网络模式建议 **NAT 或 Host-only**（Windows 可直接访问 VM IP），比桥接省事。

Windows 侧生成密钥并部署（密钥登录是必须的，AI 执行命令是非交互的，密码提示会卡死）：

```powershell
ssh-keygen -t ed25519 -f "$env:USERPROFILE\.ssh\id_vm"    # 直接回车两次
type "$env:USERPROFILE\.ssh\id_vm.pub" | ssh <user>@<vm-ip> "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"
ssh -i "$env:USERPROFILE\.ssh\id_vm" <user>@<vm-ip> "uname -a; nproc; free -h; df -h /"
```

打通后，AI 可直接在 VM 内执行命令；再进 BMC 只需在 VM 里 `ssh -p 2222 root@localhost`，同样可由 AI 中转执行。

### 6.2.1 实际环境参数（20261101 记录）

| 项 | 值 |
| --- | --- |
| Windows 侧 VMnet8 地址 | `192.168.78.1` |
| VM 地址（NAT，DHCP） | `192.168.78.128`，网卡 `ens33` |
| VM 用户名 | `witheart`，主机名 `witheart-VMware-Virtual-Platform` |
| 工作目录 | `~/bmc-dev` |
| Windows 侧私钥 | `C:\Users\A\.ssh\id_vm`（ed25519，无 passphrase） |
| 连通性 | ping 通（0ms）；装 `openssh-server` 前 22 端口不通 |
| BMC 访问 | VM 内 `ssh -p 2222 root@localhost`（密码 `0penBmc`） |

注意：VM IP 为 DHCP 分配（租约约 25 分钟），重启后若变化需更新上表。

### 6.3 能力边界（重要）

- **适合 AI 直接做**：查状态、跑 `busctl` / `ipmitool` / `curl`、改配置文件、读日志、小规模编译验证。
- **不适合 AI 直接做**：小时级 `bitbake` 全量编译、前台 `-nographic` 的 QEMU 交互。做法：`tmux new -s build` 或 `nohup ... > build.log 2>&1 &`，事后读日志。
- `sudo` 需免密才能由 AI 代跑：`echo "<user> ALL=(ALL) NOPASSWD:ALL" | sudo tee /etc/sudoers.d/dev`（仅限个人开发 VM）。

### 6.4 虚拟机资源建议（全量 bitbake）

| 项 | 建议 |
| --- | --- |
| 磁盘 | 200GB 以上（`build/tmp` 60~100GB，sstate 数十 GB），放 NVMe/SSD，磁盘选"预分配、单文件" |
| 内存 | 16GB 最低，32GB 舒适；配 8GB swap |
| CPU | 8 vCPU（取宿主物理核数一半） |
| 构建目录 | **必须在 VM 本地 ext4**，绝不要放在 VMware 共享文件夹（vmhgfs 不支持 hardlink/权限，bitbake 会直接失败或极慢） |

两个误区：

1. **不需要为 QEMU 折腾嵌套虚拟化**。ARM Guest 在 x86 上必然走 TCG 纯软件模拟，VT-x/KVM 帮不上忙，勾不勾"虚拟化 Intel VT-x/EPT"对 `romulus-bmc` 无影响。
2. **不需要装物理机 Ubuntu**。只有当需要接真实 BMC EVB/整机、需要 USB/串口直通、或资源不够时才考虑真机。

### 6.5 备选：WSL2

若 VMware 磁盘 IO 成为瓶颈，可迁到 WSL2（`wsl --install -d Ubuntu-24.04`）。AI 可直接用 `wsl -d Ubuntu-24.04 -- bash -lc "..."` 执行，无需任何网络配置，集成度最高；OpenBMC 的 QEMU 与 bitbake 均可在 WSL2 内正常运行。
