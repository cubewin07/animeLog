// Spike 0.5 recorder: WebCodecs encoders, a rolling lookback in memory, open-ended clips written
// to OPFS, then trim + mux to WebM with mediabunny. Throwaway code; the real one lives in offscreen/.
import {
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedVideoPacketSource,
  Output,
  WebMOutputFormat,
} from '../vendor/mediabunny.min.mjs';

const VIDEO_CODECS = [
  { webcodecs: 'vp09.00.10.08', mediabunny: 'vp9' },
  { webcodecs: 'vp8', mediabunny: 'vp8' },
];

export class Recorder {
  constructor({ lookbackSec = 120, keyframeSec = 1, videoBitrate = 2_000_000, audioBitrate = 128_000, fps = 30 } = {}) {
    this.lookbackUs = lookbackSec * 1e6;
    this.keyframeUs = keyframeSec * 1e6;
    this.videoBitrate = videoBitrate;
    this.audioBitrate = audioBitrate;
    this.fps = fps;
    this.buffer = { video: [], audio: [] };
    this.bufferBytes = 0;
    this.decoderConfig = { video: null, audio: null };
    this.readers = [];
    this.clip = null;
    this.dropped = 0;
    this.scaled = 0;
    this.errors = [];
    this.stopped = false;
    this.lastVideoTs = null;
    this.lastKeyTs = null;
    // Audio and video timestamps can use different starting points (in Chromium, a canvas or tab
    // video track starts at 0 while audio follows the page clock). Both are moved onto the page
    // clock by arrival time: offset = arrival - timestamp, the smallest over the first samples.
    this.offset = { video: null, audio: null };
    this.offsetSamples = { video: 0, audio: 0 };
    this.lastOut = { video: -Infinity, audio: -Infinity };
  }

