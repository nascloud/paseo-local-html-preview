import type { PluginServerContext } from "@getpaseo/plugin/server";
import { openHtmlInBrowser, readAssetChunk } from "./server/local-assets";
import { openInBrowserRpc, readAssetChunkRpc } from "./shared/local-html";

export default function contribute(server: PluginServerContext) {
  server.handle(readAssetChunkRpc, readAssetChunk);
  server.handle(openInBrowserRpc, openHtmlInBrowser);
  return () => {};
}
