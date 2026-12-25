import type { PluginSvgIcon } from "@getpaseo/plugin";

/**
 * Custom 24x24 inline SVG icon for Paseo's file panel picker, Open with menu,
 * and Settings -> Chat & panes -> Files (mirrors assets/icon.png).
 */
export const LOCAL_HTML_PANEL_ICON: PluginSvgIcon = {
  svg: [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">',
    '<rect x="2" y="5" width="15" height="14" rx="2.5" stroke="currentColor" stroke-width="1.8"/>',
    '<path d="M2.5 8.5H16.5" stroke="currentColor" stroke-width="1.4" stroke-opacity="0.55"/>',
    '<path d="M7.5 12L5.5 14L7.5 16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    '<path d="M11.5 12L13.5 14L11.5 16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    '<rect x="12" y="3" width="10" height="8.5" rx="2" fill="#0EA5E9" stroke="#38BDF8" stroke-width="1.2"/>',
    '<circle cx="19" cy="6" r="1.25" fill="#FDE047"/>',
    '<path d="M13 10.5L15.6 7.4L17.8 9.6L19.2 8.2L21 10.5H13Z" fill="#F59E0B"/>',
    "</svg>",
  ].join(""),
};
