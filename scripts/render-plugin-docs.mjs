#!/usr/bin/env node
// 生成插件明细文档：docs/plugins/<pluginId>.md + docs/install.md
//
// 内容全部从仓库里的真实文件推出来（manifest / entry / DETAIL.md），
// 不手写、不复制粘贴，避免文档和包内实际内容对不上。
// 同时刷新 README 里的「插件明细」表格（用注释标记包裹的那一段）。
//
// 用法：node scripts/render-plugin-docs.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OWNER_REPO = 'lylyuanliang/deck-pane-plugins';
const DOCS_DIR = path.join(ROOT, 'docs', 'plugins');

/** 读取 entries（忽略 `_` 开头的模板） */
function loadEntries() {
  const dir = path.join(ROOT, 'entries');
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.json') && !file.startsWith('_'))
    .map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** 按 package.json 的 name 找 workspace */
function findWorkspace(name) {
  const pluginsDir = path.join(ROOT, 'plugins');
  for (const dirName of fs.readdirSync(pluginsDir)) {
    const pkgPath = path.join(pluginsDir, dirName, 'package.json');
    if (!fs.existsSync(pkgPath)) continue;
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (pkg.name === name) {
      return { dir: path.join(pluginsDir, dirName), pkg, slug: dirName };
    }
  }
  return null;
}

/** manifest 的 configSchema → markdown 表格 */
function renderConfigTable(configSchema) {
  const fields = Object.entries(configSchema ?? {});
  if (fields.length === 0) return '_这个插件没有可配置项。_';
  const lines = [
    '| 设置项 | 类型 | 默认值 | 可选值 |',
    '| :--- | :--- | :--- | :--- |',
  ];
  for (const [key, field] of fields) {
    const options = Array.isArray(field?.options)
      ? field.options.map((item) => `${item.label}（${item.value}）`).join('、')
      : '-';
    const def =
      field?.default === undefined ? '-' : `\`${JSON.stringify(field.default)}\``;
    lines.push(`| ${field?.title ?? key} | ${field?.type ?? '-'} | ${def} | ${options} |`);
  }
  return lines.join('\n');
}

function renderPluginDoc({ entry, manifest, version, detailMarkdown, slug }) {
  const tarball = `${entry.name.replace(/^@/, '').replace('/', '-')}-${version}.tgz`;
  const download = `https://github.com/${OWNER_REPO}/releases/latest/download/${tarball}`;
  const npmPage = `https://www.npmjs.com/package/${entry.name}/v/${version}`;
  const cardTypes = manifest.contributes?.cardTypes ?? [];
  const themes = manifest.contributes?.themes ?? [];
  const orb = manifest.contributes?.orb ?? null;
  const permissions = manifest.permissions ?? [];

  const lines = [
    `# ${manifest.name}（\`${manifest.id}\`）`,
    '',
    `> ${entry.description?.zh ?? ''}`,
    '',
    '| 项 | 值 |',
    '| :--- | :--- |',
    `| 插件 id | \`${manifest.id}\` |`,
    `| 版本 | ${version} |`,
    `| npm 包 | [\`${entry.name}\`](${npmPage}) |`,
    `| 作者 | ${entry.author ?? manifest.author ?? entry.npmMaintainer} |`,
    `| 标签 | ${(entry.tags ?? []).join('、') || '-'} |`,
    `| 权限 | ${permissions.length === 0 ? '无' : permissions.map((p) => `\`${p}\``).join('、')} |`,
    `| 能力 | ${[themes.length > 0 ? `主题 ×${themes.length}` : '', cardTypes.length > 0 ? `卡片 ×${cardTypes.length}` : '', orb ? '悬浮球 ×1' : ''].filter(Boolean).join('、') || '-'} |`,
    '',
    '## 三种安装方式',
    '',
    '### 1. 插件市场安装（推荐）',
    '',
    'Deck Pane → 设置 → 插件管理 → 发现 → 搜索本插件名 → 点「安装」。',
    '',
    '这条路会校验 sha512、处理权限确认，并在有新版本时提醒你（不会自动安装）。',
    '',
    '### 2. npm 安装',
    '',
    '```powershell',
    `npm install ${entry.name}@${version}`,
    '```',
    '',
    '拉下来的是包内容（`manifest.json` / `dist/` / `icon.png`），把它整个放到用户插件目录即可：',
    '',
    '```text',
    `<应用安装目录>\\plugins\\${manifest.id}\\`,
    '```',
    '',
    '### 3. 手动安装（下载 tgz）',
    '',
    `- 下载：[${tarball}](${download})`,
    `- 校验：见 [Release 页面](https://github.com/${OWNER_REPO}/releases/latest) 的 \`SHA256SUMS.txt\``,
    '',
    '1. 解压 tgz，得到 `manifest.json` 所在目录',
    `2. 整个目录放到 \`<应用安装目录>\\plugins\\${manifest.id}\\\``,
    '3. 应用 → 设置 → 插件管理 → 热重载插件',
    '',
  ];

  if (cardTypes.length > 0) {
    lines.push('## 卡片', '', '| 卡片类型 | 标题 | 默认尺寸 | 渲染 |', '| :--- | :--- | :--- | :--- |');
    for (const card of cardTypes) {
      const size = card.defaultSize
        ? `${card.defaultSize.width}×${card.defaultSize.height}`
        : '-';
      const rendering =
        card.entry || card.rendering !== 'native' ? '沙箱 iframe' : '宿主原生';
      lines.push(
        `| \`${card.typeId}\` | ${card.title ?? '-'} | ${size} | ${rendering} |`,
      );
    }
    lines.push('');
    const firstConfig = cardTypes.find((card) => card.configSchema);
    if (firstConfig) {
      lines.push('### 可配置项', '', renderConfigTable(firstConfig.configSchema), '');
    }
  }

  if (themes.length > 0) {
    lines.push('## 主题', '', '| 主题 | 名称 |', '| :--- | :--- |');
    for (const theme of themes) {
      lines.push(`| \`${theme.id}\` | ${theme.name ?? '-'} |`);
    }
    lines.push('');
  }

  if (orb) {
    lines.push(
      '## 悬浮球皮肤',
      '',
      '纯 HTML + CSS 皮肤，行为由宿主按绑定挂载（不支持 JavaScript）。',
      '',
      '| 项 | 值 |',
      '| :--- | :--- |',
      `| 皮肤 id | \`${orb.id ?? '-'}\` |`,
      `| 名称 | ${orb.name ?? '-'} |`,
      `| HTML 模板 | \`${orb.entry ?? '-'}\` |`,
      `| 样式 | ${orb.css ? `\`${orb.css}\`` : '-'} |`,
      `| 令牌 | ${orb.tokens ? `\`${orb.tokens}\`` : '-'} |`,
      '',
    );
  }

  if (detailMarkdown.trim()) {
    lines.push('## 插件说明（包内 DETAIL.md）', '', detailMarkdown.trim(), '');
  }

  lines.push(
    '---',
    '',
    `<!-- 本文件由 scripts/render-plugin-docs.mjs 生成，源文件在 plugins/${slug}/ -->`,
    '',
  );
  return lines.join('\n');
}

function renderInstallDoc(plugins) {
  return [
    '# 安装方式总览',
    '',
    '三种方式装出来的是同一份插件，区别只在"谁负责校验与更新"。',
    '',
    '| 方式 | 适合谁 | 自动更新 | 完整性校验 | 权限确认 |',
    '| :--- | :--- | :--- | :--- | :--- |',
    '| 插件市场 | 绝大多数用户 | 有提醒，需手动点 | sha512 | 有 |',
    '| npm | 开发者 | 无 | npm 自带 | 无 |',
    '| 手动 tgz | 离线/内网环境 | 无 | 对照 SHA256SUMS | 无 |',
    '',
    '## 插件市场（推荐）',
    '',
    'Deck Pane → 设置 → 插件管理 → 发现 → 搜索 → 安装。',
    '',
    '## npm',
    '',
    '```powershell',
    ...plugins.map((item) => `npm install ${item.name}@${item.version}`),
    '```',
    '',
    '装完把包目录放进 `<应用安装目录>\\plugins\\<插件id>\\`（与市场安装同一位置；1.0.0 及以前在 `%APPDATA%\\deck-pane\\plugins`，升级后首次启动会自动迁移）。',
    '',
    '## 手动安装',
    '',
    `到 [Releases](https://github.com/${OWNER_REPO}/releases/latest) 下载对应的 \`.tgz\`，解压后把含 \`manifest.json\` 的目录放进插件目录，然后点「热重载插件」。`,
    '',
    '校验下载完整性：',
    '',
    '```powershell',
    'Get-FileHash .\\deckpane-plugin-commands-1.0.1.tgz -Algorithm SHA256',
    '# 与 Release 里的 SHA256SUMS.txt 对比',
    '```',
    '',
    '### 插件目录结构',
    '',
    '```text',
    '<应用安装目录>\\plugins\\',
    '└─ <插件id>\\',
    '   ├─ manifest.json   ← 必需',
    '   ├─ icon.png        ← 可选，市场列表用',
    '   └─ dist\\            ← 沙箱卡片的入口 html',
    '```',
    '',
    '## 各插件明细',
    '',
    '| 插件 | 说明 |',
    '| :--- | :--- |',
    ...plugins.map(
      (item) => `| [${item.title}](plugins/${item.pluginId}.md) | ${item.description} |`,
    ),
    '',
  ].join('\n');
}

