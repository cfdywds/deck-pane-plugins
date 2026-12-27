// 沙箱插件通用宿主通信桥封装（RPC + 主题/配置上下文 + 宿主事件推送）
const PLUGIN_ID = 'builtin.clipboard';
const RPC_TIMEOUT_MS = 15000;
const UNSAFE_CSS_VALUE_RE = /url\s*\(|expression\s*\(|;/i;
const pendingRpc = new Map();
let rpcSeq = 0;

const contextListeners = new Set();
const hostEventListeners = new Set();

function createReqId() {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `cb-${++rpcSeq}-${rand}`;
}

function applyThemeTokens(tokens) {
  if (!tokens || typeof tokens !== 'object') return;
  const rootStyle = document.documentElement.style;
  for (const [key, value] of Object.entries(tokens)) {
    if (
      key.startsWith('--td-') &&
      typeof value === 'string' &&
      !UNSAFE_CSS_VALUE_RE.test(value)
    ) {
      rootStyle.setProperty(key, value);
    }
  }
}

function callHost(method, params = {}) {
  return new Promise((resolve, reject) => {
    const reqId = createReqId();
    // 超时后清理挂起条目，避免宿主异常时 Promise 与 Map 永久泄漏
    const timer = setTimeout(() => {
      if (!pendingRpc.delete(reqId)) return;
      reject(new Error('宿主响应超时'));
    }, RPC_TIMEOUT_MS);
    pendingRpc.set(reqId, { resolve, reject, timer });
    try {
      window.parent.postMessage(
        {
          type: 'td-rpc-request',
          pluginId: PLUGIN_ID,
          reqId,
          method,
          params,
        },
        '*',
      );
    } catch (err) {
      clearTimeout(timer);
      pendingRpc.delete(reqId);
      reject(err);
    }
  });
}

function onHostContext(listener) {
  contextListeners.add(listener);
  return () => contextListeners.delete(listener);
}

function onHostEvent(listener) {
  hostEventListeners.add(listener);
  return () => hostEventListeners.delete(listener);
}

window.addEventListener('message', (event) => {
  // 仅接受来自宿主父窗口的消息，防止同源或第三方窗口伪造指令
  if (event.source !== window.parent) return;
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'td-plugin-context') {
    if (data.pluginId !== undefined && data.pluginId !== PLUGIN_ID) return;
    applyThemeTokens(data.themeTokens);
    for (const listener of contextListeners) {
      listener(data);
    }
    return;
  }

  if (data.type === 'td-host-event' && typeof data.event === 'string') {
    if (data.pluginId !== undefined && data.pluginId !== PLUGIN_ID) return;
    for (const listener of hostEventListeners) {
      listener(data.event, data.payload || {});
    }
    return;
  }

  if (data.type === 'td-rpc-response' && data.pluginId === PLUGIN_ID) {
    const req = pendingRpc.get(data.reqId);
    if (!req) return;
    clearTimeout(req.timer);
    pendingRpc.delete(data.reqId);
    if (data.error) {
      req.reject(new Error(String(data.error)));
    } else {
      req.resolve(data.result);
    }
  }
});
