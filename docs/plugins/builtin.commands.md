# 快捷 CLI 命令台（`builtin.commands`）

> 常用命令静默预览末尾 20 行输出，或一键在终端打开。

| 项 | 值 |
| :--- | :--- |
| 插件 id | `builtin.commands` |
| 版本 | 1.0.1 |
| npm 包 | [`@deckpane/plugin-commands`](https://www.npmjs.com/package/@deckpane/plugin-commands/v/1.0.1) |
| 作者 | Deck Pane |
| 标签 | tools、dev |
| 权限 | `shell.launch` |
| 能力 | 卡片 ×1 |

## 三种安装方式

### 1. 插件市场安装（推荐）

Deck Pane → 设置 → 插件管理 → 发现 → 搜索本插件名 → 点「安装」。

这条路会校验 sha512、处理权限确认，并在有新版本时提醒你（不会自动安装）。

### 2. npm 安装

```powershell
npm install @deckpane/plugin-commands@1.0.1
```

拉下来的是包内容（`manifest.json` / `dist/` / `icon.png`），把它整个放到用户插件目录即可：

```text
<应用安装目录>\plugins\builtin.commands\
```

### 3. 手动安装（下载 tgz）

- 下载：[deckpane-plugin-commands-1.0.1.tgz](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest/download/deckpane-plugin-commands-1.0.1.tgz)
- 校验：见 [Release 页面](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest) 的 `SHA256SUMS.txt`

1. 解压 tgz，得到 `manifest.json` 所在目录
2. 整个目录放到 `<应用安装目录>\plugins\builtin.commands\`
3. 应用 → 设置 → 插件管理 → 热重载插件

## 卡片

| 卡片类型 | 标题 | 默认尺寸 | 渲染 |
| :--- | :--- | :--- | :--- |
| `quick-commands` | 快捷命令台 | 304×280 | 沙箱 iframe |

### 可配置项

| 设置项 | 类型 | 默认值 | 可选值 |
| :--- | :--- | :--- | :--- |
| 默认工作目录 | string | `""` | - |
| 执行终端 | select | `"powershell"` | PowerShell（powershell）、PowerShell 7（pwsh）、CMD（cmd） |

## 插件说明（包内 DETAIL.md）

# 快捷命令台

常用命令静默预览末尾 20 行输出，或一键在终端打开。

---

<!-- 本文件由 scripts/render-plugin-docs.mjs 生成，源文件在 plugins/commands/ -->
