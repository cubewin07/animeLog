import {
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedVideoPacketSource,
  Output,
  WebMOutputFormat,
} from "mediabunny";
import type { RecordedClipMeta } from "../shared/types";
import { selectTrimWindow } from "./clock";

export interface MuxResult {
  blob: Blob;
  durationSec: number;
  bytes: number;
  actualStartSec: number;
}

export async function muxClipToWebm(
  clip: RecordedClipMeta,
  { startSec = 0, endTrimSec = 0 }: { startSec?: number; endTrimSec?: number } = {},
): Promise<MuxResult> {
  const dir = await navigator.storage.getDirectory();
  const handle = await dir.getFileHandle(clip.name);
  const file = await handle.getFile();

  const { t0, entries } = selectTrimWindow(clip.index, clip.pressTs, clip.stopTs, startSec, endTrimSec);
  const hasAudio = Boolean(clip.audioCodec) && entries.some((e) => e.kind === "audio");

  const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
  const vsrc = new EncodedVideoPacketSource(clip.videoCodec);
  output.addVideoTrack(vsrc, { frameRate: 30 });
  const asrc = hasAudio ? new EncodedAudioPacketSource("opus") : null;
  if (asrc) output.addAudioTrack(asrc);

  await output.start();

  let firstVideo = true;
  let firstAudio = true;
  let lastTs = t0;

  for (const e of entries) {
    const data = new Uint8Array(await file.slice(e.offset, e.offset + e.size).arrayBuffer());
    const packet = new EncodedPacket(data, e.key ? "key" : "delta", (e.ts - t0) / 1e6, e.dur / 1e6);
    if (e.kind === "video") {
      await vsrc.add(packet, firstVideo && clip.decoderConfig.video ? { decoderConfig: clip.decoderConfig.video } : undefined);
      firstVideo = false;
      lastTs = Math.max(lastTs, e.ts + e.dur);
    } else if (asrc) {
      await asrc.add(packet, firstAudio && clip.decoderConfig.audio ? { decoderConfig: clip.decoderConfig.audio } : undefined);
      firstAudio = false;
    }
  }

  await output.finalize();
  const buffer = output.target.buffer;
  if (!buffer) throw new Error("Muxer produced an empty WebM buffer.");
  const blob = new Blob([buffer], { type: "video/webm" });

  return {
    blob,
    durationSec: Number(((lastTs - t0) / 1e6).toFixed(2)),
    bytes: blob.size,
    actualStartSec: Number(((t0 - clip.pressTs) / 1e6).toFixed(2)),
  };
}

export async function deleteOpfsFile(name: string): Promise<void> {
  const dir = await navigator.storage.getDirectory();
  await dir.removeEntry(name).catch(() => {});
}
