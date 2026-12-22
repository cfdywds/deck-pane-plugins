# 演示卡片（`custom.demo_card`）

> 最小可用示例：演示 sandbox 卡片、主题令牌与 storage 持久化。

| 项 | 值 |
| :--- | :--- |
| 插件 id | `custom.demo_card` |
| 版本 | 0.1.1 |
| npm 包 | [`@deckpane/demo-card`](https://www.npmjs.com/package/@deckpane/demo-card/v/0.1.1) |
| 作者 | Deck Pane |
| 标签 | dev、ui |
| 权限 | 无 |
| 能力 | 卡片 ×1 |

## 三种安装方式

### 1. 插件市场安装（推荐）

Deck Pane → 设置 → 插件管理 → 发现 → 搜索本插件名 → 点「安装」。

这条路会校验 sha512、处理权限确认，并在有新版本时提醒你（不会自动安装）。

### 2. npm 安装

```powershell
npm install @deckpane/demo-card@0.1.1
```

拉下来的是包内容（`manifest.json` / `dist/` / `icon.png`），把它整个放到用户插件目录即可：

```text
<应用安装目录>\plugins\custom.demo_card\
```

### 3. 手动安装（下载 tgz）

- 下载：[deckpane-demo-card-0.1.1.tgz](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest/download/deckpane-demo-card-0.1.1.tgz)
- 校验：见 [Release 页面](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest) 的 `SHA256SUMS.txt`

1. 解压 tgz，得到 `manifest.json` 所在目录
2. 整个目录放到 `<应用安装目录>\plugins\custom.demo_card\`
3. 应用 → 设置 → 插件管理 → 热重载插件

## 卡片

| 卡片类型 | 标题 | 默认尺寸 | 渲染 |
| :--- | :--- | :--- | :--- |
| `demo-card` | 演示卡片 | 304×288 | 沙箱 iframe |

### 可配置项

_这个插件没有可配置项。_

## 插件说明（包内 DETAIL.md）

# 演示卡片 / Demo Card

一句话说清这个插件解决什么问题。

## 它做什么

- 功能一
- 功能二

## 权限说明

当前声明权限：无。
如果后续需要权限，请在 `manifest.json` 的 `permissions` 里声明，并在这里说明用途（权限变化会让已装用户收到重新确认）。

## 安装

在 Deck Pane 里打开「插件 → 发现」，搜索「演示卡片」并安装；也可以直接安装 npm 包：

```powershell
npm view @deckpane/demo-card
```

## 卸载

在「设置 → 插件管理」里卸载。卸载会删除插件目录，卡片实例会显示为不可用，不会静默删除你的布局。

---

<!-- 本文件由 scripts/render-plugin-docs.mjs 生成，源文件在 plugins/demo-card/ -->
