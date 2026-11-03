---
title: "5.6 exit、wait、kill：僵尸进程、托孤与软性处决"
date: 2026-10-24
last_modified_at: 2026-10-24
categories:
  - "MIT 6.S081 操作系统笔记"
tags:
  - "MIT 6.S081 操作系统笔记"
permalink: /mit-6-s081-操作系统笔记/5-6-exit-wait-kill-僵尸进程-托孤与软性处决/
share_link: /s/AETQli/
redirect_from:
  - /s/AETQli/
toc: true
---

概要：本文围绕 xv6 的三个"生死大事"系统调用展开：`exit`（自尽）、`wait`（收尸）、`kill`（谋杀），并解释"僵尸进程"与"孤儿进程托孤"这两套设计的由来。核心结论是：子进程不能在自己的内核栈上把自己释放干净，必须留下 `ZOMBIE` 态等父进程收尸；父进程先死时，子进程通过 `reparent` 过继给 1 号进程 `initproc`；`kill` 不直接抹杀目标，只贴 `p->killed = 1` 并在合适的出口让进程自行 `exit`，以免内核锁与硬件请求被半途抛弃。


## 1 三个生死大事与核心疑问

这段话讲的是操作系统的三个"生死大事"系统调用：**`exit`（自尽）、`wait`（收尸）、`kill`（谋杀）**，以及为什么会有"僵尸进程"和"孤儿进程托孤"的设计。

核心围绕几个疑问展开：

- **子进程自尽时，为什么不能把自己完全清理干净？** 为什么必须留下一具"僵尸（`ZOMBIE`）"让父进程来收尸？
- **如果爸爸比儿子先死，儿子怎么办？**（托孤给 `init` 进程）
- **`kill` 是怎么杀人的？** 为什么不直接把目标"当场抹杀"，而是只给它贴个标记 `p->killed = 1`？

我们结合实际源码和底层逻辑逐一拆解。

![xv6 进程状态机](/assets/images/mit-6-s081-操作系统笔记/5-6-exit-wait-kill-僵尸进程-托孤与软性处决/proc-states.svg)

---

## 2 `exit` 与 `wait`：生前善后与死后收尸

### 2.1 为什么子进程不能在 `exit` 里把自己彻底删光？

一个正在执行 `exit()` 的子进程，它当前**正踩在自己的内核栈（`p->kstack`）上运行代码，CPU 的 `%cr3` 寄存器里还挂着自己的页表（`p->pgdir`）**。

如果你让它在 `exit()` 内部把自己的栈内存和页表 `kfree` 释放掉，相当于：

> **你站在一根树枝上，亲手把自己脚下的树枝给锯断了。**

下一条指令一执行，CPU 找不到栈、找不到指令内存，立刻报 Page Fault 崩溃死机。

因此，进程死前只能收拾一部分东西（如关闭打开的文件），然后**必须保持半死不活的"僵尸"状态（`ZOMBIE`）**，等待父进程来替它释放最后的栈和页表。

### 2.2 `exit()` 的内部时序：安排后事并躺进棺材

```c
void exit(void) {
  // 1. 关闭所有打开的文件，释放当前工作目录
  ...
  acquire(&ptable.lock);

  // 2. 托孤：把自己的所有子进程过继给 1 号进程 initproc
  reparent(curproc);

  // 3. 叫醒老爹：我准备死了，你快准备收尸！
  wakeup1(curproc->parent);

  // 4. 变成僵尸，等待收尸
  curproc->state = ZOMBIE;

  // 5. 永久交出 CPU，跳进调度器（再也不会返回了）
  sched();
  panic("zombie exit");
}
```

- **细节解惑：为什么还没变 `ZOMBIE` 就先叫醒老爹（`wakeup1`）？**
  因为 `exit` 手里正攥着 `ptable.lock`。被叫醒的老爹要想在 `wait()` 里检查谁是僵尸，第一步也是去抢 `ptable.lock`。老爹必须排队等着，直到子进程把状态改成 `ZOMBIE` 并且调用 `sched()` 彻底切走、交出 `ptable.lock` 之后，老爹才能进门。所以顺序上没有任何冲突。
- **托孤（Reparenting）：** 如果一个进程死了，它的子进程还在跑，那将来谁来替这些子进程收尸？所以在 `exit` 时，内核会遍历它的子进程，全部把 `p->parent` 改成系统创建的第一个进程——**1 号进程 `initproc`**。`init` 进程的代码里就是一个死循环天天在调 `wait()`，专门充当系统的"孤儿院院董兼职业收尸人"。

![托孤（reparent）前后对比](/assets/images/mit-6-s081-操作系统笔记/5-6-exit-wait-kill-僵尸进程-托孤与软性处决/reparent.svg)

### 2.3 `wait()` 的内部时序：等儿子死并收尸

