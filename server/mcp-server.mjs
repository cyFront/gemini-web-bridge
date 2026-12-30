import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const PORT = Number(process.env.BRIDGE_PORT || 18923);
const TOKEN = process.env.BRIDGE_TOKEN || 'local-gemini-bridge';
const MIN_COOLDOWN_MS = Number(process.env.BRIDGE_COOLDOWN_MS || 12_000);

const TASKS_DIR = path.join(__dirname, 'tasks');
const RESULTS_DIR = path.join(__dirname, 'results');

await fs.mkdir(TASKS_DIR, { recursive: true });
await fs.mkdir(RESULTS_DIR, { recursive: true });

// Strict single-task serial queue
const queue = [];
const activeTasks = new Map();
let currentRunningId = null;
let lastHeartbeatMs = 0;
let lastDispatchMs = 0;

function isWorkerOnline() {
  return Date.now() - lastHeartbeatMs < 10_000;
}

function getHealthStatus() {
  const cooldownLeftMs = Math.max(0, MIN_COOLDOWN_MS - (Date.now() - lastDispatchMs));
  return {
    ok: true,
    host: HOST,
    port: PORT,
    workerOnline: isWorkerOnline(),
    lastHeartbeatMs,
    pendingCount: queue.length,
    currentRunningId,
    cooldownLeftMs,
  };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

function checkToken(req, res) {
  const token = req.headers['x-bridge-token'];
  if (token !== TOKEN) {
    sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid X-Bridge-Token' });
    return false;
  }
  return true;
}

function extFromMime(mime) {
  if (!mime) return 'png';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('gif')) return 'gif';
  return 'png';
}

async function saveImageFiles(taskId, imageBlobs, outDir) {
  const savedPaths = [];
  if (!Array.isArray(imageBlobs) || imageBlobs.length === 0) return savedPaths;
  await fs.mkdir(outDir, { recursive: true });

  for (let i = 0; i < imageBlobs.length; i++) {
    const item = imageBlobs[i];
    if (!item || !item.base64) continue;
    const ext = extFromMime(item.mimeType);
    const filePath = path.join(outDir, `${taskId}-img-${i + 1}.${ext}`);
    const buf = Buffer.from(item.base64, 'base64');
    await fs.writeFile(filePath, buf);
    savedPaths.push(filePath);
  }
  return savedPaths;
}

function formatResultMarkdown(task, result) {
  const lines = [
    `<!-- taskId: ${task.id} | completedAt: ${result.completedAt} -->`,
    '',
    result.text || '',
  ];

  if (Array.isArray(result.savedImages) && result.savedImages.length > 0) {
    lines.push('', '## Saved Design Images', '');
    for (const p of result.savedImages) {
      lines.push(`- ${p}`);
    }
  } else if (Array.isArray(result.images) && result.images.length > 0) {
    lines.push('', '## Extracted Image URLs', '');
    for (const url of result.images) {
      lines.push(`- ${url}`);
    }
  }

  return lines.join('\n');
}

async function enqueueAndWait(params) {
  const prompt = typeof params.prompt === 'string' ? params.prompt.trim() : '';
  if (!prompt) {
    throw new Error('Missing non-empty "prompt"');
  }

  const taskId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const timeoutSec = Math.min(Math.max(Number(params.timeoutSec || 300), 15), 1800);
  const task = {
    id: taskId,
    prompt,
    newChat: Boolean(params.newChat),
    outFile: typeof params.outFile === 'string' && params.outFile.trim() ? params.outFile.trim() : '',
    createdAt: new Date().toISOString(),
  };

  await fs.writeFile(
    path.join(TASKS_DIR, `${taskId}.json`),
    JSON.stringify(task, null, 2),
    'utf8'
  );

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      activeTasks.delete(taskId);
      if (currentRunningId === taskId) currentRunningId = null;
      const idx = queue.findIndex((t) => t.id === taskId);
      if (idx !== -1) queue.splice(idx, 1);
      reject(new Error(`Task ${taskId} timed out after ${timeoutSec}s (workerOnline=${isWorkerOnline()})`));
    }, timeoutSec * 1000);

    activeTasks.set(taskId, { task, resolve, reject, timer });
    queue.push(task);
  });
}

