# 系统监控与番茄钟（`builtin.monitor-pomodoro`）

> CPU 与内存占用监控，外加 25 分钟沉浸式专注计时。

| 项 | 值 |
| :--- | :--- |
| 插件 id | `builtin.monitor-pomodoro` |
| 版本 | 1.0.1 |
| npm 包 | [`@deckpane/plugin-monitor-pomodoro`](https://www.npmjs.com/package/@deckpane/plugin-monitor-pomodoro/v/1.0.1) |
| 作者 | Deck Pane |
| 标签 | tools、usage |
| 权限 | `system.stats` |
| 能力 | 卡片 ×2 |

## 三种安装方式

### 1. 插件市场安装（推荐）

Deck Pane → 设置 → 插件管理 → 发现 → 搜索本插件名 → 点「安装」。

这条路会校验 sha512、处理权限确认，并在有新版本时提醒你（不会自动安装）。

### 2. npm 安装

```powershell
npm install @deckpane/plugin-monitor-pomodoro@1.0.1
```

拉下来的是包内容（`manifest.json` / `dist/` / `icon.png`），把它整个放到用户插件目录即可：

```text
<应用安装目录>\plugins\builtin.monitor-pomodoro\
```

### 3. 手动安装（下载 tgz）

- 下载：[deckpane-plugin-monitor-pomodoro-1.0.1.tgz](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest/download/deckpane-plugin-monitor-pomodoro-1.0.1.tgz)
- 校验：见 [Release 页面](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest) 的 `SHA256SUMS.txt`

1. 解压 tgz，得到 `manifest.json` 所在目录
2. 整个目录放到 `<应用安装目录>\plugins\builtin.monitor-pomodoro\`
3. 应用 → 设置 → 插件管理 → 热重载插件

## 卡片

| 卡片类型 | 标题 | 默认尺寸 | 渲染 |
| :--- | :--- | :--- | :--- |
| `system-monitor` | 系统资源监控 | 280×220 | 沙箱 iframe |
| `pomodoro-timer` | 番茄专注时钟 | 260×260 | 沙箱 iframe |

### 可配置项

| 设置项 | 类型 | 默认值 | 可选值 |
| :--- | :--- | :--- | :--- |
| 刷新间隔（秒） | number | `2` | - |

## 插件说明（包内 DETAIL.md）

# 系统监控与番茄钟

CPU 与内存占用监控，外加 25 分钟沉浸式专注计时。

---

<!-- 本文件由 scripts/render-plugin-docs.mjs 生成，源文件在 plugins/monitor-pomodoro/ -->
