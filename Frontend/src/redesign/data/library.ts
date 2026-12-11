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

export type ShowStatus = 'watching' | 'finished' | 'planned' | 'paused';

/** Watching if any release is; finished when every release is; otherwise planned or paused. */
export function showStatus(series: Series): ShowStatus {
  const statuses = releasesOf(series).map(statusOf);
  if (statuses.includes(WATCHING)) return 'watching';
  if (statuses.length && statuses.every((s) => s === COMPLETED)) return 'finished';
  if (statuses.some((s) => s === COMPLETED || s === 'ON_HOLD' || s === 'DROPPED')) return 'paused';
  return 'planned';
}

export const STATUS_WORD: Record<ShowStatus, string> = {
  watching: 'Watching',
  finished: 'Finished',
  planned: 'Plan to watch',
  paused: 'On hold',
};

/** The show's score: the average of its rated seasons and movies, to one decimal. */
export function showScore(series: Series): number | null {
  const ratings = releasesOf(series)
    .map((release) => releaseOf(release).rating)
    .filter((rating): rating is number => rating != null);
  if (!ratings.length) return null;
  return Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10;
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Episodes watched and known in all seasons. */
export function episodeCounts(series: Series): { watched: number; total: number | null } {
  let watched = 0;
  let total: number | null = 0;
  for (const season of series.seasons) {
    watched += season.progress;
    total = total !== null && season.total_episodes ? total + season.total_episodes : null;
  }
  return { watched, total };
}

/** "Season 1 · Ep 14 of 28", "4 seasons · 87 episodes", "2 seasons · 1 movie · 37 episodes". */
export function seasonLine(series: Series): string {
  const watching = releasesOf(series).find((release) => statusOf(release) === WATCHING);
  if (watching?.type === 'season') {
    const { title, progress, total_episodes: total } = watching.season;
    return `${title} · Ep ${progress}${total ? ` of ${total}` : ''}`;
  }
  const parts: string[] = [];
  const seasons = series.seasons.length;
  if (seasons) parts.push(seasons === 1 ? series.seasons[0].title : plural(seasons, 'season'));
  if (series.movies.length) parts.push(plural(series.movies.length, 'movie'));
  const { total } = episodeCounts(series);
  if (total) parts.push(plural(total, 'episode'));
  return parts.join(' · ') || 'Nothing added yet';
}
