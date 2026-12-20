// AnimeLog capture spikes: service worker.
// Throwaway Phase 0 code (docs/plans/watch-capture/implementation.md). Not the real extension.

const PANEL_W = 440;
const PANEL_H = 290; // the panel then fits the window to its content
const SETTLE_MS = 800;
const SAVED_MS = 700; // how long "Saved" stays up before the panel closes

// ---------- results log (shown live in the lab) ----------

let logChain = Promise.resolve();
function log(type, data = {}) {
  logChain = logChain
    .then(async () => {
      const { log: entries = [] } = await chrome.storage.local.get('log');
      entries.push({ at: new Date().toISOString(), type, ...data });
      if (entries.length > 300) entries.splice(0, entries.length - 300);
      await chrome.storage.local.set({ log: entries });
    })
    .catch(() => {});
  return logChain;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getSettings() {
  const { settings = {} } = await chrome.storage.local.get('settings');
  return { displayMode: 'auto', ...settings };
}

// ---------- lab page ----------

async function openLab() {
  const url = chrome.runtime.getURL('lab.html');
  const [existing] = await chrome.tabs.query({ url });
  if (existing) {
    await chrome.tabs.update(existing.id, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  openLab();
  registerDetector();
});
chrome.runtime.onStartup.addListener(() => registerDetector());

chrome.action.onClicked.addListener(async (tab) => {
  // A toolbar click is an "invocation" on this tab (activeTab), like the hotkey.
  if (tab?.id && /^https?:/.test(tab.url || '')) {
    await chrome.storage.session.set({ lastInvoked: { tabId: tab.id, url: tab.url, at: Date.now(), via: 'toolbar' } });
  }
  await openLab();
});

// ---------- detector (play/pause reports from every frame) ----------

async function registerDetector() {
  const granted = await chrome.permissions.contains({ origins: ['<all_urls>'] });
  if (!granted) return { registered: false, reason: 'All-sites access not granted yet' };
  const base = { id: 'detector', js: ['detector.js'], matches: ['<all_urls>'], allFrames: true, runAt: 'document_start', persistAcrossSessions: true };
  try {
    const existing = await chrome.scripting.getRegisteredContentScripts({ ids: ['detector'] });
    if (!existing.length) {
      try {
        await chrome.scripting.registerContentScripts([{ ...base, matchOriginAsFallback: true }]);
      } catch {
        await chrome.scripting.registerContentScripts([base]);
      }
    }
  } catch (e) {
    return { registered: false, reason: String(e) };
  }
  // Also inject into tabs that are already open.
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
  await Promise.all(
    tabs.map((t) => chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ['detector.js'] }).catch(() => {})),
  );
  return { registered: true, injectedInto: tabs.length };
}
chrome.permissions.onAdded.addListener(() => registerDetector());

// ---------- frame inspection (runs inside the page, one call per frame) ----------

