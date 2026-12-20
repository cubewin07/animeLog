import type { FrameCollectionResult } from "../shared/messages";
import type { DetectedShow } from "../shared/types";
import { isUrlAllowed } from "./allowlist";
import {
  mergeFrameResults,
  pictureCrop,
  type FractionRect,
  type MergedSnapshotFrames,
  type PictureProbe,
} from "./snapshot";

export async function injectDetectorIntoTab(
  tabId: number,
  tabUrl: string | undefined,
  allowlist: readonly string[],
): Promise<boolean> {
  if (!isUrlAllowed(tabUrl, allowlist)) return false;
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ["content/detector.js"],
    });
    return true;
  } catch {
    return false;
  }
}

export async function injectDetectorIntoOpenTabs(allowlist: readonly string[]): Promise<number> {
  if (!allowlist.length) return 0;
  let tabs: chrome.tabs.Tab[] = [];
  try {
    tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
  } catch {
    return 0;
  }
  let count = 0;
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id != null && (await injectDetectorIntoTab(tab.id, tab.url, allowlist))) {
        count++;
      }
    }),
  );
  return count;
}

export async function readTopFrameDetection(tabId: number): Promise<DetectedShow | null> {
  try {
    const response = (await chrome.tabs.sendMessage(
      tabId,
      { type: "collect-frame" },
      { frameId: 0 },
    )) as FrameCollectionResult | undefined;
    return response?.detected ?? null;
  } catch {
    return null;
  }
}

/** Runs in every frame: where its largest video's picture is, and where its iframes are. */
function probePicture(): PictureProbe {
  const all: HTMLVideoElement[] = [];
  const walk = (root: Document | ShadowRoot) => {
    root.querySelectorAll("video").forEach((v) => all.push(v));
    root.querySelectorAll("*").forEach((el) => el.shadowRoot && walk(el.shadowRoot));
  };
  walk(document);
  const v = all
    .filter((el) => el.readyState > 0 || el.currentTime > 0)
    .sort((a, b) => Number(a.paused) - Number(b.paused) || b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
  const fraction = (left: number, top: number, width: number, height: number) => ({
    x: left / innerWidth,
    y: top / innerHeight,
    w: width / innerWidth,
    h: height / innerHeight,
  });
  let picture: PictureProbe["picture"] = null;
  if (v) {
    const box = v.getBoundingClientRect();
    const ratio = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : box.width / box.height;
    const width = Math.min(box.width, box.height * ratio);
    const height = Math.min(box.height, box.width / ratio);
    picture = {
      ...fraction(box.left + (box.width - width) / 2, box.top + (box.height - height) / 2, width, height),
      paused: v.paused,
      area: v.clientWidth * v.clientHeight,
    };
  }
  return {
    isTop: window === window.top,
    frameUrl: location.href,
    picture,
    iframes: Array.from(document.querySelectorAll("iframe"), (f) => {
      const b = f.getBoundingClientRect();
      return { src: f.src, ...fraction(b.left, b.top, b.width, b.height) };
    }),
  };
}

export async function findPictureCrop(tabId: number): Promise<FractionRect | null> {
  try {
    const results = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: probePicture });
    return pictureCrop(results.map((r) => r.result).filter((r): r is PictureProbe => Boolean(r)));
  } catch {
    return null;
  }
}

export async function collectTabSnapshot(tabId: number): Promise<MergedSnapshotFrames> {
  // Ensure detector is present in all frames of this invoked tab (needed when triggered on a non-allowlisted tab).
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ["content/detector.js"],
    });
  } catch {
    // Some frames may disallow injection; proceed with what we can read.
  }

  let frames: FrameCollectionResult[] = [];
  try {
    const webNav = (
      chrome as unknown as {
        webNavigation?: { getAllFrames?: (o: { tabId: number }) => Promise<Array<{ frameId: number }>> };
      }
    ).webNavigation;
    const frameIds = webNav?.getAllFrames ? (await webNav.getAllFrames({ tabId })).map((f) => f.frameId) : [0];

    const settled = await Promise.all(
      frameIds.map(async (frameId) => {
        try {
          return (await chrome.tabs.sendMessage(tabId, { type: "collect-frame" }, { frameId })) as FrameCollectionResult;
        } catch {
          return null;
        }
      }),
    );
    frames = settled.filter((r): r is FrameCollectionResult => r !== null);
  } catch {
    frames = [];
  }

  // Also directly probe every frame for <video> state in case cross-origin frames didn't respond to frameId 0.
  try {
    const raw = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => {
        const all: HTMLVideoElement[] = [];
        const walk = (root: Document | ShadowRoot) => {
          root.querySelectorAll("video").forEach((v) => all.push(v));
          root.querySelectorAll("*").forEach((el) => el.shadowRoot && walk(el.shadowRoot));
        };
        walk(document);
        const usable = all.filter((v) => v.readyState > 0 || v.currentTime > 0);
        usable.sort(
          (a, b) =>
            Number(!b.paused) - Number(!a.paused) || b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight,
        );
        const v = usable[0];
        return {
          isTop: window === window.top,
          frameUrl: location.href,
          fullscreen: Boolean(document.fullscreenElement),
          video: v
            ? {
                currentTime: Number.isFinite(v.currentTime) ? v.currentTime : 0,
                duration: Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null,
                paused: v.paused,
                width: v.clientWidth || v.videoWidth || 0,
                height: v.clientHeight || v.videoHeight || 0,
              }
            : null,
          detected: null,
        };
      },
    });
    for (const item of raw) {
      if (item.result && !item.result.isTop && item.result.video) {
        frames.push(item.result);
      }
    }
  } catch {
    // Ignore restricted frames.
  }

  return mergeFrameResults(frames);
}

export async function findWatchTab(tabArg?: chrome.tabs.Tab): Promise<chrome.tabs.Tab | null> {
  const candidates: number[] = [];
  if (tabArg?.id != null) candidates.push(tabArg.id);
  try {
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (active?.id != null) candidates.push(active.id);
  } catch {
    // Ignore.
  }
  const { lastPlaying } = await chrome.storage.session.get("lastPlaying");
  if (lastPlaying?.tabId != null) candidates.push(lastPlaying.tabId);

  const unique = Array.from(new Set(candidates));
  for (const id of unique) {
    try {
      const tab = await chrome.tabs.get(id);
      if (!tab.url || !/^https?:/i.test(tab.url)) continue;
      const snap = await collectTabSnapshot(id);
      if (snap.video) return tab;
    } catch {
      continue;
    }
  }

  for (const id of unique) {
    try {
      const tab = await chrome.tabs.get(id);
      if (tab.url && /^https?:/i.test(tab.url)) return tab;
    } catch {
      continue;
    }
  }
  return null;
}
