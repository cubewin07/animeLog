import { describe, expect, it } from "vitest";
import type { ClipPacketEntry } from "../shared/types";
import { type BufferedChunk, evictLookback, selectTrimWindow, TrackClock } from "./clock";

describe("TrackClock", () => {
  it("aligns video starting at 0 and audio on the page clock onto one shared clock", () => {
    const clock = new TrackClock(5);
    // Page clock is at 50_000_000 µs (50 s).
    // Video starts at 0 µs, audio starts at 49_700_000 µs (0.3 s offset).
    for (let i = 0; i < 5; i++) {
      const arrival = 50_000_000 + i * 33_000 + (i === 2 ? 12_000 : 0); // jitter on sample 2
      clock.observe("video", i * 33_000, arrival);
      clock.observe("audio", 49_700_000 + i * 33_000, arrival);
    }
    const vOut = clock.toOutputTs("video", 1_000_000);
    const aOut = clock.toOutputTs("audio", 50_700_000);
    expect(vOut).toBe(51_000_000);
    expect(aOut).toBe(51_000_000);
    // Strictly monotonic even when given duplicate timestamps.
    expect(clock.toOutputTs("video", 1_000_000)).toBe(51_000_001);
  });
});

describe("evictLookback", () => {
  it("evicts old chunks only up to a video keyframe and trims earlier audio", () => {
    const mk = (kind: "video" | "audio", ts: number, key = false): BufferedChunk => ({
      kind,
      key,
      ts,
      dur: 33_000,
      data: new Uint8Array(100),
    });
    const buffer = {
      video: [
        mk("video", 0, true),
        mk("video", 500_000, false),
        mk("video", 1_000_000, true),
        mk("video", 1_500_000, false),
        mk("video", 2_000_000, true),
        mk("video", 3_000_000, true),
      ],
      audio: [mk("audio", 200_000), mk("audio", 900_000), mk("audio", 1_100_000), mk("audio", 2_500_000)],
    };

    const freed = evictLookback(buffer, 3_000_000, 1_500_000); // target = 1_500_000 -> last keyframe <= target is 1_000_000
    expect(buffer.video[0].ts).toBe(1_000_000);
    expect(buffer.video[0].key).toBe(true);
    expect(buffer.audio[0].ts).toBe(1_100_000);
    expect(freed).toBe(400); // 2 video + 2 audio chunks * 100 bytes
  });
});

describe("selectTrimWindow", () => {
  it("snaps trim start backwards to the nearest keyframe <= desiredStart", () => {
    const index: ClipPacketEntry[] = [
      { kind: "video", key: true, ts: 0, dur: 33_000, offset: 0, size: 10 },
      { kind: "video", key: false, ts: 500_000, dur: 33_000, offset: 10, size: 10 },
      { kind: "video", key: true, ts: 1_000_000, dur: 33_000, offset: 20, size: 10 },
      { kind: "audio", key: true, ts: 1_200_000, dur: 20_000, offset: 30, size: 10 },
      { kind: "video", key: false, ts: 1_500_000, dur: 33_000, offset: 40, size: 10 },
      { kind: "video", key: true, ts: 2_000_000, dur: 33_000, offset: 50, size: 10 },
      { kind: "video", key: true, ts: 3_000_000, dur: 33_000, offset: 60, size: 10 },
    ];

    // pressTs = 2s, startSec = -0.6 -> desiredStart = 1.4s -> snaps back to keyframe at 1.0s
    const sel = selectTrimWindow(index, 2_000_000, 3_000_000, -0.6, 0.5);
    expect(sel.t0).toBe(1_000_000);
    expect(sel.entries.map((e) => e.ts)).toEqual([1_000_000, 1_200_000, 1_500_000, 2_000_000]);
  });
});
