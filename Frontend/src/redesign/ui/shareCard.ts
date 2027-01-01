import type { Slide } from '../data/recap';
import { sized, SLOT } from './images';
import { hashTint, peekCachedColor, readAverageColor, tintPalette, type ShowTint } from './tint';

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1920;

const BG_DARK = '#0E0F12';
const PAPER_DARK = '#17181C';
const FRAME_BG = '#141416';
const INK_LIGHT = '#ECE9E2';
const INK_MUTED = '#A29E95';
const RULE_DARK = '#2A2C33';
const RED_ACCENT = '#FF6D60';
const BLUE_ACCENT = '#8CB0EC';
const OCHRE_ACCENT = '#E5A955';
const SUBTITLE_STROKE = '#0B0B0D';

const DISPLAY_FONT = "'Shippori Mincho B1', 'Hiragino Mincho ProN', serif";
const UI_FONT = "'Zen Kaku Gothic New', system-ui, sans-serif";

export interface FitTextOptions {
  maxWidth: number;
  maxHeight: number;
  maxSize: number;
  minSize: number;
  lineHeight?: number;
  maxLines?: number;
  step?: number;
}

export interface FittedText {
  fontSize: number;
  lineHeightPx: number;
  lines: string[];
}

export interface CoverRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

export interface FinaleCardInput {
  seriesTitle: string;
  japaneseTitle?: string | null;
  releaseTitle: string;
  coverUrl?: string | null;
  score: number | null;
  lesson: string;
  rank?: number | null;
}

function fitEllipsis(line: string, maxWidth: number, measure: (s: string) => number): string {
  const trimmed = line.trimEnd();
  if (measure(`${trimmed}…`) <= maxWidth) return `${trimmed}…`;
  let end = trimmed.length;
  while (end > 0 && measure(`${trimmed.slice(0, end).trimEnd()}…`) > maxWidth) {
    end -= 1;
  }
  return `${trimmed.slice(0, end).trimEnd()}…`;
}

function splitLongToken(token: string, maxWidth: number, measure: (s: string) => number): string[] {
  const parts: string[] = [];
  let current = '';
  for (const ch of token) {
    const next = current + ch;
    if (current && measure(next) > maxWidth) {
      parts.push(current);
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) parts.push(current);
  return parts;
}

/** Wraps text into lines within `maxWidth`, respecting newlines and CJK/long tokens. */
export function wrapLines(
  text: string,
  maxWidth: number,
  measure: (sample: string) => number,
  maxLines?: number
): string[] {
  const clean = text.trim();
  if (!clean) return [];

  const lines: string[] = [];
  const paragraphs = clean.split(/\r?\n/);

  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      if (lines.length) lines.push('');
      continue;
    }

    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measure(candidate) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) {
        lines.push(current);
        current = '';
      }
      if (measure(word) <= maxWidth) {
        current = word;
      } else {
        const chunks = splitLongToken(word, maxWidth, measure);
        for (let i = 0; i < chunks.length - 1; i += 1) {
          lines.push(chunks[i]);
        }
        current = chunks[chunks.length - 1] ?? '';
      }
    }
    if (current) lines.push(current);
  }

  if (maxLines !== undefined && maxLines > 0 && lines.length > maxLines) {
    const clipped = lines.slice(0, maxLines);
    clipped[maxLines - 1] = fitEllipsis(clipped[maxLines - 1], maxWidth, measure);
    return clipped;
  }

  return lines;
}

/** Picks the largest font size between `minSize` and `maxSize` that fits `maxHeight` and `maxLines`. */
export function fitText(
  text: string,
  options: FitTextOptions,
  measureAt: (sample: string, size: number) => number
): FittedText {
  const lineHeight = options.lineHeight ?? 1.3;
  const step = options.step ?? 4;

  for (let size = options.maxSize; size >= options.minSize; size -= step) {
    const lineHeightPx = Math.round(size * lineHeight);
    const lines = wrapLines(text, options.maxWidth, (s) => measureAt(s, size), options.maxLines);
    const fitsLines = options.maxLines === undefined || lines.length <= options.maxLines;
    const fitsHeight = lines.length * lineHeightPx <= options.maxHeight;
    if (fitsLines && fitsHeight) {
      return { fontSize: size, lineHeightPx, lines };
    }
  }

  const minLineHeight = Math.round(options.minSize * lineHeight);
  const maxFitLines = options.maxLines ?? Math.max(1, Math.floor(options.maxHeight / minLineHeight));
  const lines = wrapLines(text, options.maxWidth, (s) => measureAt(s, options.minSize), maxFitLines);
  return { fontSize: options.minSize, lineHeightPx: minLineHeight, lines };
}

