# 安装方式总览

三种方式装出来的是同一份插件，区别只在"谁负责校验与更新"。

| 方式 | 适合谁 | 自动更新 | 完整性校验 | 权限确认 |
| :--- | :--- | :--- | :--- | :--- |
| 插件市场 | 绝大多数用户 | 有提醒，需手动点 | sha512 | 有 |
| npm | 开发者 | 无 | npm 自带 | 无 |
| 手动 tgz | 离线/内网环境 | 无 | 对照 SHA256SUMS | 无 |

## 插件市场（推荐）

Deck Pane → 设置 → 插件管理 → 发现 → 搜索 → 安装。

## npm

```powershell
npm install @deckpane/demo-card@0.1.1
npm install @deckpane/orb-radial@1.0.0
npm install @deckpane/pixel-buddy@1.0.1
npm install @deckpane/plugin-clipboard@1.0.1
npm install @deckpane/plugin-commands@1.0.1
npm install @deckpane/plugin-monitor-pomodoro@1.0.1
npm install @deckpane/themes-atelier@1.0.1
```

装完把包目录放进 `<应用安装目录>\plugins\<插件id>\`（与市场安装同一位置；1.0.0 及以前在 `%APPDATA%\deck-pane\plugins`，升级后首次启动会自动迁移）。

## 手动安装

到 [Releases](https://github.com/lylyuanliang/deck-pane-plugins/releases/latest) 下载对应的 `.tgz`，解压后把含 `manifest.json` 的目录放进插件目录，然后点「热重载插件」。

校验下载完整性：

```powershell
Get-FileHash .\deckpane-plugin-commands-1.0.1.tgz -Algorithm SHA256
# 与 Release 里的 SHA256SUMS.txt 对比
```

### 插件目录结构

```text
<应用安装目录>\plugins\
└─ <插件id>\
   ├─ manifest.json   ← 必需
   ├─ icon.png        ← 可选，市场列表用
   └─ dist\            ← 沙箱卡片的入口 html
```

## 各插件明细

| 插件 | 说明 |
| :--- | :--- |
| [演示卡片](plugins/custom.demo_card.md) | 最小可用示例：演示 sandbox 卡片、主题令牌与 storage 持久化。 |
| [环形菜单悬浮球](plugins/deckpane.orb-radial.md) | 五个动作散开成环、右侧堆叠工作区页卡的悬浮球皮肤，跟随明暗主题与卡片透明度。 |
| [像素小搭子 · 硬件桌宠](plugins/custom.pixel-buddy.md) | 随 CPU 与内存负载实时变换心情的像素桌宠，支持摸头互动、喝水打卡与成长升级。 |
| [剪贴板历史](plugins/builtin.clipboard.md) | 文本与图片历史管理、关键字搜索、星标置顶与自动配额清理。 |
| [快捷命令台](plugins/builtin.commands.md) | 常用命令静默预览末尾 20 行输出，或一键在终端打开。 |
| [系统监控与番茄钟](plugins/builtin.monitor-pomodoro.md) | CPU 与内存占用监控，外加 25 分钟沉浸式专注计时。 |
| [质感美学主题集](plugins/custom.atelier-themes.md) | 四套质感主题：暖纸奶油、深海午夜、赛博霓虹、复古琥珀终端。 |
