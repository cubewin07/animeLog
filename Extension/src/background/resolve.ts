import type { DetectedShow, ExternalIdCandidate, ExternalIdRecord, ResolvedShow } from "../shared/types";
import type { ApiClient } from "./api";

export interface ExternalIdCacheStore {
  get(key: string): Promise<ResolvedShow | null>;
  set(key: string, value: ResolvedShow): Promise<void>;
  delete(key: string): Promise<void>;
}

const STORAGE_KEY = "externalIdCache";

export function cacheKey(candidate: ExternalIdCandidate): string {
  return `${candidate.provider.trim().toLowerCase()}:${candidate.value.trim()}`;
}

export function toResolvedShow(record: ExternalIdRecord): ResolvedShow {
  return {
    series: record.series,
    seriesTitle: record.series_title,
    season: record.season,
    seasonTitle: record.season_title,
    movie: record.movie,
    movieTitle: record.movie_title,
    matchedBy: { provider: record.provider, value: record.value },
  };
}

export class ChromeExternalIdCache implements ExternalIdCacheStore {
  async get(key: string): Promise<ResolvedShow | null> {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    const map = (data[STORAGE_KEY] || {}) as Record<string, ResolvedShow>;
    return map[key] ?? null;
  }

  async set(key: string, value: ResolvedShow): Promise<void> {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    const map = { ...((data[STORAGE_KEY] || {}) as Record<string, ResolvedShow>), [key]: value };
    await chrome.storage.local.set({ [STORAGE_KEY]: map });
  }

  async delete(key: string): Promise<void> {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    const map = { ...((data[STORAGE_KEY] || {}) as Record<string, ResolvedShow>) };
    delete map[key];
    await chrome.storage.local.set({ [STORAGE_KEY]: map });
  }
}

export class MemoryExternalIdCache implements ExternalIdCacheStore {
  private map = new Map<string, ResolvedShow>();
  async get(key: string): Promise<ResolvedShow | null> {
    return this.map.get(key) ?? null;
  }
  async set(key: string, value: ResolvedShow): Promise<void> {
    this.map.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }
}

/**
 * Resolve a detected show by external IDs in priority order (myanimelist first,
 * then provider id such as anikoto). Never matches by scraped name.
 * If only a non-MAL id matched and a MAL id is present, backfills the MAL link best-effort.
 */
export async function resolveDetectedShow(
  detected: DetectedShow | null | undefined,
  api: Pick<ApiClient, "lookupExternalId"> & Partial<Pick<ApiClient, "createExternalId">>,
  cache: ExternalIdCacheStore,
): Promise<ResolvedShow | null> {
  if (!detected?.externalIds.length) return null;

  const ordered = [...detected.externalIds].sort((a, b) => {
    const aMal = a.provider.toLowerCase() === "myanimelist" ? 0 : 1;
    const bMal = b.provider.toLowerCase() === "myanimelist" ? 0 : 1;
    return aMal - bMal;
  });

  const missedMal: ExternalIdCandidate[] = [];

  for (const candidate of ordered) {
    const key = cacheKey(candidate);
    const cached = await cache.get(key);
    if (cached) return cached;

    const record = await api.lookupExternalId(candidate.provider, candidate.value);
    if (record) {
      const resolved = toResolvedShow(record);
      if (candidate.provider.toLowerCase() !== "myanimelist" && missedMal.length && api.createExternalId) {
        for (const mal of missedMal) {
          try {
            await api.createExternalId({
              provider: "myanimelist",
              value: mal.value,
              series: record.series,
              season: record.season,
              movie: record.movie,
            });
          } catch {
            // Best-effort backfill; ignore conflicts or offline errors.
          }
        }
      }
      for (const id of ordered) {
        await cache.set(cacheKey(id), resolved);
      }
      return resolved;
    }

    if (candidate.provider.toLowerCase() === "myanimelist") {
      missedMal.push(candidate);
    }
  }
  return null;
}
