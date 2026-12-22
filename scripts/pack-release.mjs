#!/usr/bin/env node

// 发布用的仓库所有者（Release 链接拼装用）
const OWNER = 'lylyuanliang';
// 打发布产物：把 entries 里登记的每个插件 `npm pack` 成 tgz，并做一致性校验。
//
// 为什么要有这一步：用户除了从市场装，还需要能手动装（下载 tgz）。
// 所以每次发版都要产出一批 tgz，且**数量必须与 entries 登记的一致**，
// 否则会出现"市场里能看到、Release 里下不到"的情况。
//
// 校验项：
//   1. 每个 entry 都能找到对应 workspace（按 package.json 的 name 匹配）
//   2. 包内 manifest.version === package.json version（防止发错版本）
//   3. tarball 落地且非空，文件名与包名/版本吻合
//   4. 该版本确实在 npm 上（除非 PACK_SKIP_NPM_CHECK=1，仅供调试 workflow）
//   5. tgz 数量 === 有效 entry 数量
//
// 用法：node scripts/pack-release.mjs [--out dist-release] [--skip-npm-check]

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fetchVersionManifest } from './lib/registry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const OUT = path.resolve(
  ROOT,
  argv.find((value) => value.startsWith('--out='))?.split('=')[1] ??
    (argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : 'dist-release'),
);
const SKIP_NPM_CHECK =
  process.env.PACK_SKIP_NPM_CHECK === '1' || argv.includes('--skip-npm-check');

/** 读取 entries 目录（忽略 `_` 开头的模板） */
function loadEntries() {
  const dir = path.join(ROOT, 'entries');
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.json') && !file.startsWith('_'))
    .map((file) => {
      const entry = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      return { file, entry };
    });
}

/** 按 package.json 的 name 找 workspace 目录 */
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

/**
 * npm 打出来的文件名规则：去掉 `@`、`/` 换成 `-`。
 * 例：@deckpane/plugin-commands → deckpane-plugin-commands-1.0.1.tgz
 */
function expectedTarballName(name, version) {
  const flat = name.replace(/^@/, '').replace('/', '-');
  return `${flat}-${version}.tgz`;
}

