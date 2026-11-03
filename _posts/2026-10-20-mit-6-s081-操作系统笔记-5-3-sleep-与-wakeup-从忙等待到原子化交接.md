---
title: "5.3 sleep 与 wakeup：从忙等待到原子化交接"
date: 2026-10-20
last_modified_at: 2026-10-20
categories:
  - "MIT 6.S081 操作系统笔记"
tags:
  - "MIT 6.S081 操作系统笔记"
permalink: /mit-6-s081-操作系统笔记/5-3-sleep-与-wakeup-从忙等待到原子化交接/
share_link: /s/3f1HKx/
redirect_from:
  - /s/3f1HKx/
toc: true
---

概要：本文从 xv6 内核中最常见的生产者—消费者队列出发，逐行拆解 `send` / `recv` 的四个版本演进：忙等待白白吃掉 CPU、天真引入 `sleep`/`wakeup` 导致"遗失的唤醒"、直接用自旋锁保护又变成"抱锁入睡"的死锁，最终给出标准接口 `sleep(chan, &lock)`。文章进一步深入源码，剖析 `sleep` 内部借助 `ptable.lock` 完成的"释放业务锁 + 挂起进程"原子化交接、`wakeup` 与 `wakeup1` 为何要拆开、`chan` 只是当暗号用的地址，以及醒来后为什么必须用 `while` 复查状态以防惊群与虚假唤醒。


明白，这次我们把**大白话的直观逻辑**和**原书的代码实现、核心术语**严密对齐。逐行拆解，看看每一行代码究竟在底层解决了什么、为什么要这么写。

---

## 1 核心背景：它们到底在倒腾什么？

原书给出的核心结构体：

```c
struct q {
    void *ptr;
};
```

在操作系统（xv6）内核里，很多场景本质上都是**生产者与消费者**的关系。比如：

- **生产者（发送者 `send`）：** 比如磁盘驱动或键盘中断。磁盘把扇区数据读进了一块内核缓冲区（buffer），或者键盘敲入了一个字符。
- **消费者（接收者 `recv`）：** 比如正在等数据的进程（读取文件的 `read()` 调用，或者等待键盘输入的 Shell）。

**为什么要传 `void *ptr`（内存地址）？**

因为数据（如 512 字节的磁盘扇区）已经在内存的某个位置了，直接传指针效率最高。

- `q->ptr == 0`（即 `NULL`）：表示缓冲区是空的，**没数据**。
- `q->ptr != 0`：表示存放数据的内存地址（指针）已经备好，**有数据**。

---

## 2 版本迭代：从忙等待到死锁，再到完美方案

### 2.1 版本 1：忙等待（Busy-waiting / Spin）

```c
void*
send(struct q *q, void *p)
{
    while(q->ptr != 0)     // 1. 如果还有上一个数据没被取走，死循环等
        ;
    q->ptr = p;            // 2. 放入新的内存地址
}

void*
recv(struct q *q)
{
    void *p;
    while((p = q->ptr) == 0) // 1. 如果还是 NULL，CPU 100% 死循环硬等
        ;
    q->ptr = 0;              // 2. 取走地址后，把指针置空（清空队列）
    return p;                // 3. 拿到内存地址去读数据
}
```

- **术语：忙等待（Busy-waiting）**。
- **人话**：`recv` 所在核的 CPU 时间片全被这个空循环吃了。如果磁盘读数据要花 10 毫秒，在这几十万个时钟周期里，CPU 本来可以去跑别的进程，现在却在白白空转发热。

---

### 2.2 版本 2：天真引入 sleep/wakeup $\to$ 遗失的唤醒（Lost Wake-up）

为了把 CPU 让出来，引入两个系统原语：

- `sleep(chan)`：把当前进程状态改为 `SLEEPING`，移出调度队列，让出 CPU。其中 `chan`（等待通道，wait channel）是一个任意的唯一地址（通常就是 `q` 本身的内存地址），作为标记。
- `wakeup(chan)`：遍历进程表，把所有在 `chan` 上睡着的进程状态改回 `RUNNABLE`。

代码写成这样：

```c
void*
send(struct q *q, void *p)
{
    while(q->ptr != 0)
        ;
    q->ptr = p;
    wakeup(q);    /* 唤醒在 q 上等待的进程 */
}

void*
recv(struct q *q)
{
    void *p;
    while((p = q->ptr) == 0) // 检查状态：队列为空
        sleep(q);            // 让出 CPU 睡眠
    q->ptr = 0;
    return p;
}
```

