import type { RuntimeMessage } from "../shared/messages";
import { getSettings } from "../shared/settings";
import type { CaptureSnapshot, MomentCreatePayload, PanelDraft, RecorderStatus, ResolvedShow } from "../shared/types";
import { isUrlAllowed } from "./allowlist";
import { ApiClient, ApiError } from "./api";
import { chooseHostMode, closeOpenPanel, openPanelOverlay, openPanelPopup, savePopupPosition } from "./display";
import { deleteFrameBlob, drainQueue, enqueuePending, listPending, putFrameBlob } from "./queue";
import { cacheKey, ChromeExternalIdCache, resolveDetectedShow } from "./resolve";
import { WatchSessionDriver } from "./session-driver";
import { blobToDataUrl, cropPicture, dataUrlToBlob } from "./snapshot";
import {
  collectTabSnapshot,
  findPictureCrop,
  findWatchTab,
  injectDetectorIntoOpenTabs,
  injectDetectorIntoTab,
  readTopFrameDetection,
} from "./watch-tab";

const SYNC_ALARM = "animelog-sync-queue";
const cache = new ChromeExternalIdCache();

async function refreshBadge(authError = false): Promise<void> {
  if (authError) {
    await chrome.action.setBadgeText({ text: "401" });
    await chrome.action.setBadgeBackgroundColor({ color: "#c4302a" });
    return;
  }
  const pending = await listPending();
  await chrome.action.setBadgeText({ text: pending.length ? String(pending.length) : "" });
  await chrome.action.setBadgeBackgroundColor({ color: "#2b59a6" });
}

export const sessionDriver = new WatchSessionDriver({
  getSettings,
  getApi: (settings) => new ApiClient(settings.apiBaseUrl, settings.token),
  cache,
  async onConflict(conflict) {
    await chrome.storage.session.set({ sessionConflict: conflict });
    await chrome.action.setBadgeText({ text: "!" });
    await chrome.action.setBadgeBackgroundColor({ color: "#955b17" });
  },
  async onFinishPrompt(prompt) {
    await chrome.storage.session.set({ finishPrompt: prompt });
  },
  async onQueueFallback(kind, payload) {
    await enqueuePending({
      id: crypto.randomUUID(),
      kind,
      createdAt: new Date().toISOString(),
      payload,
      attempts: 0,
      lastError: null,
    });
    await refreshBadge();
  },
});

async function runSync(): Promise<void> {
  const settings = await getSettings();
  const api = new ApiClient(settings.apiBaseUrl, settings.token);
  const result = await drainQueue(api);
  await chrome.storage.session.set({ authError: result.authError });
  await refreshBadge(result.authError);
}

async function ensureSyncAlarm(): Promise<void> {
  const existing = await chrome.alarms.get(SYNC_ALARM);
  if (!existing) {
    chrome.alarms.create(SYNC_ALARM, { periodInMinutes: 1 });
  }
}

async function bootstrapAllowlistedTabs(): Promise<void> {
  const settings = await getSettings();
  await injectDetectorIntoOpenTabs(settings.allowlist);
}

const IDLE_RECORDER: RecorderStatus = {
  state: "idle",
  tabId: null,
  bufferSec: 0,
  clipSec: 0,
  clipBytes: 0,
  maxBytes: 0,
  ceilingHit: false,
};

async function ensureOffscreenDocument(): Promise<void> {
  const hasDoc = await chrome.offscreen?.hasDocument?.();
  if (hasDoc) return;
  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: [chrome.offscreen.Reason.USER_MEDIA],
    justification: "Capture tab video/audio, encode with WebCodecs, and mux clips to WebM.",
  });
}

async function getRecorderStatus(): Promise<RecorderStatus> {
  const hasDoc = await chrome.offscreen?.hasDocument?.().catch(() => false);
  if (!hasDoc) return IDLE_RECORDER;
  try {
    const res = (await chrome.runtime.sendMessage({ type: "offscreen-status" })) as { status?: RecorderStatus };
    if (res?.status) return res.status;
  } catch {
    // Offscreen not responding.
  }
  return IDLE_RECORDER;
}