/** Source/destination crop geometry equivalent to CSS `object-fit: cover`. */
export function coverRect(
  srcWidth: number,
  srcHeight: number,
  dstX: number,
  dstY: number,
  dstWidth: number,
  dstHeight: number
): CoverRect {
  const srcRatio = srcWidth / srcHeight;
  const dstRatio = dstWidth / dstHeight;
  if (srcRatio > dstRatio) {
    const sw = srcHeight * dstRatio;
    return { sx: (srcWidth - sw) / 2, sy: 0, sw, sh: srcHeight, dx: dstX, dy: dstY, dw: dstWidth, dh: dstHeight };
  }
  const sh = srcWidth / dstRatio;
  return { sx: 0, sy: (srcHeight - sh) / 2, sw: srcWidth, sh, dx: dstX, dy: dstY, dw: dstWidth, dh: dstHeight };
}

/** Safe `.png` filename for a share card. */
export function shareFileName(slug: string): string {
  const safe = slug
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `animelog-${safe || 'card'}.png`;
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadCorsImage(url: string | null | undefined): Promise<HTMLImageElement | null> {
  const resolved = sized(url, SLOT.share);
  if (!resolved || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = resolved;
  });
}

async function resolveCardTint(seriesTitle: string, coverUrl?: string | null): Promise<ShowTint> {
  let base: string | null = null;
  if (coverUrl) {
    base = peekCachedColor(coverUrl) ?? (await readAverageColor(coverUrl));
  }
  return tintPalette(base ?? hashTint(seriesTitle), 'dark');
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawBackdrop(ctx: CanvasRenderingContext2D, tint: ShowTint) {
  ctx.fillStyle = BG_DARK;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const glow = ctx.createRadialGradient(CARD_WIDTH / 2, 220, 40, CARD_WIDTH / 2, 320, 1080);
  glow.addColorStop(0, hexToRgba(tint.tint, 0.34));
  glow.addColorStop(0.55, hexToRgba(tint.coverBg, 0.22));
  glow.addColorStop(1, 'rgba(14, 15, 18, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
}

function drawGeneratedCoverBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  japaneseTitle: string | null | undefined,
  tint: ShowTint
) {
  ctx.save();
  roundedRect(ctx, x, y, w, h, 14);
  ctx.clip();

  ctx.fillStyle = tint.coverBg;
  ctx.fillRect(x, y, w, h);

  const shade = ctx.createLinearGradient(x, y, x, y + h);
  shade.addColorStop(0, 'rgba(0, 0, 0, 0)');
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.38)');
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, w, h);

  const jp = japaneseTitle?.trim();
  ctx.fillStyle = tint.coverInk;
  if (jp) {
    const chars = Array.from(jp).slice(0, 12);
    const fontSize = Math.min(54, Math.floor((h - 100) / Math.max(1, chars.length) / 1.15));
    ctx.font = `700 ${Math.max(28, fontSize)}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const step = fontSize * 1.15;
    const startY = y + h / 2 - ((chars.length - 1) * step) / 2;
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, x + w / 2, startY + idx * step);
    });
  } else {
    const fitted = fitText(
      title,
      { maxWidth: w - 72, maxHeight: h - 100, maxSize: 48, minSize: 28, maxLines: 4 },
      (sample, size) => {
        ctx.font = `800 ${size}px ${DISPLAY_FONT}`;
        return ctx.measureText(sample).width;
      }
    );
    ctx.font = `800 ${fitted.fontSize}px ${DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const blockH = fitted.lines.length * fitted.lineHeightPx;
    let lineY = y + (h - blockH) / 2;
    for (const line of fitted.lines) {
      ctx.fillText(line, x + w / 2, lineY);
      lineY += fitted.lineHeightPx;
    }
  }
  ctx.restore();

  ctx.strokeStyle = RULE_DARK;
  ctx.lineWidth = 2;
  roundedRect(ctx, x, y, w, h, 14);
  ctx.stroke();
}

