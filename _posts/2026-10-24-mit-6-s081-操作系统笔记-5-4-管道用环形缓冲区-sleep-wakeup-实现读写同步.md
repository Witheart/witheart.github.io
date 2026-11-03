---
title: "5.4 管道用环形缓冲区 + sleep wakeup 实现读写同步"
date: 2026-10-24
last_modified_at: 2026-10-24
categories:
  - "MIT 6.S081 操作系统笔记"
tags:
  - "MIT 6.S081 操作系统笔记"
permalink: /mit-6-s081-操作系统笔记/5-4-管道用环形缓冲区-sleep-wakeup-实现读写同步/
share_link: /s/8kxK5K/
redirect_from:
  - /s/8kxK5K/
toc: true
---

- 配套图示：[环形缓冲区结构](pipe-ring.svg) ｜ [sleep/wakeup 时序](pipe-sleep-wakeup.svg) ｜ [完整网页版](pipe-diagram.html)

概要：本文以 xv6 的管道（Pipe）为实战案例，讲清底层如何用环形缓冲区加 `sleep` / `wakeup` 实现读写同步。先拆解 `struct pipe` 的字段设计，解释 `nread` / `nwrite` 单调自增却靠取模不越界的原理，以及用 `nwrite == nread` 判空、`nwrite == nread + PIPESIZE` 判满的数学技巧；再分两段演练两个 CPU 并发下 `pipewrite` 写满挂起、`piperead` 取走数据并唤醒对方的完整时序；最后说明为何用 `&p->nread` 与 `&p->nwrite` 两个不同地址作为等待通道，从而精确分流读写两端的唤醒。


这段话讲的是 xv6 里的一个实战硬核案例：**管道（Pipe）底层是如何用环形缓冲区 + `sleep` / `wakeup` 来实现读写同步的。**

我们同样把**生活化的大白话**与**底层数据结构、代码时序**严密结合起来拆解。

---

## 1 核心数据结构：管道到底长什么样？

在内核里，管道就是一个固定大小的环形缓冲区（Ring Buffer）：

```c
#define PIPESIZE 512

struct pipe {
  struct spinlock lock; // 保护整个管道的互斥锁
  char data[PIPESIZE];  // 存放数据的环形内存数组，大小固定为 512 字节
  uint nread;           // 历史总共读出的字节数（单调递增）
  uint nwrite;          // 历史总共写入的字节数（单调递增）
  int readopen;         // 读端是否还开着
  int writeopen;        // 写端是否还开着
};
```

### 1.1 为什么 `nread` 和 `nwrite` 一直自增，数组却不越界？

初学者容易困惑：`uint` 会一直涨到几万甚至溢出，数组下标怎么算？

- **求余取模（Modulo）**：实际往数组写数据时，下标是 `nwrite % PIPESIZE`；读数据时下标是 `nread % PIPESIZE`。这就实现了"写到数组末尾（511）后，自动折返到数组开头（0）继续写"。
- **判断空和满的绝妙数学技巧**：
  - **管道空了（没货了）**：`nwrite == nread`（写了多少，全被读光了）。
  - **管道满了（塞不下了）**：`nwrite == nread + PIPESIZE`（写的比读的多出整整一个缓冲区的容量 512 字节）。

![管道环形缓冲区结构](/assets/images/mit-6-s081-操作系统笔记/5-4-管道用环形缓冲区-sleep-wakeup-实现读写同步/pipe-ring.svg)

---

## 2 读写完整时序演练（两个 CPU 并发）

假设 CPU 0 上跑写端进程（`pipewrite`），CPU 1 上跑读端进程（`piperead`）。

### 2.1 写端先动：写数据，直到缓冲区写满

写端调用的核心逻辑：

```c
int pipewrite(struct pipe *p, char *addr, int n) {
  acquire(&p->lock);
  for(i = 0; i < n; i++) {
    // 缓冲区满了！塞不下了
    while(p->nwrite == p->nread + PIPESIZE) {
      if(p->readopen == 0) { // 如果读端已经关闭，写了也没人读，直接报错退出
        release(&p->lock);
        return -1;
      }
      wakeup(&p->nread);         // 1. 唤醒可能在等数据的读端进程
      sleep(&p->nwrite, &p->lock); // 2. 自己闭眼休眠，并交出 p->lock
    }
    p->data[p->nwrite++ % PIPESIZE] = addr[i]; // 塞一个字节
  }
  wakeup(&p->nread); // 写完这批后，再次叫醒读端
  release(&p->lock);
  return n;
}
```