// Local HTTP bridge for Chrome extension + dispatch.ps1
const httpServer = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, getHealthStatus());
    }

    if (!checkToken(req, res)) return;

    if (req.method === 'POST' && url.pathname === '/task') {
      const body = await readJsonBody(req);
      try {
        const result = await enqueueAndWait(body);
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, 504, { ok: false, error: err && err.message ? err.message : String(err) });
      }
    }

    if (req.method === 'GET' && url.pathname === '/poll') {
      lastHeartbeatMs = Date.now();
      if (currentRunningId !== null) {
        return sendJson(res, 200, { ok: true, task: null, busy: true });
      }
      const elapsed = Date.now() - lastDispatchMs;
      if (queue.length > 0 && lastDispatchMs > 0 && elapsed < MIN_COOLDOWN_MS) {
        return sendJson(res, 200, {
          ok: true,
          task: null,
          cooldownLeftMs: MIN_COOLDOWN_MS - elapsed,
        });
      }
      const nextTask = queue.shift() || null;
      if (nextTask) {
        currentRunningId = nextTask.id;
        lastDispatchMs = Date.now();
      }
      return sendJson(res, 200, { ok: true, task: nextTask });
    }

    if (req.method === 'POST' && url.pathname === '/progress') {
      lastHeartbeatMs = Date.now();
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && url.pathname === '/result') {
      lastHeartbeatMs = Date.now();
      const body = await readJsonBody(req);
      const taskId = body.taskId;
      if (currentRunningId === taskId) {
        currentRunningId = null;
      }

      const entry = activeTasks.get(taskId);
      const mdPath = path.join(RESULTS_DIR, `${taskId}.md`);
      const jsonPath = path.join(RESULTS_DIR, `${taskId}.json`);

      const imgDir = entry && entry.task.outFile ? path.dirname(entry.task.outFile) : RESULTS_DIR;
      const savedImages = await saveImageFiles(taskId, body.imageBlobs, imgDir);

      const payload = {
        ok: Boolean(body.ok),
        taskId,
        text: typeof body.text === 'string' ? body.text : '',
        images: Array.isArray(body.images) ? body.images : [],
        savedImages,
        error: body.error || null,
        completedAt: new Date().toISOString(),
        resultPath: mdPath,
      };

      await fs.writeFile(jsonPath, JSON.stringify(payload, null, 2), 'utf8');

      if (entry) {
        clearTimeout(entry.timer);
        activeTasks.delete(taskId);

        const mdContent = formatResultMarkdown(entry.task, payload);
        await fs.writeFile(mdPath, mdContent, 'utf8');

        if (entry.task.outFile) {
          await fs.mkdir(path.dirname(entry.task.outFile), { recursive: true });
          await fs.writeFile(entry.task.outFile, mdContent, 'utf8');
          payload.outFile = entry.task.outFile;
        }

        if (payload.ok) {
          entry.resolve(payload);
        } else {
          entry.reject(new Error(payload.error || 'Browser worker returned an error'));
        }
      } else {
        await fs.writeFile(mdPath, payload.text, 'utf8');
      }

      return sendJson(res, 200, { ok: true, resultPath: mdPath, savedImages });
    }

    sendJson(res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err && err.message ? err.message : String(err) });
  }
});

httpServer.on('error', (err) => {
  const code = err && err.code ? err.code : '';
  console.error('[gemini-web-bridge] HTTP server error:', err && err.message ? err.message : String(err));
  if (code === 'EADDRINUSE' && !shuttingDown) {
    setTimeout(() => {
      if (!shuttingDown && !httpServer.listening) {
        httpServer.listen(PORT, HOST);
      }
    }, 2000);
  }
});

httpServer.listen(PORT, HOST, () => {
  console.error(`[gemini-web-bridge] Auto-started with Antigravity on http://${HOST}:${PORT}`);
});

// ---- Minimal Stdio MCP Server (JSON-RPC 2.0) ----

const TOOLS = [
  {
    name: 'gemini_web_health',
    description:
      'Check whether the local Chrome Gemini Web Bridge is running and if the logged-in https://gemini.google.com/ tab is connected (workerOnline).',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'gemini_web_ask',
    description:
      'Dispatch a single low-frequency prompt to the user\'s logged-in Chrome Gemini web tab (Google AI Pro), wait for completion, save Markdown and any generated UI design images to disk, and return the saved paths and response text.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'The prompt or UI design brief to send to Gemini web.',
        },
        newChat: {
          type: 'boolean',
          description: 'If true, click New Chat before sending.',
        },
        outFile: {
          type: 'string',
          description: 'Optional absolute path to also save the Markdown result (and images alongside it).',
        },
        timeoutSec: {
          type: 'number',
          description: 'Timeout in seconds (default 300).',
        },
      },
      required: ['prompt'],
      additionalProperties: false,
    },
  },
];

function writeRpc(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

async function handleRpc(msg) {
  if (!msg || typeof msg !== 'object') return;
  const id = msg.id;
  const method = msg.method;
  const params = msg.params || {};

  // Notifications have no id
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === 'initialize') {
      const proto = params.protocolVersion || '2024-11-05';
      writeRpc({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: proto,
          capabilities: { tools: {} },
          serverInfo: {
            name: 'gemini-web-bridge',
            version: '1.1.0',
          },
        },
      });
      return;
    }

    if (method === 'ping') {
      writeRpc({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      writeRpc({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      const name = params.name;
      const args = params.arguments || {};

      if (name === 'gemini_web_health') {
        writeRpc({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(getHealthStatus(), null, 2) }],
          },
        });
        return;
      }

      if (name === 'gemini_web_ask') {
        const result = await enqueueAndWait(args);
        const lines = [
          'RESULT_FILE=' + (result.outFile || result.resultPath),
        ];
        if (Array.isArray(result.savedImages) && result.savedImages.length > 0) {
          for (const img of result.savedImages) {
            lines.push('IMAGE_FILE=' + img);
          }
        }
        lines.push('---', result.text || '');
        writeRpc({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: lines.join('\n') }],
          },
        });
        return;
      }

      writeRpc({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: 'Unknown tool: ' + name },
      });
      return;
    }

    writeRpc({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: 'Method not found: ' + method },
    });
  } catch (err) {
    writeRpc({
      jsonrpc: '2.0',
      id,
      result: {
        isError: true,
        content: [{ type: 'text', text: err && err.message ? err.message : String(err) }],
      },
    });
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const parsed = JSON.parse(trimmed);
    handleRpc(parsed);
  } catch (err) {
    console.error('[gemini-web-bridge] Invalid JSON-RPC line:', err && err.message ? err.message : String(err));
  }
});

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.error('[gemini-web-bridge] Antigravity closed; shutting down bridge...');
  httpServer.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 1500);
}

process.stdin.on('end', shutdown);
process.stdin.on('close', shutdown);
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