function drawCoverOrFallback(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  japaneseTitle: string | null | undefined,
  tint: ShowTint
) {
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    ctx.save();
    roundedRect(ctx, x, y, w, h, 14);
    ctx.clip();
    const c = coverRect(img.naturalWidth, img.naturalHeight, x, y, w, h);
    ctx.drawImage(img, c.sx, c.sy, c.sw, c.sh, c.dx, c.dy, c.dw, c.dh);
    ctx.restore();
    return;
  }
  drawGeneratedCoverBox(ctx, x, y, w, h, title, japaneseTitle, tint);
}

function drawFooterMark(ctx: CanvasRenderingContext2D, metaLine: string) {
  const footerY = CARD_HEIGHT - 160;
  ctx.strokeStyle = RULE_DARK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(84, footerY - 36);
  ctx.lineTo(CARD_WIDTH - 84, footerY - 36);
  ctx.stroke();

  // Red hanko stamp
  ctx.fillStyle = RED_ACCENT;
  roundedRect(ctx, 84, footerY, 54, 54, 6);
  ctx.fill();

  ctx.fillStyle = '#111214';
  ctx.font = `800 32px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('記', 111, footerY + 28);

  ctx.fillStyle = INK_LIGHT;
  ctx.font = `700 32px ${DISPLAY_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('AnimeLog', 158, footerY + 28);

  ctx.fillStyle = INK_MUTED;
  ctx.font = `500 26px ${UI_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(metaLine, CARD_WIDTH - 84, footerY + 28);
}

function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  startY: number,
  lineHeightPx: number
): number {
  let y = startY;
  for (const line of lines) {
    ctx.fillText(line, x, y);
    y += lineHeightPx;
  }
  return y;
}

function drawRecapOnCanvas(
  ctx: CanvasRenderingContext2D,
  slide: Slide,
  year: number,
  tint: ShowTint,
  img: HTMLImageElement | null
) {
  const pad = 84;
  const contentW = CARD_WIDTH - pad * 2;
  drawBackdrop(ctx, tint);

  // Top header
  ctx.fillStyle = INK_MUTED;
  ctx.font = `500 28px ${UI_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`Your ${year} in anime`, pad, 96);

  // Eyebrow
  ctx.fillStyle = tint.tint;
  ctx.font = `700 32px ${UI_FONT}`;
  ctx.fillText(slide.eyebrow, pad, 168);

  // Title
  const titleFit = fitText(
    slide.title,
    { maxWidth: contentW, maxHeight: 220, maxSize: 72, minSize: 48, lineHeight: 1.12, maxLines: 3 },
    (sample, size) => {
      ctx.font = `800 ${size}px ${DISPLAY_FONT}`;
      return ctx.measureText(sample).width;
    }
  );
  ctx.fillStyle = INK_LIGHT;
  ctx.font = `800 ${titleFit.fontSize}px ${DISPLAY_FONT}`;
  let y = drawLines(ctx, titleFit.lines, pad, 224, titleFit.lineHeightPx) + 56;

  if (slide.kind === 'numbers') {
    const boxW = (contentW - 28) / 2;
    const boxH = 260;
    const useHours = slide.minutes >= 60;
    const primary = [
      { value: String(slide.episodes), label: slide.episodes === 1 ? 'episode' : 'episodes' },
      {
        value: String(useHours ? slide.hours : slide.minutes),
        label: useHours ? (slide.hours === 1 ? 'hour watched' : 'hours watched') : 'minutes watched',
      },
    ];
    primary.forEach((cell, i) => {
      const bx = pad + i * (boxW + 28);
      ctx.fillStyle = PAPER_DARK;
      roundedRect(ctx, bx, y, boxW, boxH, 12);
      ctx.fill();
      ctx.strokeStyle = RULE_DARK;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = INK_LIGHT;
      ctx.font = `800 92px ${DISPLAY_FONT}`;
      ctx.fillText(cell.value, bx + 36, y + 48);

      ctx.fillStyle = INK_MUTED;
      ctx.font = `500 28px ${UI_FONT}`;
      ctx.fillText(cell.label, bx + 36, y + 178);
    });

    y += boxH + 28;
    const mW = (contentW - 40) / 3;
    const mH = 200;
    const moments = [
      { label: 'Scenes', count: slide.momentCounts.SCENE, color: BLUE_ACCENT },
      { label: 'Lines', count: slide.momentCounts.LINE, color: RED_ACCENT },
      { label: 'Characters', count: slide.momentCounts.CHARACTER, color: OCHRE_ACCENT },
    ];
    moments.forEach((cell, i) => {
      const mx = pad + i * (mW + 20);
      ctx.fillStyle = PAPER_DARK;
      roundedRect(ctx, mx, y, mW, mH, 12);
      ctx.fill();
      ctx.strokeStyle = RULE_DARK;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = cell.color;
      ctx.font = `700 26px ${UI_FONT}`;
      ctx.fillText(cell.label, mx + 28, y + 36);

      ctx.fillStyle = INK_LIGHT;
      ctx.font = `800 66px ${DISPLAY_FONT}`;
      ctx.fillText(String(cell.count), mx + 28, y + 92);
    });

    drawFooterMark(ctx, `${year} recap`);
    return;
  }

  if (slide.kind === 'line' || slide.kind === 'scene') {
    const { moment } = slide;
    const frameW = contentW;
    const frameH = Math.round((frameW * 9) / 16);

    ctx.save();
    roundedRect(ctx, pad, y, frameW, frameH, 14);
    ctx.clip();
    ctx.fillStyle = FRAME_BG;
    ctx.fillRect(pad, y, frameW, frameH);
    if (img && img.naturalWidth > 0) {
      const c = coverRect(img.naturalWidth, img.naturalHeight, pad, y, frameW, frameH);
      ctx.drawImage(img, c.sx, c.sy, c.sw, c.sh, c.dx, c.dy, c.dw, c.dh);
    }
    if (slide.kind === 'scene') {
      ctx.fillStyle = BLUE_ACCENT;
      ctx.fillRect(pad, y, frameW, 8);
    } else {
      const subFit = fitText(
        moment.text,
        { maxWidth: frameW - 96, maxHeight: 210, maxSize: 44, minSize: 28, lineHeight: 1.3, maxLines: 4 },
        (sample, size) => {
          ctx.font = `700 ${size}px ${UI_FONT}`;
          return ctx.measureText(sample).width;
        }
      );
      ctx.font = `700 ${subFit.fontSize}px ${UI_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const totalH = subFit.lines.length * subFit.lineHeightPx;
      const baseLineY = img ? y + frameH - totalH - 36 : y + (frameH - totalH) / 2;
      subFit.lines.forEach((line, idx) => {
        const ly = baseLineY + idx * subFit.lineHeightPx + subFit.lineHeightPx / 2;
        if (img) {
          ctx.lineWidth = 10;
          ctx.strokeStyle = SUBTITLE_STROKE;
          ctx.strokeText(line, pad + frameW / 2, ly);
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(line, pad + frameW / 2, ly);
      });
    }
    ctx.restore();

    y += frameH + 44;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    if (slide.kind === 'scene') {
      const quoteFit = fitText(
        moment.text,
        { maxWidth: contentW, maxHeight: 260, maxSize: 44, minSize: 30, lineHeight: 1.38, maxLines: 4 },
        (sample, size) => {
          ctx.font = `600 ${size}px ${DISPLAY_FONT}`;
          return ctx.measureText(sample).width;
        }
      );
      ctx.fillStyle = INK_LIGHT;
      ctx.font = `600 ${quoteFit.fontSize}px ${DISPLAY_FONT}`;
      y = drawLines(ctx, quoteFit.lines, pad, y, quoteFit.lineHeightPx) + 28;
    }

    if (moment.why) {
      const whyFit = fitText(
        moment.why,
        { maxWidth: contentW, maxHeight: 240, maxSize: 34, minSize: 26, lineHeight: 1.45, maxLines: 4 },
        (sample, size) => {
          ctx.font = `400 ${size}px ${UI_FONT}`;
          return ctx.measureText(sample).width;
        }
      );
      ctx.fillStyle = INK_LIGHT;
      ctx.font = `400 ${whyFit.fontSize}px ${UI_FONT}`;
      y = drawLines(ctx, whyFit.lines, pad, y, whyFit.lineHeightPx) + 28;
    }

    if (moment.character) {
      ctx.fillStyle = INK_LIGHT;
      ctx.font = `700 32px ${UI_FONT}`;
      ctx.fillText(moment.character.name, pad, y);
      y += 44;
    }
    const where = moment.episode_number ? `${moment.series.title} · Ep ${moment.episode_number}` : moment.series.title;
    ctx.fillStyle = INK_MUTED;
    ctx.font = `500 28px ${UI_FONT}`;
    ctx.fillText(where, pad, y);

    drawFooterMark(ctx, moment.series.title);
    return;
  }

  if (slide.kind === 'character_moment' || slide.kind === 'character') {
    const portraitW = 460;
    const portraitH = Math.round((portraitW * 4) / 3);
    const portraitX = (CARD_WIDTH - portraitW) / 2;
    const title = slide.kind === 'character' ? slide.character.name : slide.moment.series.title;
    drawCoverOrFallback(ctx, img, portraitX, y, portraitW, portraitH, title, slide.series.japanese_title, tint);
    if (slide.kind === 'character_moment') {
      ctx.strokeStyle = OCHRE_ACCENT;
      ctx.lineWidth = 6;
      roundedRect(ctx, portraitX + 3, y + 3, portraitW - 6, portraitH - 6, 12);
      ctx.stroke();
    }

    y += portraitH + 48;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    if (slide.kind === 'character') {
      ctx.fillStyle = INK_LIGHT;
      ctx.font = `800 54px ${DISPLAY_FONT}`;
      ctx.fillText(slide.character.name, pad, y);
      y += 70;

      ctx.fillStyle = INK_MUTED;
      ctx.font = `500 28px ${UI_FONT}`;
      ctx.fillText(
        `${slide.character.series.title} · ${slide.character.moment_count} ${
          slide.character.moment_count === 1 ? 'moment' : 'moments'
        } in ${year}`,
        pad,
        y
      );
      y += 54;

      if (slide.character.why) {
        const whyFit = fitText(
          slide.character.why,
          { maxWidth: contentW, maxHeight: 260, maxSize: 34, minSize: 26, lineHeight: 1.45, maxLines: 4 },
          (sample, size) => {
            ctx.font = `400 ${size}px ${UI_FONT}`;
            return ctx.measureText(sample).width;
          }
        );
        ctx.fillStyle = INK_LIGHT;
        ctx.font = `400 ${whyFit.fontSize}px ${UI_FONT}`;
        drawLines(ctx, whyFit.lines, pad, y, whyFit.lineHeightPx);
      }
      drawFooterMark(ctx, slide.series.title);
      return;
    }

    const quoteFit = fitText(
      slide.moment.text,
      { maxWidth: contentW, maxHeight: 220, maxSize: 40, minSize: 28, lineHeight: 1.38, maxLines: 4 },
      (sample, size) => {
        ctx.font = `600 ${size}px ${DISPLAY_FONT}`;
        return ctx.measureText(sample).width;
      }
    );
    ctx.fillStyle = INK_LIGHT;
    ctx.font = `600 ${quoteFit.fontSize}px ${DISPLAY_FONT}`;
    y = drawLines(ctx, quoteFit.lines, pad, y, quoteFit.lineHeightPx) + 24;

    if (slide.moment.character) {
      ctx.fillStyle = INK_LIGHT;
      ctx.font = `700 32px ${UI_FONT}`;
      ctx.fillText(slide.moment.character.name, pad, y);
      y += 42;
    }
    const where = slide.moment.episode_number
      ? `${slide.moment.series.title} · Ep ${slide.moment.episode_number}`
      : slide.moment.series.title;
    ctx.fillStyle = INK_MUTED;
    ctx.font = `500 28px ${UI_FONT}`;
    ctx.fillText(where, pad, y);
    drawFooterMark(ctx, slide.series.title);
    return;
  }

  // Show of the year
  if (slide.kind !== 'show') return;
  const coverW = 480;
  const coverH = 720;
  const coverX = (CARD_WIDTH - coverW) / 2;
  drawCoverOrFallback(
    ctx,
    img,
    coverX,
    y,
    coverW,
    coverH,
    slide.show.title,
    slide.show.japanese_title,
    tint
  );

  y += coverH + 48;
  const nameFit = fitText(
    slide.show.title,
    { maxWidth: contentW, maxHeight: 140, maxSize: 56, minSize: 38, lineHeight: 1.15, maxLines: 2 },
    (sample, size) => {
      ctx.font = `800 ${size}px ${DISPLAY_FONT}`;
      return ctx.measureText(sample).width;
    }
  );
  ctx.fillStyle = INK_LIGHT;
  ctx.font = `800 ${nameFit.fontSize}px ${DISPLAY_FONT}`;
  y = drawLines(ctx, nameFit.lines, pad, y, nameFit.lineHeightPx) + 18;

  ctx.fillStyle = INK_MUTED;
  ctx.font = `500 30px ${UI_FONT}`;
  const meta = [
    slide.show.finished_release.title,
    slide.show.score !== null ? `${slide.show.score}/10` : null,
    `Finished ${slide.show.finished_release.finish_date}`,
  ]
    .filter(Boolean)
    .join(' · ');
  ctx.fillText(meta, pad, y);

  drawFooterMark(ctx, `${year} recap`);
}

function drawFinaleOnCanvas(
  ctx: CanvasRenderingContext2D,
  input: FinaleCardInput,
  tint: ShowTint,
  img: HTMLImageElement | null
) {
  const pad = 84;
  const contentW = CARD_WIDTH - pad * 2;
  drawBackdrop(ctx, tint);

  ctx.fillStyle = tint.tint;
  ctx.font = `700 32px ${UI_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Finished', pad, 96);

  const titleFit = fitText(
    input.seriesTitle,
    { maxWidth: contentW, maxHeight: 200, maxSize: 68, minSize: 44, lineHeight: 1.12, maxLines: 2 },
    (sample, size) => {
      ctx.font = `800 ${size}px ${DISPLAY_FONT}`;
      return ctx.measureText(sample).width;
    }
  );
  ctx.fillStyle = INK_LIGHT;
  ctx.font = `800 ${titleFit.fontSize}px ${DISPLAY_FONT}`;
  let y = drawLines(ctx, titleFit.lines, pad, 152, titleFit.lineHeightPx) + 12;

  ctx.fillStyle = INK_MUTED;
  ctx.font = `500 30px ${UI_FONT}`;
  ctx.fillText(input.releaseTitle, pad, y);
  y += 64;

  const coverW = 460;
  const coverH = 690;
  drawCoverOrFallback(
    ctx,
    img,
    (CARD_WIDTH - coverW) / 2,
    y,
    coverW,
    coverH,
    input.seriesTitle,
    input.japaneseTitle,
    tint
  );
  y += coverH + 48;

  const badgeParts = [
    input.score !== null ? `Score ${input.score}/10` : null,
    input.rank ? `Ranked #${input.rank}` : null,
  ].filter(Boolean);
  if (badgeParts.length) {
    ctx.fillStyle = tint.tint;
    ctx.font = `700 34px ${DISPLAY_FONT}`;
    ctx.fillText(badgeParts.join('  ·  '), pad, y);
    y += 58;
  }

  if (input.lesson.trim()) {
    const lessonFit = fitText(
      input.lesson,
      { maxWidth: contentW - 36, maxHeight: 340, maxSize: 38, minSize: 28, lineHeight: 1.4, maxLines: 5 },
      (sample, size) => {
        ctx.font = `600 ${size}px ${DISPLAY_FONT}`;
        return ctx.measureText(sample).width;
      }
    );
    ctx.fillStyle = RED_ACCENT;
    ctx.fillRect(pad, y + 6, 6, lessonFit.lines.length * lessonFit.lineHeightPx - 12);
    ctx.fillStyle = INK_LIGHT;
    ctx.font = `600 ${lessonFit.fontSize}px ${DISPLAY_FONT}`;
    drawLines(ctx, lessonFit.lines, pad + 32, y, lessonFit.lineHeightPx);
  }

  drawFooterMark(ctx, input.releaseTitle);
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not export card image.'));
      }, 'image/png');
    } catch (error) {
      reject(error);
    }
  });
}

