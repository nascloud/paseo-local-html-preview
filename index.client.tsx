import type { PluginClientContext } from "@getpaseo/plugin/client";
import { LocalHtmlPreviewPanel } from "./client/html-preview-panel";
import { installPluginListIcon } from "./client/web";
import { LOCAL_HTML_PANEL_ICON } from "./shared/panel-icon";

export default function contribute(client: PluginClientContext) {
  const stopPanel = client.addFilePanel({
    id: "local-html-preview",
    title: "本地 HTML 预览",
    icon: LOCAL_HTML_PANEL_ICON,
    files: { extensions: ["html", "htm"] },
    Component: LocalHtmlPreviewPanel,
  });

  const removeListIcon = installPluginListIcon();

  return () => {
    removeListIcon?.();
    stopPanel();
  };
}
