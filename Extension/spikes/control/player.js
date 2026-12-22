// A stand-in for anikoto's player: its own keyboard shortcuts, and a counter of every key it receives.
// If the counter goes up while you type in the capture panel, keys are leaking into the page.
const v = document.getElementById('v');
const wrap = document.getElementById('wrap');
let count = 0;

document.getElementById('where').textContent = window === window.top ? 'Top frame' : `Inside an iframe (${location.host})`;

// Default source: an animated canvas with a ticking tone, so currentTime moves and sound plays.
function syntheticStream() {
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 720;
  const ctx = c.getContext('2d');
  const start = performance.now();
  setInterval(() => {
    const t = (performance.now() - start) / 1000;
    ctx.fillStyle = `hsl(${(t * 20) % 360} 40% 22%)`;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 110px system-ui';
    ctx.fillText(`Episode 5 · ${t.toFixed(1)} s`, 60, 380);
  }, 33);
  return c.captureStream(30);
}
v.srcObject = syntheticStream();

document.getElementById('file').addEventListener('change', (e) => {
  const f = e.target.files[0];
  if (!f) return;
  v.srcObject = null;
  v.src = URL.createObjectURL(f);
  v.play();
});

const togglePlay = () => (v.paused ? v.play() : v.pause());
const toggleFs = () => (document.fullscreenElement ? document.exitFullscreen() : wrap.requestFullscreen());
const toggleMute = () => (v.muted = !v.muted);

document.getElementById('play').onclick = togglePlay;
document.getElementById('fs').onclick = toggleFs;
document.getElementById('mute').onclick = toggleMute;

window.addEventListener(
  'keydown',
  (e) => {
    count++;
    document.getElementById('count').textContent = count;
    document.getElementById('last').textContent = `(last: ${e.key === ' ' ? 'Space' : e.key})`;
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'f') toggleFs();
    else if (e.key === 'm') toggleMute();
    else if (e.key === ' ') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowRight' && Number.isFinite(v.duration)) v.currentTime += 5;
  },
  true,
);
