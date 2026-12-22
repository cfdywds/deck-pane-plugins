# Deck Pane Plugins

Deck Pane（桌面双态工作台）的**官方插件源码**与**插件市场索引**。

- 用户：Deck Pane 里的「插件 → 发现」页读的就是本仓库生成的 [`index/index.json`](index/index.json)。
- 插件作者：投稿方式见 [CONTRIBUTING.md](CONTRIBUTING.md)。
- 维护者（我自己）：新增官方插件、发布 npm 包、重建索引，看下面的流程。

插件本体放在**公共 npm registry**（`registry.npmjs.org`）。本仓库只保存三样东西：
源码、收录清单（`entries/`）、以及由清单生成的索引（`index/`）。

## 目录结构

```text
deck-pane-plugins/
├─ plugins/                  官方插件源码：每个子目录是一个独立的 npm 包（workspace）
│  └─ themes-atelier/
│     ├─ package.json        包名 @deckpane/themes-atelier、版本、files 白名单
│     ├─ manifest.json       Deck Pane 插件清单（apiVersion / id / contributes）
│     ├─ icon.png            128×128 方形图标，进市场卡片
│     ├─ DETAIL.md           市场详情页正文（Markdown）
│     ├─ screenshots/        1~8 张截图，随包发布
│     ├─ src/                源码（主题包可没有）
│     ├─ vite.config.mjs     卡片插件：打包成单文件 dist/index.html
│     ├─ themes/             主题包：tokens + css
│     └─ orb.html            悬浮球皮肤：HTML 模板 + orb.css + orb.tokens.json
├─ entries/                  收录清单，一个已收录插件一个 JSON 文件
├─ index/index.json          市场索引（机器生成，禁止手改）
├─ scripts/                  校验 / 生成索引 / 脚手架
├─ docs/index-format.md      索引格式说明（客户端按这个解析）
├─ docs/release-flow.md      发布与索引流程（tag 触发 / cron 兜底）
└─ .github/workflows/        PR 校验 + 每日追新版本 + Pages 部署
```

## 新增一个官方插件

目标：**每个插件在构建期就是一个独立的 npm 包**，可以单独发版、单独被市场收录，互相不依赖。

### 1. 生成骨架

```powershell
npm run new -- --name card-clock --kind card --title "极简时钟" --title-en "Minimal Clock"
```

`--kind` 取 `card`（有交互的沙箱卡片）或 `theme`（纯主题包，只有 tokens 与 CSS）。
脚手架会写好 `package.json`、`manifest.json`、入口文件、`icon.png` 占位图、`DETAIL.md`、`screenshots/` 说明。

### 2. 目录里必须有的东西

| 文件 | 必需 | 说明 |
| :--- | :--- | :--- |
| `package.json` | 是 | 包名、版本、`files` 白名单；**不含 `dependencies`**（见「不要做什么」） |
| `manifest.json` | 是 | Deck Pane 清单，`apiVersion` 必须是 `1.0`，`id` 全局唯一且不再更改 |
| `icon.png` | 是 | 128×128 方形位图，市场卡片用 |
| `DETAIL.md` | 是 | 详情页正文，一句话说清解决什么问题 + 权限说明 |
| `screenshots/` | 建议 | 1~8 张，随包发布，市场通过 CDN 直接取包内文件 |
| `dist/` 或 `themes/` 或 `orb.html` | 是 | 卡片打包产物 `dist/index.html`；主题包的 `themes/*.json` + `*.css`；悬浮球皮肤的 `orb.html` + `orb.css` + `orb.tokens.json` |

### 3. 本地开发

```powershell
npm install
npm run dev -w @deckpane/card-clock
```

卡片插件的 dev 与 build 都用 Vite，产物被压成**单个 HTML**（JS/CSS 全部内联），因为宿主的沙箱 iframe 只加载一个入口文件。

### 4. 发布到 npm

