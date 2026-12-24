/**
 * Adding and editing shows, seasons and movies: the form state and the rules,
 * kept apart from the dialogs so they can be tested on their own.
 */
import type { AnimeLookup, Genre, Movie, Season, Series } from '../api/types';

export type { AnimeLookup };

export const STATUSES = [
  { value: 'PLAN_TO_WATCH', label: 'Plan to watch' },
  { value: 'WATCHING', label: 'Watching' },
  { value: 'COMPLETED', label: 'Finished' },
  { value: 'ON_HOLD', label: 'On hold' },
  { value: 'DROPPED', label: 'Dropped' },
] as const;

export type AnimeStatus = (typeof STATUSES)[number]['value'];

export const statusLabel = (value: string) => STATUSES.find((s) => s.value === value)?.label ?? value;

export type ReleaseType = 'season' | 'movie';

/** The season / movie form. Numbers stay strings while they're being typed. */
export interface ReleaseDraft {
  type: ReleaseType;
  title: string;
  /** Season number; unused for movies. */
  number: string;
  /** Episodes in the season, or the movie's minutes. */
  total: string;
  /** Episodes watched, or minutes watched. */
  progress: string;
  status: AnimeStatus;
  startDate: string;
  finishDate: string;
  /** '' or '1'…'10'. */
  rating: string;
  notes: string;
  /** The letter to yourself from when you started. */
  expectation: string;
  /** Your life at the time. */
  context: string;
}

export type ReleaseErrors = Partial<Record<'title' | 'number' | 'total' | 'progress' | 'finishDate', string>>;

const text = (value: number | null | undefined) => (value === null || value === undefined ? '' : String(value));

export function nextSeasonNumber(series?: Pick<Series, 'seasons'>): number {
  const numbers = (series?.seasons ?? []).map((s) => s.season_number ?? 0);
  return numbers.length ? Math.max(...numbers) + 1 : 1;
}

export function newRelease(type: ReleaseType, series?: Pick<Series, 'seasons'>): ReleaseDraft {
  const number = nextSeasonNumber(series);
  return {
    type,
    title: type === 'season' ? `Season ${number}` : '',
    number: String(number),
    total: '',
    progress: '0',
    status: 'PLAN_TO_WATCH',
    startDate: '',
    finishDate: '',
    rating: '',
    notes: '',
    expectation: '',
    context: '',
  };
}

/** A season or movie filled in from a MyAnimeList result. */
export function releaseFromLookup(found: AnimeLookup, series?: Pick<Series, 'seasons'>): ReleaseDraft {
  const draft = newRelease(found.media_type, series);
  if (found.media_type === 'movie') return { ...draft, title: found.title, total: text(found.total_minutes) };
  return { ...draft, total: text(found.total_episodes) };
}

export function releaseFromSeason(season: Season): ReleaseDraft {
  return {
    type: 'season',
    title: season.title,
    number: text(season.season_number),
    total: text(season.total_episodes),
    progress: text(season.progress),
    status: season.status as AnimeStatus,
    startDate: season.start_date ?? '',
    finishDate: season.finish_date ?? '',
    rating: text(season.rating),
    notes: season.notes ?? '',
    expectation: season.expectation ?? '',
    context: season.context ?? '',
  };
}

export function releaseFromMovie(movie: Movie): ReleaseDraft {
  return {
    type: 'movie',
    title: movie.title,
    number: '',
    total: text(movie.total_minutes),
    progress: text(movie.progress_minutes),
    status: movie.status as AnimeStatus,
    startDate: movie.start_date ?? '',
    finishDate: movie.finish_date ?? '',
    rating: text(movie.rating),
    notes: movie.notes ?? '',
    expectation: movie.expectation ?? '',
    context: movie.context ?? '',
  };
}

/** Today as YYYY-MM-DD in local time, the format of a date field. */
export function today(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Picking a status moves the progress and dates with it, so they never disagree:
 * Finished fills the progress up (when the length is known) and the finish date,
 * Watching fills the start date, Plan to watch empties the progress. Dates you
 * already set are kept.
 */
export function withStatus(draft: ReleaseDraft, status: AnimeStatus, on = today()): ReleaseDraft {
  if (status === 'COMPLETED') {
    return {
      ...draft,
      status,
      progress: /^\d+$/.test(draft.total) ? draft.total : draft.progress,
      finishDate: draft.finishDate || on,
    };
  }
  if (status === 'WATCHING') return { ...draft, status, startDate: draft.startDate || on, finishDate: '' };
  if (status === 'PLAN_TO_WATCH') {
    return { ...draft, status, progress: '0', startDate: '', finishDate: '', rating: '' };
  }
  return { ...draft, status };
}

const whole = (value: string) => (/^\d+$/.test(value.trim()) ? Number(value.trim()) : null);

export function checkRelease(draft: ReleaseDraft): ReleaseErrors {
  const errors: ReleaseErrors = {};
  const unit = draft.type === 'season' ? 'episodes' : 'minutes';
  if (!draft.title.trim())
    errors.title = draft.type === 'season' ? 'Give the season a name.' : 'Give the movie a name.';
  if (draft.type === 'season' && !((whole(draft.number) ?? 0) >= 1)) errors.number = 'Use a whole number from 1.';
  const total = whole(draft.total);
  if (draft.total.trim() && !(total !== null && total >= 1))
    errors.total = `Use a whole number of ${unit} from 1, or leave it empty.`;
  const progress = whole(draft.progress || '0');
  if (progress === null) errors.progress = `Use a whole number of ${unit}.`;
  else if (total !== null && progress > total) errors.progress = `That's more than the ${total} ${unit} it has.`;
  if (draft.startDate && draft.finishDate && draft.finishDate < draft.startDate)
    errors.finishDate = 'The finish date is before the start date.';
  return errors;
}

/** The body for POST/PATCH /seasons/ or /movies/. */
export function releaseInput(draft: ReleaseDraft) {
  const planned = draft.status === 'PLAN_TO_WATCH';
  const shared = {
    title: draft.title.trim(),
    status: draft.status,
    start_date: planned ? null : draft.startDate || null,
    finish_date: planned ? null : draft.finishDate || null,
    rating: planned ? null : draft.rating ? Number(draft.rating) : null,
    notes: draft.notes.trim() || null,
    expectation: draft.expectation.trim() || null,
    context: draft.context.trim() || null,
  };
  const total = draft.total.trim() ? Number(draft.total) : null;
  const progress = planned ? 0 : Number(draft.progress || 0);
  if (draft.type === 'season') {
    return { ...shared, season_number: Number(draft.number), total_episodes: total, progress };
  }
  return { ...shared, total_minutes: total, progress_minutes: progress };
}

/** Which names already exist (by id, ignoring case) and which still need creating. */
export function matchNames(existing: Pick<Genre, 'id' | 'name'>[], names: string[]) {
  const byName = new Map(existing.map((item) => [item.name.trim().toLowerCase(), item.id]));
  const ids: number[] = [];
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const raw of names) {
    const name = raw.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    const id = byName.get(key);
    if (id === undefined) missing.push(name);
    else ids.push(id);
  }
  return { ids, missing };
}
