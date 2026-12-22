# 像素小搭子 · 硬件桌宠（`custom.pixel-buddy`）

> 随 CPU 与内存负载实时变换心情的像素桌宠，支持摸头互动、喝水打卡与成长升级。

| 项 | 值 |
| :--- | :--- |
| 插件 id | `custom.pixel-buddy` |
| 版本 | 1.0.1 |
| npm 包 | [`@deckpane/pixel-buddy`](https://www.npmjs.com/package/@deckpane/pixel-buddy/v/1.0.1) |
| 作者 | Deck Pane |
| 标签 | fun、usage |
| 权限 | `system.stats` |
| 能力 | 卡片 ×1 |

## 三种安装方式

### 1. 插件市场安装（推荐）

Deck Pane → 设置 → 插件管理 → 发现 → 搜索本插件名 → 点「安装」。

这条路会校验 sha512、处理权限确认，并在有新版本时提醒你（不会自动安装）。

### 2. npm 安装

```powershell
npm install @deckpane/pixel-buddy@1.0.1
```

拉下来的是包内容（`manifest.json` / `dist/` / `icon.png`），把它整个放到用户插件目录即可：

```text
<应用安装目录>\plugins\custom.pixel-buddy\
```

### 3. 手动安装（下载 tgz）

- 下载：[deckpane-pixel-buddy-1.0.1.tgz](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest/download/deckpane-pixel-buddy-1.0.1.tgz)
- 校验：见 [Release 页面](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest) 的 `SHA256SUMS.txt`

1. 解压 tgz，得到 `manifest.json` 所在目录
2. 整个目录放到 `<应用安装目录>\plugins\custom.pixel-buddy\`
3. 应用 → 设置 → 插件管理 → 热重载插件

## 卡片

| 卡片类型 | 标题 | 默认尺寸 | 渲染 |
| :--- | :--- | :--- | :--- |
| `pixel-buddy` | 像素小搭子 | 288×272 | 沙箱 iframe |

### 可配置项

| 设置项 | 类型 | 默认值 | 可选值 |
| :--- | :--- | :--- | :--- |
| 小搭子昵称 | string | `"小橘"` | - |
| 像素形态 | select | `"cat"` | 橘猫（暖萌）（cat）、柴犬（元气）（shiba）、赛博小机（极客）（bot）、森林史莱姆（治愈）（slime） |
| 每日喝水目标（杯） | number | `8` | - |
| 硬件感知间隔（秒） | number | `2` | - |

## 插件说明（包内 DETAIL.md）

# 像素小搭子 · 硬件桌宠

一只住在卡片里的像素宠物，会跟着你电脑的状态变化心情。

## 能做什么

- **跟着硬件变心情**：CPU 与内存占用越高，小搭子越蔫；负载降下来它会自己恢复精神（每 2 秒采样一次，可在卡片设置里改）。
- **摸头互动**：点它一下会晃脑袋，连点会害羞。
- **喝水打卡**：每天记几杯水，目标杯数可调（默认 8 杯）。
- **成长**：互动与打卡会攒经验，等级显示在卡片里。

## 设置项

| 设置 | 说明 | 默认 |
| :--- | :--- | :--- |
| 小搭子昵称 | 卡片里显示的称呼 | 小橘 |
| 像素形态 | 橘猫 / 柴犬 / 赛博小机 / 森林史莱姆 | 橘猫 |
| 每日喝水目标 | 以「杯」为单位 | 8 |
| 硬件感知间隔 | 采样 CPU/内存的秒数 | 2 |

## 权限

本插件只申请 `system.stats`（读取 CPU 与内存占用）。它**不联网、不读文件、不碰剪贴板**。

## 数据放在哪

昵称、形态、喝水记录与经验值都存在卡片自身的配置里，卸载插件不会清除，重装后自动恢复。

---

<!-- 本文件由 scripts/render-plugin-docs.mjs 生成，源文件在 plugins/pixel-buddy/ -->
