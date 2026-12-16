export const $ = (sel, root = document) => root.querySelector(sel);

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

export function mb(bytes) {
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

export function download(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

// Average luminance of a small copy of an image, video or canvas. Under ~8/255 = black.
export function luminance(source, w, h) {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 18;
  const ctx = c.getContext('2d');
  ctx.drawImage(source, 0, 0, w ?? source.width, h ?? source.height, 0, 0, 32, 18);
  const d = ctx.getImageData(0, 0, 32, 18).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return sum / (d.length / 4);
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Frame of a video blob at `atSec`, as an average luminance.
export async function videoLuminance(url, atSec = 0.5) {
  const v = document.createElement('video');
  v.muted = true;
  v.src = url;
  await new Promise((res, rej) => {
    v.onloadeddata = res;
    v.onerror = () => rej(new Error('The video did not load'));
  });
  v.currentTime = Math.min(atSec, Math.max(0, (v.duration || 1) - 0.1));
  await new Promise((res) => (v.onseeked = res));
  return luminance(v, v.videoWidth, v.videoHeight);
}

export function heapMb() {
  return performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null;
}
