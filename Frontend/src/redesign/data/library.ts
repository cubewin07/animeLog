/**
 * Plain helpers over the /api/series/ payload: what's in progress, what comes next,
 * which picture stands for a show. No fetching here, so they are easy to test.
 */
import type { Movie, Season, Series, WatchSession } from '../api/types';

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

/** A season's own name: "Frieren: Season 2" is "Season 2" under the Frieren title. */
export function shortName(title: string, seriesTitle: string): string {
  const own = title.trim();
  const series = seriesTitle.trim();
  if (!own.toLowerCase().startsWith(series.toLowerCase())) return own;
  const after = own.slice(series.length);
  // Only cut at a break between words: "Gate Keepers" is not "Keepers" under "Gate".
  if (!/^[\s:–—·-]/.test(after)) return own;
  const rest = after.replace(/^[\s:–—·-]+/, '').trim();
  // A bare "2" says nothing on its own: "Edgerunners 2" keeps its full name.
  return !rest || /^\d+$/.test(rest) ? own : rest;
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

/** How far you are: "14 of 28 watched", "3 watched", "Not started", "Movie". */
export function episodeLine(release: Release): string {
  if (release.type === 'movie') return 'Movie';
  const { progress, total_episodes: total } = release.season;
  if (nextEpisode(release.season) === null) return `All ${total} episodes`;
  if (progress === 0) return 'Not started';
  return total ? `${progress} of ${total} watched` : `${progress} watched`;
}

export function findRelease(series: Series, type: 'season' | 'movie', id: number): Release | undefined {
  return releasesOf(series).find((release) => release.type === type && releaseOf(release).id === id);
}

export type ShowStatus = 'watching' | 'plan_to_watch' | 'on_hold' | 'dropped' | 'finished';

export type LibraryFilter = 'all' | ShowStatus;
export type LibrarySort = 'rank' | 'score' | 'recent' | 'az';

export const LIBRARY_FILTERS: { key: LibraryFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'watching', label: 'Watching' },
  { key: 'plan_to_watch', label: 'Plan to watch' },
  { key: 'on_hold', label: 'On hold' },
  { key: 'dropped', label: 'Dropped' },
  { key: 'finished', label: 'Finished' },
];

export const LIBRARY_SORTS: { key: LibrarySort; label: string }[] = [
  { key: 'rank', label: 'My rank' },
  { key: 'score', label: 'Score' },
  { key: 'recent', label: 'Last watched' },
  { key: 'az', label: 'A–Z' },
];

function mapReleaseStatus(status: string): ShowStatus {
  switch (status) {
    case 'WATCHING':
      return 'watching';
    case 'COMPLETED':
      return 'finished';
    case 'ON_HOLD':
      return 'on_hold';
    case 'DROPPED':
      return 'dropped';
    case 'PLAN_TO_WATCH':
    default:
      return 'plan_to_watch';
  }
}

/**
 * Derive one Library status for a series (which has no status column of its own):
 * 1. `watching` if any release is WATCHING;
 * 2. `finished` when there is at least one release and every release is COMPLETED;
 * 3. otherwise the latest release's status (ordered by season number, then movies);
 * 4. `plan_to_watch` when no releases exist yet.
 */
export function showStatus(series: Series): ShowStatus {
  const releases = releasesOf(series);
  if (!releases.length) return 'plan_to_watch';
  const statuses = releases.map(statusOf);
  if (statuses.includes(WATCHING)) return 'watching';
  if (statuses.every((s) => s === COMPLETED)) return 'finished';
  return mapReleaseStatus(statuses[statuses.length - 1]);
}

export const STATUS_WORD: Record<ShowStatus, string> = {
  watching: 'Watching',
  plan_to_watch: 'Plan to watch',
  on_hold: 'On hold',
  dropped: 'Dropped',
  finished: 'Finished',
};

