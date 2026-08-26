---
title: "Avalonia UI 框架 介绍"
date: 2026-01-07
last_modified_at: 2026-01-07
categories:
  - "基础知识"
tags:
  - "基础知识"
permalink: /基础知识/avalonia-ui-框架-介绍/
share_link: /s/IfqbIs/
redirect_from:
  - /s/IfqbIs/
toc: true
---

Avalonia 是一个基于 .NET 的、通过自绘渲染引擎在全部主流平台上实现像素级一致 UI 的跨平台框架。


- 简单理解：Avalonia 是一个可以用 C# 和 XAML 写一次代码，就能生成在任何桌面、移动端和浏览器上看起来和用起来都完全一样的 App 的现代化框架。它的核心是自己画所有控件，不依赖系统原生组件，因此能实现真正的“一次编写，处处相同”。

- 官网：https://avaloniaui.net/

#### 核心特点与优势：

1.  **真正的跨平台**：

    - **桌面**：完美支持 Windows、macOS、Linux（包括 Raspberry Pi）。
    - **移动端**：支持 Android 和 iOS。
    - **浏览器**：通过 .NET 的 Blazor 或直接编译为 WebAssembly 运行。

2.  **与 WPF 一脉相承，但更现代**：

    - 如果熟悉微软的 **WPF** 或 **UWP**，那么学习 Avalonia 会非常轻松。它使用类似的 **XAML** 语法来描述界面，以及相似的 **数据绑定**、**样式**、**控件模板**、**命令** 等开发模式。
    - Avalonia 修复了 WPF 中的一些设计问题，并引入了更灵活的布局系统和属性系统。

3.  **性能优异**：

    - 拥有自研的高效渲染引擎，不依赖系统原生控件（但可以集成），因此在各平台表现一致且性能可控。
    - 支持硬件加速渲染。

4.  **丰富且可扩展的控件库**：

    - 提供了完整的原生控件集（如 Button、TextBox、DataGrid 等）。
    - 拥有强大且灵活的样式系统，可以轻松自定义控件的外观。
    - 社区生态活跃，有大量第三方控件库和主题（如 Material Design, Fluent Design）。

5.  **开源与活跃的社区**：
    - 采用宽松的 MIT 许可证，可免费用于商业项目。
    - 背后有稳定的商业公司支持，发展迅速，社区非常活跃。

#### 主要技术栈和架构：

- **语言**：C#（后端逻辑）、XAML（前端界面）。
- **模式**：强烈推荐使用 **MVVM** 设计模式，这与 WPF/UWP 的开发最佳实践一致。
- **工具**：可以使用 Visual Studio、JetBrains Rider 或 VS Code 进行开发。

#### 典型应用场景：

- 需要部署到 **Windows、macOS 和 Linux** 的桌面应用（如开发工具、企业应用、工业软件）。
- 使用 .NET 技术栈开发 **移动应用**。
- 希望从旧的 **WPF/WinForms** 应用现代化并迁移到跨平台场景。
- 希望用 C# 统一前端技术栈的团队。
