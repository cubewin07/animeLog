import { useEffect, useMemo, useState, type CSSProperties } from 'react';

export type Theme = 'dark' | 'light';

export interface ShowTint {
  tint: string;
  glow: string;
  coverBg: string;
  coverInk: string;
}

type Rgb = [number, number, number];

const NEUTRAL_TINT = '#5F6B7A';
const COVER_INK = '#F4F1EA';
const DARK_INK = '#ECE9E2';
const LIGHT_INK = '#19191B';
const DARK_PAPER_RGB: Rgb = [0x17, 0x18, 0x1c];
const LIGHT_BG_RGB: Rgb = [0xf1, 0xee, 0xe6];
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const UPLOAD = '/image/upload/';
const TRANSFORMATION = /^(?:(?:c|w|h|f|q|g|ar|dpr|e|fl|t)_[^,/]+)(?:,(?:c|w|h|f|q|g|ar|dpr|e|fl|t)_[^,/]+)*$/;

export const TINT_CACHE_KEY = 'animelog_tint_v1';
export const TINT_CACHE_LIMIT = 300;

/** Standard 32-bit unsigned FNV-1a hash. */
export function fnv1a(input: string): number {
  let hash = FNV_OFFSET;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return hash >>> 0;
}

function parseHex(hex: string): Rgb | null {
  const clean = hex.trim();
  const short = /^#([0-9a-f]{3})$/i.exec(clean);
  if (short) {
    const [r, g, b] = short[1].split('').map((ch) => parseInt(ch + ch, 16));
    return [r, g, b];
  }
  const full = /^#([0-9a-f]{6})$/i.exec(clean);
  if (!full) return null;
  const value = full[1];
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.min(255, Math.max(0, Math.round(n)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) return [0, 0, l * 100];

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return [h * 60, s * 100, l * 100];
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.min(100, Math.max(0, s)) / 100;
  const light = Math.min(100, Math.max(0, l)) / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

function hslToHex(h: number, s: number, l: number): string {
  const [r, g, b] = hslToRgb(h, s, l);
  return rgbToHex(r, g, b);
}

function relativeLuminance([r, g, b]: Rgb): number {
  const linearize = (channel: number) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/** WCAG 2.x contrast ratio between two hex colours. */
export function contrastRatio(a: string, b: string): number {
  const rgbA = parseHex(a);
  const rgbB = parseHex(b);
  if (!rgbA || !rgbB) {
    throw new RangeError(`Invalid hex colour passed to contrastRatio: "${a}", "${b}"`);
  }
  const lumA = relativeLuminance(rgbA);
  const lumB = relativeLuminance(rgbB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Deterministic #RRGGBB tint derived from a show title (or neutral when empty). */
export function hashTint(seed: string): string {
  const clean = seed.trim();
  if (!clean) return NEUTRAL_TINT;
  const hue = fnv1a(clean) % 360;
  return hslToHex(hue, 38, 46);
}

function compositeOver([fr, fg, fb]: Rgb, [br, bg, bb]: Rgb, alpha: number): string {
  return rgbToHex(
    fr * alpha + br * (1 - alpha),
    fg * alpha + bg * (1 - alpha),
    fb * alpha + bb * (1 - alpha)
  );
}

/**
 * Clamps a base tint colour so --ink stays readable (>= 4.5:1) over the top
 * stop of --tint-glow in the given theme.
 */
export function clampForText(hex: string, theme: Theme): string {
  const baseRgb = parseHex(hex) ?? parseHex(NEUTRAL_TINT)!;
  const [h, rawS, rawL] = rgbToHsl(baseRgb);
  const s = Math.min(rawS, 55);

  if (theme === 'dark') {
    let l = Math.min(58, Math.max(25, rawL));
    let rgb = hslToRgb(h, s, l);
    while (l > 15 && contrastRatio(DARK_INK, compositeOver(rgb, DARK_PAPER_RGB, 0.3)) < 7) {
      l = Math.max(15, l - 1);
      rgb = hslToRgb(h, s, l);
    }
    return rgbToHex(...rgb);
  }

  let l = Math.min(68, Math.max(38, rawL));
  let rgb = hslToRgb(h, s, l);
  while (l < 85 && contrastRatio(LIGHT_INK, compositeOver(rgb, LIGHT_BG_RGB, 0.34)) < 7) {
    l = Math.min(85, l + 1);
    rgb = hslToRgb(h, s, l);
  }
  return rgbToHex(...rgb);
}

/** Maps a ShowTint into the four per-show CSS custom properties. */
export function tintVars(tint: ShowTint): CSSProperties {
  return {
    '--tint': tint.tint,
    '--tint-glow': tint.glow,
    '--cover-bg': tint.coverBg,
    '--cover-ink': tint.coverInk,
  } as CSSProperties;
}

/** Builds readable light/dark tint tokens from a base hex colour. */
export function tintPalette(base: string, theme: Theme): ShowTint {
  const baseRgb = parseHex(base) ?? parseHex(NEUTRAL_TINT)!;
  const [h, rawS, l] = rgbToHsl(baseRgb);
  const s = Math.min(rawS, 55);

  // Keep 8-bit RGB round-trip lightness strictly inside 24-34% and enforce >= 4.5:1 vs coverInk.
  let coverL = Math.min(33.7, Math.max(24.3, l));
  let coverBg = rgbToHex(...hslToRgb(h, s, coverL));
  while (coverL > 24.3 && contrastRatio(COVER_INK, coverBg) < 4.5) {
    coverL = Math.max(24.3, coverL - 0.5);
    coverBg = rgbToHex(...hslToRgb(h, s, coverL));
  }

  const tint = hslToHex(h, s, theme === 'dark' ? 70 : 38);
  const [gr, gg, gb] = parseHex(clampForText(base, theme))!;
  const [alphaTop, alphaBottom] = theme === 'dark' ? ['0.30', '0.06'] : ['0.34', '0.08'];
  const glow = `linear-gradient(180deg, rgba(${gr}, ${gg}, ${gb}, ${alphaTop}), rgba(${gr}, ${gg}, ${gb}, ${alphaBottom}) 70%)`;

  return {
    tint,
    glow,
    coverBg,
    coverInk: COVER_INK,
  };
}

/**
 * Converts a Cloudinary image URL into a 1x1 average-colour URL, replacing any
 * existing transformation segment (such as the one added by `sized()`).
 * Returns null for non-Cloudinary or invalid URLs.
 */
export function averageColorUrl(url: string): string | null {
  const clean = url.trim();
  if (!clean) return null;

  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  if (host !== 'res.cloudinary.com' && !host.endsWith('.cloudinary.com')) return null;

  const at = clean.indexOf(UPLOAD);
  if (at < 0) return null;

  const head = clean.slice(0, at + UPLOAD.length);
  let tail = clean.slice(at + UPLOAD.length);
  if (!tail) return null;

  const first = tail.split('/')[0];
  if (TRANSFORMATION.test(first)) {
    tail = tail.slice(first.length + 1);
    if (!tail) return null;
  }

  return `${head}w_1,h_1,c_scale/${tail}`;
}

let memoryCache: Map<string, string> | null = null;
const inFlight = new Map<string, Promise<string | null>>();

function getCache(): Map<string, string> {
  if (memoryCache) return memoryCache;

  const cache = new Map<string, string>();
  try {
    const raw = globalThis.localStorage?.getItem(TINT_CACHE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(parsed)) {
          if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) {
            cache.set(key, value.toUpperCase());
          }
        }
        while (cache.size > TINT_CACHE_LIMIT) {
          const oldest = cache.keys().next().value;
          if (oldest === undefined) break;
          cache.delete(oldest);
        }
      }
    }
  } catch {
    // Ignore storage or JSON errors and start with an empty memory cache.
  }

  memoryCache = cache;
  return cache;
}

function persistCache(cache: Map<string, string>): void {
  try {
    globalThis.localStorage?.setItem(TINT_CACHE_KEY, JSON.stringify(Object.fromEntries(cache)));
  } catch {
    // Ignore quota or private-mode errors.
  }
}

export function peekCachedColor(url: string): string | null {
  const key = averageColorUrl(url);
  if (!key) return null;
  return getCache().get(key) ?? null;
}

function storeCachedColor(key: string, hex: string): void {
  const cache = getCache();
  cache.delete(key);
  cache.set(key, hex);
  while (cache.size > TINT_CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  persistCache(cache);
}

/** Clears the in-memory tint cache and pending loads (for tests). */
export function resetTintCache(): void {
  memoryCache = null;
  inFlight.clear();
}

/**
 * Loads the 1x1 Cloudinary image and samples its pixel colour through a canvas.
 * Resolves null on non-Cloudinary URLs or any load/canvas error.
 */
export function readAverageColor(url: string): Promise<string | null> {
  const sampleUrl = averageColorUrl(url);
  if (!sampleUrl) return Promise.resolve(null);

  const cached = getCache().get(sampleUrl);
  if (cached) return Promise.resolve(cached);

  const pending = inFlight.get(sampleUrl);
  if (pending) return pending;

  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }

  const promise = new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, 1, 1);
        const { data } = ctx.getImageData(0, 0, 1, 1);
        if (data[3] === 0) {
          resolve(null);
          return;
        }
        const hex = rgbToHex(data[0], data[1], data[2]);
        storeCachedColor(sampleUrl, hex);
        resolve(hex);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = sampleUrl;
  }).finally(() => {
    inFlight.delete(sampleUrl);
  });

  inFlight.set(sampleUrl, promise);
  return promise;
}

export interface TintSeries {
  title: string;
  image_url?: string | null;
}

/**
 * Returns the show's hash palette immediately and upgrades to the cover's
 * average colour once it has been sampled and cached.
 */
export function useShowTint(series: TintSeries | null | undefined, theme: Theme): ShowTint {
  const title = series?.title ?? '';
  const imageUrl = series?.image_url ?? null;
  const cached = imageUrl ? peekCachedColor(imageUrl) : null;
  const [loaded, setLoaded] = useState<{ url: string; hex: string } | null>(null);

  useEffect(() => {
    if (!imageUrl || peekCachedColor(imageUrl)) return;
    let cancelled = false;
    void readAverageColor(imageUrl).then((hex) => {
      if (!cancelled && hex) setLoaded({ url: imageUrl, hex });
    });
    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  const coverHex = cached ?? (imageUrl && loaded?.url === imageUrl ? loaded.hex : null);
  const base = coverHex ?? hashTint(title);
  return useMemo(() => tintPalette(base, theme), [base, theme]);
}
