(() => {
  if (window.__AGY_GEMINI_BRIDGE_LOADED__) return;
  window.__AGY_GEMINI_BRIDGE_LOADED__ = true;

  let paused = false;
  let busy = false;
  let statusText = '连接中...';

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function sendBg(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (resp) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(resp || { ok: false, error: 'Empty response' });
        });
      } catch (err) {
        resolve({ ok: false, error: String(err) });
      }
    });
  }

  function ensurePill() {
    let pill = document.getElementById('agy-gemini-bridge-pill');
    if (pill) return pill;
    pill = document.createElement('button');
    pill.id = 'agy-gemini-bridge-pill';
    pill.type = 'button';
    pill.style.cssText = [
      'position:fixed',
      'right:16px',
      'bottom:16px',
      'z-index:2147483647',
      'display:inline-flex',
      'align-items:center',
      'gap:8px',
      'padding:6px 12px',
      'border-radius:999px',
      'border:1px solid rgba(255,255,255,0.16)',
      'background:rgba(15,23,42,0.84)',
      'backdrop-filter:blur(12px)',
      'color:#f8fafc',
      'font-size:12px',
      'font-family:system-ui,-apple-system,sans-serif',
      'cursor:pointer',
      'box-shadow:0 4px 16px rgba(0,0,0,0.25)',
    ].join(';');
    pill.title = '点击切换暂停 / 恢复本地桥接';
    pill.addEventListener('click', () => {
      paused = !paused;
      updatePill(paused ? '已暂停' : (busy ? '执行中...' : '在线'), paused ? '#94a3b8' : '#22c55e');
    });
    document.body.appendChild(pill);
    return pill;
  }

  function updatePill(text, color) {
    statusText = text;
    const pill = ensurePill();
    pill.textContent = '';
    const dot = document.createElement('span');
    dot.style.cssText =
      'width:8px;height:8px;border-radius:50%;display:inline-block;background:' + color + ';';
    const label = document.createElement('span');
    label.textContent = 'Gemini Bridge · ' + text;
    pill.appendChild(dot);
    pill.appendChild(label);
  }

  function hasVerificationOrLoginGate() {
    if (document.querySelector('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"]')) {
      return true;
    }
    const signInBtn = document.querySelector('a[href*="accounts.google.com/ServiceLogin"]');
    if (signInBtn && !findInputBox()) {
      return true;
    }
    return false;
  }

  function findFirstVisible(selectors) {
    for (const sel of selectors) {
      const nodes = document.querySelectorAll(sel);
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          return node;
        }
      }
    }
    return null;
  }

  function findInputBox() {
    return findFirstVisible([
      'rich-textarea div.ql-editor[contenteditable="true"]',
      'div.ql-editor[contenteditable="true"]',
      'rich-textarea [contenteditable="true"]',
      'div[role="textbox"][contenteditable="true"]',
      'textarea',
    ]);
  }

  function findSendButton() {
    return findFirstVisible([
      'button.send-button',
      'button[aria-label="Send message"]',
      'button[aria-label="发送消息"]',
      'button[aria-label*="Send"]',
      'button[aria-label*="发送"]',
      'button[mattooltip*="Send"]',
      'button[mattooltip*="发送"]',
    ]);
  }

  function findNewChatButton() {
    return findFirstVisible([
      'a[aria-label*="New chat"]',
      'button[aria-label*="New chat"]',
      'a[aria-label*="发起新对话"]',
      'button[aria-label*="发起新对话"]',
      'a[aria-label*="新对话"]',
      'button[aria-label*="新对话"]',
      '[data-test-id="new-chat-button"]',
    ]);
  }

  function isGenerating() {
    const stopBtn = findFirstVisible([
      'button[aria-label*="Stop"]',
      'button[aria-label*="停止"]',
      'button.stop-button',
      '.stop-icon',
    ]);
    return Boolean(stopBtn);
  }

  function getModelResponseNodes() {
    const selectors = [
      'model-response',
      '.model-response-text',
      '[data-message-author-role="model"]',
      'message-content',
    ];
    for (const sel of selectors) {
      const list = Array.from(document.querySelectorAll(sel));
      if (list.length > 0) return list;
    }
    return [];
  }

  function extractResponseData(node) {
    if (!node) return { text: '', images: [] };

    const container =
      node.querySelector('.markdown') ||
      node.querySelector('message-content') ||
      node.querySelector('.model-response-text') ||
      node;

    const clone = container.cloneNode(true);
    const codeBlocks = clone.querySelectorAll('pre');
    for (const pre of codeBlocks) {
      const code = pre.querySelector('code');
      const raw = (code ? code.textContent : pre.textContent) || '';
      const langClass = code && code.className ? code.className : '';
      const langMatch = langClass.match(/language-([a-zA-Z0-9_-]+)/);
      const lang = langMatch ? langMatch[1] : '';
      pre.textContent = '\n```' + lang + '\n' + raw.trimEnd() + '\n```\n';
    }

    const text = (clone.innerText || clone.textContent || '').trim();

    const images = [];
    const seen = new Set();
    const imgNodes = node.querySelectorAll('img');
    for (const img of imgNodes) {
      const src = img.getAttribute('src') || '';
      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      if (src && !src.startsWith('data:image/svg') && w >= 160 && h >= 120 && !seen.has(src)) {
        seen.add(src);
        images.push(src);
      }
    }

    return { text, images };
  }

  async function setPromptText(inputEl, prompt) {
    inputEl.focus();
    await sleep(120);

    if (inputEl.tagName === 'TEXTAREA') {
      inputEl.value = prompt;
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    document.execCommand('selectAll', false, null);
    document.execCommand('delete', false, null);
    await sleep(60);

    const inserted = document.execCommand('insertText', false, prompt);
    if (!inserted || (inputEl.innerText || '').trim().length === 0) {
      inputEl.textContent = prompt;
    }
    inputEl.dispatchEvent(new InputEvent('input', { bubbles: true, data: prompt }));
    await sleep(150);
  }

  async function runTask(task) {
    busy = true;
    updatePill('执行中...', '#f59e0b');

    try {
      if (hasVerificationOrLoginGate()) {
        throw new Error('检测到人机验证或未登录状态，已自动停止，请在浏览器手动处理');
      }

      if (task.newChat) {
        const newBtn = findNewChatButton();
        if (newBtn) {
          newBtn.click();
          await sleep(1200);
        }
      }

      const inputEl = findInputBox();
      if (!inputEl) {
        throw new Error('找不到 Gemini 网页端输入框，请确认已登录并停留在对话页面');
      }

      const beforeCount = getModelResponseNodes().length;

      await setPromptText(inputEl, task.prompt);

      const sendBtn = findSendButton();
      if (sendBtn && !sendBtn.disabled) {
        sendBtn.click();
      } else {
        inputEl.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            keyCode: 13,
            which: 13,
            bubbles: true,
          })
        );
      }

      const maxWaitMs = 280_000;
      const startedAt = Date.now();
      let lastSig = '';
      let stableMs = 0;
      let lastProgressAt = 0;

      while (Date.now() - startedAt < maxWaitMs) {
        await sleep(800);

        if (hasVerificationOrLoginGate()) {
          throw new Error('执行过程中检测到人机验证，已立即停止，请在浏览器手动处理');
        }

        if (Date.now() - lastProgressAt > 4000) {
          lastProgressAt = Date.now();
          await sendBg({ type: 'BRIDGE_PROGRESS', taskId: task.id });
        }

        const nodes = getModelResponseNodes();
        if (nodes.length <= beforeCount) {
          continue;
        }

        const latest = nodes[nodes.length - 1];
        const extracted = extractResponseData(latest);
        const generating = isGenerating();
        const sig = extracted.text + '::IMG::' + extracted.images.join(',');

        if ((extracted.text.length > 0 || extracted.images.length > 0) && sig === lastSig && !generating) {
          stableMs += 800;
          if (stableMs >= 2400) {
            await sendBg({
              type: 'BRIDGE_RESULT',
              payload: {
                taskId: task.id,
                ok: true,
                text: extracted.text,
                images: extracted.images,
              },
            });
            updatePill('完成', '#22c55e');
            return;
          }
        } else {
          lastSig = sig;
          stableMs = 0;
        }
      }

      const finalNodes = getModelResponseNodes();
      if (finalNodes.length > beforeCount) {
        const extracted = extractResponseData(finalNodes[finalNodes.length - 1]);
        if (extracted.text.length > 0 || extracted.images.length > 0) {
          await sendBg({
            type: 'BRIDGE_RESULT',
            payload: {
              taskId: task.id,
              ok: true,
              text: extracted.text,
              images: extracted.images,
            },
          });
          updatePill('超时已回传', '#f59e0b');
          return;
        }
      }

      throw new Error('等待 Gemini 网页端回复超时');
    } catch (err) {
      await sendBg({
        type: 'BRIDGE_RESULT',
        payload: {
          taskId: task.id,
          ok: false,
          text: '',
          error: err && err.message ? err.message : String(err),
        },
      });
      updatePill('已停止/出错', '#ef4444');
    } finally {
      busy = false;
    }
  }

  async function pollLoop() {
    ensurePill();
    while (true) {
      if (!paused && !busy) {
        const res = await sendBg({ type: 'BRIDGE_POLL' });
        if (res && res.ok && res.data && res.data.ok) {
          if (res.data.task) {
            await runTask(res.data.task);
          } else if (res.data.cooldownLeftMs && res.data.cooldownLeftMs > 0) {
            const sec = Math.ceil(res.data.cooldownLeftMs / 1000);
            updatePill('冷却 ' + sec + 's', '#38bdf8');
          } else if (statusText !== '在线') {
            updatePill('在线', '#22c55e');
          }
        } else if (statusText !== '未连接本地服务') {
          updatePill('未连接本地服务', '#ef4444');
        }
      }
      await sleep(1800);
    }
  }

  pollLoop();
})();
