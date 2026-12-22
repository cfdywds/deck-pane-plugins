# 质感美学主题集（`custom.atelier-themes`）

> 四套质感主题：暖纸奶油、深海午夜、赛博霓虹、复古琥珀终端。

| 项 | 值 |
| :--- | :--- |
| 插件 id | `custom.atelier-themes` |
| 版本 | 1.0.1 |
| npm 包 | [`@deckpane/themes-atelier`](https://www.npmjs.com/package/@deckpane/themes-atelier/v/1.0.1) |
| 作者 | Deck Pane |
| 标签 | theme、dark、minimal |
| 权限 | 无 |
| 能力 | 主题 ×4 |

## 三种安装方式

### 1. 插件市场安装（推荐）

Deck Pane → 设置 → 插件管理 → 发现 → 搜索本插件名 → 点「安装」。

这条路会校验 sha512、处理权限确认，并在有新版本时提醒你（不会自动安装）。

### 2. npm 安装

```powershell
npm install @deckpane/themes-atelier@1.0.1
```

拉下来的是包内容（`manifest.json` / `dist/` / `icon.png`），把它整个放到用户插件目录即可：

```text
<应用安装目录>\plugins\custom.atelier-themes\
```

### 3. 手动安装（下载 tgz）

- 下载：[deckpane-themes-atelier-1.0.1.tgz](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest/download/deckpane-themes-atelier-1.0.1.tgz)
- 校验：见 [Release 页面](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest) 的 `SHA256SUMS.txt`

1. 解压 tgz，得到 `manifest.json` 所在目录
2. 整个目录放到 `<应用安装目录>\plugins\custom.atelier-themes\`
3. 应用 → 设置 → 插件管理 → 热重载插件

## 主题

| 主题 | 名称 |
| :--- | :--- |
| `warm-sage-paper` | 暖纸奶油 · 鼠尾草森系 |
| `midnight-aurora` | 深海午夜 · 极光暗色 |
| `cyber-neon-carbon` | 赛博霓虹 · 微光暗黑 |
| `retro-amber-terminal` | 复古琥珀 · 终端极客 |

## 插件说明（包内 DETAIL.md）

# 质感美学主题集 / Atelier Themes

一句话说清这个插件解决什么问题。

## 它做什么

- 功能一
- 功能二

## 权限说明

当前声明权限：无。
如果后续需要权限，请在 `manifest.json` 的 `permissions` 里声明，并在这里说明用途（权限变化会让已装用户收到重新确认）。

## 安装

在 Deck Pane 里打开「插件 → 发现」，搜索「质感美学主题集」并安装；也可以直接安装 npm 包：

```powershell
npm view @deckpane/themes-atelier
```

## 卸载

在「设置 → 插件管理」里卸载。卸载会删除插件目录，卡片实例会显示为不可用，不会静默删除你的布局。

---

<!-- 本文件由 scripts/render-plugin-docs.mjs 生成，源文件在 plugins/themes-atelier/ -->
