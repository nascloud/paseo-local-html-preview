# Local HTML Preview

Adds a file panel for `.html` and `.htm` files that resolves relative local images, media, and stylesheets on disk and renders the page inside Paseo's `HtmlFrame`.

## How it works

1. The file panel reads the HTML document through Paseo's `useFileText` handle and injects a lightweight in-frame asset bridge.
2. When the page renders static or JavaScript-created `<img>`, `<source>`, `<video>`, `<audio>`, or `<link rel="stylesheet">` elements with relative paths, the bridge requests the file over a daemon RPC in 1.5 MiB chunks and reconstructs a `blob:` URL inside the frame.
3. Calls to `navigator.clipboard.writeText` inside the preview are forwarded to Paseo's clipboard helper, and the toolbar provides Refresh, Source view, and Open in browser actions.

## Capabilities and limits

- Reads local image, stylesheet, font, and media assets referenced by relative paths from the HTML file's directory (up to 50 MiB per asset).
- Rejects absolute paths, URL schemes, and non-asset file extensions.
- Supports Windows, macOS, and Linux on Paseo `>=0.22.1`.
