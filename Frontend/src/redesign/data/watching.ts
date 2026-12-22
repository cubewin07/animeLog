import type { EpisodeNote, JournalEntry, Moment, Series, WatchSession } from '../api/types';
import {
  COMPLETED,
  WATCHING,
  nextEpisode,
  progressOf,
  releaseOf,
  releasesOf,
  shortName,
  statusOf,
  type Release,
} from './library';
import type { ActivityEvent } from './progression/journal';
import { pickResurfaced } from './resurface';

export const PLAN_TO_WATCH = 'PLAN_TO_WATCH';
export const ON_HOLD = 'ON_HOLD';
export const DROPPED = 'DROPPED';

export interface WatchingGroups {
  /** Actively mid-watch (or currently running in a live session). */
  active: Release[];
  /** Marked Watching, still at episode 0–1 (or 0 min for a movie). */
  justStarted: Release[];
  /** Marked Watching, but every known episode is already logged. */
  allWatched: Release[];
}

function isLiveRelease(release: Release, session: WatchSession | null | undefined): boolean {
  if (!session) return false;
  return release.type === 'season'
    ? session.season === release.season.id
    : session.movie === release.movie.id;
}

function isAllEpisodesWatched(release: Release): boolean {
  if (release.type !== 'season') return false;
  return release.season.total_episodes != null && nextEpisode(release.season) === null;
}

function isJustStartedRelease(release: Release): boolean {
  if (release.type === 'season') return release.season.progress <= 1;
  return release.movie.progress_minutes <= 0;
}

function releaseActivityTimestamp(release: Release): string {
  const item = releaseOf(release);
  let latest = item.finish_date ?? item.start_date ?? item.created_at ?? '';
  if (release.type === 'season') {
    for (const note of release.season.episode_notes) {
      if (note.created_at > latest) latest = note.created_at;
    }
  }
  return latest;
}

type Sitting = Pick<WatchSession, 'season' | 'movie' | 'finished_at' | 'started_at'>;

/** When each season or movie was last sat down with, keyed like `season-3`. */
function lastSittings(sessions: readonly Sitting[]): Map<string, string> {
  const latest = new Map<string, string>();
  for (const sitting of sessions) {
    const key = sitting.season != null ? `season-${sitting.season}` : `movie-${sitting.movie}`;
    const at = sitting.finished_at ?? sitting.started_at;
    if (at > (latest.get(key) ?? '')) latest.set(key, at);
  }
  return latest;
}

function compareWatchingReleases(
  a: Release,
  b: Release,
  sittings: Map<string, string>,
  session?: WatchSession | null
): number {
  const liveDiff = Number(isLiveRelease(b, session)) - Number(isLiveRelease(a, session));
  if (liveDiff !== 0) return liveDiff;
  const lastOf = (r: Release) => sittings.get(`${r.type}-${releaseOf(r).id}`) ?? '';
  const sittingDiff = lastOf(b).localeCompare(lastOf(a));
  if (sittingDiff !== 0) return sittingDiff;
  const ratioDiff = progressOf(b) - progressOf(a);
  if (Math.abs(ratioDiff) > 0.001) return ratioDiff;
  const tsDiff = releaseActivityTimestamp(b).localeCompare(releaseActivityTimestamp(a));
  if (tsDiff !== 0) return tsDiff;
  return a.series.title.localeCompare(b.series.title) || releaseOf(a).id - releaseOf(b).id;
}

/**
 * Splits `WATCHING` releases into three clear stages so the Watching page stays focused:
 * - `active`: live session, or genuinely mid-watch (2+ episodes or movie in progress)
 * - `justStarted`: episode 0–1 (or 0 min movie), not yet done
 * - `allWatched`: every known episode is already logged, ready to mark Finished
 *
 * Each group starts with what you sat down with last (`sittings`: your finished sessions).
 */
export function watchingGroups(
  seriesList: readonly Series[],
  session?: WatchSession | null,
  sittings: readonly Sitting[] = []
): WatchingGroups {
  const active: Release[] = [];
  const justStarted: Release[] = [];
  const allWatched: Release[] = [];

  for (const series of seriesList) {
    for (const release of releasesOf(series)) {
      if (statusOf(release) !== WATCHING) continue;
      if (isLiveRelease(release, session)) {
        active.push(release);
      } else if (isAllEpisodesWatched(release)) {
        allWatched.push(release);
      } else if (isJustStartedRelease(release)) {
        justStarted.push(release);
      } else {
        active.push(release);
      }
    }
  }

  const last = lastSittings(sittings);
  for (const group of [active, justStarted, allWatched]) {
    group.sort((a, b) => compareWatchingReleases(a, b, last, session));
  }

  return { active, justStarted, allWatched };
}