async function toggleCapturePanel(tabArg?: chrome.tabs.Tab): Promise<void> {
  // If a clip is currently recording, the hotkey stops it and transitions the panel to trim mode.
  const recStatus = await getRecorderStatus();
  const stoppedClip = recStatus.state === "clipping";
  if (stoppedClip) {
    const stopped = (await chrome.runtime.sendMessage({ type: "offscreen-stop-clip" }).catch(() => null)) as {
      ok?: boolean;
      clip?: { name: string; bytes: number; lookbackSec: number; recordedSec: number };
    } | null;
    if (stopped?.ok && stopped.clip) {
      await chrome.storage.session.set({ pendingClipTrim: stopped.clip });
    }
  }

  const sess = await chrome.storage.session.get(["popupWindowId", "overlayTabId"]);
  if (sess.popupWindowId != null) {
    const win = await chrome.windows.get(sess.popupWindowId).catch(() => null);
    if (win) {
      if (stoppedClip) return;
      await closeOpenPanel("window");
      return;
    }
  }
  if (sess.overlayTabId != null) {
    const tab = await chrome.tabs.get(sess.overlayTabId).catch(() => null);
    if (tab) {
      if (stoppedClip) return;
      await closeOpenPanel("overlay", tab.id);
      return;
    }
  }

  const watchTab = await findWatchTab(tabArg);
  if (!watchTab || watchTab.id == null) return;

  const captureId = crypto.randomUUID();
  let frameDataUrl: string | null = null;
  let frameKey: string | null = null;

  // Pre-capture frame BEFORE any UI opens so the panel never appears in the screenshot.
  try {
    frameDataUrl = await chrome.tabs.captureVisibleTab(watchTab.windowId, { format: "jpeg", quality: 90 });
  } catch {
    frameDataUrl = null;
  }

  const merged = await collectTabSnapshot(watchTab.id);

  // Keep the video's picture only: never the page around it, and nothing when there is no video.
  if (!merged.video) frameDataUrl = null;
  if (frameDataUrl) {
    try {
      let picture = await dataUrlToBlob(frameDataUrl);
      const crop = await findPictureCrop(watchTab.id);
      if (crop) {
        picture = await cropPicture(picture, crop);
        frameDataUrl = await blobToDataUrl(picture);
      }
      frameKey = `frame:${captureId}`;
      await putFrameBlob(frameKey, picture);
    } catch {
      frameDataUrl = null;
      frameKey = null;
    }
  }

  const settings = await getSettings();
  const api = new ApiClient(settings.apiBaseUrl, settings.token);

  let resolved: ResolvedShow | null = null;
  try {
    resolved = await resolveDetectedShow(merged.detected, api, cache);
  } catch {
    resolved = null;
  }

  const snapshot: CaptureSnapshot = {
    captureId,
    capturedAt: new Date().toISOString(),
    tabId: watchTab.id,
    windowId: watchTab.windowId,
    url: watchTab.url || "",
    detected: merged.detected,
    video: merged.video,
    fullscreen: merged.fullscreen,
    frameKey,
    frameDataUrl,
    resolved,
  };

  await chrome.storage.session.set({ activeCapture: snapshot });

  if (settings.pauseOnPanel) {
    await chrome.scripting
      .executeScript({
        target: { tabId: watchTab.id, allFrames: true },
        func: () => document.querySelectorAll("video").forEach((v) => !v.paused && v.pause()),
      })
      .catch(() => {});
  }

  const { host, displays } = await chooseHostMode(settings.displayMode);
  if (host === "window") {
    await openPanelPopup(watchTab, captureId, displays);
  } else {
    const opened = await openPanelOverlay(watchTab, captureId);
    if (!opened) {
      await openPanelPopup(watchTab, captureId, displays);
    }
  }
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "open-capture") {
    void toggleCapturePanel(tab);
  }
});

