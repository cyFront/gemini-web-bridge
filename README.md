# Gemini Web Pro Bridge (Antigravity Plugin)

零依赖、跨平台（Windows / macOS / Linux）、无本机路径硬编码的 Antigravity 插件包。将本地 Chrome 中已登录的 **Gemini 网页端（`https://gemini.google.com/`）** 以原生 MCP 方式接入反重力（Antigravity），实现“反重力统筹规划与落地执行 + 网页端 Gemini 辅助思考与出方案”的协作模式。

> [!WARNING]
> **风险提示与使用须知（请务必阅读）**
> - 本项目为**非官方**本地辅助桥接工具，仅面向**个人低频日常对话与开发辅助**。
> - **严禁用于批量刷量、并发请求、循环自动化脚本、7×24 小时无人值守运行或商业接口转发**。高频/批量自动化操作可能违反目标平台服务条款，触发风控、频繁弹出人机验证、限流，严重时甚至可能导致账号受限或封禁。
> - 插件已内置**单任务串行 + 12 秒最小冷却间隔 + 遇验证即停**护栏，请勿自行移除或调小冷却限制。
> - 如遇到人机验证或重新登录提示，请在 Chrome 浏览器中手动完成，切勿尝试绕过。
> - 若需要高频、批量或生产环境调用，请直接使用谷歌官方 Gemini API。使用本项目所产生的一切账号与合规风险均由使用者自行承担。

---

## 核心特性

- **随反重力自动启停**：以标准 Stdio MCP Server 运行，打开反重力自动启动本地桥接（`127.0.0.1:18923`），关闭自动退出释放端口。
- **零外部依赖、全相对路径**：仅使用 Node.js 内置模块，无需 `npm install`，克隆即用。
- **单站点隔离**：配套 Chrome Manifest V3 扩展仅作用于 `https://gemini.google.com/*`，不影响其他网页。
- **低频安全护栏**：内置单任务串行队列、12 秒冷却间隔、遇人机验证或未登录状态立即停止，页面右下角可一键暂停/恢复。
- **本地结果落盘**：每次回复自动保存为本地 Markdown（`results/<taskId>.md`）与 JSON，便于反重力直接读取。

---

## 安装指南

前提：已安装 **Antigravity**、**Node.js 18+**、**Git** 与 **Chrome 浏览器**。

### 第 1 步：把仓库地址发给反重力自动安装
在反重力对话里直接发送：
> 帮我把 https://github.com/cyFront/gemini-web-bridge 安装到反重力全局插件目录

*(如需手动安装，执行 `git clone https://github.com/cyFront/gemini-web-bridge.git` 到 `~/.gemini/config/plugins/gemini-web-bridge`，Windows 为 `%USERPROFILE%\.gemini\config\plugins\gemini-web-bridge`。)*

### 第 2 步：在 Chrome 加载一次扩展（唯一手动步骤）
1. 打开 `chrome://extensions/` → 开启右上角 **开发者模式**
2. 点击 **加载未打包的扩展程序** → 选择插件目录下的 `extension` 文件夹
3. 刷新或重启一次反重力，在 Chrome 打开/刷新 `https://gemini.google.com/`，看到右下角绿色 **`Gemini Bridge · 在线`** 即完成！

---

## 怎么使用

安装后无需运行任何脚本，保持 Chrome 打开已登录的 `gemini.google.com` 标签页即可。

### 1. 自然语言直接调用
在反重力任意对话中直接吩咐即可，例如：
- **方案设计与深度分析**：
  > “用网页端 Gemini 帮我梳理这个需求的实现方案和边界情况，拿到结果后你来验收并落地。”
- **省额度协作模式**：
  > “省额度模式，把这段报错日志/长文档交给网页端 Gemini 分析原因，你根据结论直接帮我修改代码。”
- **开启新对话**：
  > “用网页端 Gemini 新开一个对话，帮我对比这两种技术架构的优缺点。”
- **检查在线状态**：
  > “检查一下网页端 Gemini 桥接状态。”

### 2. 内置 MCP 工具
插件自动注册两个原生工具：
- `gemini_web_health`：检查桥接服务与 Chrome 标签页是否在线（`workerOnline`）及冷却状态。
- `gemini_web_ask`：派发单条任务并落盘返回，支持 `prompt`（必填）、`newChat`（是否新开对话）、`outFile`（额外保存路径）、`timeoutSec`（默认 300 秒）。

### 3. 日常控制与排查
- **随时暂停**：点击 Gemini 页面右下角的 `Gemini Bridge · 在线` 胶囊即可暂停/恢复接单。
- **显示 `未连接本地服务`**：确认反重力已启动、插件已启用且系统能运行 `node -v`。
- **提示 `workerOnline: false`**：确认 Chrome 已打开 `https://gemini.google.com/` 且未暂停，必要时按 `F5` 刷新页面。
- **后续更新**：在插件目录执行 `git pull`，如扩展代码有更新，在 `chrome://extensions/` 点刷新即可。
