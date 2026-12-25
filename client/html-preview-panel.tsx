import {
  type PluginFilePanelProps,
  useFileText,
  useRpc,
} from "@getpaseo/plugin/client";
import {
  HtmlFrame,
  type HtmlFrameErrorEvent,
  type HtmlFrameHandle,
  Icon,
  Loading,
  ScrollView,
  copyText,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { injectLocalAssetBridge } from "../shared/html-bridge";
import { openInBrowserRpc, readAssetChunkRpc } from "../shared/local-html";

const MAX_CONCURRENT_ASSET_LOADS = 4;
const MAX_DISPLAYED_ERRORS = 12;

interface CachedAsset {
  ok: true;
  mimeType: string;
  chunks: string[];
}

interface FailedAsset {
  ok: false;
  error: string;
}

type AssetResult = CachedAsset | FailedAsset;

interface FailedAssetDetail {
  ref: string;
  error: string;
}

interface BridgeLoadAssetMessage {
  __paseoLocalHtml: string;
  type: "load-asset";
  reqId: string;
  assetRef: string;
}

interface BridgeCopyTextMessage {
  __paseoLocalHtml: string;
  type: "copy-text";
  reqId: string;
  text: string;
}

type BridgeMessage = BridgeLoadAssetMessage | BridgeCopyTextMessage;

function isBridgeMessage(value: unknown, token: string): value is BridgeMessage {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.__paseoLocalHtml !== token) return false;
  if (
    candidate.type === "load-asset" &&
    typeof candidate.reqId === "string" &&
    typeof candidate.assetRef === "string"
  ) {
    return true;
  }
  if (
    candidate.type === "copy-text" &&
    typeof candidate.reqId === "string" &&
    typeof candidate.text === "string"
  ) {
    return true;
  }
  return false;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function createConcurrencyRunner(limit: number) {
  let active = 0;
  const queue: Array<() => void> = [];

  const next = () => {
    active--;
    const job = queue.shift();
    if (job) job();
  };

  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active >= limit) {
      await new Promise<void>((resolve) => {
        queue.push(resolve);
      });
    }
    active++;
    try {
      return await task();
    } finally {
      next();
    }
  };
}