/** README 里的「三种安装方式」段落：与明细表一样由脚本刷新，避免文档和实现脱节 */
function renderReadmeInstallSection(plugins) {
  const start = '<!-- install-methods:start -->';
  const end = '<!-- install-methods:end -->';
  // 示例取随便一个有卡片的插件即可，这里固定用命令台，读起来最直观
  const sample = plugins.find((item) => item.pluginId === "builtin.commands") ?? plugins[0];
  return [
    start,
    '',
    '## 安装方式（三种，选一种即可）',
    '',
    '| 方式 | 适合谁 | 怎么装 | 自动更新 | 完整性校验 |',
    '| :--- | :--- | :--- | :--- | :--- |',
    '| 插件市场（推荐） | 绝大多数用户 | Deck Pane → 设置 → 插件管理 → 发现 → 搜索 → 安装 | 有提醒，需手动点 | sha512 |',
    '| npm | 开发者 | `npm install <包名>@<版本>`，再放进插件目录 | 无 | npm 自带 |',
    '| 手动 tgz | 离线/内网 | 到 [Releases](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest) 下载 `.tgz`，解压后放进插件目录 | 无 | 对照 `SHA256SUMS.txt` |',
    '',
    '插件目录是**应用安装目录下的 plugins**（三种方式都放这里；1.0.0 及以前在 %APPDATA%\\deck-pane\\plugins，升级后首次启动会自动迁移过来）：',
    '',
    '```text',
    '<应用安装目录>\\plugins\\',
    '└─ <插件id>\\          例：' + `builtin.commands\\`,
    '   ├─ manifest.json   ← 必需',
    '   ├─ icon.png',
    '   └─ dist\\',
    '```',
    '',
    '放好后回应用 → 设置 → 插件管理 → 热重载插件（或重启）。',
    '',
    '示例（' + sample.title + '）：',
    '',
    '```powershell',
    `npm install ${sample.name}@${sample.version}`,
    `# 手动：https://github.com/lylyuanliang/deck-pane-plugins/releases/latest/download/${sample.name.replace(/^@/, '').replace('/', '-')}-${sample.version}.tgz`,
    '```',
    '',
    '每个插件的版本、权限、可配置项与直链见下方明细或 [docs/install.md](docs/install.md)。',
    '',
    end,
  ].join('\n');
}
function refreshReadme(plugins) {
  const readmePath = path.join(ROOT, 'README.md');
  if (!fs.existsSync(readmePath)) return;
  let installText = fs.readFileSync(readmePath, 'utf8');
  const installSection = renderReadmeInstallSection(plugins);
  const iStart = '<!-- install-methods:start -->';
  const iEnd = '<!-- install-methods:end -->';
  if (installText.includes(iStart) && installText.includes(iEnd)) {
    installText = installText.replace(new RegExp(`${iStart}[\\s\\S]*?${iEnd}`), installSection);
  } else {
    // 放在「插件明细」段之前；没有明细段就追加到末尾
    const docsStart = '<!-- plugins-docs:start -->';
    installText = installText.includes(docsStart)
      ? installText.replace(docsStart, `${installSection}\n\n${docsStart}`)
      : `${installText.trimEnd()}\n\n${installSection}\n`;
  }
  fs.writeFileSync(readmePath, installText, 'utf8');

  const start = '<!-- plugins-docs:start -->';
  const end = '<!-- plugins-docs:end -->';
  const table = [
    start,
    '',
    '## 插件明细',
    '',
    '| 插件 | 版本 | 安装方式 |',
    '| :--- | :--- | :--- |',
    ...plugins.map(
      (item) =>
        `| [${item.title}](docs/plugins/${item.pluginId}.md) \`${item.pluginId}\` | ${item.version} | [市场 / npm / 手动](docs/install.md) |`,
    ),
    '',
    end,
  ].join('\n');

  let text = fs.readFileSync(readmePath, 'utf8');
  if (text.includes(start) && text.includes(end)) {
    text = text.replace(
      new RegExp(`${start}[\\s\\S]*?${end}`),
      table,
    );
  } else {
    text = `${text.trimEnd()}\n\n${table}\n`;
  }
  fs.writeFileSync(readmePath, text, 'utf8');
}

