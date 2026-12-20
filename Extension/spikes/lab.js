// Phase 0 lab: runs each spike, shows the live log from the service worker, builds the report.
import { Recorder } from './lib/recorder.js';
import { createSyntheticSource } from './lib/synthetic.js';
import { $, download, escapeHtml, heapMb, loadImage, luminance, mb, videoLuminance } from './lib/util.js';

const SPIKES = [
  ['0.0', 'Dia runs the extension'],
  ['0.1', 'Overlay over fullscreen on anikoto'],
  ['0.2', 'Second-monitor popup on macOS'],
  ['0.3', 'Global hotkey'],
  ['0.4', 'anikoto capture and page structure'],
  ['0.5', 'Open-ended recording, trim and mux'],
];

let results = { checks: [], s04: {}, s05: {}, status: {}, notes: {} };

async function loadResults() {
  const stored = (await chrome.storage.local.get('results')).results;
  if (stored) results = { ...results, ...stored };
}
async function saveResults() {
  await chrome.storage.local.set({ results });
}

// ---------- setup ----------

async function refreshGrant() {
  const ok = await chrome.permissions.contains({ origins: ['<all_urls>'] });
  $('#grantStatus').innerHTML = ok ? '<span class="ok">Granted</span>' : 'Not granted yet';
  $('#grant').disabled = ok;
  return ok;
}

$('#grant').addEventListener('click', async () => {
  const ok = await chrome.permissions.request({ origins: ['<all_urls>'] });
  if (ok) {
    const r = await chrome.runtime.sendMessage({ type: 'register-detector' });
    $('#grantStatus').innerHTML = `<span class="ok">Granted</span> <small class="muted">${escapeHtml(JSON.stringify(r))}</small>`;
  }
  refreshGrant();
});

async function refreshShortcut() {
  const cmds = await chrome.commands.getAll();
  const cmd = cmds.find((c) => c.name === 'open-capture');
  const sc = cmd?.shortcut || '';
  $('#shortcut').textContent = sc || 'none assigned';
  $('#shortcut').className = sc ? 'ok' : 'bad';
  $('#shortcutHint').textContent = sc
    ? 'Change it on the shortcuts page if Dia already uses it. Avoid ⌘⇧3–6 (macOS screenshots). Set its scope to "Global" there if offered.'
    : 'No shortcut: another extension or the browser took it. Set one on the shortcuts page.';
  return sc;
}

$('#openShortcuts').addEventListener('click', async () => {
  for (const url of ['chrome://extensions/shortcuts', 'dia://extensions/shortcuts']) {
    try {
      await chrome.tabs.create({ url });
      return;
    } catch {}
  }
  alert('Could not open the shortcuts page. Open the extensions page from Dia\'s menu and look for "Keyboard shortcuts".');
});

async function initDisplayMode() {
  const { settings = {} } = await chrome.storage.local.get('settings');
  $('#displayMode').value = settings.displayMode || 'auto';
  $('#displayMode').addEventListener('change', async (e) => {
    await chrome.storage.local.set({ settings: { ...settings, displayMode: e.target.value } });
  });
}

// ---------- 0.0 checks ----------

