# Gemini Web Pro Bridge (Antigravity Plugin)

零依赖、跨平台（Windows / macOS / Linux）、无本机路径硬编码的 Antigravity 插件包。将你本地 Chrome 浏览器中已登录的 **Gemini 网页端（`https://gemini.google.com/`）** 以原生 MCP 工具方式接入反重力（Antigravity），实现“反重力规划/写代码/验收 + 网页端 Gemini Pro 辅助设计/出方案”的协作模式。

---

## 核心特性

- **随反重力自动启停**：以标准 Stdio MCP Server 运行，打开反重力自动启动本地桥接（`127.0.0.1:18923`），关闭反重力自动退出释放端口，无需手动开关脚本。
- **零外部依赖、全相对路径**：仅依赖 Node.js 内置模块，无 `npm install` 步骤，换电脑可直接克隆即用。
- **单站点隔离**：内置 Chrome Manifest V3 扩展仅作用于 `https://gemini.google.com/*`，不影响任何其他网页。
- **低频安全护栏**：内置严格单任务串行队列、12 秒最小发送冷却间隔、遇人机验证或未登录状态立即停止，并在页面右下角提供一键暂停/恢复状态胶囊。
- **本地结果落盘**：每次回复自动保存为本地 Markdown（`results/<taskId>.md`）及元数据 JSON，方便反重力直接读取与复用。

---

## 目录结构

```text
gemini-web-bridge/
├── plugin.json                     # Antigravity 插件清单
├── mcp_config.json                 # 相对路径 MCP 配置（node server/mcp-server.mjs）
├── skills/gemini-web-bridge/
│   └── SKILL.md                    # 反重力自动识别并触发的技能指令
├── server/
│   └── mcp-server.mjs              # 零依赖 Node.js Stdio MCP + 本地 HTTP 桥接服务
└── extension/                      # Chrome MV3 单站点扩展
    ├── manifest.json
    ├── background.js
    └── content.js
```

---

## 安装指南（任意新电脑通用）

### 前置条件
1. 已安装 **Antigravity**
2. 已安装 **Node.js 18+**（确保 `node` 命令在系统 `PATH` 中可用）
3. 已安装 **Git** 与 **Chrome 浏览器**（并在 Chrome 中登录 `https://gemini.google.com/`）

### 第一步：安装插件到反重力全局插件目录

**方式 A：直接让反重力帮你装（最省事）**
在新电脑的反重力对话里直接发送：
> 帮我把仓库 https://github.com/cyFront/gemini-web-bridge 克隆到反重力全局插件目录 `~/.gemini/config/plugins/gemini-web-bridge`

**方式 B：手动一条命令安装**
- **Windows (PowerShell)**：
  ```powershell
  git clone https://github.com/cyFront/gemini-web-bridge.git "$env:USERPROFILE\.gemini\config\plugins\gemini-web-bridge"
  ```
- **macOS / Linux**：
  ```bash
  git clone https://github.com/cyFront/gemini-web-bridge.git ~/.gemini/config/plugins/gemini-web-bridge
  ```

> 如为私有仓库，请先在终端完成 GitHub 登录（如 `gh auth login` 或配置 SSH / Git Credential Manager），再执行 `git clone`。

### 第二步：在 Chrome 中加载配套扩展
1. 在 Chrome 地址栏打开 `chrome://extensions/`
2. 打开右上角的 **开发者模式**
3. 点击左上角 **加载未打包的扩展程序**（部分版本叫“加载已解压的扩展程序”）
4. 选择第一步安装目录里的 `extension` 文件夹：
   - Windows：`%USERPROFILE%\.gemini\config\plugins\gemini-web-bridge\extension`
   - macOS / Linux：`~/.gemini/config/plugins/gemini-web-bridge/extension`

### 第三步：重启反重力并确认连通
1. 重启一次 Antigravity（让插件清单和 MCP 服务完成首次挂载）
2. 在 Chrome 中打开或刷新 `https://gemini.google.com/`
3. 看到页面右下角出现绿色状态胶囊 **`Gemini Bridge · 在线`**，即表示安装成功！

---

## 怎么使用

安装完成后，**无需启动任何额外脚本**，只要 Chrome 中开着一个已登录的 `gemini.google.com` 标签页即可。

### 1. 在反重力中直接自然语言触发
在任意项目的对话里，直接用自然语言告诉反重力把某项任务交给网页端 Gemini，例如：
- **前端设计与样式方案**：
  > “用网页端 Gemini 帮我设计一个极简深色数据看板的配色、字体层级和布局方案，然后你根据方案帮我写代码。”
- **前后端架构与复杂问题讨论**：
  > “省额度模式，先把这个接口设计和表结构方案交给网页端 Gemini 分析优化，拿到结果后你来验收并落地。”
- **开启全新对话避免上下文串台**：
  > “用网页端 Gemini 新开一个对话，帮我梳理这个模块的重构思路。”
- **检查连接状态**：
  > “检查一下网页端 Gemini 桥接在线状态。”

### 2. 内置 MCP 工具说明（供进阶/直接调用）
插件会自动向反重力注册两个原生 MCP 工具：
- `gemini_web_health`：查询本地桥接服务状态、`workerOnline`（Chrome 标签页是否在线）、冷却剩余时间。
- `gemini_web_ask`：向 Chrome 网页端派发单条任务并等待回复落盘，支持参数：
  - `prompt`（必填）：发送给 Gemini 的提示词
  - `newChat`（可选，`boolean`）：是否在发送前点击新对话
  - `outFile`（可选，`string`）：指定额外保存 Markdown 结果的绝对路径
  - `timeoutSec`（可选，`number`）：超时时间，默认 `300` 秒

### 3. 日常控制与注意事项
- **一键暂停 / 恢复**：点击 `gemini.google.com` 页面右下角的 `Gemini Bridge · 在线` 胶囊即可随时暂停接单，再次点击恢复。
- **保持低频正常节奏**：本桥接专为个人开发低频使用设计（已内置单任务串行 + 12 秒冷却），请勿用于并发或高频率批量请求。
- **遇到验证/掉登录**：若页面出现人机验证或登录提示，扩展会自动停止任务并通知反重力，请在 Chrome 中手动处理后再继续。

---

## 常见问题排查

- **右下角显示红色 `未连接本地服务`**：确认反重力已启动且在反重力 **Plugins / Customizations** 中启用了 `Gemini Web Pro Bridge` 插件，并确认系统命令行能直接运行 `node -v`。
- **反重力提示 `workerOnline: false`**：确认 Chrome 已打开 `https://gemini.google.com/` 且扩展未被暂停（点击右下角胶囊可切换），必要时按 `F5` 刷新页面。
- **后续更新插件**：在插件目录下执行 `git pull`，如扩展代码有变更，在 `chrome://extensions/` 点击该扩展的刷新按钮即可。
