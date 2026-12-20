import { describe, expect, it, vi } from "vitest";
import type { DetectedShow, ExternalIdRecord } from "../shared/types";
import { MemoryExternalIdCache, resolveDetectedShow } from "./resolve";

function makeDetected(externalIds: DetectedShow["externalIds"]): DetectedShow {
  return {
    adapter: "anikoto",
    provider: "anikoto",
    externalIds,
    title: "Frieren",
    altTitles: [],
    episode: 5,
    seasonNumber: 1,
    pageTitle: "Frieren ep 5",
    url: "https://anikoto.to/watch/frieren/ep-5",
  };
}

const sampleRecord: ExternalIdRecord = {
  id: 1,
  provider: "myanimelist",
  value: "52991",
  series: 12,
  series_title: "Frieren",
  season: 31,
  season_title: "Season 1",
  movie: null,
  movie_title: null,
  created_at: "2026-12-20T00:00:00Z",
};

describe("resolveDetectedShow", () => {
  it("looks up myanimelist first even if anikoto appears first, and caches both ids", async () => {
    const cache = new MemoryExternalIdCache();
    const lookupExternalId = vi.fn(async (provider: string, value: string) =>
      provider === "myanimelist" && value === "52991" ? sampleRecord : null,
    );
    const detected = makeDetected([
      { provider: "anikoto", value: "6273" },
      { provider: "myanimelist", value: "52991" },
    ]);

    const first = await resolveDetectedShow(detected, { lookupExternalId }, cache);
    expect(first?.series).toBe(12);
    expect(first?.season).toBe(31);
    expect(lookupExternalId).toHaveBeenCalledTimes(1);
    expect(lookupExternalId).toHaveBeenCalledWith("myanimelist", "52991");

    // Second call hits cache with zero API requests.
    const second = await resolveDetectedShow(detected, { lookupExternalId }, cache);
    expect(second?.seriesTitle).toBe("Frieren");
    expect(lookupExternalId).toHaveBeenCalledTimes(1);
  });

  it("falls back to anikoto id and backfills missing myanimelist ExternalId", async () => {
    const cache = new MemoryExternalIdCache();
    const anikotoRecord: ExternalIdRecord = { ...sampleRecord, provider: "anikoto", value: "6273" };
    const lookupExternalId = vi.fn(async (provider: string, value: string) =>
      provider === "anikoto" && value === "6273" ? anikotoRecord : null,
    );
    const createExternalId = vi.fn(async () => sampleRecord);
    const detected = makeDetected([
      { provider: "myanimelist", value: "52991" },
      { provider: "anikoto", value: "6273" },
    ]);

    const resolved = await resolveDetectedShow(detected, { lookupExternalId, createExternalId }, cache);
    expect(resolved?.matchedBy).toEqual({ provider: "anikoto", value: "6273" });
    expect(createExternalId).toHaveBeenCalledWith({
      provider: "myanimelist",
      value: "52991",
      series: 12,
      season: 31,
      movie: null,
    });
  });

  it("returns null when no external ids exist (never matches by title)", async () => {
    const cache = new MemoryExternalIdCache();
    const lookupExternalId = vi.fn();
    expect(await resolveDetectedShow(makeDetected([]), { lookupExternalId }, cache)).toBeNull();
    expect(lookupExternalId).not.toHaveBeenCalled();
  });
});
