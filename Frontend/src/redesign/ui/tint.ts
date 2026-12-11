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
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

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
  const [gr, gg, gb] = rawS > 55 ? hslToRgb(h, s, l) : baseRgb;
  const [alphaTop, alphaBottom] = theme === 'dark' ? ['0.30', '0.06'] : ['0.34', '0.08'];
  const glow = `linear-gradient(180deg, rgba(${gr}, ${gg}, ${gb}, ${alphaTop}), rgba(${gr}, ${gg}, ${gb}, ${alphaBottom}) 70%)`;

  return {
    tint,
    glow,
    coverBg,
    coverInk: COVER_INK,
  };
}