async function runChecks() {
  const rows = [];
  const add = (name, ok, detail) => rows.push({ name, ok, detail: String(detail ?? '') });

  const brands = navigator.userAgentData?.brands?.map((b) => `${b.brand} ${b.version}`).join(', ');
  add('Browser', null, `${brands || ''} · ${navigator.userAgent}`);

  const sc = await refreshShortcut();
  add('Hotkey registered (chrome.commands)', !!sc, sc || 'no shortcut assigned');
  add('Global scope', null, 'Not readable from code: spike 0.3 tests it');

  add('chrome.tabCapture.getMediaStreamId', typeof chrome.tabCapture?.getMediaStreamId === 'function', '');
  add('chrome.tabs.captureVisibleTab', typeof chrome.tabs?.captureVisibleTab === 'function', '');

  const off = await chrome.runtime.sendMessage({ type: 'test-offscreen' });
  add('chrome.offscreen (create, message, close)', !!off?.ok, JSON.stringify(off));

  try {
    const displays = await chrome.system.display.getInfo();
    add('chrome.system.display', displays.length > 0, `${displays.length} display(s): ${displays.map((d) => `${d.name || d.id} ${d.bounds.width}×${d.bounds.height}${d.isPrimary ? ' (primary)' : ''}`).join('; ')}`);
  } catch (e) {
    add('chrome.system.display', false, e);
  }

  add('<dialog>.showModal (overlay)', typeof HTMLDialogElement === 'function' && typeof HTMLDialogElement.prototype.showModal === 'function', 'Only a modal dialog takes input above a fullscreen player');
  add('MediaStreamTrackProcessor', typeof MediaStreamTrackProcessor === 'function', '');

  try {
    const v = await VideoEncoder.isConfigSupported({ codec: 'vp09.00.10.08', width: 1280, height: 720, bitrate: 2e6, framerate: 30 });
    const v8 = await VideoEncoder.isConfigSupported({ codec: 'vp8', width: 1280, height: 720, bitrate: 2e6, framerate: 30 });
    add('VideoEncoder VP9 / VP8 720p', v.supported || v8.supported, `VP9 ${v.supported} · VP8 ${v8.supported}`);
  } catch (e) {
    add('VideoEncoder', false, e);
  }
  try {
    const a = await AudioEncoder.isConfigSupported({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 });
    add('AudioEncoder Opus 48 kHz', a.supported, '');
  } catch (e) {
    add('AudioEncoder', false, e);
  }

  try {
    const dir = await navigator.storage.getDirectory();
    const h = await dir.getFileHandle('spike-check.txt', { create: true });
    const w = await h.createWritable();
    await w.write('ok');
    await w.close();
    const text = await (await h.getFile()).text();
    await dir.removeEntry('spike-check.txt');
    add('OPFS write + read', text === 'ok', '');
  } catch (e) {
    add('OPFS', false, e);
  }

  results.checks = rows;
  await saveResults();
  renderChecks();
}

function renderChecks() {
  const tb = $('#checks tbody');
  if (!results.checks.length) return;
  tb.innerHTML = results.checks
    .map(
      (r) =>
        `<tr><td>${r.ok === null ? '·' : r.ok ? '<span class="ok">✓</span>' : '<span class="bad">✗</span>'}</td><td>${escapeHtml(r.name)}</td><td class="muted">${escapeHtml(r.detail)}</td></tr>`,
    )
    .join('');
}

$('#runChecks').addEventListener('click', runChecks);

// ---------- live log (0.1–0.3) ----------

function summarize(e) {
  switch (e.type) {
    case 'hotkey':
      return `Dia focused: ${e.browserFocused} · ${e.result} · ${e.why}`;
    case 'panel-open': {
      const o = e.opened || {};
      const bits = [
        `<span class="pill">${e.mode}</span>`,
        `Dia focused: ${e.hotkey?.browserFocused}`,
        `tab: ${escapeHtml(e.hotkey?.why)}`,
        `fullscreen before: ${e.before?.page?.fullscreen ?? '?'} (${e.before?.window?.state ?? '?'})`,
        `after open: ${e.after?.page?.fullscreen ?? '?'} (${e.after?.window?.state ?? '?'})`,
      ];
      if (e.fullscreenKept !== null) bits.push(e.fullscreenKept ? '<span class="ok">fullscreen kept</span>' : '<span class="bad">fullscreen lost</span>');
      if (o.host === 'window') bits.push(o.onOtherDisplay ? `<span class="ok">on other display (${escapeHtml(o.landedDisplay)})</span>` : `<span class="bad">landed on ${escapeHtml(o.landedDisplay)}</span>`);
      if (o.state === 'error') bits.push(`<span class="bad">${escapeHtml(o.error)}</span>`);
      if (e.frameCapture?.error) bits.push(`<span class="warn">frame grab: ${escapeHtml(e.frameCapture.error)}</span>`);
      bits.push(`video ${e.videoTime != null ? e.videoTime.toFixed(1) + ' s' : 'not found'}`);
      if (e.show) bits.push(`${escapeHtml(e.show.name)}, episode ${escapeHtml(e.show.episode ?? '?')}, MyAnimeList ${escapeHtml(e.show.ids.myanimelist ?? 'not found')}, anikoto ${escapeHtml(e.show.ids.anikoto ?? 'not found')}`);
      return bits.join(' · ');
    }
    case 'panel-close':
      return `${escapeHtml(e.reason)} · fullscreen after close: ${e.after?.page?.fullscreen ?? '?'} (${e.after?.window?.state ?? '?'}, focused ${e.after?.window?.focused ?? '?'})`;
    case 'panel-save':
      return `${escapeHtml(e.text)} · keys the panel got: ${escapeHtml(e.keysSeenByPanel)}`;
    case 'video-event':
      return `${e.event} at ${Number(e.currentTime).toFixed(1)} s · ${escapeHtml(e.frameUrl)}`;
    default:
      return escapeHtml(JSON.stringify(e)).slice(0, 300);
  }
}

