# 本地 HTML 预览

为 `.html` 与 `.htm` 文件提供增强预览面板，自动加载页面引用的本地相对路径图片、样式表、字体与音视频，并在 Paseo 的 `HtmlFrame` 中完整渲染。

## 工作原理

1. 面板通过 Paseo 的 `useFileText` 读取本地 HTML 文本，并在 `<head>` 顶部注入轻量运行时资源桥接脚本。
2. 当页面渲染静态或由 JavaScript 动态生成的相对路径 `<img>`（含 `srcset`）、`<source>`、`<video>`、`<audio>`、`<link rel="stylesheet">` 以及内联 `style` / `<style>` 中的 `url(...)` 时，桥接脚本通过守护进程 RPC 按 1.5 MiB 分块读取本地文件，并在帧内组装为 `blob:` URL 显示，页面卸载时自动释放对象 URL。
3. 页面内调用 `navigator.clipboard.writeText` 时会自动转发给 Paseo 原生剪贴板能力；顶部工具栏同时提供资源加载进度、可展开的缺失资源明细、源码/预览切换、清缓存刷新与一键系统浏览器打开。

## 使用前提

支持 Windows、macOS 与 Linux，要求 Paseo 版本 `>=0.22.1` 并开启插件开关；无需配置任何账号、密钥或额外依赖。安装后打开 `.html` 文件时选择 **本地 HTML 预览**（或到 **设置 → 聊天与面板 → 文件** 设为默认面板）即可使用。

## 能力、数据访问与限制

- 仅读取当前打开 HTML 所在目录下通过相对路径引用的静态资源，并受白名单扩展名限制（`.png`、`.jpg`、`.jpeg`、`.webp`、`.gif`、`.svg`、`.avif`、`.bmp`、`.ico`、`.css`、`.woff`、`.woff2`、`.ttf`、`.otf`、`.mp4`、`.webm`、`.mp3`、`.wav`、`.ogg`），单文件上限 50 MiB。
- 拒绝外部 URL 协议（`http:`/`https:`/`file:`/`data:`）、绝对路径、UNC 路径与非静态资源文件。
- 所有本地资源仅在 Paseo 守护进程与客户端之间传输，不向任何外部服务器发送数据。
- 由于 `HtmlFrame` 运行在匿名源沙箱中，页面内的 `localStorage` 不会在关闭标签页后持久化；如需长期保留网页本地状态，请点击工具栏中的 **浏览器打开**。
