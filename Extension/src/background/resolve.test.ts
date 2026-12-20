import { describe, expect, it, vi } from "vitest";
import type { DetectedShow, ExternalIdRecord } from "../shared/types";
import { MemoryExternalIdCache, resolveDetectedShow } from "./resolve";

const SAMPLE_RECORD: ExternalIdRecord = {
  id: 10,
  provider: "myanimelist",
  value: "52991",
  series: 1,
  series_title: "Frieren",
  season: 2,
  season_title: "Frieren — Season 1",
  movie: null,
  movie_title: null,
  created_at: "2026-12-20T00:00:00Z",
};

describe("resolveDetectedShow", () => {
  it("looks up myanimelist id before anikoto id and caches both keys", async () => {
    const lookupExternalId = vi.fn().mockImplementation(async (provider: string, value: string) => {
      if (provider === "myanimelist" && value === "52991") return SAMPLE_RECORD;
      return null;
    });
    const cache = new MemoryExternalIdCache();
    const detected: DetectedShow = {
      adapter: "anikoto",
      provider: "anikoto",
      externalIds: [
        { provider: "anikoto", value: "6273" },
        { provider: "myanimelist", value: "52991" },
      ],
      title: "Frieren",
      altTitles: [],
      episode: 5,
      seasonNumber: 1,
      pageTitle: "Frieren",
      url: "https://anikoto.to/watch/frieren",
    };

    const first = await resolveDetectedShow(detected, { lookupExternalId }, cache);
    expect(first?.series).toBe(1);
    expect(first?.matchedBy).toEqual({ provider: "myanimelist", value: "52991" });
    expect(lookupExternalId).toHaveBeenCalledTimes(1);
    expect(lookupExternalId).toHaveBeenCalledWith("myanimelist", "52991");

    // Second lookup using only anikoto id hits cache without calling API.
    const second = await resolveDetectedShow(
      { ...detected, externalIds: [{ provider: "anikoto", value: "6273" }] },
      { lookupExternalId },
      cache,
    );
    expect(second?.series).toBe(1);
    expect(lookupExternalId).toHaveBeenCalledTimes(1);
  });
});
