// 沙箱插件通用宿主通信桥封装（RPC + 主题/配置上下文 + 宿主事件推送）
const PLUGIN_ID = 'builtin.clipboard';
const pendingRpc = new Map();
let rpcSeq = 0;

const contextListeners = new Set();
const hostEventListeners = new Set();

function applyThemeTokens(tokens) {
  if (!tokens || typeof tokens !== 'object') return;
  const rootStyle = document.documentElement.style;
  for (const [key, value] of Object.entries(tokens)) {
    if (key.startsWith('--td-') && typeof value === 'string') {
      rootStyle.setProperty(key, value);
    }
  }
}

function callHost(method, params = {}) {
  return new Promise((resolve, reject) => {
    const reqId = `cb-${++rpcSeq}`;
    pendingRpc.set(reqId, { resolve, reject });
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
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'td-plugin-context') {
    applyThemeTokens(data.themeTokens);
    for (const listener of contextListeners) {
      listener(data);
    }
    return;
  }

  if (data.type === 'td-host-event' && typeof data.event === 'string') {
    for (const listener of hostEventListeners) {
      listener(data.event, data.payload || {});
    }
    return;
  }

  if (data.type === 'td-rpc-response' && data.pluginId === PLUGIN_ID) {
    const req = pendingRpc.get(data.reqId);
    if (!req) return;
    pendingRpc.delete(data.reqId);
    if (data.error) {
      req.reject(new Error(String(data.error)));
    } else {
      req.resolve(data.result);
    }
  }
});
