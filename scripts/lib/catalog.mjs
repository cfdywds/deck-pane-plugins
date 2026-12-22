// 标签词表、能力枚举与权限白名单（权限与宿主 src-tauri/src/plugins/manifest.rs 保持一致）

export const API_VERSION = '1.0';

// 宿主允许插件声明的最小权限白名单；多一个都会被宿主拒绝加载
export const ALLOWED_PERMISSIONS = [
  'shell.launch',
  'url.open',
  'fs.read',
  'clipboard.read',
  'clipboard.write',
  'net.fetch',
  'system.stats',
  'desktop.icons',
  'bus.subscribe',
  'bus.publish',
];

/**
 * 标签受控词表：既是推荐用词，也是筛选面板的默认顺序。
 * 词表外的自由词允许提交，但会提示需要人工确认。
 */
export const TAG_VOCABULARY = [
  { id: 'theme', title: { zh: '主题与外观', en: 'Themes & Appearance' } },
  { id: 'ui', title: { zh: '界面卡片', en: 'Cards & UI' } },
  { id: 'usage', title: { zh: '使用增强', en: 'Usage' } },
  { id: 'tools', title: { zh: '工具', en: 'Tools' } },
  { id: 'notify', title: { zh: '提醒与通知', en: 'Notify' } },
  { id: 'docs', title: { zh: '文档与笔记', en: 'Docs' } },
  { id: 'dev', title: { zh: '开发', en: 'Development' } },
  { id: 'fun', title: { zh: '趣味', en: 'Fun' } },
  { id: 'dark', title: { zh: '暗色', en: 'Dark' } },
  { id: 'light', title: { zh: '浅色', en: 'Light' } },
  { id: 'minimal', title: { zh: '极简', en: 'Minimal' } },
  { id: 'chinese', title: { zh: '中文优先', en: 'Chinese-first' } },
  { id: 'offline', title: { zh: '离线可用', en: 'Offline' } },
];

export const TAG_IDS = TAG_VOCABULARY.map((tag) => tag.id);

/**
 * 能力（capabilities）：由宿主从 contributes 推导，作者不能填。
 * 它决定「装完去哪」「是否进沙箱」「卸载影响面」，因此不是标签。
 */
export const CAPABILITY_IDS = ['theme', 'card', 'orb'];

export const UPDATE_POLICIES = ['auto-patch', 'auto-minor', 'manual'];

// 收录规则里的硬阈值
export const LIMITS = {
  maxUnpackedBytes: 20 * 1024 * 1024,
  publishDelayMs: 24 * 60 * 60 * 1000,
  maxVersionProbes: 3,
  maxTags: 5,
  maxTagLength: 16,
};
