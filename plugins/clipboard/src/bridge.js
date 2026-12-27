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

// 与宿主 themeEngine 对齐的明暗基线令牌：防止部分主题省略可选变量时回退到固定浅色
const THEME_BASE_TOKENS = {
  light: {
    '--td-card-bg': 'rgba(255, 255, 255, 0.66)',
    '--td-card-border': 'rgba(148, 163, 184, 0.28)',
    '--td-text-primary': '#0f172a',
    '--td-text-secondary': '#334155',
    '--td-text-muted': '#64748b',
    '--td-item-bg': 'rgba(255, 255, 255, 0.56)',
    '--td-item-border': 'transparent',
    '--td-item-radius': '10px',
    '--td-accent': '#2563eb',
    '--td-on-accent': '#ffffff',
    '--td-danger': '#e11d48',
    '--td-warning': '#d97706',
    '--td-scrim-rgb': '15 23 42',
    '--td-scrim-base-alpha': '0.1',
  },
  dark: {
    '--td-card-bg': 'rgb(34 40 52 / 0.72)',
    '--td-card-border': 'rgb(255 255 255 / 0.14)',
    '--td-text-primary': '#f1f5f9',
    '--td-text-secondary': '#cbd5e1',
    '--td-text-muted': '#94a3b8',
    '--td-item-bg': 'rgb(255 255 255 / 0.06)',
    '--td-item-border': 'transparent',
    '--td-item-radius': '10px',
    '--td-accent': '#38bdf8',
    '--td-on-accent': '#0b1220',
    '--td-danger': '#fb7185',
    '--td-warning': '#fbbf24',
    '--td-scrim-rgb': '255 255 255',
    '--td-scrim-base-alpha': '0.12',
  },
};

const appliedTokenKeys = new Set();

function parseColorRgb(raw) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;

  if (text.startsWith('#')) {
    const hex = text.slice(1);
    if (/^[0-9a-f]{3,4}$/i.test(hex)) {
      return [
        Number.parseInt(hex[0] + hex[0], 16),
        Number.parseInt(hex[1] + hex[1], 16),
        Number.parseInt(hex[2] + hex[2], 16),
      ];
    }
    if (/^[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(hex)) {
      return [
        Number.parseInt(hex.slice(0, 2), 16),
        Number.parseInt(hex.slice(2, 4), 16),
        Number.parseInt(hex.slice(4, 6), 16),
      ];
    }
    return null;
  }

  const match = /^rgba?\(([^)]+)\)$/i.exec(text);
  if (!match) return null;
  const parts = match[1]
    .split(/[,/\s]+/)
    .map((part) => Number.parseFloat(part.trim()))
    .filter((num) => Number.isFinite(num));
  if (parts.length < 3) return null;
  return [parts[0], parts[1], parts[2]];
}

// 依据 --td-text-primary（缺省回退 --td-card-bg）计算明暗方案，与宿主 schemeFromTokens 保持一致
function resolveThemeScheme(tokens) {
  const textRgb = parseColorRgb(tokens['--td-text-primary']);
  if (textRgb) {
    const luminance = (0.2126 * textRgb[0] + 0.7152 * textRgb[1] + 0.0722 * textRgb[2]) / 255;
    return luminance > 0.5 ? 'dark' : 'light';
  }
  const bgRgb = parseColorRgb(tokens['--td-card-bg']);
  if (bgRgb) {
    const luminance = (0.2126 * bgRgb[0] + 0.7152 * bgRgb[1] + 0.0722 * bgRgb[2]) / 255;
    return luminance < 0.5 ? 'dark' : 'light';
  }
  return 'light';
}

function applyThemeTokens(tokens) {
  if (!tokens || typeof tokens !== 'object') return;
  const rootEl = document.documentElement;
  const rootStyle = rootEl.style;

  const incoming = {};
  for (const [key, value] of Object.entries(tokens)) {
    if (
      key.startsWith('--td-') &&
      typeof value === 'string' &&
      !UNSAFE_CSS_VALUE_RE.test(value)
    ) {
      const trimmed = value.trim();
      if (trimmed) {
        incoming[key] = trimmed;
      }
    }
  }

  // 关键：显式同步 color-scheme 与宿主一致，避免 WebView2/Chromium 因父子 color-scheme 不匹配强绘不透明白底
  const scheme = resolveThemeScheme(incoming);
  rootEl.dataset.tdScheme = scheme;
  rootStyle.colorScheme = scheme;
  const schemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (schemeMeta) {
    schemeMeta.setAttribute('content', scheme);
  }

  const merged = { ...THEME_BASE_TOKENS[scheme], ...incoming };

  for (const oldKey of appliedTokenKeys) {
    if (!(oldKey in merged)) {
      rootStyle.removeProperty(oldKey);
      appliedTokenKeys.delete(oldKey);
    }
  }

  for (const [key, value] of Object.entries(merged)) {
    rootStyle.setProperty(key, value);
    appliedTokenKeys.add(key);
  }

  // 派生条目边框与悬停表面色：优先尊重主题显式声明，否则由当前主题令牌动态混合
  const explicitItemBorder = incoming['--td-item-border'];
  const normalizedItemBorder = explicitItemBorder ? explicitItemBorder.toLowerCase() : '';
  if (
    normalizedItemBorder &&
    normalizedItemBorder !== 'transparent' &&
    normalizedItemBorder !== 'none'
  ) {
    rootStyle.setProperty('--cb-surface-border', 'var(--td-item-border)');
  } else {
    rootStyle.setProperty(
      '--cb-surface-border',
      'color-mix(in srgb, var(--td-card-border) 72%, rgb(var(--td-scrim-rgb) / 0.18))',
    );
  }

  if (incoming['--td-item-hover-bg']) {
    rootStyle.setProperty('--cb-item-hover-bg', 'var(--td-item-hover-bg)');
  } else {
    rootStyle.setProperty(
      '--cb-item-hover-bg',
      'color-mix(in srgb, var(--td-accent) 12%, var(--td-item-bg))',
    );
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
