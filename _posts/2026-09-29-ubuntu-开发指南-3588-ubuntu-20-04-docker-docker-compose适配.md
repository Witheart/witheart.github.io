---
title: "3588 Ubuntu 20.04 docker、docker compose适配"
date: 2026-09-29
last_modified_at: 2026-09-29
categories:
  - "Ubuntu 开发指南"
tags:
  - "Ubuntu 开发指南"
permalink: /ubuntu-开发指南/3588-ubuntu-20-04-docker-docker-compose适配/
share_link: /s/BoEiTQ/
redirect_from:
  - /s/BoEiTQ/
toc: true
---

概要：本文记录 RK3588（aarch64）平台 Ubuntu 20.04.6 适配 Docker Engine 28.1.1 与 Docker Compose v2.35.1 的完整过程，涵盖内核 iptables raw 表等编译选项的开启、Docker 与 Compose 的安装与镜像加速配置，以及服务状态、内核能力、镜像拉取、端口映射和 Compose 的验证方法。


## 1 适用范围

| 项目 | 实测环境 |
| --- | --- |
| 硬件平台 | RK3588（aarch64 / arm64） |
| 操作系统 | Ubuntu 20.04.6 LTS (Focal Fossa) |
| 内核版本 | 5.10.160+（Rockchip 定制内核） |
| 初始化系统 | systemd |
| 安装结果 | Docker Engine 28.1.1 / Docker Compose v2.35.1 |

> 内核源码路径、defconfig 名称、烧写方式请按实际设备调整。本文以 Rockchip Linux SDK 为例。

---

## 2 配置内核编译选项

### 2.1 需要开启的选项

Rockchip 定制内核默认关闭了 iptables 的 **raw 表**，会导致 **`docker run -p` 端口映射完全无法使用**。
因此编译内核前需在配置中开启以下选项：

**IPv4（必需）**

```text
CONFIG_IP_NF_RAW=y
```

**IPv6（按需，不使用 IPv6 容器网络可跳过）**

```text
CONFIG_IP6_NF_IPTABLES=y
CONFIG_IP6_NF_FILTER=y
CONFIG_IP6_NF_RAW=y
CONFIG_IP6_NF_MANGLE=y
CONFIG_IP6_NF_NAT=y
CONFIG_IP6_NF_TARGET_MASQUERADE=y
CONFIG_IP6_NF_TARGET_REJECT=y
```

> **重要**：该设备内核**全内建、无 `/lib/modules` 目录**，所有选项必须编成 `=y`，
> 不能编成 `=m`（模块文件在目标机上无处加载）。

开启前请确认以下依赖项已为 `=y`（Rockchip 默认配置均已满足）：

```text
CONFIG_NETFILTER=y
CONFIG_NETFILTER_ADVANCED=y
CONFIG_NETFILTER_XTABLES=y
CONFIG_IP_NF_IPTABLES=y
CONFIG_NF_CONNTRACK=y
CONFIG_NF_NAT=y
CONFIG_IPV6=y
```

---

## 3 安装 Docker 与 Docker Compose

### 3.1 安装基础依赖

```bash
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y ca-certificates curl gnupg
```

> 注意：arm64 设备的 apt 源应使用 `ubuntu-ports`，例如
> `deb http://mirrors.tuna.tsinghua.edu.cn/ubuntu-ports/ focal main restricted`

### 3.2 导入 Docker 官方 GPG 公钥

```bash
install -m 0755 -d /usr/share/keyrings

curl -fsSL https://mirrors.tuna.tsinghua.edu.cn/docker-ce/linux/ubuntu/gpg -o /tmp/docker.gpg
gpg --dearmor -o /usr/share/keyrings/docker-archive-keyring.gpg /tmp/docker.gpg
chmod a+r /usr/share/keyrings/docker-archive-keyring.gpg
rm -f /tmp/docker.gpg
```

**校验指纹**（应为 Docker 官方密钥）：

```bash
gpg --show-keys --with-fingerprint /usr/share/keyrings/docker-archive-keyring.gpg
```

```text
pub   rsa4096 2017-02-22 [SCEA]
      9DC8 5822 9FC7 DD38 854A  E2D8 8D81 803C 0EBF CD88
uid                      Docker Release (CE deb) <docker@docker.com>
```

### 3.3 添加 Docker 软件源

```bash
echo "deb [arch=arm64 signed-by=/usr/share/keyrings/docker-archive-keyring.gpg] \
https://mirrors.tuna.tsinghua.edu.cn/docker-ce/linux/ubuntu focal stable" \
> /etc/apt/sources.list.d/docker.list

apt-get update -qq
```

