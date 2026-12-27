// 由 entries/ + npm registry 生成 index/index.json 与 PLUGINS.md
//
// 用法：
//   node scripts/generate-index.mjs            # 联网，重建索引
//   node scripts/generate-index.mjs --offline  # 不联网，沿用上次索引里的版本信息（调试/CI 对比用）

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CAPABILITY_IDS, LIMITS, TAG_VOCABULARY } from './lib/catalog.mjs';
import { loadEntries, validateEntry } from './lib/entries.mjs';
import { validateManifest } from './lib/manifest.mjs';
import {
  compareVersions,
  downloadTarball,
  fetchPackumentResilient,
  fetchVersionManifest,
  synthesizePackument,
  parseVersion,
  readPackage,
  readTarGz,
  verifyIntegrity,
} from './lib/registry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OFFLINE = process.argv.includes('--offline');
// 默认对「发布不满 24 小时」的版本按兵不动；维护者自己首发时可用 --allow-fresh 立刻收录。
// 每日 Action 不带这个参数，保证第三方的新版本始终有 24 小时观察期。
const ALLOW_FRESH = process.argv.includes('--allow-fresh');
const OUT_INDEX = path.join(ROOT, 'index', 'index.json');
const OUT_LIST = path.join(ROOT, 'PLUGINS.md');

const previous = readJson(OUT_INDEX) ?? { plugins: [] };

/** 读取本地官方插件目录的包名 → 版本映射（用于提醒「仓库已改版本但忘了 npm publish」） */
function loadLocalPluginVersions() {
  const map = new Map();
  const pluginsDir = path.join(ROOT, 'plugins');
  if (!fs.existsSync(pluginsDir)) return map;
  for (const dir of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const pkg = readJson(path.join(pluginsDir, dir.name, 'package.json'));
    if (pkg?.name && parseVersion(pkg.version)) {
      map.set(pkg.name, pkg.version);
    }
  }
  return map;
}

const localPluginVersions = loadLocalPluginVersions();

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** 挑出所有「已批准 + 满 24 小时 + 策略允许」的版本，按 SemVer 降序 */
function selectVersions(entry, packument) {
  const now = Date.now();
  const candidates = Object.keys(packument.versions || {})
    .filter((version) => {
      if (!parseVersion(version)) return false;
      if (compareVersions(version, entry.approvedFrom) < 0) return false;
      if (packument.versions[version].deprecated) return false;

      // 人工审定的起点版本（approvedFrom）豁免 24 小时门槛：
      // 24 小时是给「后续自动收录的新版本」留观察期，首发本身已经过人工审核。
      if (version === entry.approvedFrom) return true;

      const publishedAt = Date.parse(packument.time?.[version] ?? '');
      const timeUnknown = !Number.isFinite(publishedAt);
      // 拿不到发布时间（abbr 降级）时按“刚发布”处理：只有 --allow-fresh 才收录
      if (timeUnknown && !ALLOW_FRESH) return false;
      if (!timeUnknown && !ALLOW_FRESH && now - publishedAt < LIMITS.publishDelayMs) return false;
      return true;
    })
    .sort((a, b) => compareVersions(b, a));

  // updatePolicy 只约束「自动收录新版本」；已收录过的版本不再回退
  const known = new Set((previous.plugins.find((p) => p.name === entry.name)?.versions ?? []).map((v) => v.version));
  return candidates.filter((version) => {
    if (known.has(version)) return true;
    const change = bumpTypeAgainstBaseline(entry.approvedFrom, version);
    if (entry.updatePolicy === 'manual') return false;
    if (entry.updatePolicy === 'auto-patch') return change === 'patch';
    if (entry.updatePolicy === 'auto-minor') return change === 'patch' || change === 'minor';
    return false;
  });
}

function bumpTypeAgainstBaseline(baseline, version) {
  const a = parseVersion(baseline);
  const b = parseVersion(version);
  if (!a || !b) return 'unknown';
  if (b.major !== a.major) return 'major';
  if (b.minor !== a.minor) return 'minor';
  return 'patch';
}

