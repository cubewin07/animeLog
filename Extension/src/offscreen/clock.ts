import type { ClipPacketEntry } from "../shared/types";

export interface BufferedChunk {
  kind: "video" | "audio";
  key: boolean;
  ts: number;
  dur: number;
  data: Uint8Array;
}

/**
 * Moves video and audio tracks onto one shared clock (microseconds).
 * In Chromium, captured video timestamps often start at 0 while audio follows
 * the page clock. Taking the minimum (arrival - mediaTs) over the first N
 * samples removes event-loop jitter and aligns both tracks within milliseconds.
 */
export class TrackClock {
  private offset: Record<"video" | "audio", number | null> = { video: null, audio: null };
  private samples: Record<"video" | "audio", number> = { video: 0, audio: 0 };
  private lastOut: Record<"video" | "audio", number> = { video: -Infinity, audio: -Infinity };
  private readonly calibrationSamples: number;

  constructor(calibrationSamples = 30) {
    this.calibrationSamples = calibrationSamples;
  }

  observe(kind: "video" | "audio", mediaTsUs: number, arrivalUs: number): number {
    if (this.samples[kind]++ < this.calibrationSamples) {
      const diff = arrivalUs - mediaTsUs;
      this.offset[kind] = this.offset[kind] == null ? diff : Math.min(this.offset[kind]!, diff);
    }
    return mediaTsUs + (this.offset[kind] ?? 0);
  }

  toOutputTs(kind: "video" | "audio", chunkTsUs: number): number {
    const shifted = Math.round(chunkTsUs + (this.offset[kind] ?? 0));
    const monotonic = Math.max(shifted, this.lastOut[kind] + 1);
    this.lastOut[kind] = monotonic;
    return monotonic;
  }
}

/**
 * Evict chunks older than `latestTs - lookbackUs`, always keeping the video
 * buffer starting on a keyframe and trimming audio strictly earlier than `v[0].ts`.
 * Returns total bytes evicted.
 */
export function evictLookback(
  buffer: { video: BufferedChunk[]; audio: BufferedChunk[] },
  latestTs: number,
  lookbackUs: number,
): number {
  const v = buffer.video;
  const target = latestTs - lookbackUs;
  let cut = -1;
  for (let i = 0; i < v.length && v[i].ts <= target; i++) {
    if (v[i].key) cut = i;
  }
  if (cut <= 0) return 0;

  let freed = 0;
  for (const r of v.splice(0, cut)) freed += r.data.byteLength;
  const startTs = v[0].ts;
  const a = buffer.audio;
  let n = 0;
  while (n < a.length && a[n].ts < startTs) freed += a[n++].data.byteLength;
  a.splice(0, n);
  return freed;
}

export interface TrimSelection {
  t0: number;
  desiredStart: number;
  desiredEnd: number;
  entries: ClipPacketEntry[];
}

/**
 * Select packets between `[desiredStart, desiredEnd]`, snapping the start
 * backwards to the nearest video keyframe `<= desiredStart`.
 */
export function selectTrimWindow(
  index: readonly ClipPacketEntry[],
  pressTs: number,
  stopTs: number,
  startSec: number,
  endTrimSec: number,
): TrimSelection {
  const desiredStart = pressTs + startSec * 1e6;
  const desiredEnd = stopTs - endTrimSec * 1e6;
  if (desiredEnd <= desiredStart) {
    throw new Error("Trim end must be after trim start.");
  }

  const videos = index.filter((e) => e.kind === "video");
  let start: ClipPacketEntry | null = null;
  for (const e of videos) {
    if (e.ts > desiredStart) break;
    if (e.key) start = e;
  }
  start ??= videos.find((e) => e.key) ?? null;
  if (!start) {
    throw new Error("No video keyframe found in the recording.");
  }

  const t0 = start.ts;
  const entries = index
    .filter((e) => e.ts >= t0 && e.ts <= desiredEnd)
    .sort((a, b) => a.ts - b.ts);

  return { t0, desiredStart, desiredEnd, entries };
}
