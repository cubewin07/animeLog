import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sized } from './images';
import {
  TINT_CACHE_KEY,
  TINT_CACHE_LIMIT,
  averageColorUrl,
  clampForText,
  contrastRatio,
  hashTint,
  readAverageColor,
  resetTintCache,
  tintPalette,
  tintVars,
  useShowTint,
  type ShowTint,
  type Theme,
  type TintSeries,
} from './tint';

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

  it('keeps --ink at 4.5:1 or better on the glow top stop for light-blue, yellow-green and saturated red', () => {
    const compositeTop = (glow: string, bgHex: string): string => {
      const m = /rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/.exec(glow);
      expect(m).not.toBeNull();
      const [, rs, gs, bs, as] = m!;
      const [fr, fg, fb, a] = [Number(rs), Number(gs), Number(bs), Number(as)];
      const br = parseInt(bgHex.slice(1, 3), 16);
      const bg = parseInt(bgHex.slice(3, 5), 16);
      const bb = parseInt(bgHex.slice(5, 7), 16);
      const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0').toUpperCase();
      return `#${hex(fr * a + br * (1 - a))}${hex(fg * a + bg * (1 - a))}${hex(fb * a + bb * (1 - a))}`;
    };

    const samples = ['#7FA6C9', '#C6E63A', '#FF1A1A', '#FFFFFF', '#000000'];
    for (const base of samples) {
      expect(clampForText(base, 'dark')).toMatch(/^#[0-9A-F]{6}$/);
      expect(clampForText(base, 'light')).toMatch(/^#[0-9A-F]{6}$/);

      const darkGlow = tintPalette(base, 'dark').glow;
      expect(contrastRatio('#ECE9E2', compositeTop(darkGlow, '#0E0F12'))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio('#ECE9E2', compositeTop(darkGlow, '#17181C'))).toBeGreaterThanOrEqual(4.5);

      const lightGlow = tintPalette(base, 'light').glow;
      expect(contrastRatio('#19191B', compositeTop(lightGlow, '#F1EEE6'))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio('#19191B', compositeTop(lightGlow, '#FBF9F4'))).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('tintVars', () => {
  it('returns the four per-show CSS custom properties', () => {
    const palette = tintPalette('#34506A', 'dark');
    expect(tintVars(palette)).toEqual({
      '--tint': palette.tint,
      '--tint-glow': palette.glow,
      '--cover-bg': palette.coverBg,
      '--cover-ink': palette.coverInk,
    });
  });
});

const CLOUD = 'https://res.cloudinary.com/demo/image/upload';

function createMemoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => {
      data.clear();
    },
  };
}

function stubCanvasAndImage(options: {
  pixel?: [number, number, number, number];
  shouldError?: boolean;
  throwOnRead?: boolean;
  onImageCreated?: (img: { src: string; crossOrigin: string | null }) => void;
}) {
  const createdImages: Array<{ src: string; crossOrigin: string | null }> = [];
  class MockImage {
    crossOrigin: string | null = null;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private _src = '';

    get src() {
      return this._src;
    }

    set src(value: string) {
      this._src = value;
      createdImages.push({ src: value, crossOrigin: this.crossOrigin });
      options.onImageCreated?.({ src: value, crossOrigin: this.crossOrigin });
      queueMicrotask(() => {
        if (options.shouldError) this.onerror?.();
        else this.onload?.();
      });
    }
  }

  const pixel = options.pixel ?? [52, 80, 106, 255];
  vi.stubGlobal('Image', MockImage);
  vi.stubGlobal('document', {
    createElement: (tag: string) => {
      if (tag !== 'canvas') return {};
      return {
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage: () => {},
          getImageData: () => {
            if (options.throwOnRead) throw new Error('Tainted canvas');
            return { data: new Uint8ClampedArray(pixel) };
          },
        }),
      };
    },
  });

  return createdImages;
}

describe('averageColorUrl', () => {
  it('inserts 1x1 scale on plain and sized Cloudinary URLs', () => {
    const plain = `${CLOUD}/v1712/anime_log/frieren.jpg`;
    expect(averageColorUrl(plain)).toBe(`${CLOUD}/w_1,h_1,c_scale/v1712/anime_log/frieren.jpg`);

    const resized = sized(plain, 340)!;
    expect(averageColorUrl(resized)).toBe(`${CLOUD}/w_1,h_1,c_scale/v1712/anime_log/frieren.jpg`);
    expect(averageColorUrl(`${CLOUD}/w_1,h_1,c_scale/v1712/anime_log/frieren.jpg`)).toBe(
      `${CLOUD}/w_1,h_1,c_scale/v1712/anime_log/frieren.jpg`
    );
  });

  it('returns null for non-Cloudinary, relative, or invalid URLs', () => {
    expect(averageColorUrl('https://cdn.myanimelist.net/images/anime/1.jpg')).toBeNull();
    expect(averageColorUrl('https://example.com/image/upload/v1/a.jpg')).toBeNull();
    expect(averageColorUrl('/media/anime_log/a.jpg')).toBeNull();
    expect(averageColorUrl('blob:http://localhost/123')).toBeNull();
    expect(averageColorUrl('')).toBeNull();
  });
});

describe('readAverageColor', () => {
  beforeEach(() => {
    resetTintCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the 1x1 pixel with crossOrigin anonymous and caches in memory and localStorage', async () => {
    const storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
    const created = stubCanvasAndImage({ pixel: [52, 80, 106, 255] });

    const url = `${CLOUD}/v1/frieren.jpg`;
    const color = await readAverageColor(url);
    expect(color).toBe('#34506A');
    expect(created).toEqual([
      { src: `${CLOUD}/w_1,h_1,c_scale/v1/frieren.jpg`, crossOrigin: 'anonymous' },
    ]);

    // Second call uses memory cache without loading another image.
    expect(await readAverageColor(url)).toBe('#34506A');
    expect(created).toHaveLength(1);

    // After resetting memory cache, hydrates from localStorage without loading an image.
    resetTintCache();
    expect(await readAverageColor(url)).toBe('#34506A');
    expect(created).toHaveLength(1);
    expect(JSON.parse(storage.getItem(TINT_CACHE_KEY)!)).toEqual({
      [`${CLOUD}/w_1,h_1,c_scale/v1/frieren.jpg`]: '#34506A',
    });
  });

  it('resolves null on non-Cloudinary URLs and load/canvas errors without caching', async () => {
    const storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);

    const errImages = stubCanvasAndImage({ shouldError: true });
    expect(await readAverageColor('https://cdn.myanimelist.net/a.jpg')).toBeNull();
    expect(errImages).toHaveLength(0);

    expect(await readAverageColor(`${CLOUD}/v1/broken.jpg`)).toBeNull();
    expect(errImages).toHaveLength(1);

    stubCanvasAndImage({ throwOnRead: true });
    expect(await readAverageColor(`${CLOUD}/v1/tainted.jpg`)).toBeNull();
    expect(storage.getItem(TINT_CACHE_KEY)).toBeNull();
  });

  it('evicts the oldest entries past 300 in the tint cache', async () => {
    const storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
    stubCanvasAndImage({ pixel: [127, 166, 201, 255] });

    const total = TINT_CACHE_LIMIT + 5;
    for (let i = 0; i < total; i += 1) {
      const hex = await readAverageColor(`${CLOUD}/v1/show-${i}.jpg`);
      expect(hex).toBe('#7FA6C9');
    }

    const saved = JSON.parse(storage.getItem(TINT_CACHE_KEY)!) as Record<string, string>;
    const keys = Object.keys(saved);
    expect(keys).toHaveLength(TINT_CACHE_LIMIT);
    for (let i = 0; i < 5; i += 1) {
      expect(saved[`${CLOUD}/w_1,h_1,c_scale/v1/show-${i}.jpg`]).toBeUndefined();
    }
    expect(saved[`${CLOUD}/w_1,h_1,c_scale/v1/show-5.jpg`]).toBe('#7FA6C9');
    expect(saved[`${CLOUD}/w_1,h_1,c_scale/v1/show-${total - 1}.jpg`]).toBe('#7FA6C9');
  });
});