- **人话时序**：
  1. 写端拿到了 `p->lock`。
  2. 读端此时如果也来读，在 `acquire(&p->lock)` 处自旋干等，进不来。
  3. 写端一个字节一个字节塞进 `data` 数组，`nwrite` 不断累加。
  4. 塞到第 512 个字节时，`p->nwrite == p->nread + PIPESIZE`，**缓冲区爆满了**。
  5. 此时写端做两件事：
     - 调用 `wakeup(&p->nread)`：冲读端喊一声"别睡了，有货了！"
     - 调用 `sleep(&p->nwrite, &p->lock)`：进入休眠，并且**把 `p->lock` 钥匙安全松开**。

### 2.2 读端接盘：拿到锁，取走数据，叫醒写端

读端调用的核心逻辑：

```c
int piperead(struct pipe *p, char *addr, int n) {
  acquire(&p->lock);
  // 缓冲区空了！没货可读
  while(p->nread == p->nwrite && p->writeopen) {
    sleep(&p->nread, &p->lock); // 闭眼休眠，交出 p->lock 等别人塞货
  }
  for(i = 0; i < n; i++) {
    if(p->nread == p->nwrite) // 读光了，提前收工
      break;
    addr[i] = p->data[p->nread++ % PIPESIZE]; // 读出一个字节
  }
  wakeup(&p->nwrite); // 缓冲区空出位置了，叫醒可能被憋住的写端
  release(&p->lock);
  return i;
}
```

- **人话时序**：
  1. 写端睡下并松开 `p->lock` 的瞬间，一直在门外等的读端终于拿到锁，进了门。
  2. 读端检查发现：`p->nread != p->nwrite`（里面有 512 字节满满的数据）。
  3. 读端用 `for` 循环把数据拷贝到用户传入的缓冲区里，同时累加 `p->nread`。
  4. 读完了之后，读端调用 `wakeup(&p->nwrite)`：冲写端喊一声"我腾出空位了，你继续写吧！"
  5. 读端调用 `release(&p->lock)` 放锁，带着数据欢快返回。
  6. 写端此时被叫醒，在 `sleep` 里重新抢回 `p->lock`，从 `while` 循环醒来，发现 `nwrite != nread + PIPESIZE`，继续接着写剩下的字节。

![pipewrite 与 piperead 的 sleep/wakeup 时序](/assets/images/mit-6-s081-操作系统笔记/5-4-管道用环形缓冲区-sleep-wakeup-实现读写同步/pipe-sleep-wakeup.svg)

---

## 3 为什么等待通道是 `&p->nread` 和 `&p->nwrite`？

回顾上一节：`chan` 只是一个内存地址，用来区分"谁在等什么"。

在管道里，有两个不同维度的等待：

1. **读端在等"写端放数据"**：所以读端休眠在 `sleep(&p->nread, ...)` 上，写端放完数据就 `wakeup(&p->nread)`。
2. **写端在等"读端腾空间"**：所以写端休眠在 `sleep(&p->nwrite, ...)` 上，读端取走数据就 `wakeup(&p->nwrite)`。

两个不同的内存地址作为 `chan`，精准分流，绝不会出现"写端唤醒了写端、读端唤醒了读端"的乱串情况。

---

## 4 一句话总结

管道的读写同步就是一个**带有容量上限的传送带**：

- **装满了**：写端把 `wakeup(&p->nread)` 拍在读端脸上，然后自己抱着 `&p->nwrite` 挂起睡眠；
- **取空了**：读端把 `wakeup(&p->nwrite)` 拍在写端脸上，然后自己抱着 `&p->nread` 挂起睡眠；
- 整个过程全靠 `p->lock` 配合 `sleep/wakeup` 实现两端的安全换手交接。