  #clock(kind, ts) {
    if (this.offsetSamples[kind]++ < 30) {
      const d = performance.now() * 1000 - ts;
      this.offset[kind] = this.offset[kind] == null ? d : Math.min(this.offset[kind], d);
    }
    return ts + this.offset[kind];
  }

  get state() {
    if (this.stopped) return 'stopped';
    return this.clip ? 'clipping' : 'armed';
  }

  async start(stream) {
    const [videoTrack] = stream.getVideoTracks();
    const [audioTrack] = stream.getAudioTracks();
    if (typeof MediaStreamTrackProcessor !== 'function') throw new Error('MediaStreamTrackProcessor is not available');
    if (!videoTrack) throw new Error('No video track to record');
    this.#runVideo(videoTrack);
    if (audioTrack) this.#runAudio(audioTrack);
  }

  async stop() {
    this.stopped = true;
    for (const r of this.readers) r.cancel().catch(() => {});
    if (this.clip) await this.stopClip().catch(() => {});
    try { this.venc?.state !== 'closed' && this.venc?.close(); } catch {}
    try { this.aenc?.state !== 'closed' && this.aenc?.close(); } catch {}
  }

  stats() {
    const v = this.buffer.video;
    return {
      state: this.state,
      videoCodec: this.videoCodec || null,
      size: this.width ? `${this.width}×${this.height}` : null,
      audio: this.audioCodec ? `${this.audioCodec} ${this.audioSampleRate} Hz` : this.audioError || 'none',
      bufferSec: v.length ? (v[v.length - 1].ts - v[0].ts) / 1e6 : 0,
      bufferBytes: this.bufferBytes,
      clipBytes: this.clip?.bytes ?? 0,
      clipSec: this.clip && this.lastVideoTs != null ? (this.lastVideoTs - this.clip.firstTs) / 1e6 : 0,
      dropped: this.dropped,
      scaledFrames: this.scaled,
      errors: this.errors.slice(-3),
    };
  }

  // ---------- video ----------

  async #runVideo(track) {
    const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
    this.readers.push(reader);
    while (!this.stopped) {
      let result;
      try {
        result = await reader.read();
      } catch {
        break;
      }
      const { value: frame, done } = result;
      if (done) break;
      try {
        if (!this.venc) await this.#configureVideo(frame);
        this.lastVideoTs = this.#clock('video', frame.timestamp);
        if (this.venc.encodeQueueSize > 8) {
          this.dropped++;
          continue;
        }
        const keyFrame = this.lastKeyTs == null || frame.timestamp - this.lastKeyTs >= this.keyframeUs;
        if (keyFrame) this.lastKeyTs = frame.timestamp;
        const input = this.#fit(frame);
        this.venc.encode(input, { keyFrame });
        if (input !== frame) input.close();
      } catch (e) {
        this.#error('video', e);
      } finally {
        frame.close();
      }
    }
  }

  async #configureVideo(frame) {
    this.width = frame.displayWidth & ~1;
    this.height = frame.displayHeight & ~1;
    for (const c of VIDEO_CODECS) {
      const config = {
        codec: c.webcodecs,
        width: this.width,
        height: this.height,
        bitrate: this.videoBitrate,
        framerate: this.fps,
        latencyMode: 'realtime',
      };
      const { supported } = await VideoEncoder.isConfigSupported(config);
      if (!supported) continue;
      this.videoCodec = c.mediabunny;
      this.venc = new VideoEncoder({
        output: (chunk, meta) => this.#onChunk('video', chunk, meta),
        error: (e) => this.#error('video encoder', e),
      });
      this.venc.configure(config);
      return;
    }
    throw new Error('Neither VP9 nor VP8 encoding is supported');
  }

  // Tab size changes (entering or leaving fullscreen) change the frame size; the encoder keeps its size.
  #fit(frame) {
    if ((frame.displayWidth & ~1) === this.width && (frame.displayHeight & ~1) === this.height) return frame;
    this.scaled++;
    this.canvas ??= new OffscreenCanvas(this.width, this.height);
    const ctx = this.canvas.getContext('2d');
    ctx.drawImage(frame, 0, 0, this.width, this.height);
    return new VideoFrame(this.canvas, { timestamp: frame.timestamp, duration: frame.duration ?? undefined });
  }

  // ---------- audio ----------

  async #runAudio(track) {
    const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
    this.readers.push(reader);
    while (!this.stopped) {
      let result;
      try {
        result = await reader.read();
      } catch {
        break;
      }
      const { value: data, done } = result;
      if (done) break;
      try {
        this.#clock('audio', data.timestamp);
        if (!this.aenc && !this.audioError) await this.#configureAudio(data);
        if (this.aenc) this.aenc.encode(data);
      } catch (e) {
        this.#error('audio', e);
      } finally {
        data.close();
      }
    }
  }

  async #configureAudio(data) {
    const config = {
      codec: 'opus',
      sampleRate: data.sampleRate,
      numberOfChannels: Math.min(2, data.numberOfChannels),
      bitrate: this.audioBitrate,
    };
    const { supported } = await AudioEncoder.isConfigSupported(config);
    if (!supported) {
      this.audioError = `Opus can't encode ${data.sampleRate} Hz × ${data.numberOfChannels}ch; recording video only`;
      return;
    }
    this.audioCodec = 'opus';
    this.audioSampleRate = data.sampleRate;
    this.aenc = new AudioEncoder({
      output: (chunk, meta) => this.#onChunk('audio', chunk, meta),
      error: (e) => this.#error('audio encoder', e),
    });
    this.aenc.configure(config);
  }

  // ---------- buffer ----------

  #onChunk(kind, chunk, meta) {
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    if (meta?.decoderConfig && !this.decoderConfig[kind]) this.decoderConfig[kind] = { ...meta.decoderConfig };
    // Same clock for both tracks, and never going backwards within a track.
    const ts = Math.max(Math.round(chunk.timestamp + (this.offset[kind] ?? 0)), this.lastOut[kind] + 1);
    this.lastOut[kind] = ts;
    const rec = {
      kind,
      key: chunk.type === 'key',
      ts,
      dur: chunk.duration || (kind === 'video' ? Math.round(1e6 / this.fps) : 20000),
      data,
    };
    this.buffer[kind].push(rec);
    this.bufferBytes += data.byteLength;
    if (this.clip) this.#writeToClip(rec);
    if (kind === 'video') this.#evict(rec.ts);
  }

  // Keep the last `lookback` seconds, always starting on a video keyframe.
  #evict(latestTs) {
    const v = this.buffer.video;
    const target = latestTs - this.lookbackUs;
    let cut = -1;
    for (let i = 0; i < v.length && v[i].ts <= target; i++) if (v[i].key) cut = i;
    if (cut <= 0) return;
    for (const r of v.splice(0, cut)) this.bufferBytes -= r.data.byteLength;
    const startTs = v[0].ts;
    const a = this.buffer.audio;
    let n = 0;
    while (n < a.length && a[n].ts < startTs) this.bufferBytes -= a[n++].data.byteLength;
    a.splice(0, n);
  }

  // ---------- clips ----------

  async startClip() {
    if (this.clip) throw new Error('A clip is already recording');
    if (this.lastVideoTs == null) throw new Error('No video frames yet');
    const dir = await navigator.storage.getDirectory();
    const name = `spike-clip-${Date.now()}.bin`;
    const handle = await dir.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    const lookback = [...this.buffer.video, ...this.buffer.audio].sort((x, y) => x.ts - y.ts);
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
    for (const rec of lookback) this.#writeToClip(rec);
    return { name, pressTs: this.clip.pressTs, lookbackSec: (this.clip.pressTs - this.clip.firstTs) / 1e6 };
  }

  #writeToClip(rec) {
    const c = this.clip;
    c.index.push({ kind: rec.kind, key: rec.key, ts: rec.ts, dur: rec.dur, offset: c.offset, size: rec.data.byteLength });
    c.offset += rec.data.byteLength;
    c.bytes += rec.data.byteLength;
    const data = rec.data;
    c.chain = c.chain.then(() => c.writable.write(data));
  }

  async stopClip() {
    const c = this.clip;
    if (!c) throw new Error('No clip is recording');
    this.clip = null;
    c.stopTs = this.lastVideoTs;
    await c.chain;
    await c.writable.close();
    return {
      name: c.name,
      index: c.index,
      pressTs: c.pressTs,
      stopTs: c.stopTs,
      firstTs: c.firstTs,
      bytes: c.bytes,
      lookbackSec: (c.pressTs - c.firstTs) / 1e6,
      recordedSec: (c.stopTs - c.firstTs) / 1e6,
      videoCodec: this.videoCodec,
      audioCodec: this.audioCodec || null,
      decoderConfig: { ...this.decoderConfig },
    };
  }

  // startSec: seconds relative to the key press (negative = earlier, into the lookback).
  // endTrimSec: seconds cut from the end, before the stop.
  static async mux(clip, { startSec = 0, endTrimSec = 0 } = {}) {
    const t = performance.now();
    const dir = await navigator.storage.getDirectory();
    const file = await (await dir.getFileHandle(clip.name)).getFile();
    const desiredStart = clip.pressTs + startSec * 1e6;
    const desiredEnd = clip.stopTs - endTrimSec * 1e6;
    if (desiredEnd <= desiredStart) throw new Error('The end is before the start');

    const videos = clip.index.filter((e) => e.kind === 'video');
    let start = null;
    for (const e of videos) {
      if (e.ts > desiredStart) break;
      if (e.key) start = e;
    }
    start ??= videos.find((e) => e.key);
    if (!start) throw new Error('No keyframe in the recording');
    const t0 = start.ts;
    const selected = clip.index.filter((e) => e.ts >= t0 && e.ts <= desiredEnd).sort((x, y) => x.ts - y.ts);
    const hasAudio = !!clip.audioCodec && selected.some((e) => e.kind === 'audio');

    const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
    const vsrc = new EncodedVideoPacketSource(clip.videoCodec);
    output.addVideoTrack(vsrc, { frameRate: 30 });
    const asrc = hasAudio ? new EncodedAudioPacketSource('opus') : null;
    if (asrc) output.addAudioTrack(asrc);
    await output.start();

    let firstVideo = true;
    let firstAudio = true;
    let lastTs = t0;
    for (const e of selected) {
      const data = new Uint8Array(await file.slice(e.offset, e.offset + e.size).arrayBuffer());
      const packet = new EncodedPacket(data, e.key ? 'key' : 'delta', (e.ts - t0) / 1e6, e.dur / 1e6);
      if (e.kind === 'video') {
        await vsrc.add(packet, firstVideo ? { decoderConfig: clip.decoderConfig.video } : undefined);
        firstVideo = false;
        lastTs = Math.max(lastTs, e.ts + e.dur);
      } else if (asrc) {
        await asrc.add(packet, firstAudio ? { decoderConfig: clip.decoderConfig.audio } : undefined);
        firstAudio = false;
      }
    }
    await output.finalize();
    const blob = new Blob([output.target.buffer], { type: 'video/webm' });
    return {
      blob,
      stats: {
        requestedStartSec: startSec,
        actualStartSec: Number(((t0 - clip.pressTs) / 1e6).toFixed(3)),
        startSnapSec: Number(((desiredStart - t0) / 1e6).toFixed(3)),
        durationSec: Number(((lastTs - t0) / 1e6).toFixed(2)),
        packets: selected.length,
        audio: hasAudio,
        bytes: blob.size,
        muxMs: Math.round(performance.now() - t),
      },
    };
  }

  static async deleteClip(name) {
    const dir = await navigator.storage.getDirectory();
    await dir.removeEntry(name).catch(() => {});
  }

  #error(where, e) {
    this.errors.push(`${where}: ${e?.message || e}`);
  }
}