**为什么会崩？致命竞态条件（Race Condition）：**

假设进程跑在多核 CPU 上，或者单核下发生了时钟中断：

1. `recv` 进程执行完 `(p = q->ptr) == 0`，判断为真，决定去睡觉。
2. **在这千钧一发之际发生上下文切换**（比如时钟中断打断了 `recv`，或者 `send` 恰好在另一个 CPU 核心上执行）。`recv` **还没来得及执行 `sleep(q)`**，它当前的状态依然是 `RUNNING`。
3. `send` 闪电般执行：
    - `q->ptr = p;` 填入了地址。
    - `wakeup(q);` 开始找"谁在 `q` 上睡觉？"
    - 结果：因为 `recv` 还没调用 `sleep`，进程状态不是 `SLEEPING`，`wakeup` 找了一圈发现**没有人在睡**，直接空手而归。
4. 切回 `recv`：它接着执行 `sleep(q)`，把自己的状态改成了 `SLEEPING`。
5. **术语：遗失的唤醒（Lost Wake-up）**。唤醒信号发生在了休眠之前，信号彻底丢失。`recv` 会永久睡死，而下一次 `send` 发现 `q->ptr != 0` 也会死等，系统死锁（Deadlock）。

把出问题的那一瞬间标注在这段代码上：

```c
void*
recv(struct q *q)
{
    void *p;
    while((p = q->ptr) == 0) // ① 检查状态：队列为空 → 决定去睡
    //                          ② ⚡ 危险窗口：上下文切换就发生在这里
    //                             ⚡ 此时进程状态仍是 RUNNING，还没有人在 q 上睡
        sleep(q);            // ③ 到这里才真正把状态改成 SLEEPING —— 太晚了
    q->ptr = 0;
    return p;
}
```

时序上看得更清楚：

```text
CPU0：recv()                              CPU1：send()
  │
  ├─ ① (p = q->ptr) == 0 → 真，准备睡觉
  │
  │        ② ⚡⚡ 危险窗口（问题就发生在这里）⚡⚡
  │        ├─ recv 尚未执行 sleep(q)，状态 = RUNNING
  │        │
  │        │                              ├─ q->ptr = p;   ← 数据已就位
  │        │                              ├─ wakeup(q);    ← 扫描进程表
  │        │                              └─ 没有 SLEEPING 的进程 → 空手而归
  │        ▼
  ├─ ③ sleep(q) → 状态 = SLEEPING
  │
  ▼  永久睡眠：唤醒信号已成为过去式，再没有人会来叫它
```

> 唤醒只有发生在**睡下之后**才有意义；"检查状态"和"进入睡眠"若不是原子的，中间这段缝隙就是**遗失的唤醒**。

---

### 2.3 版本 3：加普通自旋锁保护 $\to$ 抱锁入睡导致死锁

既然"检查状态"和"执行 sleep"之间有缝隙，那就加一把自旋锁（`struct spinlock lock`）：

```c
void*
recv(struct q *q)
{
    void *p;
    acquire(&q->lock);           // 拿到锁
    while((p = q->ptr) == 0)
        sleep(q);                // 带着 q->lock 睡大觉！
    q->ptr = 0;
    release(&q->lock);
    return p;
}

void*
send(struct q *q, void *p)
{
    acquire(&q->lock);           // 卡死在这里！
    while(q->ptr != 0)
        ;
    q->ptr = p;
    wakeup(q);
    release(&q->lock);
}
```

- **人话**：`recv` 拿着钥匙在房间里睡着了。`send` 要想写数据、调用 `wakeup`，第一步必须 `acquire(&q->lock)`。但因为钥匙被睡着的 `recv` 攥在手里，`send` 永远拿不到锁，永远无法执行 `wakeup`。两个 CPU 双双卡死。

---

### 2.4 版本 4：标准答案 —— 让 sleep 接收锁参数，实现"原子性交接"

原书给出的最终正确接口：**`sleep(chan, &lock)`**。