async function renderLog() {
  const { log = [] } = await chrome.storage.local.get('log');
  $('#log tbody').innerHTML =
    log
      .slice()
      .reverse()
      .slice(0, 80)
      .map((e) => `<tr><td class="mono">${e.at.slice(11, 19)}</td><td>${e.type}</td><td>${summarize(e)}</td></tr>`)
      .join('') || '<tr><td class="muted">Nothing yet. Press the hotkey on a tab with a video.</td></tr>';
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.log) renderLog();
});
$('#clearLog').addEventListener('click', () => chrome.storage.local.set({ log: [] }));

// ---------- 0.4 ----------

async function refreshTabs() {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
  const { lastInvoked } = await chrome.storage.session.get('lastInvoked');
  const sel = $('#tabSelect');
  const current = Number(sel.value) || lastInvoked?.tabId;
  sel.innerHTML = tabs
    .map((t) => `<option value="${t.id}" ${t.id === current ? 'selected' : ''}>${escapeHtml((t.title || t.url).slice(0, 70))} — ${escapeHtml(new URL(t.url).host)}${lastInvoked?.tabId === t.id ? ' (invoked)' : ''}</option>`)
    .join('');
}
$('#refreshTabs').addEventListener('click', refreshTabs);
const selectedTab = async () => chrome.tabs.get(Number($('#tabSelect').value));

function s04(msg, cls = 'muted') {
  $('#s04status').className = cls;
  $('#s04status').textContent = msg;
}

$('#grabFrame').addEventListener('click', async () => {
  try {
    const tab = await selectedTab();
    const t = performance.now();
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 85 });
    const img = await loadImage(dataUrl);
    const lum = luminance(img);
    $('#framePreview').src = dataUrl;
    $('#framePreview').hidden = false;
    results.s04.frame = { ok: true, black: lum < 8, luminance: Math.round(lum), ms: Math.round(performance.now() - t) };
    s04(`Frame grabbed in ${results.s04.frame.ms} ms · ${lum < 8 ? 'looks BLACK (DRM or blocked)' : 'not black'} (luminance ${Math.round(lum)})`, lum < 8 ? 'bad' : 'ok');
  } catch (e) {
    results.s04.frame = { ok: false, error: String(e) };
    s04(`Frame grab failed: ${e}`, 'bad');
  }
  saveResults();
});

function collectPage() {
  const top = window === window.top;
  const out = { isTop: top, frameUrl: location.href };
  if (top) {
    out.title = document.title;
    out.ogTitle = document.querySelector('meta[property="og:title"]')?.content || null;
    out.canonical = document.querySelector('link[rel="canonical"]')?.href || null;
    out.jsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent);
    out.iframes = [...document.querySelectorAll('iframe')].map((f) => ({ src: f.src, allow: f.getAttribute('allow') }));
    out.html = document.documentElement.outerHTML;
  } else {
    out.videos = document.querySelectorAll('video').length;
    out.title = document.title;
  }
  return out;
}

$('#collectFixture').addEventListener('click', async () => {
  try {
    const tab = await selectedTab();
    const res = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: collectPage });
    const frames = res.map((r) => r.result);
    const top = frames.find((f) => f.isTop) || {};
    const fixture = { savedAt: new Date().toISOString(), url: tab.url, frames: frames.filter((f) => !f.isTop), ...top };
    const host = new URL(tab.url).host.replace(/[^a-z0-9.-]/gi, '_');
    download(new Blob([JSON.stringify(fixture, null, 2)], { type: 'application/json' }), `fixture-${host}-${Date.now()}.json`);
    results.s04.fixtures = (results.s04.fixtures || 0) + 1;
    results.s04.lastUrl = tab.url;
    results.s04.embedHosts = [...new Set(frames.filter((f) => !f.isTop).map((f) => { try { return new URL(f.frameUrl).host; } catch { return f.frameUrl; } }))];
    s04(`Fixture saved (${frames.length} frames). Embed frames: ${results.s04.embedHosts.join(', ') || 'none'}`, 'ok');
    saveResults();
  } catch (e) {
    s04(`Could not read the page: ${e}`, 'bad');
  }
});

