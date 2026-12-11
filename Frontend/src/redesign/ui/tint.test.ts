import { describe, expect, it } from 'vitest';
import { contrastRatio, hashTint, tintPalette, type Theme } from './tint';

function hexToHsl(hex: string): [number, number, number] {
  const clean = hex.slice(1);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}

function hslToHexTest(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = s / 100;
  const light = l / 100;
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
  const hex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

describe('hashTint', () => {
  it('is deterministic and produces distinct colours for different titles', () => {
    const a1 = hashTint('Frieren: Beyond Journey\'s End');
    const a2 = hashTint('Frieren: Beyond Journey\'s End');
    const b = hashTint('Vinland Saga');
    const c = hashTint('Steins;Gate');

    expect(a1).toMatch(/^#[0-9A-F]{6}$/);
    expect(a1).toBe(a2);
    expect(new Set([a1, b, c]).size).toBe(3);
  });

  it('returns the neutral tint for an empty or whitespace seed', () => {
    expect(hashTint('')).toBe('#5F6B7A');
    expect(hashTint('   ')).toBe('#5F6B7A');
  });
});

describe('contrastRatio', () => {
  it('computes WCAG relative luminance contrast ratio', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#34506A', '#34506A')).toBeCloseTo(1, 5);
  });
});

describe('tintPalette', () => {
  it('guarantees >= 4.5 contrast and 24-34% coverBg lightness across all 360 hues and both themes', () => {
    const themes: Theme[] = ['dark', 'light'];
    const inputs = [
      { s: 38, l: 46 },
      { s: 55, l: 80 },
      { s: 100, l: 50 },
      { s: 55, l: 10 },
    ];

    for (const theme of themes) {
      for (const { s, l } of inputs) {
        for (let h = 0; h < 360; h += 1) {
          const base = hslToHexTest(h, s, l);
          const palette = tintPalette(base, theme);
          expect(palette.coverInk).toBe('#F4F1EA');
          expect(contrastRatio(palette.coverInk, palette.coverBg)).toBeGreaterThanOrEqual(4.5);
          const [, , coverL] = hexToHsl(palette.coverBg);
          expect(coverL).toBeGreaterThanOrEqual(24);
          expect(coverL).toBeLessThanOrEqual(34);
        }
      }
    }
  });

  it('caps saturation at 55% and adjusts tint lightness and glow alpha per theme', () => {
    const neon = '#FF0000';
    const dark = tintPalette(neon, 'dark');
    const light = tintPalette(neon, 'light');

    const [, darkS, darkL] = hexToHsl(dark.tint);
    const [, lightS, lightL] = hexToHsl(light.tint);
    expect(darkS).toBeGreaterThanOrEqual(54);
    expect(darkS).toBeLessThanOrEqual(56);
    expect(lightS).toBeGreaterThanOrEqual(54);
    expect(lightS).toBeLessThanOrEqual(56);
    expect(darkL).toBeGreaterThanOrEqual(69);
    expect(darkL).toBeLessThanOrEqual(71);
    expect(lightL).toBeGreaterThanOrEqual(37);
    expect(lightL).toBeLessThanOrEqual(39);

    expect(dark.glow).toMatch(/^linear-gradient\(180deg, rgba\(\d+, \d+, \d+, 0\.30\), rgba\(\d+, \d+, \d+, 0\.06\) 70%\)$/);
    expect(light.glow).toMatch(/^linear-gradient\(180deg, rgba\(\d+, \d+, \d+, 0\.34\), rgba\(\d+, \d+, \d+, 0\.08\) 70%\)$/);
  });
});
