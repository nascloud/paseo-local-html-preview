import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { CHUNK_RAW_BYTES, openHtmlInBrowser, readAssetChunk, resolveSafeLocalAssetPath } from "./local-assets.ts";
import { injectLocalAssetBridge } from "../shared/html-bridge.ts";

test("resolveSafeLocalAssetPath resolves relative Chinese/query/percent-encoded paths", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "paseo-html-preview-"));
  try {
    const htmlPath = path.join(tmpDir, "审图预览.html");
    const imgDir = path.join(tmpDir, "02-新主图 提案");
    await fs.mkdir(imgDir, { recursive: true });
    const imgPath = path.join(imgDir, "主图A.png");
    await fs.writeFile(htmlPath, "<!doctype html><html><head></head><body></body></html>", "utf8");
    const imgBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
    await fs.writeFile(imgPath, imgBytes);

    const resolved = await resolveSafeLocalAssetPath(
      htmlPath,
      "02-新主图%20提案/主图A.png?v=20261225#top",
    );
    assert.equal(resolved.filePath, imgPath);
    assert.equal(resolved.mimeType, "image/png");
    assert.equal(resolved.byteLength, imgBytes.length);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("resolveSafeLocalAssetPath rejects URL schemes, absolute paths, and non-asset files", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "paseo-html-sec-"));
  try {
    const htmlPath = path.join(tmpDir, "index.html");
    const secretPath = path.join(tmpDir, "secret.env");
    await fs.writeFile(htmlPath, "<html></html>", "utf8");
    await fs.writeFile(secretPath, "KEY=123", "utf8");

    await assert.rejects(() => resolveSafeLocalAssetPath(htmlPath, "https://example.com/a.png"));
    await assert.rejects(() => resolveSafeLocalAssetPath(htmlPath, "file:///C:/a.png"));
    await assert.rejects(() => resolveSafeLocalAssetPath(htmlPath, "data:image/png;base64,AA=="));
    await assert.rejects(() => resolveSafeLocalAssetPath(htmlPath, path.join(tmpDir, "a.png")));
    await assert.rejects(() => resolveSafeLocalAssetPath(htmlPath, "secret.env"));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("readAssetChunk splits files larger than CHUNK_RAW_BYTES and reassembles identically", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "paseo-html-chunk-"));
  try {
    const htmlPath = path.join(tmpDir, "page.html");
    const bigPngPath = path.join(tmpDir, "large.png");
    await fs.writeFile(htmlPath, "<html></html>", "utf8");

    const payloadSize = CHUNK_RAW_BYTES + 12345;
    const original = Buffer.alloc(payloadSize);
    for (let i = 0; i < payloadSize; i++) {
      original[i] = (i * 31) & 0xff;
    }
    await fs.writeFile(bigPngPath, original);

    const chunk0 = await readAssetChunk({ htmlPath, assetRef: "large.png?v=1", chunkIndex: 0 });
    assert.equal(chunk0.ok, true);
    assert.equal(chunk0.totalChunks, 2);
    assert.equal(chunk0.mimeType, "image/png");
    assert.equal(chunk0.byteLength, payloadSize);

    const chunk1 = await readAssetChunk({ htmlPath, assetRef: "large.png?v=1", chunkIndex: 1 });
    assert.equal(chunk1.ok, true);
    assert.equal(chunk1.chunkIndex, 1);

    const reassembled = Buffer.concat([
      Buffer.from(chunk0.chunkBase64 ?? "", "base64"),
      Buffer.from(chunk1.chunkBase64 ?? "", "base64"),
    ]);
    assert.equal(Buffer.compare(reassembled, original), 0);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("injectLocalAssetBridge inserts bridge right after <head> without raw closing script tags", () => {
  const html = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><img src="a.png"></body></html>';
  const out = injectLocalAssetBridge(html, "tok-123");
  const headEnd = out.indexOf("<head>") + "<head>".length;
  const scriptPos = out.indexOf('data-paseo-local-html-bridge="1"');
  const metaPos = out.indexOf('<meta charset="utf-8">');
  assert.ok(scriptPos > headEnd && scriptPos < metaPos);
  assert.ok(out.includes('"tok-123"'));
});

test("openHtmlInBrowser rejects non-HTML and missing paths cleanly", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "paseo-html-open-"));
  try {
    const txtPath = path.join(tmpDir, "notes.txt");
    await fs.writeFile(txtPath, "hello", "utf8");
    const nonHtml = await openHtmlInBrowser({ htmlPath: txtPath });
    assert.equal(nonHtml.ok, false);
    assert.ok(nonHtml.error);

    const missing = await openHtmlInBrowser({ htmlPath: path.join(tmpDir, "missing.html") });
    assert.equal(missing.ok, false);
    assert.ok(missing.error);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