async function buildPlugin(entry, previousPlugin) {
  const versions = [];
  let manifestSummary = null;
  let probes = 0;
  let hostRequires = entry.hostRequires ?? '*';

  if (OFFLINE) {
    const cached = previousPlugin?.versions ?? [];
    versions.push(...cached);
    manifestSummary = previousPlugin?.pluginId
      ? {
          id: previousPlugin.pluginId,
          apiVersion: previousPlugin.apiVersion,
          permissions: previousPlugin.permissions ?? [],
          contributes: previousPlugin.contributes ?? { themes: 0, cardTypes: 0 },
          hasBusContract: previousPlugin.hasBusContract === true,
        }
      : null;
  } else {
    // 新包首发时包文档会被 CDN 缓存住 404（单版本接口却已可查）：
    // 补一层兜底，按条目声明的版本问单版本接口并合成最小包文档，
    // 否则刚发布的插件会被静默漏出索引。
    let packument;
    try {
      packument = await fetchPackumentResilient(entry.name);
    } catch (error) {
      const fallbackVersion = entry.defaultVersion ?? entry.pendingVersion ?? null;
      const versionManifest = fallbackVersion
        ? await fetchVersionManifest(entry.name, fallbackVersion)
        : null;
      if (!versionManifest) throw error;
      console.warn(
        `注意 ${entry.name}：包文档尚未传播，改用单版本接口（${fallbackVersion}）`,
      );
      packument = synthesizePackument(entry.name, versionManifest);
      // 合成文档拿不到 maintainers，保留条目声明的维护者以免校验空跑
      packument.maintainers = [{ name: entry.npmMaintainer }];
    }

    const maintainers = (packument.maintainers || []).map((m) => m.name);
    if (!maintainers.includes(entry.npmMaintainer)) {
      throw new Error(`registry maintainers 不含 ${entry.npmMaintainer}（当前：${maintainers.join(', ') || '空'}）`);
    }

    const selected = selectVersions(entry, packument);
    // 防呆告警：明确打印被策略/冷却期跳过的更新版本，以及仓库版本 > npm 版本（忘了 npm publish）
    const registryVersions = Object.keys(packument.versions || {})
      .filter((v) => parseVersion(v) && !packument.versions[v].deprecated)
      .sort((a, b) => compareVersions(b, a));
    const latestRegistry = registryVersions[0] ?? null;
    const localVersion = localPluginVersions.get(entry.name) ?? null;
    if (localVersion && latestRegistry && compareVersions(localVersion, latestRegistry) > 0) {
      console.warn(
        `警告 ${entry.name}: 仓库版本 ${localVersion} 高于 npm 最新版本 ${latestRegistry}，请确认是否已执行 npm publish`,
      );
    }
    const skippedNewer = registryVersions.filter(
      (v) => compareVersions(v, entry.approvedFrom) > 0 && !selected.includes(v),
    );
    if (skippedNewer.length > 0) {
      const topSkipped = skippedNewer[0];
      const change = bumpTypeAgainstBaseline(entry.approvedFrom, topSkipped);
      const policyAllowed =
        (entry.updatePolicy === 'auto-patch' && change === 'patch') ||
        (entry.updatePolicy === 'auto-minor' && (change === 'patch' || change === 'minor'));
      if (!policyAllowed) {
        console.warn(
          `警告 ${entry.name}: npm 已有 ${topSkipped}（相对 approvedFrom=${entry.approvedFrom} 为 ${change} 升级），受 updatePolicy=${entry.updatePolicy} 拦截未收录；如需收录请更新 entries/ 中的 approvedFrom`,
        );
      } else {
        console.warn(
          `提示 ${entry.name}: npm 已有 ${topSkipped}，因未满 24 小时观察期暂缓收录（可等待定时任务或手动触发 allow_fresh）`,
        );
      }
    }

    for (const version of selected) {
      const dist = packument.versions[version].dist ?? {};
      if (!dist.tarball || !dist.integrity) continue;

      const record = {
        version,
        publishedAt: Number.isFinite(Date.parse(packument.time?.[version] ?? '')) ? new Date(Date.parse(packument.time[version])).toISOString() : null,
        integrity: dist.integrity,
        tarball: dist.tarball,
        deprecated: Boolean(packument.versions[version].deprecated),
      };

      // 只对前几个版本下载 tarball 读 manifest，避免每天跑出几十次下载
      if (probes < LIMITS.maxVersionProbes) {
        probes += 1;
        try {
          const buf = await downloadTarball(dist.tarball);
          verifyIntegrity(buf, dist.integrity);
          const pkg = readPackage(readTarGz(buf));
          const result = validateManifest(pkg.manifest);
          if (result.errors.length) {
            console.warn(`跳过 ${entry.name}@${version}：manifest 不合法（${result.errors[0]}）`);
            continue;
          }
          record.permissions = result.summary.permissions;
          record.pluginId = result.summary.id;
          if (!manifestSummary) {
            manifestSummary = result.summary;
            // 若条目未显式指定 hostRequires，自动从 manifest.minAppVersion 推导 >=x.y.z
            const rawMinApp = typeof pkg.manifest.minAppVersion === 'string'
              ? pkg.manifest.minAppVersion.trim()
              : '';
            if (!entry.hostRequires && rawMinApp && parseVersion(rawMinApp)) {
              hostRequires = `>=${rawMinApp}`;
            }
          }
        } catch (error) {
          console.warn(`跳过 ${entry.name}@${version}：${error.message}`);
          continue;
        }
      }

      versions.push(record);
    }
  }

  if (!manufacturable(entry, versions, manifestSummary)) return null;

  const defaultVersion = versions[0]?.version ?? null;

  return {
    name: entry.name,
    pluginId: manifestSummary?.id ?? previousPlugin?.pluginId ?? null,
    // 标题以包内 manifest.name 为准：市场展示与"已安装"列表同源，避免同一个插件两个名字
    // （entry.title 是投稿时写的，可能和包内不一致；manifest 读不到时才回落）
    title: manifestSummary?.name
      ? { ...(entry.title ?? {}), zh: manifestSummary.name }
      : entry.title,
    description: entry.description,
    author: entry.author ?? entry.npmMaintainer,
    maintainer: entry.npmMaintainer,
    repository: entry.repository,
    license: entry.license,
    tags: entry.tags,
    keywords: entry.keywords,
    icon: 'icon.png',
    screenshots: Array.isArray(entry.screenshots) ? entry.screenshots : [],
    capabilities: capabilitiesOf(manifestSummary ?? previousPlugin),
    placements: placementsOf(manifestSummary ?? previousPlugin),
    apiVersion: manifestSummary?.apiVersion ?? previousPlugin?.apiVersion ?? '1.0',
    permissions: manifestSummary?.permissions ?? previousPlugin?.permissions ?? [],
    contributes: manifestSummary?.contributes ?? previousPlugin?.contributes ?? { themes: 0, cardTypes: 0 },
    hasBusContract: manifestSummary?.hasBusContract ?? previousPlugin?.hasBusContract ?? false,
    hostRequires,
    defaultVersion,
    versions,
    yanked: entry.yanked === true,
    yankedReason: entry.yanked === true ? entry.yankedReason : undefined,
  };
}

