import type { ClipPacketEntry, RecordedClipMeta, RecorderStatus } from "../shared/types";
import { type BufferedChunk, evictLookback, TrackClock } from "./clock";
import { deleteClipFile, newClipName } from "./files";

interface VideoCodecSpec {
  webcodecs: string;
  mediabunny: "vp9" | "vp8";
}

const VIDEO_CODECS: VideoCodecSpec[] = [
  { webcodecs: "vp09.00.10.08", mediabunny: "vp9" },
  { webcodecs: "vp8", mediabunny: "vp8" },
];

interface ActiveClip {
  name: string;
  writable: FileSystemWritableFileStream;
  index: ClipPacketEntry[];
  offset: number;
  bytes: number;
  pressTs: number;
  firstTs: number;
  chain: Promise<void>;
}

declare class MediaStreamTrackProcessor<T = VideoFrame | AudioData> {
  constructor(init: { track: MediaStreamTrack });
  readonly readable: ReadableStream<T>;
}

export class TabClipRecorder {
  private readonly lookbackUs: number;
  private readonly keyframeUs: number;
  private readonly videoBitrate: number;
  private readonly audioBitrate: number;
  private readonly fps: number;
  private readonly maxBytes: number;

  private tabId: number | null = null;
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private venc: VideoEncoder | null = null;
  private aenc: AudioEncoder | null = null;
  private videoCodec: "vp9" | "vp8" = "vp9";
  private audioCodec: "opus" | null = null;
  private width = 0;
  private height = 0;
  private canvas: OffscreenCanvas | null = null;
  private readers: ReadableStreamDefaultReader<unknown>[] = [];

  private buffer: { video: BufferedChunk[]; audio: BufferedChunk[] } = { video: [], audio: [] };
  private bufferBytes = 0;
  private decoderConfig: { video: VideoDecoderConfig | null; audio: AudioDecoderConfig | null } = {
    video: null,
    audio: null,
  };
  private clip: ActiveClip | null = null;
  private lastClip: RecordedClipMeta | null = null;
  private stopped = false;
  private stopping: Promise<RecordedClipMeta> | null = null;
  private readonly onEnded: () => void;
  private ceilingHit = false;
  private lastVideoTs: number | null = null;
  private lastKeyTs: number | null = null;
  private clock = new TrackClock(30);

  constructor(opts: { lookbackSec?: number; clipMaxMb?: number; videoBitrate?: number; audioBitrate?: number; fps?: number; onEnded?: () => void } = {}) {
    this.onEnded = opts.onEnded ?? (() => {});
    this.keyframeUs = 1_000_000;
    this.videoBitrate = opts.videoBitrate ?? 2_000_000;
    this.audioBitrate = opts.audioBitrate ?? 128_000;
    this.fps = opts.fps ?? 30;
    this.maxBytes = Math.round((opts.clipMaxMb ?? 85) * 1024 * 1024);
    // What came before may fill half a clip at most, or a small limit is reached the moment you press.
    const halfClipSec = (this.maxBytes * 8) / 2 / (this.videoBitrate + this.audioBitrate);
    this.lookbackUs = Math.min(opts.lookbackSec ?? 120, halfClipSec) * 1e6;
  }

  getLastClip(): RecordedClipMeta | null {
    return this.lastClip;
  }

  getStatus(): RecorderStatus {
    const v = this.buffer.video;
    const bufferSec = v.length > 1 ? (v[v.length - 1].ts - v[0].ts) / 1e6 : 0;
    const clipSec = this.clip && this.lastVideoTs != null ? Math.max(0, (this.lastVideoTs - this.clip.firstTs) / 1e6) : 0;
    return {
      state: this.stopped || !this.stream ? "idle" : this.clip ? "clipping" : "armed",
      tabId: this.tabId,
      bufferSec: Number(bufferSec.toFixed(1)),
      clipSec: Number(clipSec.toFixed(1)),
      clipBytes: this.clip?.bytes ?? this.lastClip?.bytes ?? 0,
      maxBytes: this.maxBytes,
      ceilingHit: this.ceilingHit,
      clip: this.lastClip && {
        name: this.lastClip.name,
        bytes: this.lastClip.bytes,
        lookbackSec: this.lastClip.lookbackSec,
        recordedSec: this.lastClip.recordedSec,
      },
    };
  }

  /** The clip has been saved, or isn't wanted. */
  async discardClip(): Promise<void> {
    const clip = this.lastClip;
    this.lastClip = null;
    this.ceilingHit = false;
    if (clip) await deleteClipFile(clip.name);
  }

  /** The tab was closed or encoding failed: turn off, but keep what was recorded. */
  private async ended(): Promise<void> {
    if (this.stopped) return;
    await this.disarm();
    this.onEnded();
  }