chrome.windows.onRemoved.addListener((id) => {
  void chrome.storage.session.get("popupWindowId").then(async ({ popupWindowId }) => {
    if (popupWindowId === id) {
      await chrome.storage.session.remove("popupWindowId");
    }
  });
});

chrome.windows.onBoundsChanged?.addListener((win) => {
  if (win.id == null) return;
  void chrome.storage.session.get("popupWindowId").then(({ popupWindowId }) => {
    if (popupWindowId === win.id) {
      void savePopupPosition(win.id!);
    }
  });
});

chrome.runtime.onInstalled.addListener(() => {
  void ensureSyncAlarm();
  void bootstrapAllowlistedTabs();
  void refreshBadge();
});

chrome.runtime.onStartup.addListener(() => {
  void ensureSyncAlarm();
  void bootstrapAllowlistedTabs();
  void runSync();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SYNC_ALARM) {
    void runSync();
  }
});

// Allowlist-only injection: never touch YouTube or random <video> sites.
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url) {
    void sessionDriver.handleTabUrlChanged(tabId, changeInfo.url);
  }
  if (changeInfo.status === "complete" && tab.url) {
    void getSettings().then((settings) => injectDetectorIntoTab(tabId, tab.url, settings.allowlist));
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void sessionDriver.handleTabClosed(tabId);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings) {
    void bootstrapAllowlistedTabs();
  }
});

