# 插件市场索引格式（format 1）

客户端只读 `index/index.json` 一个文件，在本地缓存 24 小时后重新拉取。
这个文件**由脚本生成**（`npm run index`），不要手改。

## 顶层

```json
{
  "format": 1,
  "generatedAt": "2026-12-10T08:00:00.000Z",
  "generator": "deck-pane-plugins",
  "tags": [
    { "id": "theme", "title": { "zh": "主题与外观", "en": "Themes" } }
  ],
  "plugins": []
}
```

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `format` | `1` | 格式版本。不认识的字段客户端必须忽略，`format` 变大时旧客户端应拒绝解析并提示升级 |
| `generatedAt` | ISO 时间 | 生成时间。客户端用它显示「索引更新于」 |
| `tags` | 数组 | 标签受控词表与本地化标题，客户端据此渲染标签筛选（词表外标签原样展示） |
| `plugins` | 数组 | 已收录插件，见下 |

## plugins[] 条目

```json
{
  "name": "@deckpane/card-clock",
  "pluginId": "custom.card-clock",
  "title": { "zh": "极简时钟", "en": "Minimal Clock" },
  "description": { "zh": "……", "en": "……" },
  "author": "lylyuanliang",
  "repository": "https://github.com/lylyuanliang/deck-pane-plugins/tree/main/plugins/card-clock",
  "license": "MIT",
  "capabilities": ["card"],
  "tags": ["ui", "minimal"],
  "keywords": ["clock"],
  "icon": "icon.png",
  "screenshots": ["screenshots/1.png"],
  "apiVersion": "1.0",
  "permissions": [],
  "contributes": { "themes": 0, "cardTypes": 1, "orb": 0 },
  "hostRequires": ">=0.2.0 <0.3.0",
  "defaultVersion": "1.0.2",
  "versions": [
    {
      "version": "1.0.2",
      "publishedAt": "2026-12-09T18:22:10.000Z",
      "integrity": "sha512-…",
      "tarball": "https://registry.npmjs.org/@deckpane/card-clock/-/card-clock-1.0.2.tgz",
      "permissions": [],
      "deprecated": false
    }
  ],
  "yanked": false
}
```

| 字段 | 说明 |
| :--- | :--- |
| `name` | npm 包名，安装入口 |
| `pluginId` | 包内 `manifest.json` 的 `id`。**宿主用它做唯一键**：已安装、启用开关、升级、卸载都按它走，不是按包名 |
| `title` / `description` | 本地化展示文案，来自 `entries/` |
| `capabilities` | **能力**，由宿主从包内 `contributes` 推导（`theme` / `card` / `orb`），作者不能自述。决定装完去哪、是否进沙箱、卸载影响面 |
| `tags` | **标签**，作者填写、维护者可改，1~5 个。只用于搜索与筛选，不参与任何路由判断 |
| `placements` | **落位集合**（`right` / `left` / `auto`）。本版宿主只实现 `right`，未声明按 `auto` 处理；纯主题包 / 纯悬浮球皮肤为空数组 |
| `icon` / `screenshots` | **包内相对路径**。客户端按 `<CDN>/<name>@<version>/<path>` 取（默认 jsDelivr，失败回退 npmmirror 的文件服务），不依赖我们托管图片 |
| `apiVersion` | 包内清单的协议版本 |
| `permissions` | 该插件声明的权限**并集**，用于安装前提示 |
| `contributes` | 贡献点数量摘要（几个主题 / 几个卡片 / 是否有悬浮球皮肤），列表页不下载包就能显示 |
| `hostRequires` | 宿主版本区间（SemVer，需带显式预发布分支，例如 `>=0.2.0-rc.1 <0.3.0-0`） |
| `defaultVersion` | 推荐安装的版本，必须是 `versions` 里存在的、且与当前宿主兼容的最高版本 |
| `versions[]` | 已批准、可安装的版本，按 SemVer 降序。**客户端只允许安装这个列表里的版本** |
| `versions[].integrity` | registry 给出的 `dist.integrity`（sha512）。下载后必须校验，且必须与 registry 实时返回的一致 |
| `versions[].permissions` | 该版本自己的权限快照，用于发现「新版本扩大了权限」 |
| `yanked` | 下架标记。`true` 时客户端灰显并提示原因，但**不删除用户已装的副本** |

## 版本与收录规则

- 条目里的版本是**钉死**的：客户端永远不会安装索引里没列出的版本，也不会跟随 `dist-tags.latest`。
- 版本被收录的条件：`>= approvedFrom`、发布时间满 24 小时、`updatePolicy` 允许（`auto-patch` 只看 patch，`auto-minor` 看 minor，`manual` 必须人工）。
- 出现以下情况时该版本**不收录**并转人工：新增权限、`major` 版本、包名或维护者变更。
- 作者 `deprecate` 或撤回的版本从列表里移除；已安装用户下次打开时看到「该版本已不可用」。

## 兼容性

- 客户端遇到不认识的字段**必须忽略**，不得因为多了一个字段就报错——索引会先于客户端升级。
- `format` 不是 `1` 时：客户端停止解析，提示「插件市场需要更新应用」。
