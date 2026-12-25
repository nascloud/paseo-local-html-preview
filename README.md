# Paseo Local HTML Preview

A Paseo plugin that previews local `.html` / `.htm` files with relative local images, media, stylesheets, clipboard support, and one-click open in your system browser.

为 Paseo 提供增强版**本地 HTML 预览**文件面板：自动加载本地相对路径图片、样式表与音视频，支持一键在系统默认浏览器中打开。

## Why this plugin exists

Paseo's built-in HTML preview loads raw HTML through a `data:text/html` iframe with `img-src data: blob:` and a 2 MiB URL limit in Electron, so relative local images fail to load.

This plugin registers a custom `addFilePanel` for `.html` and `.htm` files that renders inside Paseo's `<HtmlFrame>` (`srcDoc`) and bridges relative local assets over a daemon RPC in 1.5 MiB chunks.

## Installation / 安装方法

Requires **Paseo `>=0.22.1`** with plugins enabled (**Settings → Plugins → Enable plugins**).

### CLI 安装

```bash
paseo plugin add git:nascloud/paseo-local-html-preview
```

### Paseo 界面安装

1. 打开 **设置 → 插件（Settings → Plugins）**，确保已开启插件开关。
2. 点击安装插件，来源输入：
   ```text
   git:nascloud/paseo-local-html-preview
   ```

### 设为 `.html` 默认预览

- 打开任意 `.html` 文件时，在面板选择器中选 **本地 HTML 预览** 并勾选 **不再询问 / 始终使用**；
- 或右键已打开的 HTML 标签页 → **打开方式… → 本地 HTML 预览**；
- 或在 **设置 → 聊天与面板 → 文件（Settings → Chat & panes → Files）** 中修改默认面板。

## Update / 更新插件

```bash
paseo plugin update paseo-local-html-preview
```

## Features / 功能特性

- **Static & dynamic local images**：同时拦截静态 `<img src>` 与 JS 动态生成/切换的图片（如灯箱、数据驱动渲染页），自动处理 `?v=...` 查询参数、中文路径与 URL 编码。
- **Large image chunking**：服务端按 1.5 MiB 分块读取并传输（支持单文件最高 50 MiB），突破 2 MiB `data:` URL 与 4 MiB `postMessage` 限制。
- **Stylesheets & media**：同时支持相对路径 `<link rel="stylesheet">` 与 `<video>`/`<audio>`/`<source>`。
- **Clipboard bridge**：将页面内的 `navigator.clipboard.writeText` 桥接到 Paseo 原生剪贴板，审图页的「复制」按钮可直接生效。
- **Toolbar controls**：顶部提供本地资源加载进度、源码/预览切换、清缓存刷新、以及一键「浏览器打开」。

## Security & Limits / 安全与限制

- Only serves relative asset paths from the HTML file's directory with an explicit allowlist of static asset extensions (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`, `.avif`, `.bmp`, `.ico`, `.css`, `.woff`, `.woff2`, `.ttf`, `.otf`, `.mp4`, `.webm`, `.mp3`, `.wav`, `.ogg`).
- Rejects URL schemes (`http:`, `https:`, `file:`, `data:`), absolute paths, UNC paths, and non-asset files.
- Because Paseo's `HtmlFrame` runs in an opaque-origin sandbox, in-page `localStorage` does not persist across tab closes; use **浏览器打开 (Open in browser)** when persistent browser storage is needed.

## Development

```bash
npm run typecheck
npm test
```