```c
struct q {
    struct spinlock lock;
    void *ptr;
};

void*
send(struct q *q, void *p)
{
    acquire(&q->lock);
    while(q->ptr != 0)
        ;
    q->ptr = p;
    wakeup(q);
    release(&q->lock);
}

void*
recv(struct q *q)
{
    void *p;
    acquire(&q->lock);               // 1. 先拿到锁，保护状态判断
    while((p = q->ptr) == 0)
        sleep(q, &q->lock);          // 2. 把锁传进去！原子化地"释放锁 + 陷入睡眠"
    q->ptr = 0;
    release(&q->lock);               // 3. 读完数据后正常释放锁
    return p;
}
```

---

## 3 源码级剖析：`sleep` 与 `wakeup` 的真实实现

这一段讲的是 xv6 内核中 `sleep()` 和 `wakeup()` 的**真实实现细节**。核心解决两个硬核问题：

1. **两把锁（业务锁 `lk` 和全局调度锁 `ptable.lock`）如何像"空中飞人接力"一样安全换手？**
2. **为什么要有 `while` 循环包住 `sleep`（著名的"惊群 / 虚假唤醒"问题）？**

结合 xv6 的实际执行逻辑与源码细节拆解如下。

### 3.1 白话版：为什么传 `&q->lock` 就能解决问题？

结合上一节学过的 `ptable.lock`，内核里 `sleep` 的实际执行顺序是：

1. **先拿全局调度锁 `ptable.lock`**：
   在真正放掉外部锁之前，`sleep` 内部先拿住进程表的大锁 `ptable.lock`。
2. **释放调用者的业务锁 `q->lock`**：
   这时候放掉 `q->lock` 是绝对安全的！因为有 `ptable.lock` 护体，`send` 就算拿到了 `q->lock` 去调 `wakeup(q)`，`wakeup` 也需要拿 `ptable.lock` 去扫描进程表。所以 `send` 必须排队，绝不可能在 `sleep` 完成挂起之前偷偷插队。
3. **修改状态并切走（原子化效果）**：
   将当前进程标记为 `p->state = SLEEPING`，记录等待通道 `p->chan = q`，然后调用 `sched()` $\to$ `swtch()` 切走。
4. **被唤醒之后，重新抢回 `q->lock`**：
   当 `wakeup(q)` 把进程状态改回 `RUNNABLE`、调度器再次选中它时，`sleep()` 在返回给 `recv` 之前，内部第一件事就是执行：

    ```c
    acquire(lk); // 重新把 q->lock 抢回来！
    ```

   抢回锁后，`sleep()` 才正式返回。

这就是为什么 `recv` 醒来之后，代码依然可以安全地读取 `q->ptr = 0`，最后调用 `release(&q->lock)`：**对调用者而言，锁的使用是对称的；而在睡眠期间，锁被安全地让出给了生产者。**

---

### 3.2 源码版：两把锁的"空中接力"

上一节提到过，业务层（比如 `recv`）手里拿着业务锁 `lk`（即 `q->lock`）。如果直接放掉 `lk` 去睡觉，唤醒就会遗失；如果不放 `lk`，别人又拿不到锁来唤醒你。

xv6 在 `sleep(void *chan, struct spinlock *lk)` 里的解法是：**双重加锁，无缝交接**。代码核心时序如下：

```c
// 1. 进入 sleep 前，调用者手里已经死死攥着 lk (如 q->lock)
if(lk == 0) panic("sleep without lk");

// 2. 抓起全局调度大锁 ptable.lock
if(lk != &ptable.lock){
    acquire(&ptable.lock);
    release(lk); // 3. 此时放掉业务锁 lk！
}

// 4. 放心修改进程状态，陷入睡眠
p->chan = chan;
p->state = SLEEPING;
sched(); // 切走，CPU 交给调度器

// ---------------- 睡眠中 ---------------- //
// 5. 将来某刻被 wakeup 叫醒，从这里恢复运行

// 6. 清空等待通道
p->chan = 0;

// 7. 换手换回去：放掉全局锁，重新抢回业务锁
if(lk != &ptable.lock){
    release(&ptable.lock);
    acquire(lk); // 抢回业务锁后，才返回给调用者
}
```

**为什么这个交接万无一失？**

