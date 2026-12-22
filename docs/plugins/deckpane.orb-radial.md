# 环形菜单悬浮球（`deckpane.orb-radial`）

> 五个动作散开成环、右侧堆叠工作区页卡的悬浮球皮肤，跟随明暗主题与卡片透明度。

| 项 | 值 |
| :--- | :--- |
| 插件 id | `deckpane.orb-radial` |
| 版本 | 1.0.0 |
| npm 包 | [`@deckpane/orb-radial`](https://www.npmjs.com/package/@deckpane/orb-radial/v/1.0.0) |
| 作者 | Deck Pane |
| 标签 | theme、ui、minimal |
| 权限 | 无 |
| 能力 | 悬浮球 ×1 |

## 三种安装方式

### 1. 插件市场安装（推荐）

Deck Pane → 设置 → 插件管理 → 发现 → 搜索本插件名 → 点「安装」。

这条路会校验 sha512、处理权限确认，并在有新版本时提醒你（不会自动安装）。

### 2. npm 安装

```powershell
npm install @deckpane/orb-radial@1.0.0
```

拉下来的是包内容（`manifest.json` / `dist/` / `icon.png`），把它整个放到用户插件目录即可：

```text
<应用安装目录>\plugins\deckpane.orb-radial\
```

### 3. 手动安装（下载 tgz）

- 下载：[deckpane-orb-radial-1.0.0.tgz](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest/download/deckpane-orb-radial-1.0.0.tgz)
- 校验：见 [Release 页面](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest) 的 `SHA256SUMS.txt`

1. 解压 tgz，得到 `manifest.json` 所在目录
2. 整个目录放到 `<应用安装目录>\plugins\deckpane.orb-radial\`
3. 应用 → 设置 → 插件管理 → 热重载插件

## 悬浮球皮肤

纯 HTML + CSS 皮肤，行为由宿主按绑定挂载（不支持 JavaScript）。

| 项 | 值 |
| :--- | :--- |
| 皮肤 id | `deckpane.orb-radial` |
| 名称 | 环形菜单悬浮球 |
| HTML 模板 | `orb.html` |
| 样式 | `orb.css` |
| 令牌 | `orb.tokens.json` |

## 插件说明（包内 DETAIL.md）

# 环形菜单悬浮球 / Radial Orb Menu

把 Deck Pane 原来的环形菜单悬浮球（宿主旧样式 `radial-stack`）做成可安装的皮肤：球体周围散开五个动作按钮，右侧展开堆叠的工作区页卡面板，球下方显示当前页名与页码点。

> 本插件是**纯 HTML + CSS 皮肤**，不含任何脚本。行为（拖拽、展开收起、切页、增删页、执行动作）全部由 Deck Pane 宿主提供。

## 它做什么

- 悬停 / 聚焦球体：五个动作按钮从球心沿环形散开，右侧页卡面板展开；
- 拖动球体：由宿主移动并记住位置（本皮肤只负责外观）；
- 页卡面板：页码计数、上一页 / 下一页、页卡堆叠、缩略图、页名、底部新增 / 删除页；
- 收起态：球下方显示当前页名与可点击页码点，球体右上角显示 `当前页/总页数` 徽标。

## 五个动作

| 动作 id | 中文名 | 环形角度 | 图标 |
| :--- | :--- | :--- | :--- |
| `new-card` | 新建卡片 | -90°（正上） | `plus` |
| `align-desktop` | 重排紧凑布局 | -18° | `grid` |
| `open-settings` | 设置与插件中心 | 54° | `gear` |
| `toggle-hide-all` | 隐藏卡片显示桌面 | 126° | `eye` |
| `cycle-theme` | 切换主题外观 | 198° | `theme` |

动作的中文名与图标都来自宿主注入的值节点（`data-orb-value="action-label"` / `"icon"`），插件里没有写死文案；宿主修改文案或图标后皮肤自动跟随。

## 页面卡字段

页卡来自 `<template data-orb-repeat="pages">`，宿主按实际页数克隆并写入状态：

| 字段 | 绑定 | 说明 |
| :--- | :--- | :--- |
| 序号 | `data-orb-value="page-index" data-format="padded"` | 两位序号，如 `01` |
| 当前页对勾 | `data-orb-state="current"` + CSS | 宿主标记，皮肤显示 ✓ |
| 自动标记 | `data-orb-state="auto"` + CSS | 超出显式页数的自动生成页显示「自动」 |
| 缩略图 | `data-orb-value="thumbnail" data-variant="layout"` | 宿主注入页内卡片布局缩略 SVG |
| 页名 | `data-orb-value="page-name"` | 已重命名的名字或「工作区 0N」 |
| 卡片数 | `data-orb-value="card-count" data-page="current" data-suffix=" 张卡片"` | 面板头部下方的一行摘要 |

面板计数用 `current-page` / `page-count`；球体徽标用 `page-badge`。宿主只给页卡写 `data-orb-state`（`current` / `auto` / `idle`）与 `data-page`，不计算堆叠位移；皮肤按 `data-page` 排静态扇形并把当前页提到最前（宿主未来若内联写 `transform / opacity / z-index`，以内联值为准）。

## 可配置的 CSS 变量

### 主题令牌（推荐在主题或本包 `orb.tokens.json` 里覆盖）

| 变量 | 默认 | 作用 |
| :--- | :--- | :--- |
| `--td-orb-ring-glow` | `rgb(var(--td-accent-rgb) / 0.36)` | 展开时装饰圆环的颜色，随主题强调色走 |

颜色一律取自 `--td-*` 系统令牌（`--td-accent`、`--td-card-rgb`、`--td-card-border`、`--td-item-bg`、`--td-scrim-rgb`、`--td-modal-alpha` 等），因此明暗主题、卡片透明度滑块都会同步生效。

### 皮肤局部变量（在设置页的额外 CSS 或用 `:root` 覆盖）

| 变量 | 默认 | 作用 |
| :--- | :--- | :--- |
| `--orb-radial-ball-size` | `52px` | 球体直径 |
| `--orb-radial-action-size` | `36px` | 动作按钮直径 |
| `--orb-radial-ring-gap` | `64px` | 五个动作散开的半径 |
| `--orb-radial-panel-gap` | `60px` | 球体右缘到面板左缘的距离 |
| `--orb-radial-panel-top` | `-76px` | 面板顶部相对球心的偏移 |
| `--orb-radial-panel-width` | `228px` | 面板宽度 |
| `--orb-radial-panel-radius` | `18px` | 面板圆角 |
| `--orb-radial-stage-height` | `108px` | 页卡堆叠区高度 |
| `--orb-radial-page-width` | `138px` | 单张页卡宽度 |
| `--orb-radial-page-height` | `102px` | 单张页卡高度 |
| `--orb-radial-actions-pad` | 收起 `0` / 展开 `84px` | 动作容器命中盒的外扩半径（展开时覆盖整圈按钮，收起时收回） |

位置由宿主决定：宿主在 `xPct/yPct` 的固定定位容器里挂根节点，皮肤只负责把 52×52 锚点盒 `translate(-50%, -50%)` 居中，不写 `position: fixed`。

## 宿主集成约定（实现方注意）

- **根节点与定位**：宿主把 `td-orb-skin-deckpane-orb-radial` 挂在自己位于 `xPct/yPct` 的定位容器内的根节点上，皮肤模板的根节点也带同名类；皮肤对嵌套同名节点做了几何重置（`position: static` + 100% 占满），只由宿主那一层负责居中。宿主不要给两层都加 `transform: translate(-50%, -50%)`。
- **展开态**：宿主在根节点写 `data-orb-open="true|false"` 并切换面板的 `hidden` 属性；皮肤尊重 `hidden`（真正 `display: none`），避免收起后仍留下命中矩形。若宿主不给状态，皮肤退回 `:hover` / `:focus-within` 推断；`data-orb-open="false"` 优先级最高，可在光标仍停留时强制收起。`is-open` 类也兼容。
- **动作命中盒**：`data-orb="actions"` 容器在展开时用 `--orb-radial-actions-pad` 外扩到 220×220（按钮位置不变），保证五个环形按钮都在宿主上报的命中区域内；收起时收回 52×52，不会挡住桌面点击。
- **pager 只有一个容器**：`data-orb="pager"` 包住头部（上一页/下一页）与底部（新增/删除），四个按钮都是它的后代，宿主一次 `querySelectorAll` 即可挂全；容器本身用 `display: contents`，不参与布局。
- **页码点**：宿主渲染 `<button data-orb-dot aria-current="page">`；皮肤按 `aria-current="page"` 高亮当前点（也兼容 `aria-selected="true"` / `data-active="true"`）。
- **热区桥**：`__bridge` 只在展开时接管指针事件，避免鼠标从球体移向面板时穿过空隙导致收起；它不是绑定节点，宿主计算命中矩形时忽略。
- **页卡堆叠**：宿主给每个克隆节点写 `data-page` 与 `data-orb-state`，皮肤按 `data-page` 排静态扇形、当前页置顶；若宿主之后补上按页序的内联 `transform / opacity / z-index`，内联值优先，皮肤不用改。

## 限制

- **不支持 JavaScript**：模板里的 `<script>`、`on*` 事件属性会被宿主剥离，皮肤不能自己处理点击或读写状态；
- **不支持 `<iframe>` / `<object>` / `<embed>`**：命中区域只认 DOM 矩形，嵌入文档会产生点击死区；
- **资源必须放在包内**：CSS 里禁止 `@import`、外链 `url(http…)`，所有图片/字体随包分发；
- 不能新增交互类型：可用的行为只有 `data-orb` 绑定表里的那些，其他交互要等宿主扩展绑定名。

## 安装

在 Deck Pane 里打开「设置 → 插件管理 → 发现」，搜索「环形菜单悬浮球」并安装；装好后在启动器外观里选择「环形菜单悬浮球」。

也可以手动安装 npm 包：

```powershell
npm view @deckpane/orb-radial
```

## 卸载

在「设置 → 插件管理」里卸载；若当前正在使用该皮肤，宿主会回退到内置悬浮球样式。

---

<!-- 本文件由 scripts/render-plugin-docs.mjs 生成，源文件在 plugins/orb-radial/ -->
