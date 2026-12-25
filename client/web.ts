import { Platform } from "react-native";

const PLUGIN_TILE_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
  "<defs>",
  '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">',
  '<stop offset="0%" stop-color="#1E293B"/>',
  '<stop offset="100%" stop-color="#0F172A"/>',
  "</linearGradient>",
  '<linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">',
  '<stop offset="0%" stop-color="#38BDF8"/>',
  '<stop offset="100%" stop-color="#F59E0B"/>',
  "</linearGradient>",
  "</defs>",
  '<rect width="64" height="64" fill="url(#bg)"/>',
  '<rect x="10" y="19" width="38" height="31" rx="5" fill="#F8FAFC"/>',
  '<path d="M10 24a5 5 0 0 1 5-5h28a5 5 0 0 1 5 5v2H10z" fill="#E2E8F0"/>',
  '<path d="M23 32l-6 6 6 6M35 32l6 6-6 6M31 30l-4 16" fill="none" stroke="#0EA5E9" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>',
  '<rect x="32" y="12" width="24" height="19" rx="4.5" fill="url(#sky)"/>',
  '<circle cx="48.5" cy="18.5" r="3" fill="#FEF08A"/>',
  '<path d="M33.5 29.5l7-8.5 5 5.5 3-3.2 6 6.2z" fill="#F59E0B"/>',
  '<path d="M40.5 29.5l6.5-7 7.5 7z" fill="#0284C7"/>',
  "</svg>",
].join("");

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
      background: center / cover no-repeat url("data:image/svg+xml,${encodeURIComponent(PLUGIN_TILE_SVG)}");
    }
  `;
  document.head.appendChild(style);
  return () => style.remove();
}