function collectFrame(full) {
  const allVideos = [];
  const walk = (root) => {
    root.querySelectorAll('video').forEach((v) => allVideos.push(v));
    root.querySelectorAll('*').forEach((el) => el.shadowRoot && walk(el.shadowRoot));
  };
  walk(document);
  const usable = allVideos.filter((v) => v.readyState > 0 || v.currentTime > 0);
  usable.sort(
    (a, b) => Number(!b.paused) - Number(!a.paused) || b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight,
  );
  const v = usable[0];
  // Where the picture itself is (without letterbox bars), as fractions of this frame's viewport.
  const pictureRect = (el) => {
    const box = el.getBoundingClientRect();
    const ratio = el.videoWidth && el.videoHeight ? el.videoWidth / el.videoHeight : box.width / box.height;
    const w = Math.min(box.width, box.height * ratio);
    const h = Math.min(box.height, box.width / ratio);
    return { x: (box.left + (box.width - w) / 2) / innerWidth, y: (box.top + (box.height - h) / 2) / innerHeight, w: w / innerWidth, h: h / innerHeight };
  };
  const out = {
    isTop: window === window.top,
    frameUrl: location.href,
    videosFound: allVideos.length,
    video: v
      ? {
          currentTime: v.currentTime,
          duration: Number.isFinite(v.duration) ? v.duration : null,
          paused: v.paused,
          width: v.clientWidth,
          height: v.clientHeight,
          rect: pictureRect(v),
          src: (v.currentSrc || (v.srcObject ? '[MediaStream]' : '')).slice(0, 160),
        }
      : null,
    fullscreen: !!document.fullscreenElement,
  };
  if (full && out.isTop) {
    out.title = document.title;
    out.ogTitle = document.querySelector('meta[property="og:title"]')?.content || null;
    out.headings = [...document.querySelectorAll('h1, h2')].slice(0, 4).map((h) => h.textContent.trim().slice(0, 120));
    out.jsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent.slice(0, 1500));
    out.iframes = [...document.querySelectorAll('iframe')].map((f) => (f.src || '').slice(0, 200));
    out.iframeRects = [...document.querySelectorAll('iframe')].map((f) => {
      const b = f.getBoundingClientRect();
      return { src: f.src || '', x: b.left / innerWidth, y: b.top / innerHeight, w: b.width / innerWidth, h: b.height / innerHeight };
    });
    // anikoto: ids first, names only for display and search (design.md §3).
    const active = document.querySelector('#w-episodes a.active');
    const name = document.querySelector('h1.d-title')?.textContent.trim();
    if (name) {
      out.show = {
        name,
        episode: active?.dataset.num || location.pathname.match(/\/ep-(\d+)/)?.[1] || null,
        ids: { myanimelist: active?.dataset.mal || null, anikoto: document.querySelector('#watch-main')?.dataset.id || null },
      };
    }
  }
  return out;
}

// The video's place in the visible tab, as fractions, or null when it can't be worked out.
function cropFor(top, videoFrame) {
  if (!videoFrame) return null;
  let { x, y, w, h } = videoFrame.video.rect;
  if (!videoFrame.isTop) {
    const sameHost = (src) => {
      try {
        return new URL(src).host === new URL(videoFrame.frameUrl).host;
      } catch {
        return false;
      }
    };
    const frames = top?.iframeRects || [];
    const f = frames.find((r) => r.src === videoFrame.frameUrl) || frames.find((r) => sameHost(r.src));
    if (!f) return null;
    [x, y, w, h] = [f.x + x * f.w, f.y + y * f.h, w * f.w, h * f.h];
  }
  const right = Math.min(1, x + w);
  const bottom = Math.min(1, y + h);
  x = Math.max(0, x);
  y = Math.max(0, y);
  return right - x > 0.1 && bottom - y > 0.1 ? { x, y, w: right - x, h: bottom - y } : null;
}

async function inspectTab(tabId, full) {
  try {
    const results = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: collectFrame, args: [full] });
    const frames = results.map((r) => ({ frameId: r.frameId, ...r.result }));
    const top = frames.find((f) => f.isTop) || null;
    const withVideo = frames.filter((f) => f.video);
    withVideo.sort(
      (a, b) => Number(!b.video.paused) - Number(!a.video.paused) || b.video.width * b.video.height - a.video.width * a.video.height,
    );
    return { ok: true, top, videoFrame: withVideo[0] || null, crop: cropFor(top, withVideo[0]), frameCount: frames.length };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

async function topFullscreen(tabId) {
  try {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: () => {
        const fe = document.fullscreenElement;
        return { fullscreen: !!fe, element: fe ? fe.tagName.toLowerCase() : null };
      },
    });
    return r.result;
  } catch (e) {
    return { error: String(e) };
  }
}

async function windowState(windowId) {
  try {
    const w = await chrome.windows.get(windowId);
    return { state: w.state, focused: w.focused, left: w.left, top: w.top, width: w.width, height: w.height };
  } catch (e) {
    return { error: String(e) };
  }
}

// ---------- which tab is the "watch tab"? ----------

