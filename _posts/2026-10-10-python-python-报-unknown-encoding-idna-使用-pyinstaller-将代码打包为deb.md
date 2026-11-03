---
title: "Python 报 unknown encoding idna（使用 PyInstaller 将代码打包为deb）"
date: 2026-10-10
last_modified_at: 2026-10-10
categories:
  - "Python"
tags:
  - "Python"
permalink: /python/python-报-unknown-encoding-idna-使用-pyinstaller-将代码打包为deb/
share_link: /s/EyYqzy/
redirect_from:
  - /s/EyYqzy/
toc: true
---

概要：本文记录一个只在 PyInstaller 打包（deb）形态下偶发的 `unknown encoding: idna` 报错的排查过程。从"48 台设备恰好 1 台报错"的现象出发，逐步定位到标准库 `encodings.idna` 在多线程首次导入时的竞态，并给出在 `core/__init__.py` 中单线程预热的解决方案、验证方法，以及可迁移的排查经验。


## 1 现象

做服务器测试程序时，在"AC 循环 / 网口配置"这一步，**48 台 K3 里恰好有 1 台**报错：

```text
切换 DHCP 失败: unknown encoding: idna
```

这个问题难查，是因为它有四个很"迷惑人"的特点：

| 特点 | 说明 |
|---|---|
| **只在打包后的版本出现** | 直接跑源码（`python3 main.py`）几十轮都复现不了；装上 deb 包之后才偶发 |
| **每次只挂一台** | 同一批次里其它 47 台全部正常，而且出问题的是哪一台还是随机的 |
| **重跑就正常** | 单独重跑那一台，或者整批重跑，往往就再也复现不出来 |
| **关键字搜不到** | 在整个仓库里搜 `idna`，业务代码里一处都没有——因为它根本不是我们写的 |

---

## 2 定位过程

### 2.1 先确认 `idna` 从哪来

全仓搜 `idna`，只命中一处：`core/__init__.py` 里那段预热代码和它的注释。这说明，**报错里的 `idna` 是 Python 标准库自带的东西**，不是项目依赖：

- 它是 CPython 的 `encodings.idna` 编解码器。它干的事是把 Unicode 域名转成 `xn--` 开头的纯 ASCII 域名（IDNA 是 Internationalized Domain Names in Applications 的缩写，中文域名要上 DNS 就得靠它转）；
- 它**不是** PyPI 上那个同名的 `idna` 包，也没出现在 `requirements.txt` 里。

这就解释了"关键字搜不到"：**别只在自己的业务代码里找，报错关键字很可能来自标准库或第三方。**

### 2.2 再确认是谁触发了它

在 Python 的模块导入流程里插一个钩子，当 `encodings.idna` 被导入时把调用栈打出来：

```python
import sys, socket, traceback

class Hook:
    def find_spec(self, name, path=None, target=None):
        if name == "encodings.idna":
            traceback.print_stack()
        return None

sys.meta_path.insert(0, Hook())
socket.getaddrinfo("127.0.0.1", 80)
```

结果（只摘关键几行）：

```text
  File "socket.py", line 918, in getaddrinfo
    for res in _socket.getaddrinfo(host, port, family, type, proto, flags):
  File "encodings/__init__.py", line 98, in search_function
    mod = __import__('encodings.' + modname, fromlist=_import_tail, level=0)
```

从调用栈能得出三个结论：

1. 触发点在 C 层的 `_socket.getaddrinfo` 里面，所以在 `socket.py` 里搜 `idna` 是搜不到的；
2. **连纯 IP（`127.0.0.1`）都会触发**——这点反直觉，但实测确实如此；
3. 真正去加载模块的地方，是 `encodings` 包里的 `search_function` 函数，也就是下面要讲的"按需导入"。

---

## 3 根本原因

### 3.1 `encodings` 是"用到了才加载"

`codecs` 可以理解成一张**延迟生效的编解码器清单**：Python 启动时，不会把 `encodings/` 目录下上百个编解码器全部导进来，而是等某个名字第一次被用到时，才去加载它。

`codecs.lookup(name)` 的流程是这样的：