/**
 * 能力由 contributes 推导，作者无法自述：
 * themes → theme；cardTypes → card；orb → orb（可叠加）。
 */
function capabilitiesOf(summary) {
  if (!summary?.contributes) return [];
  const { themes = 0, cardTypes = 0, orb = 0 } = summary.contributes;
  const caps = [];
  if (themes > 0 && CAPABILITY_IDS.includes('theme')) caps.push('theme');
  if (cardTypes > 0 && CAPABILITY_IDS.includes('card')) caps.push('card');
  if (orb > 0 && CAPABILITY_IDS.includes('orb')) caps.push('orb');
  return caps;
}

/** 落位集合：本版宿主只实现 right，未声明按 auto（宿主当 right 处理） */
function placementsOf(summary) {
  // 纯主题包 / 纯悬浮球皮肤没有卡片，落位无意义
  if (!summary?.contributes?.cardTypes) return [];
  const declared = Array.isArray(summary.placements) ? summary.placements : [];
  if (declared.length === 0) return ['auto'];
  return [...new Set(declared)].sort();
}

function manufacturable(entry, versions, summary) {
  if (entry.yanked === true) return true;
  if (!versions.length) {
    console.warn(`跳过 ${entry.name}：没有可收录的版本（检查 approvedFrom / updatePolicy / 发布时间是否满 24 小时）`);
    return false;
  }
  if (!summary) {
    console.warn(`跳过 ${entry.name}：拿不到包内 manifest 摘要`);
    return false;
  }
  return true;
}

