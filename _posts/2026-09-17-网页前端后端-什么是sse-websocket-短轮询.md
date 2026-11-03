---
title: "什么是SSE、WebSocket、短轮询"
date: 2026-09-17
last_modified_at: 2026-09-17
categories:
  - "网页前端后端"
tags:
  - "网页前端后端"
permalink: /网页前端后端/什么是sse-websocket-短轮询/
share_link: /s/4iaWau/
redirect_from:
  - /s/4iaWau/
toc: true
---

概要：本文介绍了 SSE（Server-Sent Events）这一基于 HTTP 的轻量级单向实时推送技术，梳理其连接建立、长连接保持与事件流下发的工作原理，并通过对比表格与代码示例，说明 SSE、WebSocket 与短轮询在通信方向、协议、数据格式、自动重连等方面的差异，最后总结 SSE 的优势、局限与生产环境注意事项。


## 1 什么是 SSE

**SSE（Server-Sent Events，服务器发送事件）** 是一种基于 HTTP 协议的轻量级单向通信技术，允许服务端实时、持续地向浏览器推送文本数据。

日常最熟悉的场景就是主流大语言模型（如 ChatGPT、Claude）的打字机流式回答，底层绝大多数采用的就是 SSE。

---

## 2 核心工作原理

1. **建立连接**：客户端发起标准 HTTP GET 请求，请求头带上 `Accept: text/event-stream`。
2. **保持长连接**：服务端响应状态码 `200 OK`，并将 `Content-Type` 设为 `text/event-stream`、`Cache-Control: no-cache`，随后连接保持开放。
3. **数据流式下发**：服务端分块推送特定格式的纯文本事件流。

每次推送的消息以连续两个换行符 `\n\n` 结尾，支持以下关键字段：

```http
event: message
id: 101
data: {"text": "Hello world"}


```

- `data`：传输的具体内容（支持多行，每行以 `data:` 开头）。
- `event`：自定义事件类型，客户端可按事件名监听。
- `id`：消息唯一标识符。连接断开重连时，客户端会自动通过请求头 `Last-Event-ID` 告知服务端，实现断点续传。
- `retry`：指定断线后客户端重连的等待时间（毫秒）。

---

## 3 SSE vs WebSocket vs 短轮询

| 特性 | SSE | WebSocket | 短轮询 (Polling) |
| --- | --- | --- | --- |
| **通信方向** | **单向**（服务端 → 客户端） | **双向**（全双工） | 伪实时（客户端定期拉取） |
| **底层协议** | 标准 HTTP / HTTPS | 独立 WS / WSS 协议（需升级握手） | 标准 HTTP |
| **数据格式** | UTF-8 纯文本 | 文本 + 二进制 (ArrayBuffer / Blob) | 任意 HTTP 响应 |
| **自动重连** | **原生内置**，自动维护 | 需前端代码手动实现心跳与重连 | 不涉及 |
| **穿越防火墙/代理** | 极佳（就是标准 HTTP 请求） | 一般（部分企业网关/代理限制 ws 协议） | 极佳 |
| **适用场景** | AI 打字机流、股票行情、日志推送 | 实时多人协作、多人网游、在线双向聊天 | 低频更新、简单统计看板 |

---

## 4 极简代码示例

### 4.1 前端（浏览器原生 API）

```javascript
const evtSource = new EventSource('/api/stream');

// 监听默认消息
evtSource.onmessage = (event) => {
  console.log('收到新数据:', event.data);
};

// 监听连接异常
evtSource.onerror = (err) => {
  console.error('连接出错或断开，浏览器会自动尝试重连', err);
};

// 手动关闭
// evtSource.close();
```

### 4.2 后端（Node.js 示例）

```javascript
import http from 'node:http';

http.createServer((req, res) => {
  if (req.url === '/api/stream') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    });

    let count = 0;
    const timer = setInterval(() => {
      res.write(`id: ${count}\n`);
      res.write(`data: 当前计数值 ${count++}\n\n`);
    }, 1000);

    req.on('close', () => clearInterval(timer));
  }
}).listen(3000);
```

---

## 5 优缺点与注意事项

### 5.1 优势

- **轻量简单**：无须学习复杂协议，完全复用现有的 HTTP 鉴权、Cookie、负载均衡架构。
- **开箱即用**：原生具备断线自动重连和事件区分机制。

### 5.2 局限

- **仅支持单向传输**：客户端要发数据只能另起标准的 `POST` / `GET` 请求。
- **只传输文本**：传输二进制流（如音视频）需额外转成 Base64，效率较低。
- **HTTP/1.1 连接限制**：在 HTTP/1.1 下，同域浏览器最多维持 6 个持久并发连接，多标签页可能会占满连接池。**在实际生产中强烈建议启用 HTTP/2**（支持多路复用，彻底解决连接上限问题）。