  async arm(streamId: string, tabId: number): Promise<void> {
    await this.disarm();
    this.stopped = false;
    this.ceilingHit = false;
    this.tabId = tabId;

    const constraints = {
      audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: streamId } },
      video: {
        mandatory: {
          chromeMediaSource: "tab",
          chromeMediaSourceId: streamId,
          maxWidth: 1280,
          maxHeight: 720,
          maxFrameRate: this.fps,
        },
      },
    } as unknown as MediaStreamConstraints;

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.stream = stream;

    // Mandatory audio loopback so capturing the tab doesn't mute playback.
    if (stream.getAudioTracks().length) {
      const ac = new AudioContext();
      await ac.resume();
      const src = ac.createMediaStreamSource(stream);
      src.connect(ac.destination);
      this.audioCtx = ac;
    }

    const [videoTrack] = stream.getVideoTracks();
    const [audioTrack] = stream.getAudioTracks();
    if (!videoTrack) throw new Error("No video track available from tabCapture.");

    void this.runVideo(videoTrack)
      .catch(() => {})
      .then(() => this.ended());
    // Without sound a clip is still worth having.
    if (audioTrack) void this.runAudio(audioTrack).catch(() => {});
  }

  async disarm(): Promise<void> {
    this.stopped = true;
    for (const reader of this.readers) {
      await reader.cancel().catch(() => {});
    }
    this.readers = [];
    if (this.clip || this.stopping) {
      await this.stopClip().catch(() => {});
    }
    if (this.venc && this.venc.state !== "closed") {
      try {
        this.venc.close();
      } catch {
        // Ignore close errors.
      }
    }
    if (this.aenc && this.aenc.state !== "closed") {
      try {
        this.aenc.close();
      } catch {
        // Ignore close errors.
      }
    }
    this.venc = null;
    this.aenc = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.audioCtx) {
      await this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.buffer = { video: [], audio: [] };
    this.bufferBytes = 0;
    this.decoderConfig = { video: null, audio: null };
    this.tabId = null;
  }

  private async runVideo(track: MediaStreamTrack): Promise<void> {
    const reader = new MediaStreamTrackProcessor<VideoFrame>({ track }).readable.getReader();
    this.readers.push(reader as ReadableStreamDefaultReader<unknown>);
    while (!this.stopped) {
      let res: ReadableStreamReadResult<VideoFrame>;
      try {
        res = await reader.read();
      } catch {
        break;
      }
      if (res.done || !res.value) break;
      const frame = res.value;
      try {
        if (!this.venc) await this.configureVideo(frame);
        this.lastVideoTs = this.clock.observe("video", frame.timestamp, performance.now() * 1000);
        if (!this.venc || this.venc.encodeQueueSize > 8) continue;
        const keyFrame = this.lastKeyTs == null || frame.timestamp - this.lastKeyTs >= this.keyframeUs;
        if (keyFrame) this.lastKeyTs = frame.timestamp;
        const input = this.fitFrame(frame);
        this.venc.encode(input, { keyFrame });
        if (input !== frame) input.close();
      } finally {
        frame.close();
      }
    }
  }

  private async configureVideo(frame: VideoFrame): Promise<void> {
    this.width = frame.displayWidth & ~1;
    this.height = frame.displayHeight & ~1;
    for (const c of VIDEO_CODECS) {
      const config: VideoEncoderConfig = {
        codec: c.webcodecs,
        width: this.width,
        height: this.height,
        bitrate: this.videoBitrate,
        framerate: this.fps,
        latencyMode: "realtime",
      };
      const support = await VideoEncoder.isConfigSupported(config);
      if (!support.supported) continue;
      this.videoCodec = c.mediabunny;
      this.venc = new VideoEncoder({
        output: (chunk, meta) => this.onChunk("video", chunk, meta),
        error: () => void this.ended(),
      });
      this.venc.configure(config);
      return;
    }
    throw new Error("Neither VP9 nor VP8 WebCodecs encoding is supported.");
  }

  private fitFrame(frame: VideoFrame): VideoFrame {
    if ((frame.displayWidth & ~1) === this.width && (frame.displayHeight & ~1) === this.height) {
      return frame;
    }
    this.canvas ??= new OffscreenCanvas(this.width, this.height);
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return frame;
    ctx.drawImage(frame, 0, 0, this.width, this.height);
    return new VideoFrame(this.canvas, { timestamp: frame.timestamp, duration: frame.duration ?? undefined });
  }

  private async runAudio(track: MediaStreamTrack): Promise<void> {
    const reader = new MediaStreamTrackProcessor<AudioData>({ track }).readable.getReader();
    this.readers.push(reader as ReadableStreamDefaultReader<unknown>);
    while (!this.stopped) {
      let res: ReadableStreamReadResult<AudioData>;
      try {
        res = await reader.read();
      } catch {
        break;
      }
      if (res.done || !res.value) break;
      const data = res.value;
      try {
        this.clock.observe("audio", data.timestamp, performance.now() * 1000);
        if (!this.aenc && this.audioCodec === null) await this.configureAudio(data);
        if (this.aenc) this.aenc.encode(data);
      } finally {
        data.close();
      }
    }
  }

  private async configureAudio(data: AudioData): Promise<void> {
    const config: AudioEncoderConfig = {
      codec: "opus",
      sampleRate: data.sampleRate,
      numberOfChannels: Math.min(2, data.numberOfChannels),
      bitrate: this.audioBitrate,
    };
    const support = await AudioEncoder.isConfigSupported(config);
    if (!support.supported) return;
    this.audioCodec = "opus";
    this.aenc = new AudioEncoder({
      output: (chunk, meta) => this.onChunk("audio", chunk, meta),
      error: () => {},
    });
    this.aenc.configure(config);
  }

  private onChunk(
    kind: "video" | "audio",
    chunk: EncodedVideoChunk | EncodedAudioChunk,
    meta?: EncodedVideoChunkMetadata | EncodedAudioChunkMetadata,
  ): void {
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    if (meta?.decoderConfig && !this.decoderConfig[kind]) {
      this.decoderConfig[kind] = { ...meta.decoderConfig } as never;
    }

    const ts = this.clock.toOutputTs(kind, chunk.timestamp);
    const rec: BufferedChunk = {
      kind,
      key: chunk.type === "key",
      ts,
      dur: chunk.duration || (kind === "video" ? Math.round(1e6 / this.fps) : 20_000),
      data,
    };

    this.buffer[kind].push(rec);
    this.bufferBytes += data.byteLength;

    if (this.clip) {
      this.writeToClip(rec);
      if (this.clip && this.clip.bytes >= this.maxBytes) {
        this.ceilingHit = true;
        void this.stopClip().catch(() => {});
      }
    }
    if (kind === "video") {
      this.bufferBytes -= evictLookback(this.buffer, rec.ts, this.lookbackUs);
    }
  }

  async startClip(): Promise<{ name: string; lookbackSec: number }> {
    if (this.clip) throw new Error("A clip is already recording.");
    if (this.lastVideoTs == null) throw new Error("No video frames received yet.");
    await this.stopping?.catch(() => {});
    await this.discardClip();

    const dir = await navigator.storage.getDirectory();
    const name = newClipName();
    const handle = await dir.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();

    const lookback = [...this.buffer.video, ...this.buffer.audio].sort((a, b) => a.ts - b.ts);
    this.ceilingHit = false;
    this.clip = {
      name,
      writable,
      index: [],
      offset: 0,
      bytes: 0,
      pressTs: this.lastVideoTs,
      firstTs: lookback[0]?.ts ?? this.lastVideoTs,
      chain: Promise.resolve(),
    };
    for (const rec of lookback) this.writeToClip(rec);
    return {
      name,
      lookbackSec: Number(((this.clip.pressTs - this.clip.firstTs) / 1e6).toFixed(1)),
    };
  }

  private writeToClip(rec: BufferedChunk): void {
    const c = this.clip;
    if (!c) return;
    c.index.push({
      kind: rec.kind,
      key: rec.key,
      ts: rec.ts,
      dur: rec.dur,
      offset: c.offset,
      size: rec.data.byteLength,
    });
    c.offset += rec.data.byteLength;
    c.bytes += rec.data.byteLength;
    const copy = new Uint8Array(rec.data);
    c.chain = c.chain.then(() => c.writable.write(copy));
    c.chain.catch(() => {}); // Reported when the clip stops.
  }

  /** Safe to call twice: the size limit, the hotkey and the panel can all stop the same clip. */
  async stopClip(): Promise<RecordedClipMeta> {
    const c = this.clip;
    if (c) {
      this.clip = null;
      this.stopping = this.finishClip(c).finally(() => {
        this.stopping = null;
      });
    }
    if (this.stopping) return this.stopping;
    if (this.lastClip) return this.lastClip;
    throw new Error("No clip is currently recording.");
  }

  private async finishClip(c: ActiveClip): Promise<RecordedClipMeta> {
    const stopTs = this.lastVideoTs ?? c.pressTs;
    try {
      await c.chain;
      await c.writable.close();
    } catch {
      await c.writable.abort().catch(() => {});
      await deleteClipFile(c.name);
      throw new Error("The clip couldn’t be written. Is the disk full?");
    }

    const meta: RecordedClipMeta = {
      name: c.name,
      index: c.index,
      pressTs: c.pressTs,
      stopTs,
      firstTs: c.firstTs,
      bytes: c.bytes,
      lookbackSec: Number(((c.pressTs - c.firstTs) / 1e6).toFixed(1)),
      recordedSec: Number(((stopTs - c.firstTs) / 1e6).toFixed(1)),
      videoCodec: this.videoCodec,
      audioCodec: this.audioCodec,
      decoderConfig: { ...this.decoderConfig },
    };
    this.lastClip = meta;
    return meta;
  }
}