// CI 里把"跳过"变成 GitHub 注释：否则 job 是绿的，没人会去翻日志
const skipped = [];
function reportSkip(message) {
  skipped.push(message);
  console.warn(message);
  if (process.env.GITHUB_ACTIONS === 'true') {
    console.log(`::warning title=条目被跳过::${message}`);
  }
}

async function main() {
  const plugins = [];
  for (const { file, entry, parseError } of loadEntries(ROOT)) {
    if (parseError) {
      console.warn(`跳过 ${file}：JSON 解析失败`);
      continue;
    }
    const previousPlugin = previous.plugins.find((p) => p.name === entry.name);
    try {
      const built = await buildPlugin(entry, previousPlugin);
      if (built) plugins.push(built);
    } catch (error) {
      console.warn(`跳过 ${entry.name}：${error.message}`);
    }
  }

  plugins.sort((a, b) => a.name.localeCompare(b.name));

  const index = {
    format: 1,
    generatedAt: new Date().toISOString(),
    generator: 'deck-pane-plugins',
    tags: TAG_VOCABULARY,
    plugins,
  };

  // 内容没变就不动 generatedAt：否则每日 Action 会天天制造一个只改时间戳的提交
  const sameAsBefore =
    Boolean(previous.generatedAt) &&
    JSON.stringify({ ...index, generatedAt: null }) === JSON.stringify({ ...previous, generatedAt: null });
  if (sameAsBefore) index.generatedAt = previous.generatedAt;

  fs.mkdirSync(path.dirname(OUT_INDEX), { recursive: true });
  fs.writeFileSync(OUT_INDEX, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
  fs.writeFileSync(OUT_LIST, renderPluginList(plugins), 'utf8');

  console.log(`索引已生成：${plugins.length} 个插件 → index/index.json、PLUGINS.md`);
  if (OFFLINE) console.log('（--offline：版本信息沿用上一次索引，未访问 registry）');
}

/** 生成人看的插件一览，README 里引用它 */
function renderPluginList(plugins) {
  const head = [
    '# 插件一览',
    '',
    '> 本文件由 `npm run index` 生成，请勿手改。市场索引见 [index/index.json](index/index.json)。',
    '',
  ];
  if (!plugins.length) {
    return [...head, '（暂无收录插件）', ''].join('\n');
  }

  const lines = ['| 插件 | 能力 | 标签 | 版本 | 说明 | npm 包 |', '| :--- | :--- | :--- | :--- | :--- | :--- |'];
  for (const plugin of plugins) {
    const status = plugin.yanked ? '（已下架）' : '';
    const desc = String(plugin.description?.zh ?? '').replace(/\|/g, '\\|');
    const caps = (plugin.capabilities ?? []).join(' / ') || '-';
    const tags = (plugin.tags ?? []).join('、') || '-';
    lines.push(
      `| ${plugin.title?.zh ?? plugin.name}${status} | ${caps} | ${tags} | ${plugin.defaultVersion ?? '-'} | ${desc} | \`${plugin.name}\` |`,
    );
  }
  return [...head, ...lines, ''].join('\n');
}

await main();