import type { Series } from '../api/types';
import { releaseOf, releasesOf, shortName, statusOf, WATCHING, type Release } from './library';

/** URL identifier for a release in `?release=season-3` or `?release=movie-1`. */
export function releaseKey(release: Release): string {
  return `${release.type}-${releaseOf(release).id}`;
}

export function parseReleaseParam(raw: string | null): { type: 'season' | 'movie'; id: number } | null {
  if (!raw) return null;
  const match = /^(season|movie)-(\d+)$/.exec(raw.trim());
  if (!match) return null;
  const id = Number(match[2]);
  if (!Number.isInteger(id) || id < 1) return null;
  return { type: match[1] as 'season' | 'movie', id };
}

/**
 * Picks the active release for a show page:
 * 1. The release named by `?release=season-N` or `?release=movie-N`, if valid;
 * 2. Else the first release currently marked `WATCHING`;
 * 3. Else the latest release (last season or movie).
 */
export function selectRelease(series: Series, rawParam: string | null): Release | null {
  const releases = releasesOf(series);
  if (!releases.length) return null;
  const parsed = parseReleaseParam(rawParam);
  if (parsed) {
    const matched = releases.find((r) => r.type === parsed.type && releaseOf(r).id === parsed.id);
    if (matched) return matched;
  }
  return releases.find((r) => statusOf(r) === WATCHING) ?? releases[releases.length - 1];
}

/** Compact label for the hero's season/movie switcher tabs. */
export function releaseTabLabel(release: Release): string {
  if (release.type === 'season') {
    const { total_episodes: total } = release.season;
    const title = shortName(release.season.title, release.series.title);
    return total ? `${title} · ${total} ep` : title;
  }
  const { total_minutes: total } = release.movie;
  const title = shortName(release.movie.title, release.series.title);
  return total ? `${title} · ${total} min` : title;
}

/** Appends `?release=...` to a show route while preserving existing query parameters. */
export function withReleaseParam(path: string, release: Release | null): string {
  if (!release) return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}release=${releaseKey(release)}`;
}