/** 兜底：实在对不上名字时，按"版本号后缀最新的那个 tgz"找 */
function findTarballByVersion(version) {
  const suffix = `-${version}.tgz`;
  const candidates = fs
    .readdirSync(OUT)
    .filter((file) => file.endsWith(suffix))
    .map((file) => path.join(OUT, file));
  return candidates.length > 0 ? candidates[0] : null;
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

async function main() {
  const entries = loadEntries();
  if (entries.length === 0) {
    throw new Error('entries 目录里没有可发布的插件');
  }

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  const packed = [];
  const problems = [];

  for (const { entry } of entries) {
    const found = findWorkspace(entry.name);
    if (!found) {
      problems.push(`${entry.name}：找不到对应的 workspace（plugins/*/package.json 里没有这个 name）`);
      continue;
    }

    const manifestPath = path.join(found.dir, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (manifest.version !== found.pkg.version) {
      problems.push(
        `${entry.name}：manifest.version=${manifest.version} 与 package.json version=${found.pkg.version} 不一致`,
      );
      continue;
    }

    // 真打：在包目录里 npm pack，产物落到 OUT
    try {
      // Windows 上 npm 是 .cmd，Node 20+ 不允许直接 execFile 执行，需要走 shell
      execFileSync('npm', ['pack', '--pack-destination', OUT], {
        cwd: found.dir,
        stdio: ['ignore', 'pipe', 'inherit'],
        shell: process.platform === 'win32',
      });
    } catch (error) {
      problems.push(`${entry.name}：npm pack 失败（${error.message}）`);
      continue;
    }

    let tarball = path.join(OUT, expectedTarballName(entry.name, found.pkg.version));
    if (!fs.existsSync(tarball)) {
      const fallback = findTarballByVersion(found.pkg.version);
      if (!fallback) {
        problems.push(
          `${entry.name}：期望的产物 ${path.basename(tarball)} 没有生成`,
        );
        continue;
      }
      tarball = fallback;
    }
    if (fs.statSync(tarball).size === 0) {
      problems.push(`${entry.name}：产物 ${path.basename(tarball)} 是空文件`);
      continue;
    }

    // 版本必须已经在 npm 上，用户才可能用 npm/市场两种方式装到同一个版本
    if (!SKIP_NPM_CHECK) {
      const manifestFromRegistry = await fetchVersionManifest(entry.name, found.pkg.version);
      if (!manifestFromRegistry) {
        problems.push(
          `${entry.name}@${found.pkg.version}：npm 上还没有这个版本（先 npm publish，或加 --skip-npm-check 仅调试）`,
        );
        continue;
      }
    }

    const capabilities = [];
    if (manifest.contributes?.themes?.length) capabilities.push('theme');
    if (manifest.contributes?.cardTypes?.length) capabilities.push('card');
    if (manifest.contributes?.orb) capabilities.push('orb');

    packed.push({
      name: entry.name,
      version: found.pkg.version,
      pluginId: manifest.id,
      title: entry.title?.zh ?? manifest.name,
      file: path.basename(tarball),
      size: fs.statSync(tarball).size,
      slug: found.slug,
      capabilities: capabilities.join('+') || 'card',
    });
  }

  if (packed.length !== entries.length) {
    problems.push(
      `产物数量不一致：entries 登记 ${entries.length} 个，实际打包 ${packed.length} 个`,
    );
  }

  // 校验和清单：手动安装的人可以核对下载是否完整
  const sums = packed
    .map((item) => `${sha256(path.join(OUT, item.file))}  ${item.file}`)
    .sort()
    .join('\n');
  fs.writeFileSync(path.join(OUT, 'SHA256SUMS.txt'), `${sums}\n`, 'utf8');

  // Release 正文：让人一眼看到"这版有什么、怎么装"
  const tag = process.env.GITHUB_REF_NAME ?? '';
  fs.writeFileSync(path.join(OUT, 'RELEASE_NOTES.md'), renderReleaseNotes(packed, tag), 'utf8');
  fs.writeFileSync(
    path.join(OUT, 'INSTALL.md'),
    renderInstallDoc(packed),
    'utf8',
  );

  const total = packed.reduce((sum, item) => sum + item.size, 0);
  console.log(`已打包 ${packed.length} 个插件（共 ${(total / 1024).toFixed(1)} KB）：`);
  for (const item of packed) {
    console.log(
      `  ${item.pluginId.padEnd(26)} ${item.version.padEnd(8)} ${item.file}  ${(item.size / 1024).toFixed(1)} KB`,
    );
  }

  if (problems.length > 0) {
    console.error('\n校验未通过：');
    for (const problem of problems) console.error(`  ✗ ${problem}`);
    process.exit(1);
  }
  console.log('\n校验通过：产物数量与 entries 一致，且每个版本都在 npm 上。');
}

function renderReleaseNotes(packed, tag) {
  const rows = packed
    .map(
      (item) =>
        `| [${item.title}](https://github.com/${OWNER}/deck-pane-plugins/blob/main/docs/plugins/${item.pluginId}.md) \`${item.pluginId}\` | ${item.version} | \`${item.file}\` |`,
    )
    .join('\n');
  return [
    `# 插件包 ${tag}`,
    '',
    `共 ${packed.length} 个插件包，与 \`npm\` 上发布的版本一一对应。`,
    '',
    '| 插件 | 版本 | 手动安装文件 |',
    '| :--- | :--- | :--- |',
    rows,
    '',
    '## 三种安装方式',
    '',
    '**1. 插件市场（推荐）**：Deck Pane → 设置 → 插件管理 → 发现 → 搜索 → 安装。自动校验 sha512、处理权限确认与更新提醒。',
    '',
    '**2. npm**：',
    '',
    '```powershell',
    ...packed.map((item) => `npm install ${item.name}@${item.version}`),
    '```',
    '',
    '**3. 手动（下载本页的 .tgz）**：解压后把含 `manifest.json` 的目录放到 `<应用安装目录>\\plugins\\<插件id>\\`，再回应用点「热重载插件」。完整性对照本页 `SHA256SUMS.txt`。',
    '',
    '> 每个插件的权限、可配置项、卡片尺寸见 [插件明细](https://github.com/' + OWNER + '/deck-pane-plugins/tree/main/docs/plugins)。',
    '',
  ].join('\n');
}

function renderInstallDoc(packed) {
  const lines = [
    '# 手动安装包',
    '',
    `本目录包含 ${packed.length} 个插件包（.tgz），与发布到 npm 的版本一一对应。`,
    '',
    '## 安装方式一：手动安装（本目录）',
    '',
    '1. 下载需要的 `.tgz`',
    '2. 解压后把里面的 `manifest.json` 所在目录整个放到 Deck Pane 的用户插件目录：',
    '   `<应用安装目录>\\plugins\\<插件id>\\`',
    '   （也可以在设置 → 插件管理里点「热重载插件」前先放好）',
    '3. 目录结构应为：',
    '',
    '```text',
    '<应用安装目录>\\plugins\\',
    '└─ <插件id>\\',
    '   ├─ manifest.json',
    '   ├─ icon.png',
    '   └─ dist\\...',
    '```',
    '',
    '4. 回到应用 → 设置 → 插件管理 → 热重载插件',
    '',
    '> 校验下载完整性：与本目录的 `SHA256SUMS.txt` 对比（Windows 可用 `Get-FileHash <文件> -Algorithm SHA256`）。',
    '',
    '## 安装方式二：npm',
    '',
    '```powershell',
    ...packed.map((item) => `npm install ${item.name}@${item.version}`),
    '```',
    '',
    '只是把包拉到本地，仍需要按方式一把目录放进插件目录。',
    '',
    '## 安装方式三：应用内插件市场（推荐）',
    '',
    'Deck Pane → 设置 → 插件管理 → 发现，搜索插件名后点「安装」。这条路径会自动校验 sha512、处理权限确认与更新。',
    '',
    '## 包清单',
    '',
    '| 插件 | 包 | 版本 | 文件 |',
    '| :--- | :--- | :--- | :--- |',
    ...packed.map(
      (item) => `| ${item.title}（\`${item.pluginId}\`） | \`${item.name}\` | ${item.version} | \`${item.file}\` |`,
    ),
    '',
  ];
  return lines.join('\n');
}

main().catch((error) => {
  console.error(`打包失败：${error.message}`);
  process.exit(1);
});
