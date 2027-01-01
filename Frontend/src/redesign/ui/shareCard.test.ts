import { afterEach, describe, expect, it, vi } from 'vitest';
import { coverRect, fitText, shareFileName, shareOrDownloadBlob, wrapLines } from './shareCard';

const charMeasure = (sample: string, widthPerChar = 10) => sample.length * widthPerChar;

describe('wrapLines', () => {
  it('wraps words within maxWidth and preserves explicit newlines', () => {
    const lines = wrapLines('Hello brave world\nNext line here', 100, (s) => charMeasure(s));
    expect(lines).toEqual(['Hello', 'brave', 'world', 'Next line', 'here']);
  });

  it('breaks long unbroken or CJK tokens across lines', () => {
    const lines = wrapLines('葬送のフリーレン', 30, (s) => charMeasure(s));
    expect(lines).toEqual(['葬送の', 'フリー', 'レン']);
  });

  it('truncates with an ellipsis when maxLines is exceeded', () => {
    const lines = wrapLines('One two three four five six', 80, (s) => charMeasure(s), 2);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith('…')).toBe(true);
    expect(charMeasure(lines[1])).toBeLessThanOrEqual(80);
  });
});

describe('fitText', () => {
  it('keeps maxSize for short text and shrinks font size for longer text', () => {
    const measureAt = (sample: string, size: number) => sample.length * (size * 0.55);

    const short = fitText(
      'Short title',
      { maxWidth: 600, maxHeight: 160, maxSize: 72, minSize: 36, lineHeight: 1.2, maxLines: 2 },
      measureAt
    );
    expect(short.fontSize).toBe(72);
    expect(short.lines).toEqual(['Short title']);

    const long = fitText(
      'A remarkably long title that needs a smaller size to sit cleanly inside two lines',
      { maxWidth: 600, maxHeight: 140, maxSize: 72, minSize: 32, lineHeight: 1.2, maxLines: 2 },
      measureAt
    );
    expect(long.fontSize).toBeLessThan(72);
    expect(long.fontSize).toBeGreaterThanOrEqual(32);
    expect(long.lines.length).toBeLessThanOrEqual(2);
  });
});

describe('coverRect', () => {
  it('crops wider sources horizontally and taller sources vertically', () => {
    const wide = coverRect(1600, 900, 0, 0, 500, 500);
    expect(wide.sw).toBe(900);
    expect(wide.sh).toBe(900);
    expect(wide.sx).toBe(350);
    expect(wide.sy).toBe(0);

    const tall = coverRect(600, 1200, 10, 20, 400, 400);
    expect(tall.sw).toBe(600);
    expect(tall.sh).toBe(600);
    expect(tall.sx).toBe(0);
    expect(tall.sy).toBe(300);
    expect(tall.dx).toBe(10);
    expect(tall.dy).toBe(20);
  });
});

describe('shareFileName', () => {
  it('builds a clean png filename', () => {
    expect(shareFileName("2026 Line: Frieren's End!")).toBe('animelog-2026-line-frieren-s-end.png');
    expect(shareFileName('   ')).toBe('animelog-card.png');
  });
});

describe('shareOrDownloadBlob', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('uses navigator.share when file sharing is supported', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const canShare = vi.fn().mockReturnValue(true);
    vi.stubGlobal('navigator', { share, canShare });

    const blob = new Blob(['png'], { type: 'image/png' });
    const outcome = await shareOrDownloadBlob(blob, 'card.png', 'Recap');
    expect(outcome).toBe('shared');
    expect(canShare).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledTimes(1);
  });

  it('falls back to anchor download when navigator.share is absent', async () => {
    vi.stubGlobal('navigator', {});
    const click = vi.fn();
    const anchor = { href: '', download: '', click };
    vi.stubGlobal('document', { createElement: vi.fn().mockReturnValue(anchor) });
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn().mockReturnValue('blob:mock'),
      revokeObjectURL: vi.fn(),
    });

    const blob = new Blob(['png'], { type: 'image/png' });
    const outcome = await shareOrDownloadBlob(blob, 'card.png', 'Recap');
    expect(outcome).toBe('downloaded');
    expect(anchor.download).toBe('card.png');
    expect(click).toHaveBeenCalledTimes(1);
  });
});
