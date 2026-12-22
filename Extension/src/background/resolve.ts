import type { CachedShow, DetectedShow, ExternalIdCandidate, ExternalIdRecord, ResolvedShow } from "../shared/types";
import type { ApiClient } from "./api";

export interface ExternalIdCacheStore {
  get(key: string): Promise<CachedShow | null>;
  set(key: string, value: CachedShow): Promise<void>;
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
  async get(key: string): Promise<CachedShow | null> {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    const map = (data[STORAGE_KEY] || {}) as Record<string, CachedShow>;
    return map[key] ?? null;
  }

  async set(key: string, value: CachedShow): Promise<void> {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    const map = { ...((data[STORAGE_KEY] || {}) as Record<string, CachedShow>), [key]: value };
    await chrome.storage.local.set({ [STORAGE_KEY]: map });
  }

  async delete(key: string): Promise<void> {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    const map = { ...((data[STORAGE_KEY] || {}) as Record<string, CachedShow>) };
    delete map[key];
    await chrome.storage.local.set({ [STORAGE_KEY]: map });
  }
}

export class MemoryExternalIdCache implements ExternalIdCacheStore {
  private map = new Map<string, CachedShow>();
  async get(key: string): Promise<CachedShow | null> {
    return this.map.get(key) ?? null;
  }
  async set(key: string, value: CachedShow): Promise<void> {
    this.map.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }
}

/** After this long a match is checked again, so a link changed or removed on the site is noticed. */
const FRESH_MS = 5 * 60 * 1000;

export function toCached(resolved: ResolvedShow, now: number, pendingLink = false): CachedShow {
  return { ...resolved, cachedAt: now, pendingLink };
}

function fromCache({ cachedAt: _cachedAt, pendingLink: _pendingLink, ...resolved }: CachedShow): ResolvedShow {
  return resolved;
}

type Target = Pick<ResolvedShow, "series" | "season" | "movie">;

/** Point a site's id at this show, moving the link if it already points somewhere else. */
export async function linkExternalId(
  candidate: ExternalIdCandidate,
  { series, season, movie }: Target,
  api: Pick<ApiClient, "lookupExternalId" | "createExternalId" | "updateExternalId">,
): Promise<ExternalIdRecord> {
  const record = await api.lookupExternalId(candidate.provider, candidate.value);
  if (!record) return api.createExternalId({ ...candidate, series, season, movie });
  if (record.series === series && record.season === season && record.movie === movie) return record;
  return api.updateExternalId(record.id, { series, season, movie });
}

/**
 * Resolve a detected show by external IDs in priority order (myanimelist first,
 * then provider id such as anikoto). Never matches by scraped name.
 * If only a non-MAL id matched and a MAL id is present, backfills the MAL link best-effort.
 * A match is remembered: fresh ones need no request, older ones still work offline.
 */
export async function resolveDetectedShow(
  detected: DetectedShow | null | undefined,
  api: Pick<ApiClient, "lookupExternalId"> & Partial<Pick<ApiClient, "createExternalId" | "updateExternalId">>,
  cache: ExternalIdCacheStore,
  now: number = Date.now(),
): Promise<ResolvedShow | null> {
  if (!detected?.externalIds.length) return null;

  const rank = (c: ExternalIdCandidate) => (c.provider.toLowerCase() === "myanimelist" ? 0 : 1);
  const ordered = [...detected.externalIds].sort((a, b) => rank(a) - rank(b));
  const missedMal: ExternalIdCandidate[] = [];

  for (const candidate of ordered) {
    const key = cacheKey(candidate);
    const cached = await cache.get(key);
    if (cached && !cached.pendingLink && now - (cached.cachedAt ?? 0) < FRESH_MS) return fromCache(cached);

    let record: ExternalIdRecord | null;
    try {
      const { lookupExternalId, createExternalId, updateExternalId } = api;
      record =
        cached?.pendingLink && createExternalId && updateExternalId
          ? await linkExternalId(candidate, cached, {
              lookupExternalId: lookupExternalId.bind(api),
              createExternalId: createExternalId.bind(api),
              updateExternalId: updateExternalId.bind(api),
            })
          : await api.lookupExternalId(candidate.provider, candidate.value);
    } catch (err) {
      if (cached) return fromCache(cached);
      throw err;
    }

    if (record) {
      const resolved = toResolvedShow(record);
      if (rank(candidate) !== 0 && api.createExternalId) {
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
        await cache.set(cacheKey(id), toCached(resolved, now));
      }
      return resolved;
    }

    if (cached) await cache.delete(key);
    if (rank(candidate) === 0) missedMal.push(candidate);
  }
  return null;
}
