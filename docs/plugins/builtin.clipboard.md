# 剪贴板历史速览卡（`builtin.clipboard`）

> 文本与图片历史管理、关键字搜索、星标置顶与自动配额清理。

| 项 | 值 |
| :--- | :--- |
| 插件 id | `builtin.clipboard` |
| 版本 | 1.0.1 |
| npm 包 | [`@deckpane/plugin-clipboard`](https://www.npmjs.com/package/@deckpane/plugin-clipboard/v/1.0.1) |
| 作者 | Deck Pane |
| 标签 | tools、usage |
| 权限 | `clipboard.read`、`clipboard.write`、`fs.read` |
| 能力 | 卡片 ×1 |

## 三种安装方式

### 1. 插件市场安装（推荐）

Deck Pane → 设置 → 插件管理 → 发现 → 搜索本插件名 → 点「安装」。

这条路会校验 sha512、处理权限确认，并在有新版本时提醒你（不会自动安装）。

### 2. npm 安装

```powershell
npm install @deckpane/plugin-clipboard@1.0.1
```

拉下来的是包内容（`manifest.json` / `dist/` / `icon.png`），把它整个放到用户插件目录即可：

```text
<应用安装目录>\plugins\builtin.clipboard\
```

### 3. 手动安装（下载 tgz）

- 下载：[deckpane-plugin-clipboard-1.0.1.tgz](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest/download/deckpane-plugin-clipboard-1.0.1.tgz)
- 校验：见 [Release 页面](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest) 的 `SHA256SUMS.txt`

1. 解压 tgz，得到 `manifest.json` 所在目录
2. 整个目录放到 `<应用安装目录>\plugins\builtin.clipboard\`
3. 应用 → 设置 → 插件管理 → 热重载插件

## 卡片

| 卡片类型 | 标题 | 默认尺寸 | 渲染 |
| :--- | :--- | :--- | :--- |
| `clipboard-history` | 剪贴板历史 | 280×260 | 沙箱 iframe |

### 可配置项

| 设置项 | 类型 | 默认值 | 可选值 |
| :--- | :--- | :--- | :--- |
| 文本保留上限 | number | `200` | - |
| 图片保留上限 | number | `30` | - |

## 插件说明（包内 DETAIL.md）

# 剪贴板历史

文本与图片历史管理、关键字搜索、星标置顶与自动配额清理。

---

<!-- 本文件由 scripts/render-plugin-docs.mjs 生成，源文件在 plugins/clipboard/ -->
