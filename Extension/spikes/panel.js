// Spike capture panel: the same page is used in the overlay iframe and in the second-monitor popup.
const params = new URLSearchParams(location.search);
const host = params.get('host') || 'tab';
const tabId = Number(params.get('tab')) || null;
const captureId = params.get('capture');

const $ = (id) => document.getElementById(id);
const panel = $('panel');
const keysSeen = []; // reported to the lab, to prove no key leaked to the player
const WORDS = { scene: 'scene', line: 'line', character: 'character' };
const MAIN_FIELD = { scene: 'scene', line: 'line', character: 'name' };
const TAB_STOPS = {
  on: { line: 'speaker', name: 'deed' },
  back: { speaker: 'line', deed: 'name', line: 'kind', name: 'kind' },
};
const DIGITS = { 1: 'scene', 2: 'line', 3: 'character' };

let kind = null;
let episode = '';
let time = null;
let duration = Infinity;
let hasPicture = false;
let looksBlack = false;
let saving = false;

$('fonts').media = 'all';

// ---------- what was captured ----------

function fmtTime(s) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(Math.floor(s % 60)).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

function isBlack(canvas) {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 18;
  const ctx = c.getContext('2d');
  ctx.drawImage(canvas, 0, 0, 32, 18);
  const d = ctx.getImageData(0, 0, 32, 18).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return sum / (d.length / 4) < 8;
}

function noPicture(note) {
  hasPicture = false;
  $('keep').checked = false;
  $('keepRow').hidden = true;
  $('note').textContent = note;
  $('note').hidden = false;
  panel.classList.add('no-picture');
}

/** Draws the grabbed tab, cut down to the video when its position is known. */
async function showPicture(dataUrl, crop) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const { x, y, w, h } = crop || { x: 0, y: 0, w: 1, h: 1 };
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * img.width);
  canvas.height = Math.round(h * img.height);
  canvas.getContext('2d').drawImage(img, x * img.width, y * img.height, w * img.width, h * img.height, 0, 0, canvas.width, canvas.height);
  looksBlack = isBlack(canvas);
  if (looksBlack) return noPicture('The picture came out black. This player may block screenshots.');
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
  panel.style.setProperty('--shot', `url(${URL.createObjectURL(blob)})`);
  hasPicture = true;
}

function showTime() {
  $('timeValue').textContent = fmtTime(time);
  $('episode').textContent = [episode, kind ? '' : fmtTime(time)].filter(Boolean).join(' · ');
  $('time').hidden = false;
}

async function loadContext() {
  const { capture, frame } = await chrome.storage.session.get(['capture', 'frame']);
  if (!capture || capture.captureId !== captureId) {
    $('show').textContent = 'Nothing captured yet';
    return noPicture('Press the hotkey while an episode plays.');
  }
  const { top, videoFrame, crop } = capture.snapshot || {};
  $('show').textContent = top?.show?.name || top?.ogTitle || top?.title || 'Unknown page';
  episode = top?.show?.episode ? `Episode ${top.show.episode}` : '';
  $('episode').textContent = episode;
  if (videoFrame) {
    time = videoFrame.video.currentTime;
    duration = videoFrame.video.duration ?? Infinity;
    showTime();
  }
  if (!videoFrame) {
    noPicture('No video found on this page. You can still write it down.');
  } else if (frame?.captureId === captureId && frame.dataUrl) {
    await showPicture(frame.dataUrl, crop).catch(() => noPicture('The picture couldn’t be read.'));
  } else {
    noPicture('The browser didn’t allow a picture of this tab.');
  }
}

// ---------- choosing and writing ----------

function wordsSoFar() {
  return (kind === 'character' ? $('deed') : $(kind)).value.trim();
}

