# Local HTML Preview

Adds a file panel for `.html` and `.htm` files that resolves relative local images, stylesheets, fonts, and media on disk and renders the page inside Paseo's `HtmlFrame`.

## How it works

1. The panel reads the HTML file through Paseo's `useFileText` handle and injects a lightweight runtime asset bridge into the document head.
2. When the page renders static or JavaScript-created `<img>` (including `srcset`), `<source>`, `<video>`, `<audio>`, `<link rel="stylesheet">`, inline `style` `url(...)`, or `<style>` `url(...)` elements with relative paths, the bridge requests the file over a daemon RPC in 1.5 MiB chunks and reconstructs a `blob:` URL inside the frame.
3. Calls to `navigator.clipboard.writeText` inside the preview are forwarded to Paseo's native clipboard helper, and the toolbar provides loading progress, expandable missing-asset diagnostics, Source/Preview switching, cache-clearing Refresh, and Open in browser.

## Setup

Requires Paseo `>=0.22.1` on Windows, macOS, or Linux with plugins enabled. No accounts, API keys, or external tools are required. After opening an `.html` file, select **Local HTML Preview** from the panel picker or **Settings → Chat & panes → Files** to make it the default viewer.

## Capabilities, data access, and limits

- Reads local files referenced by relative paths from the open HTML file's directory when their extension is on the static asset allowlist (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`, `.avif`, `.bmp`, `.ico`, `.css`, `.woff`, `.woff2`, `.ttf`, `.otf`, `.mp4`, `.webm`, `.mp3`, `.wav`, `.ogg`), up to 50 MiB per asset.
- Rejects URL schemes (`http:`, `https:`, `file:`, `data:`), absolute paths, UNC paths, and non-asset file types.
- Sends no data to external servers; all asset reads stay between the Paseo daemon and client.
- Because `HtmlFrame` runs in an opaque-origin sandbox, in-page `localStorage` does not persist after closing the tab; use **Open in browser** when persistent browser storage is needed.