async function renderWithTaintFallback(
  draw: (ctx: CanvasRenderingContext2D, img: HTMLImageElement | null) => void,
  imageUrl: string | null | undefined
): Promise<Blob> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }
  const img = await loadCorsImage(imageUrl);
  const makeCanvas = () => {
    const canvas = document.createElement('canvas');
    canvas.width = CARD_WIDTH;
    canvas.height = CARD_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    return { canvas, ctx };
  };

  const first = makeCanvas();
  draw(first.ctx, img);
  try {
    return await canvasToBlob(first.canvas);
  } catch {
    // Tainted canvas (missing CORS headers on image): redraw with generated cover fallback.
    const fallback = makeCanvas();
    draw(fallback.ctx, null);
    return canvasToBlob(fallback.canvas);
  }
}

function slideImageUrl(slide: Slide): string | null {
  switch (slide.kind) {
    case 'numbers':
      return null;
    case 'line':
    case 'scene':
      return slide.moment.image_url;
    case 'character_moment':
      return slide.moment.image_url ?? slide.moment.character?.image_url ?? null;
    case 'character':
      return slide.character.image_url;
    case 'show':
      return slide.show.cover_url;
  }
}

/** Draws one Recap slide to a 1080×1920 PNG Blob. */
export async function drawRecapSlideCard(slide: Slide, year: number): Promise<Blob> {
  const tint = await resolveCardTint(slide.series?.title ?? '', slide.series?.cover_url);
  return renderWithTaintFallback(
    (ctx, img) => drawRecapOnCanvas(ctx, slide, year, tint, img),
    slideImageUrl(slide)
  );
}