export function LocalHtmlPreviewPanel({ file, theme, layout }: PluginFilePanelProps) {
  const fileState = useFileText(file);
  const readAssetChunk = useRpc(readAssetChunkRpc);
  const openInBrowser = useRpc(openInBrowserRpc);
  const toast = useToast();

  const [viewMode, setViewMode] = useState<"preview" | "source">("preview");
  const [reloadTick, setReloadTick] = useState(0);
  const [stats, setStats] = useState({ requested: 0, loaded: 0, failed: 0 });
  const [failedDetails, setFailedDetails] = useState<FailedAssetDetail[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [frameStoppedMsg, setFrameStoppedMsg] = useState<string | null>(null);
  const [openingBrowser, setOpeningBrowser] = useState(false);

  const frameRef = useRef<HtmlFrameHandle>(null);
  const mountedRef = useRef(true);
  const frameLoadedRef = useRef(false);
  const autoRetryCountRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statsRef = useRef({ requested: 0, loaded: 0, failed: 0 });
  const statsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const assetCacheRef = useRef<Map<string, Promise<AssetResult>>>(new Map());
  const runnerRef = useRef(createConcurrencyRunner(MAX_CONCURRENT_ASSET_LOADS));

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (statsTimerRef.current !== null) {
        clearTimeout(statsTimerRef.current);
        statsTimerRef.current = null;
      }
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, []);

  const scheduleStatsSync = useCallback(() => {
    if (statsTimerRef.current !== null) return;
    statsTimerRef.current = setTimeout(() => {
      statsTimerRef.current = null;
      if (!mountedRef.current) return;
      setStats({ ...statsRef.current });
    }, 60);
  }, []);

  const rawHtml = fileState.status === "ready" ? fileState.text : "";

  const bridgeToken = useMemo(
    () => `paseo-html-${reloadTick}-${Math.random().toString(36).slice(2, 10)}`,
    [file.path, rawHtml, reloadTick],
  );

  const activeTokenRef = useRef(bridgeToken);
  activeTokenRef.current = bridgeToken;

  useEffect(() => {
    assetCacheRef.current.clear();
    frameLoadedRef.current = false;
    statsRef.current = { requested: 0, loaded: 0, failed: 0 };
    if (statsTimerRef.current !== null) {
      clearTimeout(statsTimerRef.current);
      statsTimerRef.current = null;
    }
    setStats({ requested: 0, loaded: 0, failed: 0 });
    setFailedDetails([]);
    setShowErrors(false);
    setFrameStoppedMsg(null);
  }, [file.path, rawHtml, reloadTick]);

  useEffect(() => {
    autoRetryCountRef.current = 0;
  }, [file.path, rawHtml]);

  const bridgedHtml = useMemo(() => {
    if (!rawHtml) return "";
    return injectLocalAssetBridge(rawHtml, bridgeToken);
  }, [rawHtml, bridgeToken]);

  const recordFailure = useCallback(
    (ref: string, error: string) => {
      statsRef.current.failed += 1;
      scheduleStatsSync();
      setFailedDetails((prev) => {
        if (prev.length >= MAX_DISPLAYED_ERRORS || prev.some((item) => item.ref === ref)) {
          return prev;
        }
        return [...prev, { ref, error }];
      });
    },
    [scheduleStatsSync],
  );

  const fetchFullAsset = useCallback(
    (assetRef: string): Promise<AssetResult> => {
      const existing = assetCacheRef.current.get(assetRef);
      if (existing) return existing;

      const promise = runnerRef.current(async (): Promise<AssetResult> => {
        const first = await readAssetChunk({
          htmlPath: file.path,
          assetRef,
          chunkIndex: 0,
        });
        if (!first.ok || first.chunkBase64 === undefined || !first.mimeType) {
          return { ok: false, error: first.error ?? "Failed to read local asset." };
        }
        const totalChunks = Math.max(1, first.totalChunks ?? 1);
        const chunks: string[] = [first.chunkBase64];
        for (let idx = 1; idx < totalChunks; idx++) {
          const nextChunk = await readAssetChunk({
            htmlPath: file.path,
            assetRef,
            chunkIndex: idx,
          });
          if (!nextChunk.ok || nextChunk.chunkBase64 === undefined) {
            return {
              ok: false,
              error: nextChunk.error ?? `Failed to read asset chunk ${idx}.`,
            };
          }
          chunks.push(nextChunk.chunkBase64);
        }
        return {
          ok: true,
          mimeType: first.mimeType,
          chunks,
        };
      });

      assetCacheRef.current.set(assetRef, promise);
      return promise;
    },
    [file.path, readAssetChunk],
  );

  const handleFrameMessage = useCallback(
    (message: unknown) => {
      const token = activeTokenRef.current;
      if (!isBridgeMessage(message, token)) return;

      if (message.type === "copy-text") {
        void (async () => {
          try {
            await copyText(message.text);
            if (!mountedRef.current || activeTokenRef.current !== token) return;
            frameRef.current?.postMessage({
              __paseoLocalHtml: token,
              type: "copy-result",
              reqId: message.reqId,
              ok: true,
            });
          } catch (err) {
            if (!mountedRef.current || activeTokenRef.current !== token) return;
            frameRef.current?.postMessage({
              __paseoLocalHtml: token,
              type: "copy-result",
              reqId: message.reqId,
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        })();
        return;
      }

      const { reqId, assetRef } = message;
      statsRef.current.requested += 1;
      scheduleStatsSync();

      void (async () => {
        try {
          const result = await fetchFullAsset(assetRef);
          if (!mountedRef.current || activeTokenRef.current !== token) return;
          if (!result.ok) {
            recordFailure(assetRef, result.error);
            frameRef.current?.postMessage({
              __paseoLocalHtml: token,
              type: "asset-error",
              reqId,
              error: result.error,
            });
            return;
          }
          const totalChunks = result.chunks.length;
          for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
            frameRef.current?.postMessage({
              __paseoLocalHtml: token,
              type: "asset-chunk",
              reqId,
              mimeType: result.mimeType,
              totalChunks,
              chunkIndex,
              chunkBase64: result.chunks[chunkIndex],
            });
          }
          statsRef.current.loaded += 1;
          scheduleStatsSync();
        } catch (err) {
          if (!mountedRef.current || activeTokenRef.current !== token) return;
          const messageText = err instanceof Error ? err.message : String(err);
          recordFailure(assetRef, messageText);
          frameRef.current?.postMessage({
            __paseoLocalHtml: token,
            type: "asset-error",
            reqId,
            error: messageText,
          });
        }
      })();
    },
    [fetchFullAsset, recordFailure, scheduleStatsSync],
  );

  const handleFrameLoad = useCallback(() => {
    frameLoadedRef.current = true;
    setFrameStoppedMsg(null);
  }, []);

  const handleFrameError = useCallback(
    (event: HtmlFrameErrorEvent) => {
      if (event.type === "navigation" && !frameLoadedRef.current && autoRetryCountRef.current < 2) {
        // Recover automatically when Paseo HtmlFrame's 50ms initial ready-handshake timer trips under load.
        autoRetryCountRef.current += 1;
        if (retryTimerRef.current !== null) clearTimeout(retryTimerRef.current);
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          if (mountedRef.current) setReloadTick((v) => v + 1);
        }, 120);
        return;
      }
      if (event.type === "navigation") {
        setFrameStoppedMsg(event.message);
        toast.show(`HTML 预览已拦截页面跳转（可点击刷新重试）`, { variant: "warning" });
        return;
      }
      if (event.type === "load") {
        toast.show(`HTML 预览提示：${event.message}`, { variant: "warning" });
      }
    },
    [toast],
  );

  const handleOpenInBrowser = useCallback(async () => {
    if (openingBrowser) return;
    setOpeningBrowser(true);
    try {
      const res = await openInBrowser({ htmlPath: file.path });
      if (!res.ok) {
        toast.error(`打开浏览器失败：${res.error ?? "无法启动系统默认浏览器"}`);
      } else {
        toast.show("已在系统浏览器中打开", { variant: "success" });
      }
    } catch (err) {
      toast.error(`打开浏览器失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      if (mountedRef.current) setOpeningBrowser(false);
    }
  }, [file.path, openInBrowser, openingBrowser, toast]);

  const handleRefresh = useCallback(() => {
    setReloadTick((v) => v + 1);
  }, []);

  const fontSm = theme.fontSize?.sm ?? 12;
  const fontCode = theme.fontSize?.code ?? 13;
  const sizeLabel = formatFileSize(file.size);

  const statusText = useMemo(() => {
    if (stats.requested === 0) {
      return sizeLabel && !layout.compact ? `本地 HTML 预览 · ${sizeLabel}` : "本地 HTML 预览";
    }
    const done = stats.loaded + stats.failed;
    if (done < stats.requested) {
      return `加载本地资源 ${done}/${stats.requested}...`;
    }
    if (stats.failed > 0) {
      return `已加载 ${stats.loaded} 项 · ${stats.failed} 项失败（点击查看）`;
    }
    return sizeLabel && !layout.compact
      ? `已加载 ${stats.loaded} 项本地资源 · ${sizeLabel}`
      : `已加载 ${stats.loaded} 项本地资源`;
  }, [stats, sizeLabel, layout.compact]);

  if (fileState.status === "loading") {
    return <Loading />;
  }

  if (fileState.status === "error") {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          backgroundColor: theme.colors.surface0,
        }}
      >
        <Text style={{ color: theme.colors.statusDanger, fontSize: theme.fontSize?.base ?? 14 }}>
          {fileState.error.message}
        </Text>
      </View>
    );
  }

  if (!HtmlFrame) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          backgroundColor: theme.colors.surface0,
        }}
      >
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: theme.fontSize?.base ?? 14 }}>
          当前 Paseo 版本不支持 HtmlFrame，请升级 Paseo 后重试。
        </Text>
      </View>
    );
  }

  const isLoadingAssets = stats.requested > 0 && stats.loaded + stats.failed < stats.requested;

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          paddingHorizontal: layout.compact ? 10 : 12,
          paddingVertical: 6,
          backgroundColor: theme.colors.surface1,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
        }}
      >
        <Pressable
          accessibilityRole={stats.failed > 0 ? "button" : "text"}
          accessibilityLabel={statusText}
          disabled={stats.failed === 0}
          onPress={() => {
            if (stats.failed > 0) setShowErrors((prev) => !prev);
          }}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            flexShrink: 1,
            opacity: stats.failed > 0 && pressed ? 0.72 : 1,
          })}
        >
          <Icon
            name={
              stats.failed > 0
                ? "AlertTriangle"
                : isLoadingAssets
                  ? "Loader"
                  : stats.loaded > 0
                    ? "CheckCircle2"
                    : "Globe"
            }
            size={14}
            color={
              stats.failed > 0
                ? theme.colors.statusWarning
                : stats.loaded > 0 && !isLoadingAssets
                  ? theme.colors.statusSuccess
                  : theme.colors.foregroundMuted
            }
          />
          <Text
            numberOfLines={1}
            style={{
              color: stats.failed > 0 ? theme.colors.statusWarning : theme.colors.foregroundMuted,
              fontSize: fontSm,
            }}
          >
            {statusText}
          </Text>
        </Pressable>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={viewMode === "preview" ? "查看源码" : "返回预览"}
            onPress={() => setViewMode((m) => (m === "preview" ? "source" : "preview"))}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface0,
              opacity: pressed ? 0.72 : 1,
            })}
          >
            <Icon
              name={viewMode === "preview" ? "Code" : "Eye"}
              size={13}
              color={theme.colors.foreground}
            />
            {!layout.compact ? (
              <Text style={{ color: theme.colors.foreground, fontSize: fontSm }}>
                {viewMode === "preview" ? "源码" : "预览"}
              </Text>
            ) : null}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="刷新预览与图片缓存"
            onPress={handleRefresh}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface0,
              opacity: pressed ? 0.72 : 1,
            })}
          >
            <Icon name="RefreshCw" size={13} color={theme.colors.foreground} />
            {!layout.compact ? (
              <Text style={{ color: theme.colors.foreground, fontSize: fontSm }}>刷新</Text>
            ) : null}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="在系统浏览器中打开"
            disabled={openingBrowser}
            onPress={() => void handleOpenInBrowser()}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: theme.colors.accent,
              opacity: openingBrowser || pressed ? 0.72 : 1,
            })}
          >
            <Icon name="ExternalLink" size={13} color={theme.colors.accentForeground} />
            <Text
              style={{
                color: theme.colors.accentForeground,
                fontSize: fontSm,
                fontWeight: "600",
              }}
            >
              {layout.compact ? "浏览器" : "浏览器打开"}
            </Text>
          </Pressable>
        </View>
      </View>

      {showErrors && failedDetails.length > 0 ? (
        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 8,
            gap: 4,
            backgroundColor: theme.colors.surface2,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text
              style={{
                color: theme.colors.statusWarning,
                fontSize: fontSm,
                fontWeight: "600",
              }}
            >
              未加载的本地资源（{stats.failed}）
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="收起错误列表"
              onPress={() => setShowErrors(false)}
              style={({ pressed }) => ({ padding: 2, opacity: pressed ? 0.65 : 1 })}
            >
              <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
            </Pressable>
          </View>
          {failedDetails.map((item) => (
            <Text
              key={item.ref}
              numberOfLines={2}
              style={{
                color: theme.colors.foregroundMuted,
                fontSize: fontSm,
                fontFamily: "monospace",
              }}
            >
              • {item.ref} — {item.error}
            </Text>
          ))}
        </View>
      ) : null}

      {viewMode === "source" ? (
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.colors.surface0 }}
          contentContainerStyle={{ padding: 14 }}
        >
          <Text
            selectable
            style={{
              color: theme.colors.foreground,
              fontSize: fontCode,
              lineHeight: Math.round(fontCode * 1.45),
              fontFamily: "monospace",
            }}
          >
            {rawHtml}
          </Text>
        </ScrollView>
      ) : frameStoppedMsg ? (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
            padding: 24,
            backgroundColor: theme.colors.surface0,
          }}
        >
          <Icon name="AlertTriangle" size={24} color={theme.colors.statusWarning} />
          <Text
            style={{
              color: theme.colors.foreground,
              fontSize: theme.fontSize?.base ?? 14,
              textAlign: "center",
            }}
          >
            页面加载被 Paseo 沙箱中断（{frameStoppedMsg}）
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="重新加载预览"
              onPress={handleRefresh}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderRadius: 8,
                backgroundColor: theme.colors.accent,
                opacity: pressed ? 0.72 : 1,
              })}
            >
              <Icon name="RefreshCw" size={14} color={theme.colors.accentForeground} />
              <Text
                style={{
                  color: theme.colors.accentForeground,
                  fontSize: fontSm,
                  fontWeight: "600",
                }}
              >
                重新加载预览
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="在系统浏览器中打开"
              onPress={() => void handleOpenInBrowser()}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface1,
                opacity: pressed ? 0.72 : 1,
              })}
            >
              <Icon name="ExternalLink" size={14} color={theme.colors.foreground} />
              <Text style={{ color: theme.colors.foreground, fontSize: fontSm }}>浏览器打开</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={{ flex: 1, minHeight: 0 }}>
          <HtmlFrame
            key={bridgeToken}
            ref={frameRef}
            html={bridgedHtml}
            fill
            scrollEnabled
            onLoad={handleFrameLoad}
            onMessage={handleFrameMessage}
            onError={handleFrameError}
            testID="local-html-preview-frame"
          />
        </View>
      )}
    </View>
  );
}
