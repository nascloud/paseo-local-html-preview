<p align="center">
  <img src="assets/icon.png" alt="Local HTML Preview Icon" width="84" height="84" />
</p>

<h1 align="center">Paseo Local HTML Preview（本地 HTML 预览）</h1>

<p align="center">
  在 Paseo 中直接预览本地 <code>.html</code> / <code>.htm</code> 网页，完整加载本地相对路径图片、样式表与音视频，支持剪贴板复制与一键系统浏览器打开。
</p>

---

## 为什么需要这个插件？

Paseo 内置的 HTML 预览通过 `data:text/html` iframe 加载纯文本 HTML，并附带严格 CSP（`img-src data: blob:`、`base-uri 'none'`）以及 Electron 端 2 MiB `data:` URL 上限，导致本地 HTML 里所有相对路径图片（如 `./images/a.png` 或 JS 动态生成的图片列表）都会裂图。

本插件通过注册自定义 `addFilePanel` 文件面板，在 Paseo 的 `<HtmlFrame>`（`srcDoc` 模式，不受 2 MiB `data:` URL 限制）中渲染网页，并通过守护进程分块 RPC 将本地静态资源无缝桥接为 `blob:` URL，让本地审图页、数据报告、原型页都能直接在 Paseo 内流畅查看。

---

## 核心功能

| 能力 | 说明 |
| :--- | :--- |
| **静态 + 动态本地图片** | 同时支持 HTML 静态 `<img src>`、`srcset` 与 JS 动态生成/灯箱切换的图片；自动处理中文路径、空格、`%20` 编码及 `?v=...` 防缓存参数 |
| **样式表与背景图** | 自动加载相对路径 `<link rel="stylesheet">`、`<style>` 及内联 `style="background-image: url(...)"` 中的本地资源（支持外部 CSS 内的 `../` 相对路径） |
| **音视频资源** | 支持 `<video>`（含 `poster`）、`<audio>`、`<source>` 相对路径媒体文件 |
| **大图分块传输** | 服务端按 **1.5 MiB** 分块读取并通过 `postMessage` 拼装为 `blob:` URL（支持单文件最高 **50 MiB**），页面卸载时自动 `revokeObjectURL` 释放内存 |
| **剪贴板桥接** | 将页面内的 `navigator.clipboard.writeText` 转发到 Paseo 原生剪贴板，审图页/报告页中的「一键复制」按钮可直接使用 |
| **顶部工具栏** | 实时显示资源加载数量与文件大小；若有缺失图片，点击黄色状态条可展开查看具体缺失路径；提供 **源码/预览切换**、**清缓存刷新**、**一键浏览器打开** |

---

## 快速安装

要求：**Paseo `>= 0.22.1`**（支持 Windows / macOS / Linux），且已在 **设置 → 插件（Settings → Plugins）** 中开启插件开关。  
本插件**零第三方运行时依赖**，安装后开箱即用，无需 `npm install` 或手动构建。

### 方法一：命令行安装（推荐）

```bash
paseo plugin add git:nascloud/paseo-local-html-preview
```

### 方法二：在 Paseo 界面安装

1. 打开 Paseo **设置 → 插件（Settings → Plugins）**，确认已启用插件。
2. 点击安装插件，来源填写：
   ```text
   git:nascloud/paseo-local-html-preview
   ```

### 设为 `.html` 默认预览面板

- **首次打开**：直接点击任意 `.html` 文件，在弹出的面板选择框中选 **本地 HTML 预览**，并勾选 **不再询问 / 始终使用**。
- **已打开的标签页**：右键标签页（或点标签菜单）→ **打开方式…（Open with…）→ 本地 HTML 预览**。
- **全局设置**：进入 **设置 → 聊天与面板 → 文件（Settings → Chat & panes → Files）**，将 `.html` 默认面板切为 **本地 HTML 预览**。

---

## 更新与卸载

```bash
# 更新到最新版本
paseo plugin update paseo-local-html-preview

# 查看运行状态与日志
paseo plugin ls paseo-local-html-preview
paseo plugin logs paseo-local-html-preview

# 卸载插件
paseo plugin remove paseo-local-html-preview
```

---

## 安全边界与常见问题（FAQ）

### 1. 插件会读取哪些本地文件？是否安全？
服务端 RPC 实施了严格的静态资源白名单校验：
- 仅允许从当前打开的 `.html`/`.htm` 文件所在目录按**相对路径**解析；
- 仅允许读取静态资源扩展名（`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`, `.avif`, `.bmp`, `.ico`, `.css`, `.woff`, `.woff2`, `.ttf`, `.otf`, `.mp4`, `.webm`, `.mp3`, `.wav`, `.ogg`），单文件上限 50 MiB；
- 拒绝任何外部协议（`http:`, `https:`, `file:`, `data:`）、绝对路径、UNC 路径以及 `.env`/代码/脚本等非静态资源文件；
- 所有数据仅在本地 Paseo 守护进程与客户端之间流转，不向任何外部服务器上传。

### 2. 为什么网页里的 `localStorage` 关掉标签页后没有保留？
Paseo 的 `<HtmlFrame>` 运行在匿名源沙箱（`sandbox="allow-scripts"`）中，`localStorage` 为内存临时态。如果你的审图页或工具页需要跨会话长期保留本地勾选记录，直接点击工具栏右上角 **「浏览器打开」** 即可一键在系统默认浏览器中打开原文件。

### 3. 本地图片更新后，页面还是旧图怎么办？
点击工具栏中的 **「刷新」** 按钮即可清空本面板的图片缓存并重新从磁盘读取最新图片。

---

## 本地开发与自测

```bash
npm install
npm run typecheck
npm test
```

本地调试安装与热重载：

```bash
paseo plugin install /absolute/path/to/paseo-local-html-preview
paseo plugin reload paseo-local-html-preview
```