/** Draws a show Finale card to a 1080×1920 PNG Blob. */
export async function drawFinaleCard(input: FinaleCardInput): Promise<Blob> {
  const tint = await resolveCardTint(input.seriesTitle, input.coverUrl);
  return renderWithTaintFallback(
    (ctx, img) => drawFinaleOnCanvas(ctx, input, tint, img),
    input.coverUrl
  );
}

/** Shares a PNG Blob via Web Share API when supported, else downloads it. */
export async function shareOrDownloadBlob(
  blob: Blob,
  filename: string,
  title: string
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], filename, { type: blob.type || 'image/png' });
  const nav = globalThis.navigator;
  if (nav?.share) {
    const canShareFiles = typeof nav.canShare === 'function' ? nav.canShare({ files: [file] }) : true;
    if (canShareFiles) {
      try {
        await nav.share({ files: [file], title });
        return 'shared';
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return 'cancelled';
        // Fall through to download when share fails or isn't permitted.
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

export async function shareRecapSlide(slide: Slide, year: number) {
  const blob = await drawRecapSlideCard(slide, year);
  return shareOrDownloadBlob(blob, shareFileName(`${year}-${slide.kind}`), `${slide.eyebrow} · ${year}`);
}

/** Exported for FinishedShow finale wiring (DESIGN §4 Finale). */
export async function shareFinaleCard(input: FinaleCardInput) {
  const blob = await drawFinaleCard(input);
  return shareOrDownloadBlob(blob, shareFileName(`${input.seriesTitle}-finale`), `${input.seriesTitle} — Finale`);
}