/** All releases with a given backend status (`ON_HOLD`, `COMPLETED`, `DROPPED`, etc.), newest activity first. */
export function releasesByStatus(seriesList: readonly Series[], status: string): Release[] {
  return seriesList
    .flatMap((series) => releasesOf(series).filter((release) => statusOf(release) === status))
    .sort((a, b) => {
      const ra = releaseOf(a);
      const rb = releaseOf(b);
      const da = status === COMPLETED ? (ra.finish_date ?? ra.created_at) : (ra.start_date ?? ra.created_at);
      const db = status === COMPLETED ? (rb.finish_date ?? rb.created_at) : (rb.start_date ?? rb.created_at);
      return db.localeCompare(da) || rb.id - ra.id;
    });
}

/**
 * Short release label for multi-release series, stripping a redundant leading series title
 * (e.g. "Frieren: Season 2" -> "Season 2") and returning null when a series has only one release.
 */
export function releaseSubtitle(release: Release): string | null {
  // A show's only release needs no name, unless it's a later season ("Season 2" says where you are).
  const only = release.series.seasons.length + release.series.movies.length <= 1;
  if (only && !(release.type === 'season' && (release.season.season_number ?? 1) > 1)) return null;
  const own = releaseOf(release).title.trim();
  if (!own || own.toLowerCase() === release.series.title.trim().toLowerCase()) return null;
  return shortName(own, release.series.title);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MS_PER_DAY = 86_400_000;

/** `PLAN_TO_WATCH` seasons and movies, newest added first, capped at `limit`. */
export function upNext(seriesList: readonly Series[], limit = 4): Release[] {
  return seriesList
    .flatMap((series) => releasesOf(series).filter((release) => statusOf(release) === PLAN_TO_WATCH))
    .sort((a, b) => {
      const ra = releaseOf(a);
      const rb = releaseOf(b);
      return rb.created_at.localeCompare(ra.created_at) || rb.id - ra.id;
    })
    .slice(0, limit);
}

/** Total number of `PLAN_TO_WATCH` releases across the library. */
export function countPlanned(seriesList: readonly Series[]): number {
  let count = 0;
  for (const series of seriesList) {
    for (const release of releasesOf(series)) {
      if (statusOf(release) === PLAN_TO_WATCH) count += 1;
    }
  }
  return count;
}

function formatAddedDate(createdAt: string): string | null {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(createdAt);
  if (dateOnly) {
    const month = MONTHS[Number(dateOnly[2]) - 1];
    const day = Number(dateOnly[3]);
    if (month && day >= 1 && day <= 31) return `${day} ${month}`;
  }
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return null;
  return `${parsed.getUTCDate()} ${MONTHS[parsed.getUTCMonth()]}`;
}

/** e.g. "11 episodes · added 25 Aug" or "Movie · added 25 Aug". */
export function upNextMeta(release: Release): string {
  const parts: string[] = [];
  if (release.type === 'season') {
    const total = release.season.total_episodes;
    if (total != null && total > 0) {
      parts.push(`${total} episode${total === 1 ? '' : 's'}`);
    } else {
      parts.push('Series');
    }
  } else {
    const mins = release.movie.total_minutes;
    parts.push(mins != null && mins > 0 ? `Movie · ${mins} min` : 'Movie');
  }

  const added = formatAddedDate(releaseOf(release).created_at);
  if (added) parts.push(`added ${added}`);
  return parts.join(' · ');
}

/** Local YYYY-MM-DD for `now`. */
export function todayIsoDate(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Local YYYY-MM-DD for `days` days before `now`. */
export function daysAgoIso(days: number, now: Date = new Date()): string {
  return todayIsoDate(new Date(now.getTime() - days * MS_PER_DAY));
}

/** Counts episodes watched, moments saved, and thoughts written in the last 7 days. */
export function weeklyCounts(input: {
  activity?: readonly ActivityEvent[] | null;
  moments?: readonly Moment[] | null;
  now?: Date;
}): { episodes: number; moments: number; thoughts: number } {
  const now = input.now ?? new Date();
  const cutoffMs = now.getTime() - 7 * MS_PER_DAY;
  let episodes = 0;
  let thoughts = 0;

  for (const event of input.activity ?? []) {
    if (event.backfilled) continue;
    const at = Date.parse(event.created_at);
    if (Number.isNaN(at) || at < cutoffMs) continue;
    if (event.kind === 'EPISODE_PROGRESS') episodes += event.delta;
    else if (event.kind === 'NOTE_WRITTEN') thoughts += event.delta;
  }

  let moments = 0;
  for (const moment of input.moments ?? []) {
    const at = Date.parse(moment.created_at);
    if (Number.isNaN(at) || at < cutoffMs) continue;
    moments += 1;
  }

  return {
    episodes: Math.max(0, episodes),
    moments,
    thoughts: Math.max(0, thoughts),
  };
}

/** e.g. "This week: 4 episodes, 3 moments saved, 1 thought written.", or null when all zero. */
export function weeklySummary(input: {
  activity?: readonly ActivityEvent[] | null;
  moments?: readonly Moment[] | null;
  now?: Date;
}): string | null {
  const { episodes, moments, thoughts } = weeklyCounts(input);
  const parts: string[] = [];
  if (episodes > 0) parts.push(`${episodes} episode${episodes === 1 ? '' : 's'}`);
  if (moments > 0) parts.push(`${moments} moment${moments === 1 ? '' : 's'} saved`);
  if (thoughts > 0) parts.push(`${thoughts} thought${thoughts === 1 ? '' : 's'} written`);
  return parts.length > 0 ? `This week: ${parts.join(', ')}.` : null;
}

/** Picks one dated, non-blank journal entry >= 30 days old to resurface on Watching. */
export function pickJournalEntry(
  entries: readonly JournalEntry[],
  today: Date,
  currentSeriesId?: number | null
): JournalEntry | null {
  const candidates = entries
    .filter((entry): entry is JournalEntry & { date: string } => Boolean(entry.date && entry.text.trim()))
    .map((entry) => ({
      id: entry.id,
      seriesId: entry.series.id,
      date: entry.date,
      entry,
    }));
  return pickResurfaced(candidates, today, currentSeriesId)?.entry ?? null;
}

export function journalKindLabel(entry: JournalEntry): {
  label: string;
  tone: 'scene' | 'line' | 'character' | 'neutral';
} {
  if (entry.kind === 'lesson') return { label: 'Lesson', tone: 'line' };
  if (entry.kind === 'episode') return { label: 'Episode thought', tone: 'neutral' };
  if (entry.kind === 'rewatch') return { label: 'Rewatch', tone: 'neutral' };
  if (entry.kind === 'character') {
    return {
      label: entry.character ? `Character · ${entry.character.name}` : 'Character',
      tone: 'character',
    };
  }
  if (entry.moment?.kind === 'SCENE') return { label: 'Scene', tone: 'scene' };
  if (entry.moment?.kind === 'LINE') {
    return { label: entry.character ? `Line · ${entry.character.name}` : 'Line', tone: 'line' };
  }
  if (entry.moment?.kind === 'CHARACTER') {
    return {
      label: entry.character ? `Character moment · ${entry.character.name}` : 'Character moment',
      tone: 'character',
    };
  }
  return { label: 'Moment', tone: 'neutral' };
}

export function journalAttribution(entry: JournalEntry): string {
  let base = entry.release ? `${entry.series.title}, ${entry.release.title}` : entry.series.title;
  if (entry.episode_number != null) {
    base = `${base} · Episode ${entry.episode_number}`;
  }
  return base;
}

function calendarDayNum(date: Date | string): number | null {
  if (date instanceof Date) {
    if (Number.isNaN(date.getTime())) return null;
    return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY);
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  if (match) {
    return Math.floor(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / MS_PER_DAY);
  }
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return null;
  return Math.floor(Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()) / MS_PER_DAY);
}

/** Human-friendly relative age for a resurfaced journal date. */
export function formatRelativeAge(isoDate: string, today: Date): string {
  const entryDay = calendarDayNum(isoDate);
  const todayDay = calendarDayNum(today);
  if (entryDay === null || todayDay === null) return '';
  const days = Math.max(0, todayDay - entryDay);
  if (days >= 365) {
    const years = Math.floor(days / 365);
    return years === 1 ? '1 year ago' : `${years} years ago`;
  }
  if (days >= 30) {
    const months = Math.floor(days / 30);
    return months === 1 ? '1 month ago' : `${months} months ago`;
  }
  if (days >= 7) {
    const weeks = Math.floor(days / 7);
    return weeks === 1 ? '1 week ago' : `${weeks} weeks ago`;
  }
  if (days >= 1) return days === 1 ? '1 day ago' : `${days} days ago`;
  return 'Today';
}

/** Most ticks the Watching card draws one per episode; longer seasons get a plain bar. */
export const MAX_TICKS = 60;

/**
 * One tick per episode for the Watching card's strip: `true` for watched.
 * Null for a movie, a season with no episode count, or more than MAX_TICKS episodes.
 */
export function episodeTicks(release: Release): boolean[] | null {
  if (release.type !== 'season') return null;
  const { progress, total_episodes: total } = release.season;
  if (!total || total > MAX_TICKS) return null;
  return Array.from({ length: total }, (_, i) => i < progress);
}

/** "14 to go", "1 to go", or null when the count is unknown or the season is done. */
export function toGoLine(release: Release): string | null {
  if (release.type !== 'season') return null;
  const { progress, total_episodes: total } = release.season;
  if (!total || progress >= total) return null;
  return `${total - progress} to go`;
}

/** Where you left off: the thought on the latest watched episode that has one. */
export function lastThought(release: Release): EpisodeNote | null {
  if (release.type !== 'season') return null;
  const { progress, episode_notes: notes } = release.season;
  const written = notes.filter((n) => n.note.trim() && n.episode_number <= progress);
  return written.reduce<EpisodeNote | null>(
    (best, n) => (!best || n.episode_number > best.episode_number ? n : best),
    null
  );
}
