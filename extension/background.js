const BRIDGE_BASE = 'http://127.0.0.1:18923';
const BRIDGE_TOKEN = 'local-gemini-bridge';
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

let isPaused = false;
let isBusy = false;

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

async function fetchImageAsBlobItem(url) {
  try {
    if (!url) return null;
    if (url.startsWith('data:image/')) {
      const match = url.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (match) {
        return { mimeType: match[1], base64: match[2], url: 'data-uri' };
      }
      return null;
    }
    const resp = await fetch(url, { credentials: 'include' });
    if (!resp.ok) return null;
    const mimeType = resp.headers.get('content-type') || 'image/png';
    if (!mimeType.startsWith('image/')) return null;
    const buf = await resp.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) return null;
    return {
      mimeType,
      base64: arrayBufferToBase64(buf),
      url,
    };
  } catch (err) {
    return null;
  }
}

async function callBridge(path, method, payload) {
  const options = {
    method: method || 'GET',
    headers: {
      'X-Bridge-Token': BRIDGE_TOKEN,
    },
  };
  if (payload !== undefined) {
    options.headers['Content-Type'] = 'application/json; charset=utf-8';
    options.body = JSON.stringify(payload);
  }
  const resp = await fetch(BRIDGE_BASE + path, options);
  const data = await resp.json();
  return { status: resp.status, data };
}

async function findGeminiTab() {
  const tabs = await chrome.tabs.query({ url: 'https://gemini.google.com/*' });
  if (!tabs || tabs.length === 0) return null;
  for (const t of tabs) {
    if (t.active) return t;
  }
  return tabs[0];
}

async function notifyTabStatus(tabId, text, color) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'BRIDGE_STATUS', text, color });
  } catch (err) {
    // Tab may still be loading
  }
}

async function pollOnce() {
  if (isPaused || isBusy) return;
  const tab = await findGeminiTab();
  if (!tab || !tab.id) return;

  try {
    const res = await callBridge('/poll', 'GET');
    if (res && res.data && res.data.ok) {
      if (res.data.task) {
        isBusy = true;
        try {
          await chrome.tabs.sendMessage(tab.id, { type: 'RUN_TASK', task: res.data.task });
        } catch (err) {
          isBusy = false;
          await callBridge('/result', 'POST', {
            taskId: res.data.task.id,
            ok: false,
            text: '',
            error: '无法连接 Gemini 标签页内容脚本，请刷新 https://gemini.google.com/ 页面',
          });
        }
      } else if (res.data.cooldownLeftMs && res.data.cooldownLeftMs > 0) {
        const sec = Math.ceil(res.data.cooldownLeftMs / 1000);
        await notifyTabStatus(tab.id, '冷却 ' + sec + 's', '#38bdf8');
      } else {
        await notifyTabStatus(tab.id, '在线', '#22c55e');
      }
    }
  } catch (err) {
    await notifyTabStatus(tab.id, '未连接本地服务', '#ef4444');
  }
}

// Keep MV3 service worker alive & poll even when Gemini tab is in the background
chrome.alarms.create('gemini-bridge-poll', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm && alarm.name === 'gemini-bridge-poll') {
    pollOnce();
  }
});
setInterval(pollOnce, 2000);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      if (!message || !message.type) {
        sendResponse({ ok: false, error: 'Invalid message' });
        return;
      }

      if (message.type === 'BRIDGE_SET_PAUSED') {
        isPaused = Boolean(message.paused);
        sendResponse({ ok: true, paused: isPaused });
        return;
      }

      if (message.type === 'BRIDGE_POLL') {
        await pollOnce();
        sendResponse({ ok: true });
        return;
      }

      if (message.type === 'BRIDGE_PROGRESS') {
        const res = await callBridge('/progress', 'POST', { taskId: message.taskId });
        sendResponse({ ok: true, data: res.data });
        return;
      }

      if (message.type === 'BRIDGE_RESULT') {
        const payload = Object.assign({}, message.payload || {});
        if (payload.ok && Array.isArray(payload.images) && payload.images.length > 0) {
          const blobs = [];
          const capped = payload.images.slice(0, 6);
          for (const imgUrl of capped) {
            const item = await fetchImageAsBlobItem(imgUrl);
            if (item) blobs.push(item);
          }
          payload.imageBlobs = blobs;
        }
        const res = await callBridge('/result', 'POST', payload);
        isBusy = false;
        sendResponse({ ok: true, data: res.data });
        return;
      }

      sendResponse({ ok: false, error: 'Unknown message type: ' + message.type });
    } catch (err) {
      isBusy = false;
      sendResponse({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  })();
  return true;
});
