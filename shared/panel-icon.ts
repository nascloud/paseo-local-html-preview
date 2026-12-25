import type { PluginSvgIcon } from "@getpaseo/plugin";

/**
 * Custom 24x24 inline SVG icon matching assets/icon.png (Obsidian Aurora)
 * for Paseo's file panel picker, Open with menu, and Settings -> Chat & panes -> Files.
 */
export const LOCAL_HTML_PANEL_ICON: PluginSvgIcon = {
  svg: [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
    "<defs>",
    '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">',
    '<stop offset="0%" stop-color="#1E1B4B"/>',
    '<stop offset="100%" stop-color="#0F172A"/>',
    "</linearGradient>",
    '<linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">',
    '<stop offset="0%" stop-color="#8B5CF6"/>',
    '<stop offset="100%" stop-color="#22D3EE"/>',
    "</linearGradient>",
    "</defs>",
    '<rect width="24" height="24" rx="5.5" fill="url(#bg)"/>',
    '<rect x="4" y="4" width="16" height="16" rx="4.2" stroke="url(#ring)" stroke-width="1.8"/>',
    '<circle cx="16.5" cy="7.5" r="1.2" fill="#FFFFFF"/>',
    '<path d="M9.4 9.8L7.2 12L9.4 14.2M14.6 9.8L16.8 12L14.6 14.2M13.1 9.2L10.9 14.8" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
    "</svg>",
  ].join(""),
};
