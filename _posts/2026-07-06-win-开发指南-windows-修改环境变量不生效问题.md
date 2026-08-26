---
title: "Windows 修改环境变量不生效问题"
date: 2026-07-06
last_modified_at: 2026-07-06
categories:
  - "win 开发指南"
tags:
  - "win 开发指南"
permalink: /win-开发指南/windows-修改环境变量不生效问题/
share_link: /s/4awhby/
redirect_from:
  - /s/4awhby/
toc: true
---

- 首先确保环境变量正确修改了

- 环境变量正确修改后，可能会因为下面的原因导致不生效：

1. 在修改前打开的终端，并不会在修改后自动继承新的环境变量
2. 由其他进程衍生的终端，需要完全重启该进程。比如vscode打开的终端，需要完全重启vscode；powertoys run启动的终端，需要完全重启powertoys
3. 可以重启资源管理器尝试
4. 环境变量只支持目录路径，不支持可执行文件路径
5. 可以在终端中敲入下面的命令，看下有没有读到新加入的环境变量路径
```bat
echo %PATH%
```