1. 先把名字归一化（大小写不敏感，`IDNA` / `IdNa` 都会变成 `idna`）；
2. **查缓存**，命中就直接返回结果，根本不碰 import；
3. 没命中，就调用注册好的搜索函数。标准库里这个函数就是 `encodings.search_function`（在 `encodings/__init__.py`），它会执行 `__import__('encodings.' + modname)`——**这一步才是真正的"按需加载"**；
4. 把加载结果缓存起来，供后面复用。

所以问题不在于"程序用了 idna"，而在于 **"第一次加载它的那一刻"**。

### 3.2 打包成冻结包后，这条加载路径更长、更脆弱

源码运行时，`import encodings.idna` 就是去读 `Lib/encodings/idna.py`，成功是理所当然的。但用 PyInstaller 打成冻结包之后，情况变了：

- `encodings/*` 被打进了 `base_library.zip`（走 `zipimport` 机制加载）；
- `idna.py` 依赖的 `stringprep` 被打进了 PYZ 归档；
- 于是这次加载变成了"**跨多个归档的按需加载**"，中间环节更多，出岔子的概率也就更高；
- 更关键的是，打包后**没有源码文件兜底**，所有延迟导入都必须在运行时成功，一旦失败就直接抛 `unknown encoding: idna`。

### 3.3 于是形成了竞态

几十个线程同时第一次走到上面第 3 步，都卡在"没命中 → 去加载"这条路上。**其中一个线程拿到了一次失败**，而其余线程在导入完成之后就都正常了。这正是"48 台里恰好 1 台"的由来——出错的窗口只有"大家同时第一次加载"的那一瞬间。

---

## 4 解决方案

解决方式就是"提前加载一次"
返回值被丢弃、没有赋值给任何模块
加载完就有一份缓存，后续线程都能用

在包的初始化阶段**用单线程提前预热**，把这个加载动作挪到任何 worker 线程启动之前：

```python
# core/__init__.py
# 预热 idna 编解码器 —— 别删, 它挡的是一类只在打包形态下偶发的坑:
# socket.getaddrinfo() 对任何主机名 (连纯 IP 也一样) 都会先查一次 idna 编解码器,
# 而该编解码器是**按需 import** 的。测试侧是"新起子进程后几十个线程同时第一次
# 调 cluster API"(net_config 每台 K3 一个 worker), 于是几十个线程同时触发
# encodings.idna 的首次导入; 在 PyInstaller 冻结包里 (encodings 在
# base_library.zip、依赖 stringprep 在 PYZ) 这条加载路径会偶发失败一次, 表现是
# 恰好一个线程抛 "unknown encoding: idna", 其他人等导入完成后全部正常 ——
# 现场就是 "48 台里恰好 1 台报 切换 DHCP 失败: unknown encoding: idna"。
# 这里在包初始化 (单线程、任何测试线程之前) 显式查一次, 把结果固化进 codec
# 缓存, 首次并发导入的竞态窗口就不存在了。源码运行与打包运行都安全。
try:
    import codecs as _codecs

    _codecs.lookup("idna")
except Exception:      # 真遇到异常环境也不要因此把进程起崩, 照原样往下走
    pass
```

### 4.1 为什么用这个方案

| 考量 | 说明 |
|---|---|
| **位置对** | 本项目"一个测试项 = 一个子进程"，每个测试子进程都会 `import core`，所以每个子进程都会各自预热一次；而且此时还是**单线程**，早于任何 worker 线程 |
| **成本几乎为零** | 只做一次 `lookup`，跑 20 万次也才 0.018 秒；也只是多加载一个模块（外加它依赖的 `stringprep`） |
| **不改变原有行为** | 返回值直接丢掉，纯粹是"提前取一次货"；`import core` 的语义不变 |
| **失败也能容忍** | 预热只是优化、不是功能，用 `try/except Exception: pass` 兜住，绝不因此把进程搞崩 |

### 4.2 预热写法的两个细节

- **`import codecs as _codecs`**：下划线前缀是惯例，表示"只在本文件里临时用一下"，既不会被放进 `__all__`，也不会被 `from core import *` 带出去；
- **`try / except Exception: pass`**：防御性写法。万一真在缺少 `stringprep` 的裁剪环境里跑，也不该让 `import core` 直接崩掉进程，而是把报错留给真正的调用点——那里的上下文更清楚。

