import type { RuntimeMessage } from "../shared/messages";
import { getSettings } from "../shared/settings";
import { isUrlAllowed } from "./allowlist";
import { ApiClient, ApiError } from "./api";
import { drainQueue, dropQueuedPauses, enqueuePending, listPending } from "./queue";
import { ChromeExternalIdCache } from "./resolve";
import { ChromeTabSessionStore, WatchSessionDriver } from "./session-driver";
import { injectDetectorIntoOpenTabs, injectDetectorIntoTab, readTopFrameDetection } from "./watch-tab";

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
  store: new ChromeTabSessionStore(),
  async onSessionRunning(sessionId) {
    await dropQueuedPauses(sessionId);
    // Only one session can be open, so any earlier conflict is over.
    await chrome.storage.session.remove("sessionConflict");
    await refreshBadge();
  },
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

let syncing: Promise<void> = Promise.resolve();

/** One sync at a time, or the same moment could be sent twice. */
function runSync(): Promise<void> {
  const next = syncing.then(syncOnce);
  syncing = next.catch(() => {});
  return next;
}

async function syncOnce(): Promise<void> {
  const settings = await getSettings();
  const api = new ApiClient(settings.apiBaseUrl, settings.token);
  const result = await drainQueue(api);
  await chrome.storage.session.set({ authError: result.authError });
  await refreshBadge(result.authError);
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
