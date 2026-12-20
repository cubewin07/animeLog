import type { FrameCollectionResult } from "../shared/messages";
import type { DetectedShow, VideoState } from "../shared/types";

export interface MergedSnapshotFrames {
  detected: DetectedShow | null;
  video: VideoState | null;
  fullscreen: boolean;
}

/**
 * Merge frame snapshots collected from all frames in a tab:
 * - Page metadata / site adapter output comes from the top frame.
 * - Playback state comes from the winning video frame (playing beats paused, larger area wins).
 */
export function mergeFrameResults(frames: readonly FrameCollectionResult[]): MergedSnapshotFrames {
  const top = frames.find((f) => f.isTop) ?? null;
  const withVideo = frames.filter((f): f is FrameCollectionResult & { video: VideoState } => f.video !== null);
  withVideo.sort(
    (a, b) =>
      Number(!b.video.paused) - Number(!a.video.paused) ||
      b.video.width * b.video.height - a.video.width * a.video.height,
  );
  const winner = withVideo[0] ?? null;
  return {
    detected: top?.detected ?? null,
    video: winner?.video ?? null,
    fullscreen: Boolean(top?.fullscreen || winner?.fullscreen),
  };
}

// "… Season 2", "… 2nd Season", "… III": AnimeLog stores the series without it.
const SEASON_ENDING = /[\s,:–—-]+(?:season\s+\d+|\d+(?:st|nd|rd|th)\s+season|II|III|IV|VI)$/i;

/**
 * Build progressively broader search queries for "Which show is this?"
 * because AnimeLog's /api/search/ uses icontains.
 */
export function buildSearchQueries(detected: DetectedShow | null): string[] {
  if (!detected) return [];
  const raw = [detected.title, ...detected.altTitles].filter((s): s is string => Boolean(s && s.trim()));
  const out: string[] = [];
  const push = (q: string) => {
    const clean = q.trim();
    if (clean.length >= 2 && !out.includes(clean)) out.push(clean);
  };

  for (const name of raw) {
    push(name);
    push(name.replace(SEASON_ENDING, ""));
    const beforeColon = name.split(/[:—–]/)[0]?.trim();
    if (beforeColon && beforeColon !== name) push(beforeColon);
    const words = name.split(/\s+/).filter(Boolean);
    if (words.length >= 2) push(words.slice(0, 2).join(" "));
  }
  return out;
}

/** A rectangle as fractions (0–1) of the viewport it was measured in. */
export interface FractionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PictureProbe {
  isTop: boolean;
  frameUrl: string;
  /** The winning video's picture in this frame, without letterbox bars. */
  picture: (FractionRect & { paused: boolean; area: number }) | null;
  /** The iframes in this frame. Only the top frame's are used. */
  iframes: Array<FractionRect & { src: string }>;
}

/**
 * Where the video's picture is in the visible tab, or null when it can't be worked out
 * (then the whole tab is kept). Uses the same winner rule as mergeFrameResults.
 */
export function pictureCrop(probes: readonly PictureProbe[]): FractionRect | null {
  const winner = probes
    .filter((p): p is PictureProbe & { picture: NonNullable<PictureProbe["picture"]> } => p.picture !== null)
    .sort((a, b) => Number(a.picture.paused) - Number(b.picture.paused) || b.picture.area - a.picture.area)[0];
  if (!winner) return null;

  let { x, y, w, h } = winner.picture;
  if (!winner.isTop) {
    const hostOf = (url: string) => {
      try {
        return new URL(url).host;
      } catch {
        return null;
      }
    };
    const iframes = probes.find((p) => p.isTop)?.iframes ?? [];
    const holder =
      iframes.find((f) => f.src === winner.frameUrl) ??
      iframes.find((f) => hostOf(f.src) !== null && hostOf(f.src) === hostOf(winner.frameUrl));
    if (!holder) return null;
    x = holder.x + x * holder.w;
    y = holder.y + y * holder.h;
    w *= holder.w;
    h *= holder.h;
  }

  const left = Math.max(0, x);
  const top = Math.max(0, y);
  const width = Math.min(1, x + w) - left;
  const height = Math.min(1, y + h) - top;
  return width > 0.1 && height > 0.1 ? { x: left, y: top, w: width, h: height } : null;
}

/** Cuts the grabbed tab down to the video. Service worker only (OffscreenCanvas). */
export async function cropPicture(source: Blob, crop: FractionRect): Promise<Blob> {
  const image = await createImageBitmap(source);
  const width = Math.round(crop.w * image.width);
  const height = Math.round(crop.h * image.height);
  const canvas = new OffscreenCanvas(width, height);
  canvas
    .getContext("2d")!
    .drawImage(image, Math.round(crop.x * image.width), Math.round(crop.y * image.height), width, height, 0, 0, width, height);
  image.close();
  return canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(binary)}`;
}

/** "Frieren Season 2" under "Frieren" reads as "Season 2"; null when there is nothing to add. */
export function withoutSeries(title: string | null | undefined, series: string | null | undefined): string | null {
  if (!title || title === series) return null;
  if (!series || !title.toLowerCase().startsWith(series.toLowerCase())) return title;
  const rest = title.slice(series.length);
  return /^[\s:,–—-]/.test(rest) ? rest.replace(/^[\s:,–—-]+/, "") || null : title;
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export function formatTimestamp(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const whole = Math.floor(seconds);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}