```powershell
npm run build -w @deckpane/card-clock      # 主题包没有这一步
npm publish -w @deckpane/card-clock --access public
```

发完先自查两件事，再提收录：`registry.npmjs.org/<包名>` 的 `dist-tags.latest` 等于你刚发的版本，且 `dist.tarball` 真能下载。
新包名发布后短时间内可能只挂了一个 `0.0.0-stage` 占位包，此时**装不上**，等一会儿再发布一次同一版本即可。

### 5. 写收录条目

在 `entries/` 下新建 `@deckpane__card-clock.json`（文件名 = 包名的 `/` 换成 `__`）：

```json
{
  "name": "@deckpane/card-clock",
  "npmMaintainer": "lylyuanliang",
  "repository": "https://github.com/lylyuanliang/deck-pane-plugins/tree/main/plugins/card-clock",
  "title": { "zh": "极简时钟", "en": "Minimal Clock" },
  "description": {
    "zh": "桌面放一只会呼吸的时钟，点一下切换 12/24 小时制。",
    "en": "A minimal clock that breathes; click to switch 12/24-hour time."
  },
  "tags": ["ui", "minimal"],
  "keywords": ["clock", "desktop"],
  "license": "MIT",
  "approvedFrom": "1.0.0",
  "updatePolicy": "auto-patch"
}
```

字段含义、以及哪些由 CI 自动校验，见 [CONTRIBUTING.md](CONTRIBUTING.md)。

### 6. 生成索引

```powershell
npm run check      # 校验所有条目 + 每个条目的包能否装上
npm run index      # 拉 registry 元数据，重建 index/index.json 与 PLUGINS.md
```

提交 PR 后 CI 会跑同一套脚本；合并到 `main` 后由 Action 重新生成索引并发布到 Pages。

## 常用命令

| 命令 | 作用 |
| :--- | :--- |
| `npm run new -- --name <目录名> --kind card\|theme` | 新建官方插件骨架 |
| `npm run check` | 校验 `entries/` 全部条目（不联网的部分） |
| `npm run index` | 联网重建索引与插件一览 |
| `npm run check:pending` | 首发前预检：包还没发布时把 registry 404 降级为警告 |
| `npm run index:offline` | 不联网，只按清单重建索引骨架（调试用） |
| `npm run build -w @deckpane/<包>` | 构建某个卡片插件 |
| `npm run publish:changed` | 对比 registry，列出「需要发布」的包（不发布） |
| `npm run publish:changed -- --yes` | 只发布本地版本领先于 registry 的包 |
| `npm publish -w @deckpane/<包> --access public` | 发布指定包 |

## 版本怎么管：没有「整仓版本号」

同一批构建 ≠ 同一批版本。每个插件用自己的 SemVer，互不牵连：

- `npm run build --workspaces` 一次把所有卡片插件都构建一遍（几秒到几十秒），**构建不产生版本**。
- 发布是逐包的：**只给改过的包升版本号并发出去**，没改的包不动、也不发。
- `npm run publish:changed` 用 registry 上的事实判定：本地版本 > registry 的 `latest` 才发；相等就跳过（npm 也不允许覆盖同一个版本）；**本地版本 < registry 就报错**——那说明你本地落后了，忘了 `git pull` 或版本号改小了。
- 共享代码（`packages/shared` 之类）改动时，要给受影响的每个包各升一次版本，一起发；这就是「一个改动，一批补丁版本」。
- `package.json` 的 `version` 必须与 `manifest.json` 的 `version` 相同，CI 会拦。

## 索引与发布

- 索引格式见 [docs/index-format.md](docs/index-format.md)。客户端只认 index/index.json 这一个文件，并在本地缓存 24 小时。
- 发布与部署的完整流程见 [docs/release-flow.md](docs/release-flow.md)：**包发布完再打 index-v* tag** 才会对外更新索引。
- 索引由 `entries/` + registry 元数据生成，**不手改**；`index.json` 里出现的每个版本号都是钉死的，客户端永远不会安装索引里没列出的版本。
- Pages 从 `main` 分支的 `index/` 目录发布，地址形如 `https://<用户名>.github.io/deck-pane-plugins/index.json`。