> `arch=arm64` 与发行版代号 `focal`（Ubuntu 20.04）需与本机一致。
> 用 `lsb_release -cs` 可查代号。

### 3.4 安装

```bash
export DEBIAN_FRONTEND=noninteractive
apt-get install -y \
  docker-ce docker-ce-cli containerd.io \
  docker-buildx-plugin docker-compose-plugin
```

安装完成后服务会自动启用（`docker.service`、`containerd.service`，均为 `enabled`）。

### 3.5 配置镜像加速

国内网络无法直连 Docker Hub，需配置镜像加速器：

```bash
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "registry-mirrors": [
    "https://docker.m.daocloud.io",
    "https://docker.1ms.run"
  ],
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  },
  "live-restore": true
}
EOF
```

**校验 JSON 语法后重启**（格式错误会导致 dockerd 无法启动）：

```bash
python3 -c "import json;json.load(open('/etc/docker/daemon.json'));print('JSON 语法校验: 通过')"

systemctl daemon-reload
systemctl restart docker
```

> 公共加速器可用性会变化。可批量探测后替换（返回 `401` 为正常，`000` 表示不可用）：
>
> ```bash
> for m in docker.m.daocloud.io docker.1ms.run docker.1panel.live hub.rat.dev \
>          registry.cn-hangzhou.aliyuncs.com ; do
>   printf "%-42s " "$m"
>   curl -s -o /dev/null -w "%{http_code}|%{time_total}\n" \
>     --connect-timeout 6 --max-time 12 "https://$m/v2/"
> done
> ```

---

## 4 验证

### 4.1 服务状态与版本

```bash
systemctl is-active containerd docker     # 期望：active active
systemctl is-enabled containerd docker    # 期望：enabled enabled

docker version
docker compose version
docker buildx version
```

期望输出：

```text
Docker Engine - Community  Version: 28.1.1
containerd: 1.7.27
runc: 1.2.5
Docker Compose version v2.35.1
github.com/docker/buildx v0.23.0
```

```bash
docker info | grep -E "Storage Driver|Cgroup Driver|Cgroup Version"
```

期望：

```text
Storage Driver: overlay2
Cgroup Driver: cgroupfs
Cgroup Version: 1
```

### 4.2 内核能力验证

确认 raw 表可用（这是端口映射能否工作的前提）：

```bash
iptables  -t raw -L -n
ip6tables -t raw -L -n
```

两者都应正常返回 `Chain PREROUTING` / `Chain OUTPUT`，**不报 `Table does not exist`**。

同时核对内核配置：

```bash
zcat /proc/config.gz | grep -E "CONFIG_IP_NF_RAW|CONFIG_IP6_NF_"
```

### 4.3 镜像拉取与容器运行

```bash
docker pull hello-world
docker run --rm hello-world
```

能打印 `Hello from Docker!` 即表示引擎链路正常。

### 4.4 端口映射验证

```bash
docker run -d --name web-test -p 18080:80 nginx:alpine

docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
curl -s -o /dev/null -w "127.0.0.1:18080 -> HTTP %{http_code}\n" http://127.0.0.1:18080/
curl -s -o /dev/null -w "<设备IP>:18080  -> HTTP %{http_code}\n" http://<设备IP>:18080/
```

期望：

```text
NAMES      STATUS         PORTS
web-test   Up 5 seconds   0.0.0.0:18080->80/tcp, [::]:18080->80/tcp

127.0.0.1:18080      -> HTTP 200
<设备IP>:18080       -> HTTP 200
```

规则落地情况：

```bash
iptables -t raw -S PREROUTING
iptables -t nat -S DOCKER
```

```text
-A PREROUTING -d 172.17.0.2/32 ! -i docker0 -p tcp -m tcp --dport 80 -j DROP
-A DOCKER -i docker0 -j RETURN
-A DOCKER ! -i docker0 -p tcp -m tcp --dport 18080 -j DNAT --to-destination 172.17.0.2:80
```

### 4.5 Compose 验证

```bash
mkdir -p /root/compose-demo && cd /root/compose-demo
cat > docker-compose.yml <<'EOF'
services:
  web:
    image: nginx:alpine
    container_name: compose-web
    ports:
      - "18081:80"
    restart: unless-stopped
EOF

docker compose up -d
docker compose ps
curl -s -o /dev/null -w "127.0.0.1:18081 -> HTTP %{http_code}\n" http://127.0.0.1:18081/
docker compose down
```

期望 `HTTP 200`，且 `docker compose ps` 中端口映射为 `0.0.0.0:18081->80/tcp`。

### 4.6 清理测试资源

```bash
docker rm -f web-test
rm -rf /root/compose-demo
```
