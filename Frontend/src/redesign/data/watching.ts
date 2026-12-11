import type { Series } from '../api/types';
import { releaseOf, releasesOf, statusOf, type Release } from './library';

export const PLAN_TO_WATCH = 'PLAN_TO_WATCH';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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
