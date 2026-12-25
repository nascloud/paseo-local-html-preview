/**
 * Injects a lightweight runtime bridge into an HTML document rendered inside Paseo's HtmlFrame.
 *
 * Why runtime interception (not only static HTML regex):
 * Many local HTML reports/reviewers build <img> tags dynamically in JavaScript (e.g. from JSON data
 * or lightbox handlers). Hooking HTMLImageElement.prototype.src + Element.prototype.setAttribute +
 * MutationObserver handles both static markup and JS-rendered assets uniformly.
 */
export function buildLocalAssetBridgeScript(bridgeToken: string): string {
  const tokenJson = JSON.stringify(bridgeToken);
  return `<script data-paseo-local-html-bridge="1">
(function () {
  var TOKEN = ${tokenJson};
  var resolvedUrls = new Map();
  var pendingCallbacks = new Map();
  var reqIdToKey = new Map();
  var inflightChunks = new Map();
  var clipboardWaiters = new Map();
  var createdBlobUrls = [];
  var outboundAssetQueue = [];
  var bridgeReady = false;
  var nextReqId = 1;

  function isLocalRelativeRef(raw) {
    if (typeof raw !== "string") return false;
    var s = raw.trim();
    if (!s) return false;
    if (s[0] === "#" || s.indexOf("//") === 0 || s.indexOf("\\\\\\\\") === 0) return false;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) return false;
    return true;
  }

  function normalizeKey(raw) {
    var s = String(raw || "").trim();
    var hashIdx = s.indexOf("#");
    if (hashIdx >= 0) s = s.slice(0, hashIdx);
    var qIdx = s.indexOf("?");
    if (qIdx >= 0) s = s.slice(0, qIdx);
    return s;
  }

  function resolveRelativePath(baseFile, relRef) {
    var cleanRel = normalizeKey(relRef).replace(/\\\\/g, "/");
    if (!baseFile || !cleanRel) return cleanRel;
    var cleanBase = normalizeKey(baseFile).replace(/\\\\/g, "/");
    var slashIdx = cleanBase.lastIndexOf("/");
    if (slashIdx < 0) return cleanRel;
    var baseParts = cleanBase.slice(0, slashIdx).split("/").filter(Boolean);
    var relParts = cleanRel.split("/");
    for (var i = 0; i < relParts.length; i++) {
      var seg = relParts[i];
      if (!seg || seg === ".") continue;
      if (seg === "..") {
        if (baseParts.length > 0 && baseParts[baseParts.length - 1] !== "..") {
          baseParts.pop();
        } else {
          baseParts.push("..");
        }
      } else {
        baseParts.push(seg);
      }
    }
    return baseParts.join("/");
  }

  function base64ToUint8Array(b64) {
    var bin = atob(b64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function finishKey(key, entry) {
    resolvedUrls.set(key, entry);
    var cbs = pendingCallbacks.get(key);
    pendingCallbacks.delete(key);
    if (!cbs) return;
    for (var i = 0; i < cbs.length; i++) {
      try { cbs[i](entry); } catch (_) {}
    }
  }

  function postAssetRequest(reqId, key) {
    try {
      window.parent.postMessage({
        __paseoLocalHtml: TOKEN,
        type: "load-asset",
        reqId: reqId,
        assetRef: key
      }, "*");
    } catch (err) {
      reqIdToKey.delete(reqId);
      finishKey(key, { ok: false, error: String(err) });
    }
  }

  function flushAssetQueue() {
    if (bridgeReady) return;
    bridgeReady = true;
    var queued = outboundAssetQueue.splice(0, outboundAssetQueue.length);
    for (var i = 0; i < queued.length; i++) {
      postAssetRequest(queued[i].reqId, queued[i].key);
    }
  }

  function scheduleFlushAfterLoad() {
    // Wait a brief tick after window load so Paseo HtmlFrame bootstrap ready handshake
    // always reaches the host first (avoiding HtmlFrame 50ms navigation-guard timeout).
    setTimeout(flushAssetQueue, 25);
  }

  if (document.readyState === "complete") {
    scheduleFlushAfterLoad();
  } else {
    window.addEventListener("load", scheduleFlushAfterLoad, { once: true });
  }

  function requestAsset(rawRef, cb) {
    var key = normalizeKey(rawRef);
    if (!key) {
      cb({ ok: false, error: "empty" });
      return;
    }
    var cached = resolvedUrls.get(key);
    if (cached) {
      cb(cached);
      return;
    }
    var list = pendingCallbacks.get(key);
    if (list) {
      list.push(cb);
      return;
    }
    pendingCallbacks.set(key, [cb]);
    var reqId = "a" + (nextReqId++);
    reqIdToKey.set(reqId, key);
    if (bridgeReady) {
      postAssetRequest(reqId, key);
    } else {
      outboundAssetQueue.push({ reqId: reqId, key: key });
    }
  }

  window.addEventListener("beforeunload", function () {
    for (var i = 0; i < createdBlobUrls.length; i++) {
      try { URL.revokeObjectURL(createdBlobUrls[i]); } catch (_) {}
    }
    createdBlobUrls.length = 0;
  });

  window.addEventListener("message", function (event) {
    var data = event && event.data;
    if (!data || typeof data !== "object" || data.__paseoLocalHtml !== TOKEN) return;

    if (data.type === "copy-result") {
      var waiter = clipboardWaiters.get(data.reqId);
      if (waiter) {
        clipboardWaiters.delete(data.reqId);
        if (data.ok) waiter.resolve();
        else waiter.reject(new Error(data.error || "Copy failed"));
      }
      return;
    }

    var key = reqIdToKey.get(data.reqId);
    if (!key) return;

    if (data.type === "asset-error") {
      reqIdToKey.delete(data.reqId);
      inflightChunks.delete(data.reqId);
      finishKey(key, { ok: false, error: data.error || "load failed" });
      return;
    }

    if (data.type === "asset-chunk") {
      var rec = inflightChunks.get(data.reqId);
      if (!rec) {
        rec = {
          mimeType: data.mimeType || "application/octet-stream",
          totalChunks: Math.max(1, Number(data.totalChunks) || 1),
          received: 0,
          parts: new Array(Math.max(1, Number(data.totalChunks) || 1))
        };
        inflightChunks.set(data.reqId, rec);
      }
      var idx = Number(data.chunkIndex) || 0;
      if (rec.parts[idx] === undefined) {
        rec.parts[idx] = base64ToUint8Array(data.chunkBase64 || "");
        rec.received++;
      }
      if (rec.received >= rec.totalChunks) {
        reqIdToKey.delete(data.reqId);
        inflightChunks.delete(data.reqId);
        try {
          var blob = new Blob(rec.parts, { type: rec.mimeType });
          var url = URL.createObjectURL(blob);
          createdBlobUrls.push(url);
          finishKey(key, { ok: true, url: url, blob: blob, mimeType: rec.mimeType });
        } catch (err) {
          finishKey(key, { ok: false, error: String(err) });
        }
      }
    }
  });

  var imgSrcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
  var nativeImgSrcSetter = imgSrcDesc && imgSrcDesc.set;
  var nativeImgSrcGetter = imgSrcDesc && imgSrcDesc.get;
  var nativeSetAttribute = Element.prototype.setAttribute;

  function applyImageSrc(img, rawVal) {
    if (!isLocalRelativeRef(rawVal)) return false;
    var key = normalizeKey(rawVal);
    img.dataset.paseoLocalSrc = key;
    var cached = resolvedUrls.get(key);
    if (cached && cached.ok) {
      if (nativeImgSrcSetter) nativeImgSrcSetter.call(img, cached.url);
      else nativeSetAttribute.call(img, "src", cached.url);
      return true;
    }
    try { img.removeAttribute("src"); } catch (_) {}
    requestAsset(key, function (res) {
      if (img.dataset.paseoLocalSrc !== key) return;
      if (!res || !res.ok) {
        nativeSetAttribute.call(img, "src", rawVal);
        return;
      }
      if (nativeImgSrcSetter) nativeImgSrcSetter.call(img, res.url);
      else nativeSetAttribute.call(img, "src", res.url);
    });
    return true;
  }

  function applySrcset(el, rawSrcset) {
    if (!rawSrcset || el.dataset.paseoLocalSrcset === rawSrcset) return;
    var entries = rawSrcset.split(",").map(function (part) {
      var trimmed = part.trim();
      var spaceIdx = trimmed.search(/\\s/);
      if (spaceIdx < 0) return { raw: trimmed, url: trimmed, desc: "" };
      return {
        raw: trimmed,
        url: trimmed.slice(0, spaceIdx),
        desc: trimmed.slice(spaceIdx)
      };
    });
    var targets = entries.filter(function (item) { return isLocalRelativeRef(item.url); });
    if (!targets.length) return;
    el.dataset.paseoLocalSrcset = rawSrcset;
    var remaining = targets.length;
    var mapped = new Map();
    targets.forEach(function (item) {
      requestAsset(item.url, function (res) {
        if (res && res.ok) mapped.set(item.url, res.url);
        remaining--;
        if (remaining === 0 && el.dataset.paseoLocalSrcset === rawSrcset) {
          var rebuilt = entries.map(function (entry) {
            var nextUrl = mapped.get(entry.url) || entry.url;
            return nextUrl + entry.desc;
          }).join(", ");
          nativeSetAttribute.call(el, "srcset", rebuilt);
        }
      });
    });
  }

  function rewriteCssTextUrls(cssText, baseFile, onDone) {
    var re = /url\\(\\s*(['"]?)([^)'"]+)\\1\\s*\\)/gi;
    var matches = [];
    var m;
    while ((m = re.exec(cssText)) !== null) {
      var rawUrl = (m[2] || "").trim();
      if (isLocalRelativeRef(rawUrl)) {
        matches.push({ full: m[0], raw: rawUrl, resolved: resolveRelativePath(baseFile, rawUrl) });
      }
    }
    if (!matches.length) {
      onDone(cssText);
      return;
    }
    var remaining = matches.length;
    var replacements = new Map();
    matches.forEach(function (item) {
      requestAsset(item.resolved, function (res) {
        if (res && res.ok) replacements.set(item.full, 'url("' + res.url + '")');
        remaining--;
        if (remaining === 0) {
          var nextCss = cssText.replace(re, function (full) {
            return replacements.get(full) || full;
          });
          onDone(nextCss);
        }
      });
    });
  }

  function processInlineStyle(el) {
    var styleAttr = el.getAttribute("style");
    if (!styleAttr || styleAttr.indexOf("url(") < 0) return;
    if (el.dataset.paseoLocalStyle === styleAttr) return;
    el.dataset.paseoLocalStyle = styleAttr;
    rewriteCssTextUrls(styleAttr, "", function (rewritten) {
      if (rewritten !== styleAttr && el.dataset.paseoLocalStyle === styleAttr) {
        el.dataset.paseoLocalStyle = rewritten;
        nativeSetAttribute.call(el, "style", rewritten);
      }
    });
  }

  if (nativeImgSrcSetter && nativeImgSrcGetter) {
    try {
      Object.defineProperty(HTMLImageElement.prototype, "src", {
        configurable: true,
        enumerable: true,
        get: function () {
          return nativeImgSrcGetter.call(this);
        },
        set: function (val) {
          var str = val == null ? "" : String(val);
          if (isLocalRelativeRef(str)) {
            applyImageSrc(this, str);
            return;
          }
          delete this.dataset.paseoLocalSrc;
          nativeImgSrcSetter.call(this, str);
        }
      });
    } catch (_) {}
  }

  try {
    Element.prototype.setAttribute = function (name, value) {
      if (
        this instanceof HTMLImageElement &&
        typeof name === "string" &&
        name.toLowerCase() === "src" &&
        isLocalRelativeRef(String(value))
      ) {
        applyImageSrc(this, String(value));
        return;
      }
      return nativeSetAttribute.call(this, name, value);
    };
  } catch (_) {}

  function processElement(el) {
    if (!el || el.nodeType !== 1) return;
    var tag = el.tagName;
    if (el.hasAttribute("style")) {
      processInlineStyle(el);
    }
    if (tag === "IMG") {
      var raw = el.getAttribute("src");
      if (raw && isLocalRelativeRef(raw)) {
        applyImageSrc(el, raw);
      }
      var srcset = el.getAttribute("srcset");
      if (srcset) applySrcset(el, srcset);
      return;
    }
    if (tag === "SOURCE" || tag === "VIDEO" || tag === "AUDIO") {
      var mediaSrc = el.getAttribute("src");
      if (mediaSrc && isLocalRelativeRef(mediaSrc)) {
        var mediaKey = normalizeKey(mediaSrc);
        el.dataset.paseoLocalSrc = mediaKey;
        requestAsset(mediaKey, function (res) {
          if (!res || !res.ok || el.dataset.paseoLocalSrc !== mediaKey) return;
          nativeSetAttribute.call(el, "src", res.url);
          if (tag === "SOURCE" && el.parentElement && typeof el.parentElement.load === "function") {
            el.parentElement.load();
          }
        });
      }
      if (tag === "SOURCE") {
        var sourceSrcset = el.getAttribute("srcset");
        if (sourceSrcset) applySrcset(el, sourceSrcset);
      }
      if (tag === "VIDEO") {
        var poster = el.getAttribute("poster");
        if (poster && isLocalRelativeRef(poster)) {
          var posterKey = normalizeKey(poster);
          el.dataset.paseoLocalPoster = posterKey;
          requestAsset(posterKey, function (res) {
            if (!res || !res.ok || el.dataset.paseoLocalPoster !== posterKey) return;
            nativeSetAttribute.call(el, "poster", res.url);
          });
        }
      }
      return;
    }
    if (tag === "STYLE") {
      if (el.dataset.paseoStyleRewritten) return;
      var inlineCss = el.textContent || "";
      if (inlineCss.indexOf("url(") >= 0) {
        el.dataset.paseoStyleRewritten = "1";
        rewriteCssTextUrls(inlineCss, "", function (rewritten) {
          if (rewritten !== inlineCss) el.textContent = rewritten;
        });
      }
      return;
    }
    if (tag === "LINK") {
      var rel = (el.getAttribute("rel") || "").toLowerCase();
      var href = el.getAttribute("href");
      if (rel === "stylesheet" && href && isLocalRelativeRef(href) && !el.dataset.paseoCssLoaded) {
        el.dataset.paseoCssLoaded = "1";
        requestAsset(href, function (res) {
          if (!res || !res.ok || !res.blob) return;
          res.blob.text().then(function (cssText) {
            rewriteCssTextUrls(cssText, href, function (rewritten) {
              var style = document.createElement("style");
              style.setAttribute("data-paseo-local-css", href);
              style.dataset.paseoStyleRewritten = "1";
              style.textContent = rewritten;
              if (el.parentNode) el.parentNode.insertBefore(style, el.nextSibling);
            });
          }).catch(function () {});
        });
      }
    }
  }

  function scanTree(root) {
    if (!root) return;
    if (root.nodeType === 1) processElement(root);
    if (typeof root.querySelectorAll === "function") {
      var nodes = root.querySelectorAll("img[src], img[srcset], source[src], source[srcset], video[src], video[poster], audio[src], link[rel='stylesheet'][href], style, [style*='url(']");
      for (var i = 0; i < nodes.length; i++) {
        processElement(nodes[i]);
      }
    }
  }

  var observer = new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i++) {
      var m = mutations[i];
      if (m.type === "childList") {
        for (var j = 0; j < m.addedNodes.length; j++) {
          scanTree(m.addedNodes[j]);
        }
      } else if (m.type === "attributes") {
        processElement(m.target);
      }
    }
  });

  if (document.documentElement) {
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src", "srcset", "href", "poster", "style"]
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      scanTree(document);
    }, { once: true });
  } else {
    scanTree(document);
  }

  // Bridge navigator.clipboard.writeText to Paseo's native copyText()
  function bridgedWriteText(text) {
    return new Promise(function (resolve, reject) {
      var reqId = "c" + (nextReqId++);
      clipboardWaiters.set(reqId, { resolve: resolve, reject: reject });
      try {
        window.parent.postMessage({
          __paseoLocalHtml: TOKEN,
          type: "copy-text",
          reqId: reqId,
          text: String(text == null ? "" : text)
        }, "*");
      } catch (err) {
        clipboardWaiters.delete(reqId);
        reject(err);
      }
    });
  }

  try {
    var clipObj = { writeText: bridgedWriteText };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      get: function () { return clipObj; }
    });
  } catch (_) {
    try {
      if (navigator.clipboard) {
        navigator.clipboard.writeText = bridgedWriteText;
      }
    } catch (_) {}
  }
})();
</script>`;
}

export function injectLocalAssetBridge(rawHtml: string, bridgeToken: string): string {
  const scriptTag = buildLocalAssetBridgeScript(bridgeToken);
  const headMatch = /<head\b[^>]*>/i.exec(rawHtml);
  if (headMatch) {
    const insertAt = headMatch.index + headMatch[0].length;
    return rawHtml.slice(0, insertAt) + "\n" + scriptTag + "\n" + rawHtml.slice(insertAt);
  }
  const htmlMatch = /<html\b[^>]*>/i.exec(rawHtml);
  if (htmlMatch) {
    const insertAt = htmlMatch.index + htmlMatch[0].length;
    return rawHtml.slice(0, insertAt) + "\n<head>" + scriptTag + "</head>\n" + rawHtml.slice(insertAt);
  }
  return scriptTag + "\n" + rawHtml;
}