function renderTint(series: TintSeries | null | undefined, theme: Theme): ShowTint {
  let result!: ShowTint;
  function Probe() {
    result = useShowTint(series, theme);
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  return result;
}

describe('useShowTint', () => {
  beforeEach(() => {
    resetTintCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the hash palette immediately when uncached or missing cover art', () => {
    const url = `${CLOUD}/v1/frieren.jpg`;
    expect(renderTint({ title: 'Frieren', image_url: null }, 'dark')).toEqual(
      tintPalette(hashTint('Frieren'), 'dark')
    );
    expect(renderTint({ title: 'Frieren', image_url: url }, 'dark')).toEqual(
      tintPalette(hashTint('Frieren'), 'dark')
    );
  });

  it('falls back to the neutral palette when series is null or undefined', () => {
    expect(renderTint(null, 'light')).toEqual(tintPalette('#5F6B7A', 'light'));
    expect(renderTint(undefined, 'light')).toEqual(tintPalette('#5F6B7A', 'light'));
  });

  it('returns the cover palette immediately once readAverageColor has cached it', async () => {
    const storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
    stubCanvasAndImage({ pixel: [52, 80, 106, 255] });

    const url = `${CLOUD}/v1/frieren.jpg`;
    const coverHex = await readAverageColor(url);
    expect(coverHex).toBe('#34506A');

    expect(renderTint({ title: 'Frieren', image_url: url }, 'dark')).toEqual(
      tintPalette('#34506A', 'dark')
    );
    expect(renderTint({ title: 'Frieren', image_url: url }, 'light')).toEqual(
      tintPalette('#34506A', 'light')
    );
  });
});