chrome.runtime.onMessage.addListener((msg: RuntimeMessage, sender, sendResponse) => {
  switch (msg?.type) {
    case "video-event": {
      const tabId = sender.tab?.id;
      const tabUrl = sender.tab?.url;
      if (tabId == null || !tabUrl) return false;
      void (async () => {
        const settings = await getSettings();
        if (!isUrlAllowed(tabUrl, settings.allowlist)) return;
        await chrome.storage.session.set({
          lastPlaying: { tabId, tabUrl, at: Date.now(), event: msg.event },
        });
        const detected = await readTopFrameDetection(tabId);
        await sessionDriver.handleVideoEvent({
          tabId,
          tabUrl,
          event: msg.event,
          video: msg.video,
          detected,
        });
      })();
      return false;
    }

    case "get-capture": {
      void (async () => {
        const sess = await chrome.storage.session.get([
          "activeCapture",
          "drafts",
          "sessionConflict",
          "finishPrompt",
          "pendingClipTrim",
        ]);
        const capture = (sess.activeCapture as CaptureSnapshot | undefined) ?? null;
        const drafts = (sess.drafts as Record<string, PanelDraft> | undefined) ?? {};
        const draft = capture ? drafts[String(capture.tabId)] ?? null : null;
        const recorder = await getRecorderStatus();
        sendResponse({
          capture: capture && (!msg.captureId || capture.captureId === msg.captureId) ? capture : null,
          draft,
          sessionConflict: sess.sessionConflict ?? null,
          finishPrompt: sess.finishPrompt ?? null,
          recorder,
          pendingClipTrim: sess.pendingClipTrim ?? null,
        });
      })();
      return true;
    }

    case "save-draft": {
      void (async () => {
        const sess = await chrome.storage.session.get("drafts");
        const drafts = { ...((sess.drafts as Record<string, PanelDraft> | undefined) ?? {}) };
        drafts[String(msg.tabId)] = msg.draft;
        await chrome.storage.session.set({ drafts });
        sendResponse({ ok: true });
      })();
      return true;
    }

    case "panel-close": {
      void (async () => {
        const sess = await chrome.storage.session.get(["activeCapture", "drafts"]);
        const capture = sess.activeCapture as CaptureSnapshot | undefined;
        if (msg.tabId != null && msg.draft) {
          const drafts = { ...((sess.drafts as Record<string, PanelDraft> | undefined) ?? {}) };
          drafts[String(msg.tabId)] = msg.draft;
          await chrome.storage.session.set({ drafts });
        }
        if (capture?.frameKey) {
          await deleteFrameBlob(capture.frameKey);
        }
        await closeOpenPanel(msg.host, msg.tabId);
        sendResponse({ ok: true });
      })();
      return true;
    }

    case "panel-save-moment": {
      void (async () => {
        const sess = await chrome.storage.session.get(["activeCapture", "drafts"]);
        const capture = sess.activeCapture as CaptureSnapshot | undefined;
        const resolved = msg.resolved ?? capture?.resolved ?? null;
        const detected = capture?.detected ?? null;

        const payload: MomentCreatePayload = {
          kind: msg.kind,
          series: resolved?.series ?? null,
          season: resolved?.season ?? null,
          movie: resolved?.movie ?? null,
          episode_number: resolved?.season ? (detected?.episode ?? null) : null,
          timestamp_seconds: msg.timestampSeconds != null ? Math.max(0, Math.round(msg.timestampSeconds)) : null,
          text: msg.text.trim(),
          why: msg.why.trim(),
          character_names: msg.characterNames.filter(Boolean),
          source: "EXTENSION",
          client_id: msg.captureId,
          source_meta: {
            provider: detected?.provider ?? null,
            adapter: detected?.adapter ?? null,
            url: capture?.url ?? "",
            page_title: detected?.pageTitle ?? "",
            detected_title: detected?.title ?? null,
            detected_episode: detected?.episode ?? null,
            external_ids: detected?.externalIds ?? [],
          },
        };

        const frameKey = msg.attachFrame && capture?.frameKey ? capture.frameKey : undefined;
        if (!msg.attachFrame && capture?.frameKey) {
          await deleteFrameBlob(capture.frameKey);
        }

        await enqueuePending({
          id: msg.captureId,
          kind: "moment",
          createdAt: new Date().toISOString(),
          payload: payload as unknown as Record<string, unknown>,
          frameKey,
          needsShow: !resolved,
          detected: detected ?? undefined,
          attempts: 0,
          lastError: null,
        });

        // Clear draft for this tab after saving.
        if (msg.tabId != null) {
          const drafts = { ...((sess.drafts as Record<string, PanelDraft> | undefined) ?? {}) };
          delete drafts[String(msg.tabId)];
          await chrome.storage.session.set({ drafts });
        }

        if (resolved) {
          await runSync();
        } else {
          await refreshBadge();
        }

        // Briefly confirm "Saved" before closing the host panel.
        setTimeout(() => {
          void closeOpenPanel(msg.host, msg.tabId);
        }, 550);

        sendResponse({ ok: true, queuedNeedsShow: !resolved });
      })();
      return true;
    }

    case "search-shows": {
      void (async () => {
        const settings = await getSettings();
        const api = new ApiClient(settings.apiBaseUrl, settings.token);
        try {
          const results = await api.search(msg.query);
          sendResponse({ ok: true, results });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    case "get-series-detail": {
      void (async () => {
        const settings = await getSettings();
        const api = new ApiClient(settings.apiBaseUrl, settings.token);
        try {
          const series = await api.getSeries(msg.seriesId);
          sendResponse({ ok: true, series });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    case "link-show": {
      void (async () => {
        const settings = await getSettings();
        const api = new ApiClient(settings.apiBaseUrl, settings.token);
        const ids = msg.detected?.externalIds ?? [];
        const resolved: ResolvedShow = {
          series: msg.series,
          seriesTitle: msg.seriesTitle,
          season: msg.season,
          seasonTitle: msg.seasonTitle,
          movie: msg.movie,
          movieTitle: msg.movieTitle,
          matchedBy: ids[0] ?? { provider: "manual", value: String(msg.series) },
        };

        for (const candidate of ids) {
          try {
            await api.createExternalId({
              provider: candidate.provider,
              value: candidate.value,
              series: msg.series,
              season: msg.season,
              movie: msg.movie,
            });
          } catch {
            // May already exist; still cache locally.
          }
          await cache.set(cacheKey(candidate), resolved);
        }

        const { activeCapture } = await chrome.storage.session.get("activeCapture");
        if (activeCapture && (!msg.captureId || activeCapture.captureId === msg.captureId)) {
          await chrome.storage.session.set({ activeCapture: { ...activeCapture, resolved } });
        }

        const pending = await listPending();
        const idKeys = new Set(ids.map(cacheKey));
        for (const item of pending) {
          if (!item.needsShow) continue;
          const matchesId = msg.pendingItemId === item.id;
          const matchesExt = Boolean(item.detected?.externalIds.some((c) => idKeys.has(cacheKey(c))));
          if (matchesId || matchesExt) {
            await enqueuePending({
              ...item,
              needsShow: false,
              payload: {
                ...item.payload,
                series: msg.series,
                season: msg.season,
                movie: msg.movie,
              },
            });
          }
        }
        await runSync();
        sendResponse({ ok: true, resolved });
      })();
      return true;
    }

    case "finish-episode": {
      void (async () => {
        const settings = await getSettings();
        const api = new ApiClient(settings.apiBaseUrl, settings.token);
        try {
          await api.finishSession(msg.sessionId, {
            episode_score: msg.episodeScore,
            thought: msg.thought,
            advance_progress: true,
          });
          if (msg.tabId != null) sessionDriver.markFinished(msg.tabId);
          await chrome.storage.session.remove("finishPrompt");
          sendResponse({ ok: true });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    case "dismiss-finish-prompt": {
      void chrome.storage.session.remove("finishPrompt").then(() => sendResponse({ ok: true }));
      return true;
    }

    case "resolve-conflict": {
      void (async () => {
        const settings = await getSettings();
        const api = new ApiClient(settings.apiBaseUrl, settings.token);
        try {
          if (msg.action === "finish") {
            await api.finishSession(msg.sessionId, { advance_progress: true });
          } else if (msg.action === "discard") {
            await api.discardSession(msg.sessionId);
          }
          await chrome.storage.session.remove("sessionConflict");
          await refreshBadge();
          sendResponse({ ok: true });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    case "list-pending": {
      void listPending().then((items) => sendResponse({ items }));
      return true;
    }

    case "retry-queue": {
      void runSync().then(async () => {
        const items = await listPending();
        sendResponse({ ok: true, remaining: items.length });
      });
      return true;
    }

    case "recorder-status": {
      void getRecorderStatus().then((status) => sendResponse({ ok: true, status }));
      return true;
    }

    case "recorder-arm": {
      void (async () => {
        try {
          const settings = await getSettings();
          await ensureOffscreenDocument();
          const streamId = await new Promise<string>((resolve, reject) => {
            chrome.tabCapture.getMediaStreamId({ targetTabId: msg.tabId }, (id) => {
              if (chrome.runtime.lastError || !id) {
                reject(new Error(chrome.runtime.lastError?.message || "Could not get tab media stream ID."));
              } else {
                resolve(id);
              }
            });
          });
          const res = (await chrome.runtime.sendMessage({
            type: "offscreen-arm",
            streamId,
            tabId: msg.tabId,
            lookbackSec: settings.lookbackSec,
            clipMaxMb: settings.clipMaxMb,
            videoBitrate: settings.videoBitrate,
          })) as { ok: boolean; status?: RecorderStatus; error?: string };
          if (res?.ok) {
            await chrome.action.setBadgeText({ text: "REC" });
            await chrome.action.setBadgeBackgroundColor({ color: "#c4302a" });
          }
          sendResponse(res);
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    case "recorder-disarm": {
      void (async () => {
        await chrome.runtime.sendMessage({ type: "offscreen-disarm" }).catch(() => {});
        await chrome.storage.session.remove("pendingClipTrim");
        await refreshBadge();
        sendResponse({ ok: true });
      })();
      return true;
    }

    case "recorder-start-clip": {
      void chrome.runtime
        .sendMessage({ type: "offscreen-start-clip" })
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    case "recorder-stop-clip": {
      void (async () => {
        try {
          const res = (await chrome.runtime.sendMessage({ type: "offscreen-stop-clip" })) as {
            ok: boolean;
            clip?: { name: string; bytes: number; lookbackSec: number; recordedSec: number };
            status?: RecorderStatus;
            error?: string;
          };
          if (res?.ok && res.clip) {
            await chrome.storage.session.set({ pendingClipTrim: res.clip });
          }
          sendResponse(res);
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    case "recorder-save-clip": {
      void (async () => {
        try {
          const settings = await getSettings();
          const api = new ApiClient(settings.apiBaseUrl, settings.token);
          const signature = await api.signClipUpload();
          const uploaded = (await chrome.runtime.sendMessage({
            type: "offscreen-mux-upload",
            startSec: msg.startSec,
            endTrimSec: msg.endTrimSec,
            signature,
          })) as { ok: boolean; public_id?: string; bytes?: number; duration?: number; error?: string };
          if (!uploaded?.ok || !uploaded.public_id) {
            sendResponse({ ok: false, error: uploaded?.error || "Clip upload failed." });
            return;
          }

          const sess = await chrome.storage.session.get(["activeCapture", "drafts"]);
          const capture = sess.activeCapture as CaptureSnapshot | undefined;
          const resolved = msg.resolved ?? capture?.resolved ?? null;
          const detected = capture?.detected ?? null;

          const payload: MomentCreatePayload = {
            kind: "SCENE",
            series: resolved?.series ?? null,
            season: resolved?.season ?? null,
            movie: resolved?.movie ?? null,
            episode_number: resolved?.season ? (detected?.episode ?? null) : null,
            timestamp_seconds: msg.timestampSeconds != null ? Math.max(0, Math.round(msg.timestampSeconds)) : null,
            text: msg.text.trim() || "Saved clip",
            why: msg.why.trim(),
            character_names: [],
            source: "EXTENSION",
            client_id: msg.captureId,
            source_meta: {
              provider: detected?.provider ?? null,
              adapter: detected?.adapter ?? null,
              url: capture?.url ?? "",
              page_title: detected?.pageTitle ?? "",
              detected_title: detected?.title ?? null,
              detected_episode: detected?.episode ?? null,
              external_ids: detected?.externalIds ?? [],
            },
            clip_public_id: uploaded.public_id,
            clip_bytes: uploaded.bytes,
            clip_duration_seconds: uploaded.duration,
          };

          await enqueuePending({
            id: msg.captureId,
            kind: "moment",
            createdAt: new Date().toISOString(),
            payload: payload as unknown as Record<string, unknown>,
            needsShow: !resolved,
            detected: detected ?? undefined,
            attempts: 0,
            lastError: null,
          });
          await chrome.storage.session.remove("pendingClipTrim");
          if (msg.tabId != null) {
            const drafts = { ...((sess.drafts as Record<string, PanelDraft> | undefined) ?? {}) };
            delete drafts[String(msg.tabId)];
            await chrome.storage.session.set({ drafts });
          }

          if (resolved) {
            await runSync();
          } else {
            await refreshBadge();
          }

          setTimeout(() => {
            void closeOpenPanel(msg.host, msg.tabId);
          }, 550);
          sendResponse({ ok: true, queuedNeedsShow: !resolved });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    case "test-connection": {
      void (async () => {
        const settings = await getSettings();
        const api = new ApiClient(msg.apiBaseUrl ?? settings.apiBaseUrl, msg.token ?? settings.token);
        try {
          const current = await api.testConnection();
          sendResponse({ ok: true, currentSession: current });
        } catch (err) {
          const status = err instanceof ApiError ? err.status : 0;
          sendResponse({ ok: false, status, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    case "settings-updated": {
      void bootstrapAllowlistedTabs().then(() => sendResponse({ ok: true }));
      return true;
    }

    case "get-status": {
      void (async () => {
        const pending = await listPending();
        const sess = await chrome.storage.session.get(["lastPlaying", "sessionConflict", "finishPrompt", "authError"]);
        sendResponse({
          pendingCount: pending.length,
          lastPlaying: sess.lastPlaying ?? null,
          sessionConflict: sess.sessionConflict ?? null,
          finishPrompt: sess.finishPrompt ?? null,
          authError: Boolean(sess.authError),
        });
      })();
      return true;
    }

    default:
      return false;
  }
});
