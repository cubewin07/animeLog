import type { FrameCollectionResult } from "../shared/messages";
import type { DetectedShow } from "../shared/types";
import { isUrlAllowed } from "./allowlist";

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