- 当 `sleep` 释放 `lk` 的那一瞬间，另一个 CPU 上的 `send` 确实可以立刻拿到 `lk` 了。
- 但 `send` 紧接着要调 `wakeup(chan)`，而 **`wakeup` 的第一行代码就是 `acquire(&ptable.lock)`**。
- 此时 `ptable.lock` 还在 `sleep` 手里呢！所以 `wakeup` 必须死等，**直到 `sleep` 把进程状态改成了 `SLEEPING` 并切走，`wakeup` 才能拿到 `ptable.lock`**。
- 换言之：**两把锁必须重叠持有片刻**。这就彻底封死了任何导致唤醒丢失的时间缝隙。

---

### 3.3 特例处理：如果传进来的 `lk` 本来就是 `ptable.lock` 怎么办？

比如父进程调用 `wait()` 等待子进程退出时，它本来操作的就是进程表，手里已经拿着 `&ptable.lock` 了。
如果代码傻傻地再去 `acquire(&ptable.lock)`，同一个 CPU 重复拿同一把自旋锁，会当场死锁。
所以代码里特意加了一句判断：`if(lk != &ptable.lock)`，如果是同一把锁就跳过换手步骤。

---

### 3.4 `wakeup` 与 `wakeup1`：为什么要拆成两个函数？

`wakeup` 的逻辑非常简单，就是遍历整个进程表 `ptable.proc`，把所有在等 `chan` 的睡眠进程改成就绪态：

```c
void wakeup(void *chan) {
    acquire(&ptable.lock);
    wakeup1(chan);
    release(&ptable.lock);
}

// 真正干活的内部函数
static void wakeup1(void *chan) {
    struct proc *p;
    for(p = ptable.proc; p < &ptable.proc[NPROC]; p++)
        if(p->state == SLEEPING && p->chan == chan)
            p->state = RUNNABLE;
}
```

**为什么要专门拆出一个 `wakeup1`？**
因为 xv6 内核有些地方（比如 `exit()` 或者调度器内部）**本来就已经持有 `ptable.lock` 了**。如果直接调 `wakeup` 会重复加锁死锁，所以暴露一个不需要加锁的 `wakeup1` 供内核内部调用。

---

### 3.5 `chan` 到底是个啥？

原文说："sleep 和 wakeup 的调用者可以使用任何方便使用的数字作为队列号码。"

- **术语：等待通道（Wait Channel）**。
- **人话**：`chan` 并不是一个真正的"队列数据结构"，它**只是一个普通的 32 位或 64 位整数 / 内存地址**，纯粹当"暗号"用。
- 比如在管道（pipe）里等待写端唤醒，直接用管道结构体的地址 `sleep(p, ...)`；等待某个磁盘块读完，直接用磁盘缓冲区的地址 `sleep(b, ...)`。
- 这种设计的精妙之处在于：**极其轻量**。内核根本不需要为每个等待事件去 `malloc` 一个队列链表，进程只要把 `p->chan = 地址` 一记，遍历时对暗号即可。

---

### 3.6 为什么醒来后必须在 `while` 循环里再次检查？（惊群与虚假唤醒）

原书特别强调了一句："我们在一个检查状态的循环中不断调用 sleep。"

也就是业务代码从来不写 `if(...) sleep()`，而永远写：

```c
while((p = q->ptr) == 0) {
    sleep(q, &q->lock);
}
```

为什么要用 `while` 循环反复检查？
假设有两个进程 B 和 C 都在等管道里的数据，它俩都在 `chan` 上睡着了：

1. 生产者 A 写了一份数据，调用 `wakeup(chan)`。
2. **B 和 C 双双被叫醒**，状态都变成了 `RUNNABLE`。
3. 调度器先选了 B 运行。B 在 `sleep` 内部重新抢到了 `lk`，把数据取走了，然后释放 `lk`。
4. 调度器接着选 C 运行。C 重新拿到 `lk`，从 `sleep` 醒来。
5. **这时候如果 C 不重新看一眼队列，直接去拿数据，就会拿到空气（NULL）！**
6. 因为用了 `while` 循环，C 醒来后会回到循环开头重新判断 `(p = q->ptr) == 0`，发现数据已经被 B 抢光了，于是 C 心甘情愿地再次调用 `sleep` 躺下接着睡。

---

## 4 一句话总结

- **换手安全**：`sleep` 内部**先拿 `ptable.lock`，再放业务锁 `lk`**，让 `wakeup` 想插队也进不来，彻底杜绝唤醒遗失。
- **醒来复查**：`wakeup` 唤醒的只是一声"可能有货了"，醒来后用 `while` 重新确认，防止大家一哄而上抢空。