```c
int wait(void) {
  acquire(&ptable.lock);
  for(;;) {
    havekids = 0;
    // 遍历进程表，找自己的儿子
    for(p = ptable.proc; p < &ptable.proc[NPROC]; p++) {
      if(p->parent != curproc)
        continue;
      havekids = 1;
      if(p->state == ZOMBIE) { // 找到僵尸儿子了！
        // 替儿子完成最后的清理工作：
        int pid = p->pid;     // 先记住 PID，槽位马上就要被清空
        kfree(p->kstack);     // 释放内核栈
        freevm(p->pgdir);     // 释放页表
        p->pid = 0;           // 清空 proc 槽，彻底回归虚无
        p->state = UNUSED;
        release(&ptable.lock);
        return pid;           // 返回死掉儿子的 PID
      }
    }
    // 如果一个儿子都没有，或者自己被 kill 了，就退出
    if(!havekids || curproc->killed) {
      release(&ptable.lock);
      return -1;
    }
    // 儿子都还在跑，没一个死的：用之前学过的 chan 机制休眠！
    // 拿自己当暗号：等哪个儿子 exit 时来叫醒自己
    sleep(curproc, &ptable.lock);
  }
}
```

- **这里的 `sleep` 暗号是什么？** 就是父进程自己的指针地址 `curproc`！子进程 `exit` 时调用的就是 `wakeup(curproc->parent)`，暗号完美对应。

![子进程 exit 与父进程 wait 的交接时序](/assets/images/mit-6-s081-操作系统笔记/5-6-exit-wait-kill-僵尸进程-托孤与软性处决/exit-wait.svg)

---

## 3 `kill(pid)`：为什么不直接"当场处决"？

很多人以为调了 `kill(pid)`，操作系统就会直接把目标进程的内存清空抹掉。**绝对不行！**

如果目标进程此时正在另一个 CPU 核心上执行一个至关重要的内核操作（比如正拿着文件系统锁往磁盘写数据）：如果你把它当场暴毙抹除，它手里的锁就永远没人解开了，内核文件系统数据结构直接损坏，整个系统跟着陪葬。

所以 xv6 的 `kill` 非常克制，采用的是"下达病危通知书，由进程自行了断"的策略：

```c
int kill(int pid) {
  acquire(&ptable.lock);
  for(p = ptable.proc; p < &ptable.proc[NPROC]; p++) {
    if(p->pid == pid) {
      p->killed = 1; // 1. 仅仅只是贴上一个标记！
      // 2. 如果目标正在睡觉，强行把它叫醒
      if(p->state == SLEEPING)
        p->state = RUNNABLE;
      release(&ptable.lock);
      return 0;
    }
  }
  release(&ptable.lock);
  return -1;
}
```

### 3.1 情形一：目标正在跑用户代码（或在另一个 CPU 上跑）

它对 `p->killed = 1` 浑然不觉。但计算机每秒会发生上百次时钟中断（Timer Interrupt）。只要一发生中断或者系统调用，进程就会陷入内核（`trap`）。当内核处理完中断准备返回用户空间的前一刻，`trap()` 会看一眼：

```c
if(myproc() && myproc()->killed && (tf->cs&3) == DPL_USER)
    exit(); // 发现自己被贴了病危标签，主动调用 exit() 体面自尽！
```

### 3.2 情形二：目标正在 `sleep()`

`kill` 会强行把它改回 `RUNNABLE` 叫醒它。它醒来之后，发现业务条件还没满足，但一查 `p->killed == 1`，它不会继续死等，而是一层一层从内核函数里 `return` 返回，把占有的临时资源释放掉（栈展开 unwind），一路退回最外层的 `trap()`，最后由 `trap()` 调用 `exit()` 自尽。

![kill 的三条终止路径](/assets/images/mit-6-s081-操作系统笔记/5-6-exit-wait-kill-僵尸进程-托孤与软性处决/kill-soft.svg)

---

## 4 例外：为什么 IDE 驱动休眠时不检查 `killed`？

原书最后提到一个很有意思的细节：管道在等数据时，`sleep` 醒来都会检查 `p->killed`；**唯独硬盘（IDE）驱动在等磁盘读写中断时，绝对不理会 `killed` 标记**。

```c
// 磁盘驱动代码（示意）：
while((b->flags & (B_VALID|B_DIRTY)) != B_VALID) {
    sleep(b, &idelock); // 这里不看 killed，没读完就死等！
}
```

**为什么？因为硬件操作不可撤销。**

你给磁盘控制器发了指令："去读 5 号扇区，读完了存到这个缓冲区里"。磁盘机械臂已经在转了。如果这时候进程因为被 `kill`，半路撒手不管把缓冲区丢了：过了一会儿磁盘把数据读完抛出中断，数据往哪写？下一个排队的进程如果拿到了这个缓冲区，就会读到别人的错乱数据。

> **硬件请求一旦发出，进程死也要等磁盘把这次读写做完才能去死。**

---

## 5 一句话总结

- **`exit`**：把能扔的扔掉，过继儿女给 `init`，给老爹发个叫醒通知，然后以 `ZOMBIE` 姿态躺平等待。
- **`wait`**：老爹睡大觉，被叫醒后遍历子进程，给变僵尸的儿子释放最后那点内核栈和页表。
- **`kill`**：绝不野蛮斩首，只贴个 `p->killed = 1` 标签并唤醒它，让它在安全退出内核的关口体面地自行调用 `exit()`。
