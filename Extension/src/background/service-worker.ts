import type { RuntimeMessage } from "../shared/messages";
import { getSettings } from "../shared/settings";
import type { CaptureSnapshot, MomentCreatePayload, PanelDraft, RecorderStatus, ResolvedShow } from "../shared/types";
import { isUrlAllowed } from "./allowlist";
import { ApiClient, ApiError } from "./api";
import { chooseHostMode, closeOpenPanel, openPanelOverlay, openPanelPopup, overlayIsOpen, savePopupPosition } from "./display";
import { deleteFrameBlob, drainQueue, dropQueuedPauses, enqueuePending, listPending, putFrameBlob } from "./queue";
import { cacheKey, ChromeExternalIdCache, linkExternalId, resolveDetectedShow, toCached } from "./resolve";
import { ChromeTabSessionStore, WatchSessionDriver } from "./session-driver";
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

/** The badge says the most important thing: a bad token, recording, a question, then what's waiting to be sent. */
async function refreshBadge(): Promise<void> {
  const { authError, sessionConflict } = await chrome.storage.session.get(["authError", "sessionConflict"]);
  const recording = (await getRecorderStatus()).state !== "idle";
  const waiting = (await listPending()).length;
  const [text, color] = authError
    ? ["401", "#c4302a"]
    : recording
      ? ["REC", "#c4302a"]
      : sessionConflict
        ? ["!", "#955b17"]
        : [waiting ? String(waiting) : "", "#2b59a6"];
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color });
}

/** A capture's picture is only kept while a queued moment still needs it. */
async function releaseFrame(capture: CaptureSnapshot | undefined): Promise<void> {
  if (!capture?.frameKey) return;
  const queued = (await listPending()).some((item) => item.frameKey === capture.frameKey);
  if (!queued) await deleteFrameBlob(capture.frameKey);
}

async function currentApi(): Promise<ApiClient> {
  const settings = await getSettings();
  return new ApiClient(settings.apiBaseUrl, settings.token);
}

/** This session is over: forget what was asked about it, and start what it was in the way of. */
async function sessionOver(sessionId: number): Promise<void> {
  const { sessionConflict, finishPrompt } = await chrome.storage.session.get(["sessionConflict", "finishPrompt"]);
  if (finishPrompt?.sessionId === sessionId) await chrome.storage.session.remove("finishPrompt");
  await sessionDriver.markFinished(sessionId);
  if (sessionConflict?.openSession?.id === sessionId) {
    await chrome.storage.session.remove("sessionConflict");
    await sessionDriver.conflictResolved();
  }
  await refreshBadge();
}

/** Finished or discarded somewhere else already, which is what was asked for. */
const alreadyOver = (err: unknown) => err instanceof ApiError && (err.status === 404 || /already finished/i.test(err.message));