function main() {
  const entries = loadEntries();
  fs.mkdirSync(DOCS_DIR, { recursive: true });

  const summary = [];
  for (const entry of entries) {
    const found = findWorkspace(entry.name);
    if (!found) {
      console.warn(`跳过 ${entry.name}：找不到 workspace`);
      continue;
    }
    const manifest = JSON.parse(
      fs.readFileSync(path.join(found.dir, 'manifest.json'), 'utf8'),
    );
    const detailPath = path.join(found.dir, 'DETAIL.md');
    const detailMarkdown = fs.existsSync(detailPath)
      ? fs.readFileSync(detailPath, 'utf8')
      : '';
    const doc = renderPluginDoc({
      entry,
      manifest,
      version: found.pkg.version,
      detailMarkdown,
      slug: found.slug,
    });
    fs.writeFileSync(path.join(DOCS_DIR, `${manifest.id}.md`), doc, 'utf8');
    summary.push({
      name: entry.name,
      version: found.pkg.version,
      pluginId: manifest.id,
      title: entry.title?.zh ?? manifest.name,
      description: entry.description?.zh ?? '',
    });
    console.log(`  生成 docs/plugins/${manifest.id}.md`);
  }

  fs.writeFileSync(
    path.join(ROOT, 'docs', 'install.md'),
    renderInstallDoc(summary),
    'utf8',
  );
  console.log('  生成 docs/install.md');

  refreshReadme(summary);
  console.log(`  刷新 README 插件明细（${summary.length} 个）`);
}

main();