let tabCapture = null; // { stream, ac, recorder, tabId, levelTimer, maxLevel }

$('#arm').addEventListener('click', async () => {
  const tab = await selectedTab();
  try {
    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
      video: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId, maxWidth: 1280, maxHeight: 720, maxFrameRate: 30 } },
    });
    const ac = new AudioContext();
    await ac.resume();
    const src = ac.createMediaStreamSource(stream);
    src.connect(ac.destination); // loopback, otherwise the tab goes silent
    const analyser = ac.createAnalyser();
    src.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    const armedAt = Date.now();
    tabCapture = { stream, ac, tabId: tab.id, maxLevel: 0, armedAt };
    tabCapture.levelTimer = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      const rms = Math.sqrt(buf.reduce((s, x) => s + x * x, 0) / buf.length);
      tabCapture.maxLevel = Math.max(tabCapture.maxLevel, rms);
    }, 200);
    for (const track of stream.getTracks()) {
      track.addEventListener('ended', () => {
        const after = ((Date.now() - armedAt) / 1000).toFixed(0);
        results.s04.trackEnded = `${track.kind} track ended ${after} s after arming`;
        s04(`Capture ENDED: ${results.s04.trackEnded}. (If you switched episode, the real extension must re-arm.)`, 'warn');
        saveResults();
      });
    }
    const lookback = Number($('#lookback').value) || 120;
    tabCapture.recorder = new Recorder({ lookbackSec: lookback });
    await tabCapture.recorder.start(stream);
    results.s04.arm = { ok: true, tracks: stream.getTracks().map((t) => t.kind).join('+'), settings: stream.getVideoTracks()[0]?.getSettings() };
    delete results.s04.trackEnded;
    const vs = results.s04.arm.settings || {};
    s04(`Armed: ${results.s04.arm.tracks}, ${vs.width}×${vs.height} @ ${vs.frameRate ?? '?'} fps. Tab sound should keep playing. Lookback ${lookback} s.`, 'ok');
    $('#record10').disabled = false;
    $('#disarm').disabled = false;
    $('#arm').disabled = true;
    saveResults();
  } catch (e) {
    results.s04.arm = { ok: false, error: String(e) };
    const hint = /invoked/i.test(String(e)) ? ' Press the hotkey on that tab once (or click the toolbar icon there), then arm again.' : '';
    s04(`Arming failed: ${e}.${hint}`, 'bad');
    saveResults();
  }
});

async function disarm() {
  if (!tabCapture) return;
  clearInterval(tabCapture.levelTimer);
  await tabCapture.recorder?.stop();
  tabCapture.stream.getTracks().forEach((t) => t.stop());
  await tabCapture.ac.close();
  tabCapture = null;
  $('#record10').disabled = true;
  $('#disarm').disabled = true;
  $('#arm').disabled = false;
  s04('Disarmed.');
}
$('#disarm').addEventListener('click', disarm);

$('#record10').addEventListener('click', async () => {
  const rec = tabCapture?.recorder;
  if (!rec) return;
  $('#record10').disabled = true;
  try {
    tabCapture.maxLevel = 0;
    await rec.startClip();
    for (let i = 10; i > 0; i--) {
      s04(`Recording… ${i} s left`);
      await new Promise((r) => setTimeout(r, 1000));
    }
    const clip = await rec.stopClip();
    const { blob, stats } = await Recorder.mux(clip, { startSec: 0, endTrimSec: 0 });
    await Recorder.deleteClip(clip.name);
    const url = URL.createObjectURL(blob);
    const v = $('#s04video');
    v.src = url;
    v.hidden = false;
    const lum = await videoLuminance(url, 1);
    results.s04.clip = { ok: true, black: lum < 8, luminance: Math.round(lum), audioLevel: Number(tabCapture.maxLevel.toFixed(4)), audioHeard: tabCapture.maxLevel > 0.01, ...stats, recorder: rec.stats() };
    s04(`10 s clip: ${mb(stats.bytes)}, ${stats.durationSec} s, video ${lum < 8 ? 'BLACK' : 'not black'}, audio ${results.s04.clip.audioHeard ? 'detected' : 'NOT detected'} (peak RMS ${results.s04.clip.audioLevel}).`, lum < 8 || !results.s04.clip.audioHeard ? 'warn' : 'ok');
  } catch (e) {
    results.s04.clip = { ok: false, error: String(e) };
    s04(`Test clip failed: ${e}`, 'bad');
  }
  $('#record10').disabled = false;
  saveResults();
});