async function findWatchTab(tabArg) {
  const ids = [];
  if (tabArg?.id) ids.push({ id: tabArg.id, why: 'command tab argument' });
  try {
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (active) ids.push({ id: active.id, why: 'active tab of last-focused window' });
  } catch {}
  const { lastPlaying } = await chrome.storage.session.get('lastPlaying');
  if (lastPlaying?.tabId) ids.push({ id: lastPlaying.tabId, why: 'tab that last reported play' });

  const seen = new Set();
  for (const c of ids) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const info = await inspectTab(c.id, false);
    if (info.ok && info.videoFrame) {
      const tab = await chrome.tabs.get(c.id);
      return { tab, why: c.why, hasVideo: true };
    }
  }
  const fallback = ids[0] ? await chrome.tabs.get(ids[0].id).catch(() => null) : null;
  return { tab: fallback, why: fallback ? `${ids[0].why} (no video found anywhere)` : 'no tab', hasVideo: false };
}

// ---------- overlay (runs inside the page's top frame) ----------

function overlayToggle(panelUrl, action) {
  // A modal <dialog> is the only top-layer element that receives clicks and keys above a
  // fullscreen element in Chromium; popovers and non-modal dialogs are drawn but inert.
  const ID = '__animelog_spike_overlay__';
  const existing = document.getElementById(ID);
  const describe = () => {
    const fe = document.fullscreenElement;
    return { fullscreen: !!fe, fullscreenElement: fe ? fe.tagName.toLowerCase() : null };
  };
  if (existing) {
    try {
      existing.__dialog?.close();
    } catch {}
    existing.remove();
    const prev = window.__alPrevFocus;
    window.__alPrevFocus = null;
    if (prev && prev.isConnected) {
      try {
        prev.focus({ preventScroll: true });
      } catch {}
    }
    return { state: 'closed', ...describe() };
  }
  if (action === 'close') return { state: 'none', ...describe() };
  if (typeof HTMLDialogElement !== 'function') return { state: 'error', error: '<dialog> not supported' };

  window.__alPrevFocus = document.activeElement;
  const host = document.createElement('div');
  host.id = ID;
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    dialog { position: fixed; inset: auto 0 0 auto; width: 488px; height: 660px;
      max-width: 100vw; max-height: 100vh; margin: 0; padding: 0;
      border: 0; background: transparent; overflow: visible; color-scheme: normal; }
    dialog::backdrop { background: transparent; }
    /* Same scheme as the panel's own document, or Chromium paints an opaque page behind it. */
    iframe { width: 100%; height: 100%; border: 0; background: transparent; color-scheme: dark; }`;
  const dialog = document.createElement('dialog');
  const frame = document.createElement('iframe');
  frame.src = panelUrl;
  frame.title = 'AnimeLog capture';
  dialog.append(frame);
  // Esc exits fullscreen at browser level anyway; don't let it also silently close the panel.
  dialog.addEventListener('cancel', (e) => e.preventDefault());
  root.append(style, dialog);
  host.__dialog = dialog;
  document.documentElement.append(host);
  dialog.showModal();
  frame.focus();
  return { state: 'open', ...describe() };
}

// ---------- hotkey ----------

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'open-capture') handleHotkey(tab).catch((e) => log('error', { where: 'hotkey', error: String(e) }));
});

async function handleHotkey(tabArg) {
  const pressedAt = Date.now();
  const lastFocused = await chrome.windows.getLastFocused().catch(() => null);
  const sess = await chrome.storage.session.get(['popupWindowId', 'overlayTabId', 'watchWindowId']);

  // Toggle: a second press closes whatever is open.
  if (sess.popupWindowId && (await chrome.windows.get(sess.popupWindowId).catch(() => null))) {
    await closePanel({ host: 'window', reason: 'hotkey toggle' });
    return;
  }
  if (sess.overlayTabId && (await chrome.tabs.get(sess.overlayTabId).catch(() => null))) {
    await closePanel({ host: 'overlay', tabId: sess.overlayTabId, reason: 'hotkey toggle' });
    return;
  }

  const found = await findWatchTab(tabArg);
  const hotkeyInfo = {
    commandTabArg: tabArg ? { id: tabArg.id, url: (tabArg.url || '').slice(0, 120) } : null,
    lastFocusedWindow: lastFocused ? { id: lastFocused.id, focused: lastFocused.focused, type: lastFocused.type } : null,
    chosenTab: found.tab ? { id: found.tab.id, url: (found.tab.url || '').slice(0, 120) } : null,
    why: found.why,
    browserFocused: !!lastFocused?.focused,
  };
  if (!found.tab) {
    await log('hotkey', { ...hotkeyInfo, result: 'no tab to capture' });
    return;
  }
  const tab = found.tab;
  if (tabArg?.id && /^https?:/.test(tabArg.url || '')) {
    await chrome.storage.session.set({ lastInvoked: { tabId: tabArg.id, url: tabArg.url, at: pressedAt, via: 'hotkey' } });
  }

  // Pre-capture the frame BEFORE any UI appears (decision D4).
  let frame = null;
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 85 });
    frame = { dataUrl, ms: Date.now() - pressedAt };
  } catch (e) {
    frame = { error: String(e) };
  }

  const snapshot = await inspectTab(tab.id, true);
  const captureId = crypto.randomUUID();
  await chrome.storage.session.set({
    capture: { captureId, pressedAt, tabId: tab.id, windowId: tab.windowId, url: tab.url, snapshot, hotkey: hotkeyInfo },
    frame: { captureId, ...frame },
  });

  const settings = await getSettings();
  let mode = settings.displayMode;
  let displays = [];
  try {
    displays = await chrome.system.display.getInfo();
  } catch {}
  if (mode === 'auto') mode = displays.length > 1 ? 'window' : 'overlay';

  const before = { window: await windowState(tab.windowId), page: await topFullscreen(tab.id) };
  const params = new URLSearchParams({ capture: captureId, tab: String(tab.id), win: String(tab.windowId) });

  let opened;
  if (mode === 'window') opened = await openPopup(tab, params, displays);
  else opened = await openOverlay(tab, params);

  await sleep(SETTLE_MS);
  const after = { window: await windowState(tab.windowId), page: await topFullscreen(tab.id) };
  await log('panel-open', {
    mode,
    hotkey: hotkeyInfo,
    frameCapture: frame.error ? { error: frame.error } : { ok: true, ms: frame.ms },
    snapshotOk: snapshot.ok,
    videoTime: snapshot.videoFrame?.video?.currentTime ?? null,
    show: snapshot.top?.show ?? null,
    pageTitle: snapshot.top?.title ?? null,
    ogTitle: snapshot.top?.ogTitle ?? null,
    crop: snapshot.crop ?? null,
    videoFrameUrl: snapshot.videoFrame?.frameUrl?.slice(0, 120) ?? null,
    opened,
    before,
    after,
    fullscreenKept: before.page?.fullscreen ? !!after.page?.fullscreen : null,
  });
}

async function openOverlay(tab, params) {
  params.set('host', 'overlay');
  const url = chrome.runtime.getURL(`panel.html?${params}`);
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [0] }, func: overlayToggle, args: [url, 'open'] });
    if (r.result?.state === 'open') await chrome.storage.session.set({ overlayTabId: tab.id, watchWindowId: tab.windowId });
    return { host: 'overlay', ...r.result };
  } catch (e) {
    return { host: 'overlay', state: 'error', error: String(e) };
  }
}

function displayFor(displays, x, y) {
  return displays.find((d) => x >= d.bounds.left && x < d.bounds.left + d.bounds.width && y >= d.bounds.top && y < d.bounds.top + d.bounds.height);
}

async function openPopup(tab, params, displays) {
  params.set('host', 'window');
  const url = chrome.runtime.getURL(`panel.html?${params}`);
  const watch = await chrome.windows.get(tab.windowId);
  const cx = watch.left + watch.width / 2;
  const cy = watch.top + watch.height / 2;
  const current = displayFor(displays, cx, cy) || displays[0];
  const other = displays.find((d) => d.id !== current?.id) || current;
  const wa = other?.workArea || { left: 0, top: 0, width: 1280, height: 800 };
  const left = Math.round(wa.left + wa.width - PANEL_W - 40);
  const top = Math.round(wa.top + 60);
  try {
    const win = await chrome.windows.create({ url, type: 'popup', left, top, width: PANEL_W, height: PANEL_H, focused: true });
    await chrome.storage.session.set({ popupWindowId: win.id, watchWindowId: tab.windowId });
    const landed = displayFor(displays, win.left + win.width / 2, win.top + win.height / 2);
    return {
      host: 'window',
      state: 'open',
      displays: displays.length,
      watchDisplay: current?.name || current?.id,
      targetDisplay: other?.name || other?.id,
      landedDisplay: landed?.name || landed?.id || 'unknown',
      onOtherDisplay: !!landed && landed.id !== current?.id,
      bounds: { left: win.left, top: win.top, width: win.width, height: win.height },
    };
  } catch (e) {
    return { host: 'window', state: 'error', error: String(e) };
  }
}

async function closePanel({ host, tabId, reason }) {
  const sess = await chrome.storage.session.get(['popupWindowId', 'overlayTabId', 'watchWindowId']);
  const watchWindowId = sess.watchWindowId;
  const watchTabId = tabId || sess.overlayTabId || (await chrome.storage.session.get('capture')).capture?.tabId;
  let result;
  if (host === 'window') {
    if (sess.popupWindowId) await chrome.windows.remove(sess.popupWindowId).catch(() => {});
    await chrome.storage.session.remove('popupWindowId');
    if (watchWindowId) await chrome.windows.update(watchWindowId, { focused: true }).catch(() => {});
    result = { host };
  } else {
    try {
      const [r] = await chrome.scripting.executeScript({ target: { tabId: watchTabId, frameIds: [0] }, func: overlayToggle, args: [null, 'close'] });
      result = { host, ...r.result };
    } catch (e) {
      result = { host, error: String(e) };
    }
    await chrome.storage.session.remove('overlayTabId');
  }
  await sleep(SETTLE_MS);
  const after = {
    window: watchWindowId ? await windowState(watchWindowId) : null,
    page: watchTabId ? await topFullscreen(watchTabId) : null,
  };
  await log('panel-close', { reason, result, after });
}

chrome.windows.onRemoved.addListener(async (id) => {
  const { popupWindowId } = await chrome.storage.session.get('popupWindowId');
  if (id === popupWindowId) await chrome.storage.session.remove('popupWindowId');
});

// ---------- offscreen document check (spike 0.0) ----------

async function testOffscreen() {
  if (!chrome.offscreen?.createDocument) return { ok: false, error: 'chrome.offscreen is missing' };
  try {
    if (await chrome.offscreen.hasDocument?.()) await chrome.offscreen.closeDocument();
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['USER_MEDIA'],
      justification: 'Spike: check that offscreen documents work in this browser',
    });
    const pong = await chrome.runtime.sendMessage({ type: 'offscreen-ping' });
    await chrome.offscreen.closeDocument();
    return { ok: pong?.ok === true, detail: pong };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

// ---------- messages ----------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  switch (msg?.type) {
    case 'video-event':
      if (sender.tab?.id) {
        chrome.storage.session.set({ lastPlaying: { tabId: sender.tab.id, at: Date.now(), event: msg.event } });
        log('video-event', { tabId: sender.tab.id, event: msg.event, currentTime: msg.currentTime, frameUrl: (msg.frameUrl || '').slice(0, 100) });
      }
      return false;
    case 'panel-close':
      closePanel({ host: msg.host, tabId: msg.tabId, reason: msg.reason || 'panel' }).then(() => sendResponse({ ok: true }));
      return true;
    case 'panel-save':
      log('panel-save', { host: msg.host, text: msg.text, keysSeenByPanel: msg.keys, captureId: msg.captureId })
        .then(() => sleep(SAVED_MS))
        .then(() => closePanel({ host: msg.host, tabId: msg.tabId, reason: 'saved' }))
        .then(() => sendResponse({ ok: true }));
      return true;
    case 'test-offscreen':
      testOffscreen().then(sendResponse);
      return true;
    case 'register-detector':
      registerDetector().then(sendResponse);
      return true;
    default:
      return false;
  }
});
// Hook for the automated pre-check (Playwright); not used by the extension itself.
globalThis.spikeTest = { handleHotkey, closePanel, inspectTab };
