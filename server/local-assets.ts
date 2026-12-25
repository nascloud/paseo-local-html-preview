import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { RpcInput } from "@getpaseo/plugin";
import type { openInBrowserRpc, readAssetChunkRpc } from "../shared/local-html";

const execFileAsync = promisify(execFile);

// 1.5 MiB raw -> ~2.0 MiB base64, safely below Paseo HtmlFrame's 4 MiB postMessage cap.
export const CHUNK_RAW_BYTES = 1_500_000;
export const MAX_ASSET_BYTES = 50 * 1024 * 1024;

const HTML_EXTENSIONS = new Set([".html", ".htm"]);

export const ASSET_MIME_TYPES: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".css": "text/css; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
};

export interface ResolvedLocalAsset {
  filePath: string;
  mimeType: string;
  byteLength: number;
}

async function assertExistingHtmlFile(htmlPath: string): Promise<string> {
  if (!htmlPath || htmlPath.includes("\0")) {
    throw new Error("Invalid HTML path.");
  }
  const resolved = path.resolve(htmlPath);
  const ext = path.extname(resolved).toLowerCase();
  if (!HTML_EXTENSIONS.has(ext)) {
    throw new Error("Target file must be an .html or .htm document.");
  }
  const stat = await fs.stat(resolved);
  if (!stat.isFile()) {
    throw new Error("Target HTML path is not a regular file.");
  }
  return resolved;
}

function stripQueryAndHash(rawRef: string): string {
  let clean = rawRef.trim();
  const hashIdx = clean.indexOf("#");
  if (hashIdx >= 0) clean = clean.slice(0, hashIdx);
  const queryIdx = clean.indexOf("?");
  if (queryIdx >= 0) clean = clean.slice(0, queryIdx);
  return clean.trim();
}

function safeDecodeRef(ref: string): string {
  try {
    return decodeURIComponent(ref);
  } catch {
    return ref;
  }
}

export async function resolveSafeLocalAssetPath(
  htmlPath: string,
  assetRef: string,
): Promise<ResolvedLocalAsset> {
  const resolvedHtml = await assertExistingHtmlFile(htmlPath);
  const stripped = stripQueryAndHash(assetRef);

  if (!stripped || stripped.includes("\0")) {
    throw new Error("Empty or invalid asset reference.");
  }
  if (
    stripped.startsWith("//") ||
    stripped.startsWith("\\\\") ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(stripped)
  ) {
    throw new Error("Only relative local asset paths are allowed.");
  }

  const decoded = safeDecodeRef(stripped);
  if (decoded.includes("\0") || path.isAbsolute(decoded)) {
    throw new Error("Absolute asset paths are not allowed.");
  }

  const htmlDir = path.dirname(resolvedHtml);
  const targetPath = path.resolve(htmlDir, decoded);

  // Keep relative resolution on the same drive/root as the HTML document.
  if (path.parse(targetPath).root.toLowerCase() !== path.parse(resolvedHtml).root.toLowerCase()) {
    throw new Error("Asset path escapes the document filesystem root.");
  }

  const ext = path.extname(targetPath).toLowerCase();
  const mimeType = ASSET_MIME_TYPES[ext];
  if (!mimeType) {
    throw new Error(`Unsupported local asset type: ${ext || "(none)"}`);
  }

  const stat = await fs.stat(targetPath);
  if (!stat.isFile()) {
    throw new Error("Asset target is not a regular file.");
  }
  if (stat.size > MAX_ASSET_BYTES) {
    throw new Error(`Asset exceeds ${Math.round(MAX_ASSET_BYTES / 1024 / 1024)} MB limit.`);
  }

  return {
    filePath: targetPath,
    mimeType,
    byteLength: stat.size,
  };
}

export async function readAssetChunk(input: RpcInput<typeof readAssetChunkRpc>) {
  try {
    const resolved = await resolveSafeLocalAssetPath(input.htmlPath, input.assetRef);
    const totalChunks = Math.max(1, Math.ceil(resolved.byteLength / CHUNK_RAW_BYTES));
    const chunkIndex = input.chunkIndex ?? 0;

    if (chunkIndex < 0 || chunkIndex >= totalChunks) {
      return { ok: false, error: `Chunk index ${chunkIndex} out of range (0..${totalChunks - 1}).` };
    }

    const offset = chunkIndex * CHUNK_RAW_BYTES;
    const length = Math.min(CHUNK_RAW_BYTES, Math.max(0, resolved.byteLength - offset));

    if (length === 0) {
      return {
        ok: true,
        mimeType: resolved.mimeType,
        totalChunks,
        chunkIndex,
        chunkBase64: "",
        byteLength: resolved.byteLength,
      };
    }

    const handle = await fs.open(resolved.filePath, "r");
    try {
      const buffer = Buffer.allocUnsafe(length);
      const { bytesRead } = await handle.read(buffer, 0, length, offset);
      return {
        ok: true,
        mimeType: resolved.mimeType,
        totalChunks,
        chunkIndex,
        chunkBase64: buffer.subarray(0, bytesRead).toString("base64"),
        byteLength: resolved.byteLength,
      };
    } finally {
      await handle.close();
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function openHtmlInBrowser(input: RpcInput<typeof openInBrowserRpc>) {
  try {
    const resolved = await assertExistingHtmlFile(input.htmlPath);
    if (process.platform === "win32") {
      const systemRoot = process.env.SystemRoot || "C:\\Windows";
      const powershellExe = path.join(
        systemRoot,
        "System32",
        "WindowsPowerShell",
        "v1.0",
        "powershell.exe",
      );
      // Pass path via env var + -FilePath so Chinese/spaces/special characters never need shell escaping.
      await execFileAsync(
        powershellExe,
        [
          "-NoProfile",
          "-NonInteractive",
          "-WindowStyle",
          "Hidden",
          "-Command",
          "Start-Process -FilePath $env:PASEO_HTML_TARGET",
        ],
        {
          env: { ...process.env, PASEO_HTML_TARGET: resolved },
          windowsHide: true,
          timeout: 10_000,
        },
      );
    } else if (process.platform === "darwin") {
      await execFileAsync("open", [resolved], { timeout: 10_000 });
    } else {
      await execFileAsync("xdg-open", [resolved], { timeout: 10_000 });
    }
    return { ok: true };
  } catch (err) {
    const detail =
      err && typeof err === "object" && "stderr" in err && typeof err.stderr === "string" && err.stderr.trim()
        ? err.stderr.trim()
        : err instanceof Error
          ? err.message
          : String(err);
    console.error("[local-html-preview] openHtmlInBrowser failed:", detail);
    return {
      ok: false,
      error: detail,
    };
  }
}
