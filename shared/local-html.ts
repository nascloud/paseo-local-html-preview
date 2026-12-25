import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const readAssetChunkRpc = defineRpc({
  name: "asset.read",
  input: z.object({
    htmlPath: z.string().min(1),
    assetRef: z.string().min(1),
    chunkIndex: z.number().int().min(0).default(0),
  }),
  output: z.object({
    ok: z.boolean(),
    mimeType: z.string().optional(),
    totalChunks: z.number().int().min(0).optional(),
    chunkIndex: z.number().int().min(0).optional(),
    chunkBase64: z.string().optional(),
    byteLength: z.number().int().min(0).optional(),
    error: z.string().optional(),
  }),
});

export const openInBrowserRpc = defineRpc({
  name: "browser.open",
  input: z.object({
    htmlPath: z.string().min(1),
  }),
  output: z.object({
    ok: z.boolean(),
    error: z.string().optional(),
  }),
});
