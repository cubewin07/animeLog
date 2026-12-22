import type { DisplayMode } from "../shared/types";

const PANEL_W = 440;
const PANEL_H = 290; // The panel then fits the window to its content.
const POPUP_BOUNDS_KEY = "popupBoundsByLayout";

export function displayFor(
  displays: chrome.system.display.DisplayUnitInfo[],
  x: number,
  y: number,
): chrome.system.display.DisplayUnitInfo | undefined {
  return displays.find(
    (d) => x >= d.bounds.left && x < d.bounds.left + d.bounds.width && y >= d.bounds.top && y < d.bounds.top + d.bounds.height,
  );
}

function layoutSignature(displays: chrome.system.display.DisplayUnitInfo[]): string {
  return displays
    .map((d) => `${d.id}:${d.bounds.left},${d.bounds.top},${d.bounds.width}x${d.bounds.height}`)
    .sort()
    .join("|");
}

/**
 * Injected into the top frame via chrome.scripting.executeScript.
 * Uses a modal <dialog> inside a closed Shadow DOM so clicks & keys are trapped above
 * fullscreen video without exiting fullscreen (verified in Phase 0 pre-check).
 */
export function toggleOverlayInPage(panelUrl: string | null, action: "open" | "close"): { state: string; error?: string } {
  const ID = "__animelog_capture_overlay__";
  const w = window as unknown as { __alPrevFocus?: Element | null };
  const existing = document.getElementById(ID) as (HTMLElement & { __dialog?: HTMLDialogElement }) | null;

  if (existing) {
    try {
      existing.__dialog?.close();
    } catch {
      // Ignore if already closed.
    }
    existing.remove();
    const prev = w.__alPrevFocus;
    w.__alPrevFocus = null;
    if (prev instanceof HTMLElement && prev.isConnected) {
      try {
        prev.focus({ preventScroll: true });
      } catch {
        // Ignore focus errors.
      }
    }
    return { state: "closed" };
  }

  if (action === "close" || !panelUrl) return { state: "none" };
  if (typeof HTMLDialogElement !== "function") return { state: "error", error: "<dialog> unsupported" };

  w.__alPrevFocus = document.activeElement;
  const host = document.createElement("div");
  host.id = ID;
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    dialog {
      position: fixed;
      inset: auto 0 0 auto;
      /* Larger than the panel, which sits at the bottom right with room for its shadow. */
      width: 488px;
      height: 680px;
      max-width: 100vw;
      max-height: 100vh;
      margin: 0;
      padding: 0;
      border: 0;
      background: transparent;
      overflow: visible;
      color-scheme: normal;
    }
    dialog::backdrop { background: transparent; }
    iframe {
      width: 100%;
      height: 100%;
      border: 0;
      background: transparent;
      /* Same scheme as the panel's own document, or Chromium paints an opaque page behind it. */
      color-scheme: dark;
    }
  `;
  const dialog = document.createElement("dialog");
  const frame = document.createElement("iframe");
  frame.src = panelUrl;
  frame.title = "AnimeLog capture";
  dialog.append(frame);
  // Esc exits fullscreen at browser level; do not also silently dismiss the overlay.
  dialog.addEventListener("cancel", (e) => e.preventDefault());
  root.append(style, dialog);
  (host as HTMLElement & { __dialog?: HTMLDialogElement }).__dialog = dialog;
  document.documentElement.append(host);
  dialog.showModal();
  frame.focus();
  return { state: "open" };
}

export async function chooseHostMode(mode: DisplayMode): Promise<{
  host: "overlay" | "window";
  displays: chrome.system.display.DisplayUnitInfo[];
}> {
  let displays: chrome.system.display.DisplayUnitInfo[] = [];
  try {
    displays = await chrome.system.display.getInfo();
  } catch {
    displays = [];
  }
  if (mode === "overlay" || mode === "window") {
    return { host: mode, displays };
  }
  return { host: displays.length > 1 ? "window" : "overlay", displays };
}

export async function openPanelOverlay(tab: chrome.tabs.Tab, captureId: string): Promise<boolean> {
  if (tab.id == null) return false;
  const params = new URLSearchParams({ capture: captureId, tab: String(tab.id), host: "overlay" });
  const url = chrome.runtime.getURL(`panel.html?${params}`);
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [0] },
      func: toggleOverlayInPage,
      args: [url, "open"],
    });
    if (res?.result?.state === "open") {
      await chrome.storage.session.set({ overlayTabId: tab.id, watchWindowId: tab.windowId });
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function savePopupPosition(windowId: number): Promise<void> {
  try {
    const [win, displays] = await Promise.all([
      chrome.windows.get(windowId),
      chrome.system.display.getInfo(),
    ]);
    if (win.left == null || win.top == null) return;
    const sig = layoutSignature(displays);
    const data = await chrome.storage.local.get(POPUP_BOUNDS_KEY);
    const map = { ...((data[POPUP_BOUNDS_KEY] || {}) as Record<string, { left: number; top: number }>) };
    map[sig] = { left: win.left, top: win.top };
    await chrome.storage.local.set({ [POPUP_BOUNDS_KEY]: map });
  } catch {
    // Ignore if window already removed.
  }
}

export async function openPanelPopup(
  tab: chrome.tabs.Tab,
  captureId: string,
  displays: chrome.system.display.DisplayUnitInfo[],
): Promise<boolean> {
  if (tab.id == null) return false;
  const params = new URLSearchParams({ capture: captureId, tab: String(tab.id), host: "window" });
  const url = chrome.runtime.getURL(`panel.html?${params}`);

  const watch = await chrome.windows.get(tab.windowId);
  const cx = (watch.left ?? 0) + (watch.width ?? 1280) / 2;
  const cy = (watch.top ?? 0) + (watch.height ?? 800) / 2;
  const current = displayFor(displays, cx, cy) || displays[0];
  const other = displays.find((d) => d.id !== current?.id) || current;
  const wa = other?.workArea || { left: 0, top: 0, width: 1280, height: 800 };

  let left = Math.round(wa.left + wa.width - PANEL_W - 40);
  let top = Math.round(wa.top + 60);
  try {
    const sig = layoutSignature(displays);
    const data = await chrome.storage.local.get(POPUP_BOUNDS_KEY);
    const saved = ((data[POPUP_BOUNDS_KEY] || {}) as Record<string, { left: number; top: number }>)[sig];
    if (saved && displayFor(displays, saved.left, saved.top)) {
      left = saved.left;
      top = saved.top;
    }
  } catch {
    // Fall back to default corner.
  }

  const win = await chrome.windows.create({
    url,
    type: "popup",
    left,
    top,
    width: PANEL_W,
    height: PANEL_H,
    focused: true,
  });
  if (win?.id != null) {
    await chrome.storage.session.set({ popupWindowId: win.id, watchWindowId: tab.windowId });
    return true;
  }
  return false;
}

/** Whether the panel is still on the page; a reload takes it away without telling anyone. */
export async function overlayIsOpen(tabId: number): Promise<boolean> {
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: () => Boolean(document.getElementById("__animelog_capture_overlay__")),
    });
    return Boolean(res?.result);
  } catch {
    return false;
  }
}

/** Close the panel. Returns whether there was one to close. */
export async function closeOpenPanel(host?: "overlay" | "window" | "tab", tabId?: number | null): Promise<boolean> {
  const sess = await chrome.storage.session.get(["popupWindowId", "overlayTabId", "watchWindowId"]);
  const watchWindowId = sess.watchWindowId as number | undefined;

  if (host === "window" || (!host && sess.popupWindowId != null)) {
    let closed = false;
    if (sess.popupWindowId != null) {
      await savePopupPosition(sess.popupWindowId);
      closed = await chrome.windows.remove(sess.popupWindowId).then(
        () => true,
        () => false,
      );
    }
    await chrome.storage.session.remove("popupWindowId");
    if (watchWindowId != null) {
      await chrome.windows.update(watchWindowId, { focused: true }).catch(() => {});
    }
    return closed;
  }

  let closed = false;
  const targetTab = tabId ?? (sess.overlayTabId as number | undefined);
  if (targetTab != null) {
    closed = await chrome.scripting
      .executeScript({
        target: { tabId: targetTab, frameIds: [0] },
        func: toggleOverlayInPage,
        args: [null, "close"],
      })
      .then(
        ([res]) => res?.result?.state === "closed",
        () => false,
      );
  }
  await chrome.storage.session.remove("overlayTabId");
  return closed;
}