## 不要做什么

- **不要在插件包里写 `dependencies`**。宿主安装器只下载一个 tarball，不解析依赖树；多个插件共享的代码必须在**各自的构建期**打进产物里。
- **不要让两个更新节奏不同的功能共用一个包**。更新以包为单位，改了 A 就得重发整包，B 的版本也会跟着动，用户会看到 B 也可更新。
- **不要改已发布的版本号内容**。npm 不允许覆盖已发布版本；发错了用 `npm deprecate` 标记，不要 `unpublish`。
- **不要把凭据、内网地址、真实用户数据写进插件包**。CI 会扫，扫到直接拒。

## 许可

MIT，见 [LICENSE](LICENSE)。

<!-- install-methods:start -->

## 安装方式（三种，选一种即可）

| 方式 | 适合谁 | 怎么装 | 自动更新 | 完整性校验 |
| :--- | :--- | :--- | :--- | :--- |
| 插件市场（推荐） | 绝大多数用户 | Deck Pane → 设置 → 插件管理 → 发现 → 搜索 → 安装 | 有提醒，需手动点 | sha512 |
| npm | 开发者 | `npm install <包名>@<版本>`，再放进插件目录 | 无 | npm 自带 |
| 手动 tgz | 离线/内网 | 到 [Releases](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest) 下载 `.tgz`，解压后放进插件目录 | 无 | 对照 `SHA256SUMS.txt` |

插件目录是**应用安装目录下的 plugins**（三种方式都放这里；1.0.0 及以前在 %APPDATA%\deck-pane\plugins，升级后首次启动会自动迁移过来）：

```text
<应用安装目录>\plugins\
└─ <插件id>\          例：builtin.commands\
   ├─ manifest.json   ← 必需
   ├─ icon.png
   └─ dist\
```

放好后回应用 → 设置 → 插件管理 → 热重载插件（或重启）。

示例（快捷命令台）：

```powershell
npm install @deckpane/plugin-commands@1.0.1
# 手动：https://github.com/lylyuanliang/deck-pane-plugins/releases/latest/download/deckpane-plugin-commands-1.0.1.tgz
```

每个插件的版本、权限、可配置项与直链见下方明细或 [docs/install.md](docs/install.md)。

<!-- install-methods:end -->

<!-- plugins-docs:start -->

## 插件明细

| 插件 | 版本 | 安装方式 |
| :--- | :--- | :--- |
| [演示卡片](docs/plugins/custom.demo_card.md) `custom.demo_card` | 0.1.1 | [市场 / npm / 手动](docs/install.md) |
| [环形菜单悬浮球](docs/plugins/deckpane.orb-radial.md) `deckpane.orb-radial` | 1.0.0 | [市场 / npm / 手动](docs/install.md) |
| [像素小搭子 · 硬件桌宠](docs/plugins/custom.pixel-buddy.md) `custom.pixel-buddy` | 1.0.1 | [市场 / npm / 手动](docs/install.md) |
| [剪贴板历史](docs/plugins/builtin.clipboard.md) `builtin.clipboard` | 1.0.1 | [市场 / npm / 手动](docs/install.md) |
| [快捷命令台](docs/plugins/builtin.commands.md) `builtin.commands` | 1.0.1 | [市场 / npm / 手动](docs/install.md) |
| [系统监控与番茄钟](docs/plugins/builtin.monitor-pomodoro.md) `builtin.monitor-pomodoro` | 1.0.1 | [市场 / npm / 手动](docs/install.md) |
| [质感美学主题集](docs/plugins/custom.atelier-themes.md) `custom.atelier-themes` | 1.0.1 | [市场 / npm / 手动](docs/install.md) |

<!-- plugins-docs:end -->