/** The small card you picked grows into the one you write on. */
function grow(from) {
  const to = $('frame').getBoundingClientRect();
  if (!to.width || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  $('frame').animate(
    [{ transformOrigin: '0 0', transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})` }, { transformOrigin: '0 0', transform: 'none' }],
    { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  );
}

function setKind(next) {
  const card = kind ? null : document.querySelector(`[data-pick="${next}"] .card`).getBoundingClientRect();
  // Words already typed move with you when you change your mind about the kind.
  const carried = kind && kind !== next ? wordsSoFar() : '';
  const field = next === 'character' ? $('deed') : $(next);
  if (carried && !field.value.trim()) {
    field.value = carried;
    (kind === 'character' ? $('deed') : $(kind)).value = '';
  }
  kind = next;
  panel.dataset.kind = next;
  for (const b of document.querySelectorAll('[data-kind][aria-pressed]')) b.setAttribute('aria-pressed', String(b.dataset.kind === next));
  $('pick').hidden = true;
  $('write').hidden = false;
  if (time != null) showTime();
  if (card) grow(card);
  $('saveWord').textContent = `Save ${WORDS[next]}`;
  setStatus('');
  localStorage.setItem('lastMode', next);
  $(MAIN_FIELD[next]).focus();
}

function setStatus(text, missing = false) {
  $('status').textContent = text;
  $('status').classList.toggle('is-missing', missing);
}

async function close(reason) {
  await chrome.runtime.sendMessage({ type: 'panel-close', host, tabId, reason });
  if (host === 'tab') window.close();
}

async function save() {
  if (saving || !kind) return;
  if (kind === 'character' && !$('name').value.trim()) {
    $('name').focus();
    return setStatus('Add a name first', true);
  }
  if (!wordsSoFar()) {
    (kind === 'character' ? $('deed') : $(kind)).focus();
    return setStatus({ scene: 'Say what happens first', line: 'Type the line first', character: 'Say what they did first' }[kind], true);
  }
  saving = true;
  panel.classList.add('saved');
  setStatus('Saved to the lab’s test log');
  const who = { line: $('speaker').value, character: $('name').value }[kind]?.trim();
  const parts = [
    `[${kind}] ${wordsSoFar()}`,
    who && `who: ${who}`,
    $('why').value.trim() && `why: ${$('why').value.trim()}`,
    time != null && `at ${fmtTime(time)}`,
    hasPicture && $('keep').checked ? 'with picture' : looksBlack ? 'picture was black' : 'no picture',
  ];
  await chrome.runtime.sendMessage({ type: 'panel-save', host, tabId, captureId, text: parts.filter(Boolean).join(' · '), keys: keysSeen.slice(-40).join(' ') });
}

// ---------- events ----------

const isText = (el) => el?.matches?.('textarea, input:not([type="checkbox"])') ?? false;

document.querySelectorAll('[data-kind][aria-pressed]').forEach((b) => b.addEventListener('click', () => setKind(b.dataset.kind)));
document.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => setKind(b.dataset.pick)));
document.querySelectorAll('[data-nudge]').forEach((b) =>
  b.addEventListener('click', () => {
    time = Math.min(duration, Math.max(0, time + Number(b.dataset.nudge)));
    showTime();
  }),
);
$('keep').addEventListener('change', () => panel.classList.toggle('no-picture', !$('keep').checked));
$('form').addEventListener('submit', (e) => (e.preventDefault(), save()));
$('form').addEventListener('input', () => setStatus(''));
$('frame').addEventListener('input', () => setStatus(''));
$('close').addEventListener('click', () => close('× button'));

document.addEventListener('keydown', (e) => {
  keysSeen.push(e.key === ' ' ? 'Space' : e.key);
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    save();
  } else if (e.key === 'Tab' && TAB_STOPS[e.shiftKey ? 'back' : 'on'][e.target.id]) {
    e.preventDefault(); // the kind buttons sit between the frame and the fields; don't stop there
    const to = TAB_STOPS[e.shiftKey ? 'back' : 'on'][e.target.id];
    (to === 'kind' ? document.querySelector(`#kinds [data-kind="${kind}"]`) : $(to)).focus();
  } else if (e.key === 'Escape' && host !== 'overlay') {
    close('Esc');
  } else if (e.key === 'Enter' && !e.isComposing && e.target.matches('input:not([type="checkbox"])')) {
    e.preventDefault(); // Enter in a one-line field goes on to the next one instead of saving
    (e.target.id === 'name' ? $('deed') : $('why')).focus();
  } else if (!isText(document.activeElement) && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (e.key === 'Enter' && e.target.matches('[data-pick], [data-kind][aria-pressed]')) {
      e.preventDefault(); // or the same key press lands in the field that takes focus
      setKind(e.target.dataset.pick || e.target.dataset.kind);
    } else if (DIGITS[e.key]) {
      e.preventDefault();
      setKind(DIGITS[e.key]);
    } else if (['ArrowLeft', 'ArrowRight'].includes(e.key) && e.target.closest('#cards, #kinds')) {
      const all = [...e.target.closest('#cards, #kinds').querySelectorAll('button')];
      const step = e.key === 'ArrowRight' ? 1 : -1;
      all[(all.indexOf(e.target) + step + all.length) % all.length].focus();
    }
  }
});

// The second-monitor window is as tall as the card, at every step.
if (host === 'window') {
  const fit = async () => {
    const height = Math.min(screen.availHeight, Math.ceil(panel.getBoundingClientRect().height) + window.outerHeight - window.innerHeight);
    const win = await chrome.windows.getCurrent();
    if (win.height !== height) await chrome.windows.update(win.id, { height });
  };
  // A new window can report its size before macOS has settled it, so check again shortly after.
  const settle = () => (fit(), setTimeout(fit, 150), setTimeout(fit, 500));
  new ResizeObserver(settle).observe(panel);
}

loadContext();
// Enter picks the kind you used last; 1–3 pick directly.
const last = localStorage.getItem('lastMode');
(document.querySelector(`[data-pick="${last}"]`) || document.querySelector('[data-pick="line"]')).focus();
