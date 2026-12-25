# 本地 HTML 预览

为 `.html` 与 `.htm` 文件新增支持本地相对路径资源的文件预览面板，自动加载本地图片、样式表与音视频，并在 Paseo 的 `HtmlFrame` 中渲染页面。

## 工作原理

1. 文件面板通过 Paseo 的 `useFileText` 读取 HTML 文档，并向页面注入轻量运行时资源桥接脚本。
2. 当页面渲染静态或 JavaScript 动态生成的相对路径 `<img>`、`<source>`、`<video>`、`<audio>` 或 `<link rel="stylesheet">` 时，桥接脚本通过守护进程 RPC 以 1.5 MiB 分块读取本地文件，并在帧内组装为 `blob:` URL 渲染。
3. 页面内对 `navigator.clipboard.writeText` 的调用会转发给 Paseo 原生剪贴板能力；顶部工具栏同时提供源码切换、刷新重载以及系统浏览器打开功能。

## 能力与限制

- 仅读取 HTML 文件所在目录下相对路径引用的静态资源（图片、CSS、字体及音视频），单文件上限 50 MiB。
- 拒绝绝对路径、外部 URL 协议与非静态资源扩展名。
- 支持 Windows、macOS 与 Linux，要求 Paseo `>=0.22.1`。