// ---------- 0.5 ----------

let s05 = { source: null, recorder: null, clip: null, blob: null, statsTimer: null, heap: [] };

function sourceChoice() {
  return document.querySelector('input[name=source]:checked').value;
}

$('#startRec').addEventListener('click', async () => {
  try {
    const lookbackSec = Number($('#lookback').value) || 120;
    let stream;
    if (sourceChoice() === 'tab') {
      if (!tabCapture) throw new Error('Arm a tab in 0.4 first');
      s05.recorder = tabCapture.recorder;
      s05.ownsRecorder = false;
    } else {
      s05.source = createSyntheticSource();
      stream = s05.source.stream;
      s05.source.canvas.className = 'preview';
      $('#synthPreview').replaceChildren(s05.source.canvas);
      s05.recorder = new Recorder({ lookbackSec });
      s05.ownsRecorder = true;
      await s05.recorder.start(stream);
    }
    s05.statsTimer = setInterval(renderRecStats, 500);
    $('#startRec').disabled = true;
    $('#stopRec').disabled = false;
    $('#startClip').disabled = false;
  } catch (e) {
    $('#recStats').innerHTML = `<span class="bad">${escapeHtml(e)}</span>`;
  }
});

function renderRecStats() {
  const r = s05.recorder;
  if (!r) return;
  const s = r.stats();
  const heap = heapMb();
  if (s.state === 'clipping' && heap != null) s05.heap.push(heap);
  $('#recStats').innerHTML = [
    `<span class="pill">${s.state}</span>`,
    `${s.videoCodec || '…'} ${s.size || ''}`,
    `audio ${escapeHtml(s.audio)}`,
    `lookback ${s.bufferSec.toFixed(1)} s / ${mb(s.bufferBytes)}`,
    s.state === 'clipping' ? `<strong>● REC ${s.clipSec.toFixed(0)} s (incl. lookback) · ${mb(s.clipBytes)}</strong>` : '',
    `dropped ${s.dropped}`,
    s.scaledFrames ? `scaled ${s.scaledFrames}` : '',
    heap != null ? `JS heap ${heap.toFixed(0)} MB` : '',
    s.errors.length ? `<span class="bad">${escapeHtml(s.errors.join(' | '))}</span>` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

$('#startClip').addEventListener('click', async () => {
  try {
    s05.heap = [];
    const info = await s05.recorder.startClip();
    s05.clipStartLookback = info.lookbackSec;
    $('#startClip').disabled = true;
    $('#stopClip').disabled = false;
    $('#mux').disabled = true;
  } catch (e) {
    $('#muxStats').innerHTML = `<span class="bad">${escapeHtml(e)}</span>`;
  }
});

$('#stopClip').addEventListener('click', async () => {
  try {
    if (s05.clip) await Recorder.deleteClip(s05.clip.name);
    s05.clip = await s05.recorder.stopClip();
    const heap = s05.heap.length ? { min: Math.min(...s05.heap), max: Math.max(...s05.heap) } : null;
    results.s05.recording = {
      recordedSec: Number(s05.clip.recordedSec.toFixed(1)),
      lookbackSec: Number(s05.clip.lookbackSec.toFixed(1)),
      bytes: s05.clip.bytes,
      heapMb: heap ? { min: Math.round(heap.min), max: Math.round(heap.max) } : 'not available',
      source: sourceChoice(),
      recorder: s05.recorder.stats(),
    };
    $('#muxStats').textContent = `Clip recorded: ${results.s05.recording.recordedSec} s (${results.s05.recording.lookbackSec} s of it from before the key press), ${mb(s05.clip.bytes)} on disk${heap ? `, JS heap ${Math.round(heap.min)}–${Math.round(heap.max)} MB while recording` : ''}. Now trim and mux.`;
    $('#startClip').disabled = false;
    $('#stopClip').disabled = true;
    $('#mux').disabled = false;
    saveResults();
  } catch (e) {
    $('#muxStats').innerHTML = `<span class="bad">${escapeHtml(e)}</span>`;
  }
});

$('#mux').addEventListener('click', async () => {
  try {
    $('#muxStats').textContent = 'Muxing…';
    const { blob, stats } = await Recorder.mux(s05.clip, { startSec: Number($('#trimStart').value), endTrimSec: Number($('#trimEnd').value) });
    s05.blob = blob;
    const url = URL.createObjectURL(blob);
    const v = $('#clipVideo');
    v.src = url;
    v.hidden = false;
    const lum = await videoLuminance(url, 0.5).catch(() => null);
    results.s05.mux = { ...stats, playable: lum !== null };
    $('#muxStats').innerHTML = `Requested start ${stats.requestedStartSec} s → actual ${stats.actualStartSec} s (snapped ${stats.startSnapSec} s to the keyframe) · length ${stats.durationSec} s · ${mb(stats.bytes)} · audio ${stats.audio ? 'yes' : 'no'} · muxed in ${stats.muxMs} ms · ${lum !== null ? '<span class="ok">plays</span>' : '<span class="bad">does not load</span>'}. Play it: flash and beep should line up.`;
    $('#downloadClip').disabled = false;
    $('#upload').disabled = false;
    saveResults();
  } catch (e) {
    results.s05.mux = { error: String(e) };
    $('#muxStats').innerHTML = `<span class="bad">Mux failed: ${escapeHtml(e)}</span>`;
    saveResults();
  }
});

$('#downloadClip').addEventListener('click', () => s05.blob && download(s05.blob, `spike-clip-${Date.now()}.webm`));

$('#stopRec').addEventListener('click', async () => {
  clearInterval(s05.statsTimer);
  if (s05.ownsRecorder) await s05.recorder?.stop();
  s05.source?.stop();
  s05.source = null;
  s05.recorder = null;
  $('#synthPreview').replaceChildren();
  $('#recStats').textContent = 'Recorder off.';
  $('#startRec').disabled = false;
  $('#stopRec').disabled = true;
  $('#startClip').disabled = true;
  $('#stopClip').disabled = true;
});

$('#upload').addEventListener('click', async () => {
  const cloud = $('#cloudName').value.trim();
  const preset = $('#preset').value.trim();
  const status = $('#uploadStatus');
  if (!cloud || !preset || !s05.blob) {
    status.textContent = 'Fill in the cloud name and preset, and mux a clip first.';
    return;
  }
  const chunk = (Number($('#chunkMb').value) || 20) * 1048576;
  const total = s05.blob.size;
  const uploadId = crypto.randomUUID();
  const t = performance.now();
  try {
    let last;
    for (let start = 0; start < total; start += chunk) {
      const end = Math.min(start + chunk, total);
      const form = new FormData();
      form.append('file', s05.blob.slice(start, end), 'clip.webm');
      form.append('upload_preset', preset);
      form.append('folder', 'anime_log/clips_spike');
      status.textContent = `Uploading ${mb(end)} / ${mb(total)}…`;
      const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/video/upload`, {
        method: 'POST',
        headers: { 'X-Unique-Upload-Id': uploadId, 'Content-Range': `bytes ${start}-${end - 1}/${total}` },
        body: form,
      });
      last = await res.json();
      if (!res.ok) throw new Error(last?.error?.message || res.statusText);
    }
    results.s05.upload = { ok: true, bytes: total, seconds: Number(((performance.now() - t) / 1000).toFixed(1)), url: last.secure_url, duration: last.duration };
    status.innerHTML = `<span class="ok">Uploaded</span> in ${results.s05.upload.seconds} s: <a href="${escapeHtml(last.secure_url)}" target="_blank">${escapeHtml(last.secure_url)}</a> (Cloudinary says ${last.duration} s)`;
  } catch (e) {
    results.s05.upload = { ok: false, error: String(e) };
    status.innerHTML = `<span class="bad">Upload failed: ${escapeHtml(e)}</span>`;
  }
  saveResults();
});

// ---------- results + report ----------

function renderResults() {
  $('#results tbody').innerHTML = SPIKES.map(
    ([id, name]) => `<tr>
      <td style="width:42px"><strong>${id}</strong></td>
      <td style="width:240px">${name}</td>
      <td style="width:130px"><select class="status" data-id="${id}">
        ${['not run', 'pass', 'partial', 'fail'].map((s) => `<option ${results.status[id] === s ? 'selected' : ''}>${s}</option>`).join('')}
      </select></td>
      <td><textarea class="notes" data-id="${id}" placeholder="What you saw">${escapeHtml(results.notes[id] || '')}</textarea></td>
    </tr>`,
  ).join('');
  document.querySelectorAll('select.status').forEach((s) =>
    s.addEventListener('change', () => {
      results.status[s.dataset.id] = s.value;
      saveResults();
    }),
  );
  document.querySelectorAll('textarea.notes').forEach((t) =>
    t.addEventListener('input', () => {
      results.notes[t.dataset.id] = t.value;
      saveResults();
    }),
  );
}

async function buildReport() {
  const { log = [] } = await chrome.storage.local.get('log');
  const opens = log.filter((e) => e.type === 'panel-open');
  const overlay = opens.filter((e) => e.mode === 'overlay');
  const popup = opens.filter((e) => e.mode === 'window');
  const fmtOpen = (e) =>
    `  - ${e.at.slice(11, 19)} ${e.mode}: Dia focused ${e.hotkey?.browserFocused}, fullscreen ${e.before?.page?.fullscreen} → ${e.after?.page?.fullscreen} (window ${e.before?.window?.state} → ${e.after?.window?.state})` +
    (e.mode === 'window' ? `, landed on ${e.opened?.landedDisplay} (other display: ${e.opened?.onOtherDisplay})` : '') +
    (e.opened?.error ? `, error: ${e.opened.error}` : '') +
    `, tab via "${e.hotkey?.why}"` +
    (e.show ? `, show "${e.show.name}" ep ${e.show.episode} (MyAnimeList ${e.show.ids.myanimelist}, anikoto ${e.show.ids.anikoto})` : '') +
    (e.frameCapture?.error ? `, frame grab error: ${e.frameCapture.error}` : '');
  const closes = log.filter((e) => e.type === 'panel-close').map((e) => `  - ${e.at.slice(11, 19)} ${e.reason}: fullscreen after close ${e.after?.page?.fullscreen} (window ${e.after?.window?.state})`);
  const saves = log.filter((e) => e.type === 'panel-save').map((e) => `  - saved ${e.text}; keys the panel received: ${e.keysSeenByPanel}`);

  const section = (id, name, evidence) =>
    `## ${id} ${name}\n\n**Result:** ${results.status[id] || 'not run'}\n\n${results.notes[id] ? `**Notes:** ${results.notes[id]}\n\n` : ''}${evidence ? `**Evidence:**\n\n${evidence}\n\n` : ''}`;

  const checks = results.checks.length
    ? ['| Check | OK | Detail |', '|---|---|---|', ...results.checks.map((c) => `| ${c.name} | ${c.ok === null ? '·' : c.ok ? '✓' : '✗'} | ${c.detail.replace(/\|/g, '\\|').slice(0, 200)} |`)].join('\n')
    : '';

  return [
    `# Watch capture: Phase 0 spike results\n\nRecorded ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC with the spike extension in \`Extension/spikes/\`.\n`,
    section('0.0', SPIKES[0][1], checks),
    section('0.1', SPIKES[1][1], [overlay.map(fmtOpen).join('\n'), closes.join('\n'), saves.join('\n')].filter(Boolean).join('\n')),
    section('0.2', SPIKES[2][1], popup.map(fmtOpen).join('\n')),
    section('0.3', SPIKES[3][1], opens.map((e) => `  - ${e.at.slice(11, 19)} Dia focused: ${e.hotkey?.browserFocused}; tab found via "${e.hotkey?.why}"`).join('\n')),
    section('0.4', SPIKES[4][1], '```json\n' + JSON.stringify(results.s04, null, 2) + '\n```'),
    section('0.5', SPIKES[5][1], '```json\n' + JSON.stringify(results.s05, null, 2) + '\n```'),
  ].join('\n');
}

$('#copyReport').addEventListener('click', async () => {
  const md = await buildReport();
  await navigator.clipboard.writeText(md);
  $('#copyReport').textContent = 'Copied';
  setTimeout(() => ($('#copyReport').textContent = 'Copy report'), 1500);
});
$('#downloadReport').addEventListener('click', async () => download(new Blob([await buildReport()], { type: 'text/markdown' }), 'spikes.md'));

// ---------- start ----------

await loadResults();
refreshGrant();
refreshShortcut();
initDisplayMode();
renderChecks();
renderLog();
refreshTabs();
renderResults();
