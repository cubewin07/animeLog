/**
 * Plain helpers over the /api/series/ payload: what's in progress, what comes next,
 * which picture stands for a show. No fetching here, so they are easy to test.
 */
import type { Movie, Season, Series } from '../api/types';

export type Release =
  { type: 'season'; series: Series; season: Season } | { type: 'movie'; series: Series; movie: Movie };

export const WATCHING = 'WATCHING';
export const COMPLETED = 'COMPLETED';

export function releasesOf(series: Series): Release[] {
  const seasons = [...series.seasons]
    .sort((a, b) => (a.season_number ?? 0) - (b.season_number ?? 0))
    .map((season): Release => ({ type: 'season', series, season }));
  const movies = series.movies.map((movie): Release => ({ type: 'movie', series, movie }));
  return [...seasons, ...movies];
}

export function releaseOf(release: Release): Season | Movie {
  return release.type === 'season' ? release.season : release.movie;
}

export function statusOf(release: Release): string {
  return releaseOf(release).status;
}

/** The show's own picture first (you chose it), then the season's. */
export function coverOf(series: Series, release?: Release): string | null {
  return series.image_url ?? (release ? releaseOf(release).image_url : null) ?? firstReleaseImage(series);
}

function firstReleaseImage(series: Series): string | null {
  for (const release of releasesOf(series)) {
    const url = releaseOf(release).image_url;
    if (url) return url;
  }
  return null;
}

/** "Frieren" for a one-season show, "Frieren · Season 2" when there are more. */
export function releaseName(release: Release): string {
  const many = release.series.seasons.length + release.series.movies.length > 1;
  const own = releaseOf(release).title;
  return many ? `${release.series.title} · ${own}` : release.series.title;
}

/** The episode you'd watch next, or null when the season is done or has no count yet. */
export function nextEpisode(season: Season): number | null {
  const next = season.progress + 1;
  if (season.total_episodes && next > season.total_episodes) return null;
  return next;
}

/** 0–1 for the progress bar. */
export function progressOf(release: Release): number {
  if (release.type === 'season') {
    const { progress, total_episodes: total } = release.season;
    return total ? Math.min(progress / total, 1) : 0;
  }
  const { progress_minutes: done, total_minutes: total } = release.movie;
  return total ? Math.min(done / total, 1) : 0;
}

/** Releases marked Watching, in show order. */
export function inProgress(seriesList: Series[]): Release[] {
  return seriesList.flatMap((series) => releasesOf(series).filter((release) => statusOf(release) === WATCHING));
}

/** "Episode 15 of 28", "Episode 15", "Movie". */
export function episodeLine(release: Release): string {
  if (release.type === 'movie') return 'Movie';
  const next = nextEpisode(release.season);
  const total = release.season.total_episodes;
  if (next === null) return `All ${total} episodes`;
  return total ? `Episode ${next} of ${total}` : `Episode ${next}`;
}

export function findRelease(series: Series, type: 'season' | 'movie', id: number): Release | undefined {
  return releasesOf(series).find((release) => release.type === type && releaseOf(release).id === id);
}