export function parseLibraryFilter(value: string | null): LibraryFilter {
  if (value === 'planned') return 'plan_to_watch';
  if (value === 'paused') return 'on_hold';
  if (value && LIBRARY_FILTERS.some((f) => f.key === value)) return value as LibraryFilter;
  return 'all';
}

export function parseLibrarySort(value: string | null): LibrarySort {
  if (value && LIBRARY_SORTS.some((s) => s.key === value)) return value as LibrarySort;
  return 'rank';
}

export function statusCounts(list: Series[]): Record<LibraryFilter, number> {
  const counts: Record<LibraryFilter, number> = {
    all: list.length,
    watching: 0,
    plan_to_watch: 0,
    on_hold: 0,
    dropped: 0,
    finished: 0,
  };
  for (const series of list) counts[showStatus(series)] += 1;
  return counts;
}

function dateTimestamp(value: string | null | undefined): string {
  if (!value) return '';
  return value.length === 10 ? `${value}T00:00:00Z` : value;
}

/** Latest activity timestamp for a show across finished sessions, release dates, notes and creation. */
export function lastWatchedAt(
  series: Series,
  sessions?: Pick<WatchSession, 'series' | 'finished_at' | 'started_at'>[]
): string {
  let latest = dateTimestamp(series.created_at);
  const bump = (candidate: string | null | undefined) => {
    const ts = dateTimestamp(candidate);
    if (ts > latest) latest = ts;
  };
  for (const session of sessions ?? []) {
    if (session.series === series.id) bump(session.finished_at ?? session.started_at);
  }
  for (const season of series.seasons) {
    bump(season.finish_date);
    bump(season.start_date);
    bump(season.created_at);
    for (const note of season.episode_notes) bump(note.created_at);
  }
  for (const movie of series.movies) {
    bump(movie.finish_date);
    bump(movie.start_date);
    bump(movie.created_at);
  }
  return latest;
}

export function filterAndSortShows(
  list: Series[],
  {
    filter,
    sort,
    ranks,
    sessions,
  }: {
    filter: LibraryFilter;
    sort: LibrarySort;
    ranks: Map<number, number>;
    sessions?: Pick<WatchSession, 'series' | 'finished_at' | 'started_at'>[];
  }
): Series[] {
  const visible = list.filter((series) => filter === 'all' || showStatus(series) === filter);
  const rankOf = (s: Series) => ranks.get(s.id) ?? Number.MAX_SAFE_INTEGER;
  return [...visible].sort((a, b) => {
    if (sort === 'score') return (showScore(b) ?? -1) - (showScore(a) ?? -1) || a.title.localeCompare(b.title);
    if (sort === 'recent') {
      return lastWatchedAt(b, sessions).localeCompare(lastWatchedAt(a, sessions)) || a.title.localeCompare(b.title);
    }
    if (sort === 'az') return a.title.localeCompare(b.title);
    return rankOf(a) - rankOf(b) || a.title.localeCompare(b.title);
  });
}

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
    return `${shortName(title, series.title)} · Ep ${progress}${total ? ` of ${total}` : ''}`;
  }
  const parts: string[] = [];
  const seasons = series.seasons.length;
  if (seasons) parts.push(seasons === 1 ? shortName(series.seasons[0].title, series.title) : plural(seasons, 'season'));
  if (series.movies.length) parts.push(plural(series.movies.length, 'movie'));
  const { total } = episodeCounts(series);
  if (total) parts.push(plural(total, 'episode'));
  return parts.join(' · ') || 'Nothing added yet';
}

/** A ranked show's line, to help you order it: "9/10 · Fantasy · Drama · 28 episodes". */
export function rankingLine(series: Series): string {
  const score = showScore(series);
  const { total } = episodeCounts(series);
  return [
    score !== null ? `${score}/10` : '',
    ...series.genres.slice(0, 3).map((g) => g.name),
    total ? plural(total, 'episode') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
