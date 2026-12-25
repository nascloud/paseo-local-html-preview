import type { PluginClientContext } from "@getpaseo/plugin/client";
import { LocalHtmlPreviewPanel } from "./client/html-preview-panel";

export default function contribute(client: PluginClientContext) {
  return client.addFilePanel({
    id: "local-html-preview",
    title: "本地 HTML 预览",
    icon: "Globe",
    files: { extensions: ["html", "htm"] },
    Component: LocalHtmlPreviewPanel,
  });
}
