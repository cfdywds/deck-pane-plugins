// 校验 entries/ 全部条目；加 --network 时顺带验证包在 registry 上真的能装
//
// 用法：
//   node scripts/check-entries.mjs              # 离线校验（PR 默认跑这个）
//   node scripts/check-entries.mjs --network    # 联网校验包、权限与体积

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { LIMITS } from './lib/catalog.mjs';
import { loadEntries, validateEntry } from './lib/entries.mjs';
import { validateManifest } from './lib/manifest.mjs';
import {
  compareVersions,
  downloadTarball,
  fetchPackumentResilient,
  parseVersion,
  readPackage,
  readTarGz,
  verifyIntegrity,
} from './lib/registry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const USE_NETWORK = args.has('--network');
// 包还没发布时（首发前的本地预检），把 registry 404 降级成警告而不是硬失败
const ALLOW_UNPUBLISHED = args.has('--allow-unpublished');

const errors = [];
const warnings = [];
const rows = [];

/** 包内不允许出现的文件，命中即拒 */
const FORBIDDEN_PATH = /(^package\/node_modules\/)|(^package\/\.env)|(\.pem$)|(\.key$)|(\.p12$)|(^package\/\.git\/)/i;
/** 凭据外传的粗筛（只在文本文件里找，误报可人工排除） */
const SECRET_HINTS = [/BEGIN [A-Z ]*PRIVATE KEY/, /\bapi[_-]?key\s*[:=]\s*['"][A-Za-z0-9_\-]{16,}/i, /\bpassword\s*[:=]\s*['"][^'"]{8,}['"]/i];

async function checkPackage(entry) {
  const packument = await fetchPackumentResilient(entry.name);
  const maintainers = (packument.maintainers || []).map((m) => m.name);
  if (!maintainers.includes(entry.npmMaintainer)) {
    errors.push(`${entry.name}: registry 的 maintainers 是 [${maintainers.join(', ')}]，不含 ${entry.npmMaintainer}`);
    return;
  }

  const versions = Object.keys(packument.versions || {})
    .filter((v) => parseVersion(v))
    .sort((a, b) => compareVersions(b, a));
  if (!versions.length) {
    errors.push(`${entry.name}: registry 上没有任何合法版本`);
    return;
  }
  if (!versions.includes(entry.approvedFrom)) {
    warnings.push(`${entry.name}: approvedFrom=${entry.approvedFrom} 在当前 registry 版本列表里找不到`);
  }

  // 挑一个代表版本做深度校验：优先正式版里最高的，否则最高预发布版
  const target = versions.find((v) => !parseVersion(v).pre) ?? versions[0];
  const dist = packument.versions[target].dist || {};
  if (!dist.tarball || !dist.integrity) {
    errors.push(`${entry.name}@${target}: 缺少 dist.tarball 或 dist.integrity`);
    return;
  }

  const buf = await downloadTarball(dist.tarball);
  verifyIntegrity(buf, dist.integrity);

  const files = readTarGz(buf);
  for (const filePath of files.keys()) {
    if (FORBIDDEN_PATH.test(filePath)) {
      errors.push(`${entry.name}@${target}: 包含禁止发布的文件 ${filePath}`);
      break;
    }
  }
  for (const [filePath, content] of files) {
    if (!/\.(js|mjs|cjs|ts|tsx|jsx|html|json|css|md|txt|yml|yaml)$/i.test(filePath)) continue;
    if (content.length > 512 * 1024) continue;
    const text = content.toString('utf8');
    if (SECRET_HINTS.some((re) => re.test(text))) {
      warnings.push(`${entry.name}@${target}: ${filePath} 里疑似有凭据，需要人工确认`);
    }
  }

  const pkg = readPackage(files);
  if (pkg.unpackedBytes > LIMITS.maxUnpackedBytes) {
    errors.push(`${entry.name}@${target}: 解压后 ${(pkg.unpackedBytes / 1048576).toFixed(1)} MB，超过上限`);
  }
  if (!pkg.hasImage) {
    warnings.push(`${entry.name}@${target}: 包里没有 icon.png/jpg/webp，市场卡片会没有图标`);
  }
  if (pkg.pkgJson.dependencies && Object.keys(pkg.pkgJson.dependencies).length > 0) {
    errors.push(`${entry.name}@${target}: 包内声明了 dependencies，宿主安装器不解析依赖树`);
  }

  const manifestResult = validateManifest(pkg.manifest);
  for (const message of manifestResult.errors) errors.push(`${entry.name}@${target}: manifest ${message}`);

  rows.push([entry.name, target, manifestResult.summary?.id ?? '-', maintainers.length, `${(pkg.unpackedBytes / 1024).toFixed(0)} KB`]);
}

/**
 * 悬浮球皮肤资源自检：模板/样式/令牌必须存在且进 files 白名单；
 * 模板里不允许出现 <script> / on* / <iframe> 等宿主会剥离的内容。
 */
const ORB_FORBIDDEN_IN_HTML = [
  [/<script\b/i, '<script>'],
  [/<iframe\b/i, '<iframe>'],
  [/<object\b/i, '<object>'],
  [/<embed\b/i, '<embed>'],
  [/\son[a-z]+\s*=/i, 'on* 事件属性'],
];

function checkOrbContribution(slug, orb, shipped) {
  if (!orb || typeof orb !== 'object' || Array.isArray(orb)) return;
  const pluginRoot = path.join(ROOT, 'plugins', slug);
  for (const key of ['entry', 'css', 'tokens']) {
    const rel = orb[key];
    if (typeof rel !== 'string' || !rel.trim()) continue;
    if (!shipped.some((item) => rel === item || rel.startsWith(`${item}/`))) {
      errors.push(`plugins/${slug}: files 没包含 ${rel}，悬浮球资源不会进 npm 包`);
    }
    if (!fs.existsSync(path.join(pluginRoot, rel))) {
      errors.push(`plugins/${slug}: manifest 引用的 ${rel} 不存在`);
    }
  }

  if (typeof orb.entry !== 'string' || !orb.entry.trim()) return;
  const entryPath = path.join(pluginRoot, orb.entry);
  if (!fs.existsSync(entryPath)) return;
  const html = fs.readFileSync(entryPath, 'utf8');
  // 注释里可能提到 <script> 等字样，扫描前先去掉注释
  const markup = html.replace(/<!--[\s\S]*?-->/g, '');
  for (const [pattern, label] of ORB_FORBIDDEN_IN_HTML) {
    if (pattern.test(markup)) {
      errors.push(`plugins/${slug}: ${orb.entry} 含 ${label}，宿主会剥离；悬浮球皮肤只能 HTML + CSS`);
    }
  }
  if (!markup.includes('data-orb')) {
    errors.push(`plugins/${slug}: ${orb.entry} 没有任何 data-orb 绑定，宿主无法挂行为`);
  }
  if (!/<template[^>]*data-orb-repeat="pages"/i.test(markup)) {
    errors.push(`plugins/${slug}: ${orb.entry} 必须用 <template data-orb-repeat="pages"> 声明页卡模板`);
  }
}

async function main() {
  const loaded = loadEntries(ROOT);
  if (loaded.length === 0) {
    console.log('entries/ 下暂无条目（下划线开头的示例文件会被跳过）。');
  }

  const seen = new Map();
  const entryByName = new Map();
  for (const { file, filePath, entry, parseError } of loaded) {
    if (parseError) {
      errors.push(`${file}: JSON 解析失败 —— ${parseError}`);
      continue;
    }
    const checked = validateEntry(entry, filePath);
    for (const message of checked.errors) errors.push(`${file}: ${message}`);
    for (const message of checked.warnings) warnings.push(`${file}: ${message}`);

    if (seen.has(entry.name)) {
      errors.push(`${file}: 包名与 ${seen.get(entry.name)} 重复`);
    }
    seen.set(entry.name, file);
    if (entry.name) {
      entryByName.set(entry.name, { file, entry });
    }

    if (USE_NETWORK) {
      try {
        await checkPackage(entry);
      } catch (error) {
        // 首发前的本地预检：包里还没发布，404 只算待发布，不当作失败
        if (ALLOW_UNPUBLISHED && /HTTP 404/.test(String(error.message))) {
          warnings.push(`${file}: ${error.message}（--allow-unpublished，视为待发布）`);
        } else {
          errors.push(`${file}: ${error.message}`);
        }
      }
    }
  }

  // 官方插件目录也要自检：每个 plugins/*/ 都必须是合法包，且最好已收录
  const pluginsDir = path.join(ROOT, 'plugins');
  for (const dir of fs.existsSync(pluginsDir) ? fs.readdirSync(pluginsDir, { withFileTypes: true }) : []) {
    if (!dir.isDirectory()) continue;
    const manifestPath = path.join(pluginsDir, dir.name, 'manifest.json');
    const pkgPath = path.join(pluginsDir, dir.name, 'package.json');
    if (!fs.existsSync(manifestPath) || !fs.existsSync(pkgPath)) {
      warnings.push(`plugins/${dir.name}: 缺少 package.json 或 manifest.json`);
      continue;
    }
    const pkgJson = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    for (const message of validateManifest(manifest).errors) {
      errors.push(`plugins/${dir.name}: manifest ${message}`);
    }

    // 版本必须两边一致：registry 上的包版本与宿主认的清单版本不能各说各话
    if (pkgJson.version !== manifest.version) {
      errors.push(
        `plugins/${dir.name}: package.json 版本 ${pkgJson.version} 与 manifest 版本 ${manifest.version} 不一致`,
      );
    }

    // files 白名单漏了东西，npm 包里就会真的少文件——构建能过、发布后却加载不了
    const shipped = Array.isArray(pkgJson.files) ? pkgJson.files : [];
    for (const required of ['manifest.json', 'icon.png', 'DETAIL.md']) {
      if (!shipped.includes(required)) {
        errors.push(`plugins/${dir.name}: package.json 的 files 缺少 ${required}，发布出去的包里不会带上它`);
      }
    }

    const contributes = manifest.contributes || {};
    for (const theme of contributes.themes || []) {
      for (const key of ['tokens', 'css']) {
        const rel = theme?.[key];
        if (!rel) continue;
        if (!shipped.some((item) => rel === item || rel.startsWith(`${item}/`))) {
          errors.push(`plugins/${dir.name}: files 没包含 ${rel}，主题资源不会进 npm 包`);
        }
        if (!fs.existsSync(path.join(pluginsDir, dir.name, rel))) {
          errors.push(`plugins/${dir.name}: manifest 引用的 ${rel} 不存在`);
        }
      }
    }
    for (const card of contributes.cardTypes || []) {
      const entry = card?.entry;
      if (!entry) continue;
      if (!shipped.some((item) => entry === item || entry.startsWith(`${item}/`))) {
        errors.push(`plugins/${dir.name}: files 没包含 ${entry}，构建产物不会进 npm 包`);
      }
      if (!fs.existsSync(path.join(pluginsDir, dir.name, entry))) {
        warnings.push(`plugins/${dir.name}: ${entry} 还不存在（先跑 npm run build -w ${pkgJson.name}）`);
      }
    }
    checkOrbContribution(dir.name, contributes.orb, shipped);

    if (!fs.existsSync(path.join(pluginsDir, dir.name, 'icon.png'))) {
      warnings.push(`plugins/${dir.name}: 缺少 icon.png`);
    }
    if (pkgJson.name && !seen.has(pkgJson.name)) {
      warnings.push(`plugins/${dir.name}: 包 ${pkgJson.name} 还没有对应的 entries/ 条目（官方插件也要被收录才能进市场）`);
    }
    // 防呆校验：检查官方插件仓库版本与 entries/*.json 的 approvedFrom / updatePolicy 是否匹配
    const matched = pkgJson.name ? entryByName.get(pkgJson.name) : null;
    if (matched && parseVersion(pkgJson.version) && parseVersion(matched.entry.approvedFrom)) {
      const cmp = compareVersions(pkgJson.version, matched.entry.approvedFrom);
      if (cmp > 0) {
        const base = parseVersion(matched.entry.approvedFrom);
        const cur = parseVersion(pkgJson.version);
        const bump = cur.major !== base.major ? 'major' : cur.minor !== base.minor ? 'minor' : 'patch';
        const policy = matched.entry.updatePolicy;
        const blocked =
          policy === 'manual' ||
          (policy === 'auto-patch' && bump !== 'patch') ||
          (policy === 'auto-minor' && bump === 'major');
        if (blocked) {
          errors.push(
            `plugins/${dir.name}: 仓库版本 ${pkgJson.version} 高于 approvedFrom=${matched.entry.approvedFrom}（${bump} 升级），但 updatePolicy=${policy} 不会自动收录；请同步更新 entries/${matched.file} 的 approvedFrom 为 "${pkgJson.version}"`,
          );
        } else {
          warnings.push(
            `plugins/${dir.name}: 仓库版本 ${pkgJson.version} 高于 approvedFrom=${matched.entry.approvedFrom}（${bump} 升级，策略 ${policy}）；发布到 npm 后需等待 24 小时观察期（或手动触发 allow_fresh）`,
          );
        }
      }
    }
    if (
      typeof manifest.minAppVersion === 'string' &&
      manifest.minAppVersion.trim() &&
      !parseVersion(manifest.minAppVersion.trim())
    ) {
      errors.push(
        `plugins/${dir.name}: manifest.minAppVersion "${manifest.minAppVersion}" 不是合法 SemVer`,
      );
    }
    if (pkgJson.dependencies && Object.keys(pkgJson.dependencies).length > 0) {
      errors.push(`plugins/${dir.name}: 包内不允许声明 dependencies（宿主不解析依赖树）`);
    }
  }

  report();
}

function report() {
  if (rows.length) {
    console.log('\n联网校验过的包：');
    for (const row of rows) console.log(`  ${row.join('  |  ')}`);
  }
  for (const message of warnings) console.warn(`警告: ${message}`);
  if (errors.length) {
    console.error(`\n失败（${errors.length} 项）：`);
    for (const message of errors) console.error(`  ✗ ${message}`);
    process.exitCode = 1;
    return;
  }
  const scope = rows.length ? `${rows.length} 个包` : 'entries 与 plugins';
  console.log(`\n通过：${scope} 检查无错误，${warnings.length} 条警告。`);
}

await main();