export const sessionDriver = new WatchSessionDriver({
  getSettings,
  getApi: (settings) => new ApiClient(settings.apiBaseUrl, settings.token),
  cache,
  store: new ChromeTabSessionStore(),
  async onSessionRunning(sessionId) {
    await dropQueuedPauses(sessionId);
    // Only one session can be open, so any earlier conflict is over.
    await chrome.storage.session.remove("sessionConflict");
    await refreshBadge();
  },
  async onConflict(conflict) {
    await chrome.storage.session.set({ sessionConflict: conflict });
    await refreshBadge();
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

let syncing: Promise<void> = Promise.resolve();

/** One sync at a time, or the same moment could be sent twice. */
function runSync(): Promise<void> {
  const next = syncing.then(syncOnce);
  syncing = next.catch(() => {});
  return next;
}

async function syncOnce(): Promise<void> {
  const result = await drainQueue(await currentApi());
  await chrome.storage.session.set({ authError: result.authError });
  await refreshBadge();
  if (!result.authError) await sessionDriver.sync();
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
  clip: null,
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
    // The recorder holds on to the clip until it's saved or discarded; the panel asks for it.
    await chrome.runtime.sendMessage({ type: "offscreen-stop-clip" }).catch(() => null);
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
  // After the page has reloaded there is no overlay left to close, and the hotkey opens a new one.
  if (sess.overlayTabId != null) {
    if (stoppedClip ? await overlayIsOpen(sess.overlayTabId) : await closeOpenPanel("overlay", sess.overlayTabId)) return;
  }

  const watchTab = await findWatchTab(tabArg);
  if (!watchTab || watchTab.id == null) return;

  const captureId = crypto.randomUUID();
  let frameDataUrl: string | null = null;
  let frameKey: string | null = null;

  // Pre-capture frame BEFORE any UI opens so the panel never appears in the screenshot.
  // Only the tab in front can be photographed; for any other this would be a picture of the wrong page.
  if (watchTab.active) {
    try {
      frameDataUrl = await chrome.tabs.captureVisibleTab(watchTab.windowId, { format: "jpeg", quality: 90 });
    } catch {
      frameDataUrl = null;
    }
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

  const { activeCapture: previous } = await chrome.storage.session.get("activeCapture");
  await chrome.storage.session.set({ activeCapture: snapshot });
  await releaseFrame(previous);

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

async function linkShow(msg: Extract<RuntimeMessage, { type: "link-show" }>): Promise<ResolvedShow> {
  const api = await currentApi();
  const ids = msg.detected?.externalIds ?? [];
  const { series, seriesTitle, season, seasonTitle, movie, movieTitle } = msg;
  const resolved: ResolvedShow = {
    series,
    seriesTitle,
    season,
    seasonTitle,
    movie,
    movieTitle,
    matchedBy: ids[0] ?? { provider: "manual", value: String(series) },
  };

  for (const candidate of ids) {
    let sent = true;
    try {
      await linkExternalId(candidate, resolved, api);
    } catch {
      sent = false; // Kept here, and sent the next time this show is looked up.
    }
    await cache.set(cacheKey(candidate), toCached(resolved, Date.now(), !sent));
  }

  const { activeCapture } = await chrome.storage.session.get("activeCapture");
  if (activeCapture && msg.captureId && activeCapture.captureId === msg.captureId) {
    await chrome.storage.session.set({ activeCapture: { ...activeCapture, resolved } });
    void trackIfPlaying(activeCapture.tabId);
  }

  const idKeys = new Set(ids.map(cacheKey));
  for (const item of await listPending()) {
    if (!item.needsShow) continue;
    const matchesExt = Boolean(item.detected?.externalIds.some((c) => idKeys.has(cacheKey(c))));
    if (msg.pendingItemId !== item.id && !matchesExt) continue;
    // Saved without a show, a moment has no episode either: that needs a season.
    const episode = season ? (item.detected?.episode ?? item.payload.episode_number ?? null) : null;
    await enqueuePending({
      ...item,
      needsShow: false,
      lastError: null,
      payload: { ...item.payload, series, season, movie, episode_number: episode },
    });
  }
  await runSync();
  return resolved;
}

/** The episode was already playing when its show got linked, so its play event has come and gone. */
async function trackIfPlaying(tabId: number): Promise<void> {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab?.url) return;
  const { video, detected } = await collectTabSnapshot(tabId);
  if (!video || video.paused) return;
  await sessionDriver.handleVideoEvent({ tabId, tabUrl: tab.url, event: "play", video, detected });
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

/** Kept in the order they came: a play must not overtake the pause before it. */
let videoEvents: Promise<void> = Promise.resolve();

chrome.runtime.onMessage.addListener((msg: RuntimeMessage, sender, sendResponse) => {
  switch (msg?.type) {
    case "video-event": {
      const tabId = sender.tab?.id;
      const tabUrl = sender.tab?.url;
      if (tabId == null || !tabUrl) return false;
      const handle = async () => {
        const settings = await getSettings();
        if (!isUrlAllowed(tabUrl, settings.allowlist)) return;
        if (msg.event === "play") {
          await chrome.storage.session.set({
            lastPlaying: { tabId, tabUrl, at: Date.now(), event: msg.event },
          });
        }
        const detected = msg.event === "play" ? await readTopFrameDetection(tabId) : null;
        await sessionDriver.handleVideoEvent({
          tabId,
          tabUrl,
          event: msg.event,
          video: msg.video,
          detected,
        });
      };
      videoEvents = videoEvents.then(handle).catch(() => {});
      return false;
    }

    case "get-capture": {
      void (async () => {
        const sess = await chrome.storage.session.get([
          "activeCapture",
          "drafts",
          "sessionConflict",
          "finishPrompt",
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
        await releaseFrame(capture);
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

        // It's safe in the queue; a sleeping server is no reason to keep the panel waiting.
        if (resolved) void runSync();
        else await refreshBadge();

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
        const api = await currentApi();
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
        const api = await currentApi();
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
        try {
          sendResponse({ ok: true, resolved: await linkShow(msg) });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      })();
      return true;
    }

    case "finish-episode": {
      void (async () => {
        try {
          const api = await currentApi();
          await api.finishSession(msg.sessionId, {
            episode_score: msg.episodeScore,
            thought: msg.thought,
            advance_progress: true,
          });
          await sessionOver(msg.sessionId);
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
        try {
          if (msg.action === "leave") {
            await chrome.storage.session.remove("sessionConflict");
            await refreshBadge();
          } else {
            const api = await currentApi();
            try {
              if (msg.action === "finish") await api.finishSession(msg.sessionId, { advance_progress: true });
              else await api.discardSession(msg.sessionId);
            } catch (err) {
              if (!alreadyOver(err)) throw err;
            }
            await sessionOver(msg.sessionId);
          }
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
          await refreshBadge();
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
        await refreshBadge();
        sendResponse({ ok: true });
      })();
      return true;
    }

    case "recorder-ended": {
      void refreshBadge();
      return false;
    }

    case "recorder-discard-clip": {
      void chrome.runtime
        .sendMessage({ type: "offscreen-discard-clip" })
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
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
      void chrome.runtime
        .sendMessage({ type: "offscreen-stop-clip" })
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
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
          if (msg.tabId != null) {
            const drafts = { ...((sess.drafts as Record<string, PanelDraft> | undefined) ?? {}) };
            delete drafts[String(msg.tabId)];
            await chrome.storage.session.set({ drafts });
          }

          if (resolved) void runSync();
          else await refreshBadge();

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
