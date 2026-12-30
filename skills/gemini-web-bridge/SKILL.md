---
name: gemini-web-bridge
description: >-
  Delegates UI design mockups, visual direction, frontend/backend architecture drafts,
  and heavy analysis to the user's logged-in Chrome Gemini Web (Google AI Pro) via the
  bundled `gemini-web-bridge` MCP server, while Antigravity implements, edits files,
  and reviews. Use when the user asks to save Antigravity quota ("省额度", "低额度模式",
  "让 gemini 设计", "交给 gemini", "用网页端 gemini", "用 gemini 画图/出方案").
---

# Gemini Web Pro Bridge Workflow

Use this skill to pair **Chrome Gemini Web (Google AI Pro)** with **Antigravity**:
- **Chrome Gemini Web Pro (bundled MCP `bridge`)**: Generates UI design mockups (auto-saved as PNG), visual/layout specs, complex frontend/backend design drafts, and deep analysis — using the user's Google AI Pro web quota instead of Antigravity quota.
- **Antigravity (You)**: Plans tasks, dispatches concise prompts via `gemini_web_ask`, inspects the saved Markdown and PNG files on disk, implements code cleanly in the workspace, and verifies builds/tests.

## Execution Steps

1. **Check bridge health** using the bundled MCP tool `gemini_web_health`:
   - Confirm `workerOnline` is `true`.
   - If `workerOnline` is `false`, ask the user to open or refresh `https://gemini.google.com/` in Chrome and confirm the green `Gemini Bridge · 在线` pill is visible at the bottom right.

2. **Dispatch the task** using the bundled MCP tool `gemini_web_ask`:
   - Pass a clear, self-contained `prompt` (include design style, tech stack constraints, or acceptance criteria).
   - Set `newChat: true` when starting an unrelated topic; keep `newChat: false` to continue the current Gemini conversation.
   - Optionally pass `outFile` to save the Markdown (and any generated design images) directly into the conversation scratch directory.
   - **Low-frequency discipline**: Call `gemini_web_ask` serially (one task at a time). Never fire parallel or high-frequency loops. If the bridge reports a CAPTCHA or login prompt, stop immediately and ask the user to handle it in Chrome.

3. **Review & Implement**:
   - The tool returns `RESULT_FILE=...`, optional `IMAGE_FILE=...` paths (for generated UI design mockups), and the response text.
   - If `IMAGE_FILE` paths are returned, inspect them with `read_file` before writing frontend code so the implementation faithfully matches the design.
   - Apply the validated changes to the user's project and verify cleanly.
