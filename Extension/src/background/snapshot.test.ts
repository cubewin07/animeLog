import { describe, expect, it } from "vitest";
import type { FrameCollectionResult } from "../shared/messages";
import type { DetectedShow } from "../shared/types";
import {
  buildSearchQueries,
  formatTimestamp,
  mergeFrameResults,
  pictureCrop,
  type PictureProbe,
  withoutSeries,
} from "./snapshot";

describe("snapshot helpers", () => {
  it("merges top-frame show metadata with cross-origin playing video frame", () => {
    const detected: DetectedShow = {
      adapter: "anikoto",
      provider: "anikoto",
      externalIds: [{ provider: "myanimelist", value: "52991" }],
      title: "Frieren: Beyond Journey's End",
      altTitles: ["Sousou no Frieren"],
      episode: 5,
      seasonNumber: 1,
      pageTitle: "Frieren Ep 5",
      url: "https://anikoto.to/watch/frieren",
    };

    const frames: FrameCollectionResult[] = [
      { isTop: true, frameUrl: "https://anikoto.to/watch/frieren", video: null, detected, fullscreen: true },
      {
        isTop: false,
        frameUrl: "https://ad.example/v",
        video: { currentTime: 5, duration: 15, paused: true, width: 320, height: 180 },
        detected: null,
        fullscreen: false,
      },
      {
        isTop: false,
        frameUrl: "https://megaplay.buzz/embed/1",
        video: { currentTime: 754, duration: 1440, paused: false, width: 1280, height: 720 },
        detected: null,
        fullscreen: false,
      },
    ];

    const merged = mergeFrameResults(frames);
    expect(merged.detected?.externalIds[0]?.value).toBe("52991");
    expect(merged.video?.currentTime).toBe(754);
    expect(merged.fullscreen).toBe(true);
  });

  it("builds fallback search queries (full, before colon, first two words)", () => {
    const detected: DetectedShow = {
      adapter: "anikoto",
      provider: "anikoto",
      externalIds: [],
      title: "Frieren: Beyond Journey's End",
      altTitles: ["Sousou no Frieren"],
      episode: 5,
      seasonNumber: null,
      pageTitle: "",
      url: "https://anikoto.to/watch/frieren",
    };
    expect(buildSearchQueries(detected)).toEqual([
      "Frieren: Beyond Journey's End",
      "Frieren",
      "Frieren: Beyond",
      "Sousou no Frieren",
      "Sousou no",
    ]);
  });

  it("formats timestamps cleanly", () => {
    expect(formatTimestamp(754)).toBe("12:34");
    expect(formatTimestamp(3665)).toBe("1:01:05");
    expect(formatTimestamp(null)).toBe("—");
  });
});

describe("pictureCrop", () => {
  const full = { x: 0, y: 0, w: 1, h: 1 };
  const video = (over = {}) => ({ ...full, paused: false, area: 1000, ...over });
  const top = (over: Partial<PictureProbe> = {}): PictureProbe => ({
    isTop: true,
    frameUrl: "https://anikoto.cz/watch/a/ep-1",
    picture: null,
    iframes: [],
    ...over,
  });
  const player = (over: Partial<PictureProbe> = {}): PictureProbe => ({
    isTop: false,
    frameUrl: "https://megaplay.buzz/stream/1",
    picture: video(),
    iframes: [],
    ...over,
  });

  it("uses the video's own place when it is in the page", () => {
    expect(pictureCrop([top({ picture: video({ x: 0.25, w: 0.5 }) })])).toEqual({ x: 0.25, y: 0, w: 0.5, h: 1 });
  });

  it("places a video inside its iframe, matched by host after a redirect", () => {
    const iframes = [
      { src: "https://ads.example/x", ...full },
      { src: "https://megaplay.buzz/embed", x: 0.5, y: 0.25, w: 0.5, h: 0.5 },
    ];
    expect(pictureCrop([top({ iframes }), player({ picture: video({ y: 0.5, h: 0.5 }) })])).toEqual({
      x: 0.5,
      y: 0.5,
      w: 0.5,
      h: 0.25,
    });
  });

  it("prefers the playing video and clips to what is on screen", () => {
    const probes = [
      top({
        picture: video({ paused: true, area: 9999 }),
        iframes: [{ src: "https://megaplay.buzz/stream/1", x: 0, y: -0.5, w: 1, h: 1 }],
      }),
      player(),
    ];
    expect(pictureCrop(probes)).toEqual({ x: 0, y: 0, w: 1, h: 0.5 });
  });

  it("gives up rather than guess", () => {
    expect(pictureCrop([top()])).toBeNull();
    expect(pictureCrop([top({ iframes: [{ src: "about:blank", ...full }] }), player()])).toBeNull();
    expect(pictureCrop([top({ picture: video({ y: 0.95 }) })])).toBeNull();
  });
});

describe("buildSearchQueries season endings", () => {
  const named = (title: string) => buildSearchQueries({ title, altTitles: [] } as unknown as DetectedShow);

  it("tries the name without its season, which is how the library stores it", () => {
    expect(named("The Café Terrace and Its Goddesses Season 2")[1]).toBe("The Café Terrace and Its Goddesses");
    expect(named("Megami no Café Terrace 2nd Season")[1]).toBe("Megami no Café Terrace");
    expect(named("Mushoku Tensei III")[1]).toBe("Mushoku Tensei");
  });
});

it("shortens a season title that repeats its series", () => {
  expect(withoutSeries("Frieren Season 2", "Frieren")).toBe("Season 2");
  expect(withoutSeries("Bleach: The Calamity", "Bleach")).toBe("The Calamity");
  expect(withoutSeries("Frieren", "Frieren")).toBeNull();
  expect(withoutSeries("Monsters", "Monster")).toBe("Monsters");
  expect(withoutSeries("Shippuden", "Naruto")).toBe("Shippuden");
});