---

## 5 验证

### 5.1 预热确实只加载一次

用一个 `meta_path` 钩子数一数"到底尝试导入了几次"：

| 动作 | 累计导入次数 |
|---|---|
| 预热前 | 0 |
| 第 1 次 `lookup("idna")` | **1**（就这一次真去加载） |
| 第 2 次 `lookup("IDNA")` | 1（没变） |
| 又调 1000 次（`IdNa` 等各种大小写） | 1（没变） |
| 把 `encodings.idna` 从 `sys.modules` 删掉后再调 | 1（没变） |
| 再清空 Python 层 `encodings._cache` 后调 | 1（没变） |

20 万次 `lookup` 总耗时 0.018 秒。

### 5.2 缓存有两层，而且"挡在门口"

- **第一层**是解释器内部用 C 写的 `codec_search_cache`，`lookup` 一进来就先查它，命中就直接返回；
- **第二层**才是 Python 层的 `encodings._cache`（由 `encodings.search_function` 填充）。

所以，就算把模块从 `sys.modules` 里删掉、把 Python 层缓存清空，命中也不受影响——**因为根本轮不到 Python 那一层**。

### 5.3 缓存是"进程内"的

缓存跨线程共享，但**不跨进程**。实测：新起的进程里，`encodings.idna` 是未加载状态（`False`）。

> 这一条对本项目最关键：**一个测试项一个子进程**，每个子进程的缓存都是空白的，所以预热代码必须放在**每个子进程都会执行的位置**。`core/__init__.py` 正好就是这样一个位置。

---

## 6 备选方案，以及为什么没选

| 方案 | 为什么不选 |
|---|---|
| 在 `build.spec` 的 `hiddenimports` 里加 `encodings.idna`、`stringprep` | 只能保证"它们一定被打进包里"，**并不解决多线程首次导入的竞态**；而且还得同时保证 `encodings` 包的搜索函数被完整收集，约束更隐晦 |
| 给首次网络请求加全局锁 / 串行化 | 改动面大、影响测试的并发性能，为一个偶发点付长期成本 |
| 在调用点 `try/except` 重试 | 把不确定性留在了运行期，故障台依然会报错，只是换个姿势报 |
| 干脆把 idna 相关代码禁掉 | 不可行，`getaddrinfo` 走的是标准库内部路径，改不了 |

最后选了"启动时预热"，是因为它**把不确定性从运行期搬到了启动期的确定性单线程场景里**。

---

## 7 可迁移的经验

1. **冻结包下所有"按需导入"都是运行期的定时炸弹。** 尤其是由 C 层或标准库内部触发的延迟导入（`encodings.*` 是典型例子），直接跑源码永远测不出来。
2. **预热要放在"每个进程都会执行、且还是单线程"的位置。** 本项目因为"一个测试项一个子进程"，`core/__init__.py` 天然合格。
3. **排查"偶发一台"的问题，先怀疑是不是首次并发导入 / 初始化的竞态。** 它的特征很固定：只错一次、重跑正常、随机一台、源码不复现。
4. **报错关键字在自己代码里搜不到，就说明它来自标准库或第三方。** 这时该去查"这个关键字是被谁触发的"，而不是继续在业务代码里翻。
5. **改这类问题一定要留注释，写清"别删"和现场现象。** 否则后人看到一行"看起来毫无用处"的 `lookup("idna")`，很容易当成死代码顺手删掉，故障就会以同样的形式复发。

---

## 8 附录：验证命令

```bash
# 纯 IP 是否也会触发 idna 加载（预期: False -> True）
python3 -c "import sys,socket; print('before:', 'encodings.idna' in sys.modules); \
socket.getaddrinfo('127.0.0.1',80); print('after:', 'encodings.idna' in sys.modules)"

# 缓存是进程级的（新进程里应为 False）
python3 -c "import sys; print('encodings.idna' in sys.modules)"

# lookup 的返回物
python3 -c "import codecs; ci=codecs.lookup('idna'); \
print(ci.name, ci.encode('b\u00fccher.example'))"
```
