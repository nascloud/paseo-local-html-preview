import { Platform } from "react-native";

// 128x128 WebP version of assets/icon.png (Option D: Obsidian Aurora)
const PLUGIN_TILE_DATA_URI =
  "data:image/webp;base64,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";

type StyleElement = { textContent: string; remove(): void };

declare const document: {
  createElement(tag: "style"): StyleElement;
  head: { appendChild(style: StyleElement): void };
};

/**
 * Paseo only renders native `icon` images for registry-listed plugins in Settings -> Plugins.
 * For local / direct-Git installs, replace only the single-letter fallback tile with our icon.
 */
export function installPluginListIcon(): (() => void) | undefined {
  if (Platform.OS !== "web" || typeof document === "undefined") return;

  const style = document.createElement("style");
  style.textContent = `
    [data-testid="plugin-row-paseo-local-html-preview"] > div:first-child {
      overflow: hidden;
    }
    [data-testid="plugin-row-paseo-local-html-preview"] > div:first-child > div[dir="auto"]:only-child {
      width: 100%;
      height: 100%;
      color: transparent;
      background: center / cover no-repeat url("${PLUGIN_TILE_DATA_URI}");
    }
  `;
  document.head.appendChild(style);
  return () => style.remove();
}
