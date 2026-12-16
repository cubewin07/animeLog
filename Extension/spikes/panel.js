// Spike capture panel: the same page is used in the overlay iframe and in the second-monitor popup.
const params = new URLSearchParams(location.search);
const host = params.get('host') || 'tab';
const tabId = Number(params.get('tab')) || null;
const captureId = params.get('capture');

const $ = (id) => document.getElementById(id);
const textEl = $('text');
const keysSeen = [];
let mode = null;

$('host').textContent = host === 'overlay' ? '· overlay' : host === 'window' ? '· second monitor' : '';
$('hint').textContent =
  host === 'overlay'
    ? 'Close with × or the hotkey. Esc would exit fullscreen.'
    : 'Close with ×, Esc or the hotkey.';

function fmtTime(s) {
  if (s == null || !Number.isFinite(s)) return '—';
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

function looksBlack(img) {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 18;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, 32, 18);
  const d = ctx.getImageData(0, 0, 32, 18).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return sum / (d.length / 4) < 8;
}

async function loadContext() {
  const { capture, frame } = await chrome.storage.session.get(['capture', 'frame']);
  if (!capture || capture.captureId !== captureId) {
    $('context').textContent = 'Opened without a capture (fine for layout checks).';
    return;
  }
  const s = capture.snapshot || {};
  const top = s.top || {};
  const vf = s.videoFrame;
  const lines = [
    `<strong>${escapeHtml(top.title || capture.url || '')}</strong>`,
    top.ogTitle ? `og:title: ${escapeHtml(top.ogTitle)}` : '',
    top.headings?.length ? `h1/h2: ${escapeHtml(top.headings[0])}` : '',
    vf
      ? `Video ${fmtTime(vf.video.currentTime)} / ${fmtTime(vf.video.duration)} in ${vf.isTop ? 'top frame' : 'iframe ' + escapeHtml(new URL(vf.frameUrl).host)}`
      : '<span class="warn">No video found in any frame</span>',
    `${s.frameCount ?? '?'} frames · fullscreen at press: ${top.fullscreen ? 'yes' : 'no'}`,
  ].filter(Boolean);
  $('context').innerHTML = lines.join('<br>');

  if (frame?.dataUrl && frame.captureId === captureId) {
    const img = $('thumb');
    img.src = frame.dataUrl;
    img.hidden = false;
    img.onload = () => {
      if (looksBlack(img)) {
        img.title = 'Frame looks black (DRM or blocked capture)';
        $('context').insertAdjacentHTML('beforeend', '<br><span class="warn">Frame looks black</span>');
      }
    };
  } else if (frame?.error) {
    $('context').insertAdjacentHTML('beforeend', `<br><span class="warn">Frame grab failed: ${escapeHtml(frame.error)}</span>`);
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function setMode(next) {
  mode = next;
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  localStorage.setItem('lastMode', mode);
  textEl.focus();
}

async function close(reason) {
  await chrome.runtime.sendMessage({ type: 'panel-close', host, tabId, reason });
  if (host === 'tab') window.close();
}

async function save() {
  await chrome.runtime.sendMessage({
    type: 'panel-save',
    host,
    tabId,
    captureId,
    text: `[${mode || 'no mode'}] ${textEl.value}`,
    keys: keysSeen.slice(-40).join(' '),
  });
}

document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
$('close').addEventListener('click', () => close('× button'));
$('save').addEventListener('click', save);

document.addEventListener('keydown', (e) => {
  keysSeen.push(e.key === ' ' ? 'Space' : e.key);
  $('keys').textContent = `Keys received by the panel: ${keysSeen.slice(-12).join(' ')}`;

  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    save();
    return;
  }
  if (e.key === 'Escape' && host !== 'overlay') {
    close('Esc');
    return;
  }
  if (document.activeElement !== textEl) {
    const pick = { 1: 'scene', 2: 'line', 3: 'character' }[e.key];
    if (pick) {
      e.preventDefault();
      setMode(pick);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      setMode(localStorage.getItem('lastMode') || 'scene');
    }
  }
});

loadContext();
$('modes').focus();
