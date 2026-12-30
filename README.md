# Gemini Web Pro Bridge (Antigravity Plugin)

零依赖、无硬编码路径的 Antigravity 完整插件包，将 **Chrome 网页端 Gemini Pro** 以原生 MCP 方式接入反重力，随反重力自动启停。

## 功能特性
- **原生 MCP 工具**：提供 `gemini_web_health` 和 `gemini_web_ask`，打开反重力自动拉起，关闭自动退出
- **UI 设计图自动落盘**：自动将生成的 Markdown 与 `.png`/`.jpg` 设计图落盘，供反重力直接读取还原前端代码
- **低频安全护栏**：严格单任务串行 + 12 秒冷却保护 + 遇人机验证/登录立即停止 + 页面右下角一键暂停
- **单站点隔离**：Chrome MV3 扩展仅作用于 `https://gemini.google.com/*`

## 目录结构
```text
gemini-web-bridge/
├── plugin.json                     # Antigravity 插件清单
├── mcp_config.json                 # 相对路径 MCP 配置（无本机硬编码）
├── skills/gemini-web-bridge/
│   └── SKILL.md                    # 反重力自动触发技能
├── server/
│   └── mcp-server.mjs              # 零依赖 Node.js MCP + HTTP 桥接服务
└── extension/                      # Chrome MV3 极简单站点扩展
    ├── manifest.json
    ├── background.js
    └── content.js
```

## 新电脑一键安装（前提：已安装 Node.js 18+ 和 Git）

### 方式一：直接把本仓库地址发给反重力
在新电脑的反重力对话里直接说：
> 帮我安装这个插件：https://github.com/q471384517/gemini-web-bridge

### 方式二：手动 2 步安装
1. **克隆到反重力全局插件目录**
   - Windows (PowerShell):
     ```powershell
     git clone https://github.com/q471384517/gemini-web-bridge.git "$env:USERPROFILE\.gemini\config\plugins\gemini-web-bridge"
     ```
   - macOS / Linux:
     ```bash
     git clone https://github.com/q471384517/gemini-web-bridge.git ~/.gemini/config/plugins/gemini-web-bridge
     ```
2. **加载 Chrome 扩展**
   - Chrome 打开 `chrome://extensions/` → 开启右上角 **开发者模式** → **加载未打包的扩展程序** → 选择上面插件目录里的 `extension` 文件夹
   - 打开 `https://gemini.google.com/` 登录你的 Google AI Pro 账号，重启反重力后看到右下角绿色 `Gemini Bridge · 在线` 即可使用！
