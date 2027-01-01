import type { ActivityEvent } from './progression/journal';
import { toLocalDateKey } from './progression/streak';
import { LEVEL_TIERS } from './progression/xp';

export interface HeatmapCell {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3;
}

export interface HeatmapResult {
  cells: HeatmapCell[];
  activeDays: number;
  totalEvents: number;
  summary: string;
}


function bucketLevel(count: number): 0 | 1 | 2 | 3 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  return 3;
}

/**
 * Builds a `weeks * 7` daily activity heatmap ending on `today` (oldest first).
 * Backfilled events are skipped so imported history doesn't inflate recent weeks.
 */
export function buildHeatmap(
  events: readonly ActivityEvent[],
  today: Date = new Date(),
  weeks = 26
): HeatmapResult {
  const totalDays = Math.max(1, weeks) * 7;
  const countsByDate = new Map<string, number>();

  for (const event of events) {
    if (event.backfilled) continue;
    const key = toLocalDateKey(event.created_at);
    if (!key) continue;
    countsByDate.set(key, (countsByDate.get(key) ?? 0) + event.delta);
  }

  const cells: HeatmapCell[] = [];
  let activeDays = 0;
  let totalEvents = 0;

  for (let offset = totalDays - 1; offset >= 0; offset -= 1) {
    // Count back in calendar days, not 24-hour steps: a clock change would repeat or skip a day.
    const dayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const key = toLocalDateKey(dayDate) ?? '';
    const count = Math.max(0, countsByDate.get(key) ?? 0);
    if (count > 0) {
      activeDays += 1;
      totalEvents += count;
    }
    cells.push({
      date: key,
      count,
      level: bucketLevel(count),
    });
  }

  const summary = `Activity calendar for the last ${weeks} weeks: ${activeDays} active ${
    activeDays === 1 ? 'day' : 'days'
  }, ${totalEvents} ${totalEvents === 1 ? 'entry' : 'entries'}.`;

  return { cells, activeDays, totalEvents, summary };
}

export interface HeatmapMonth {
  /** Zero-based heatmap column (each column is 7 days, oldest first). */
  column: number;
  label: string;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Month names to set over the heatmap: on each column holding the 1st of a month, plus the first
 * column's own month when the next one is far enough away. Labels never sit closer than three
 * columns, so they don't overlap.
 */
export function heatmapMonths(cells: readonly HeatmapCell[]): HeatmapMonth[] {
  const months: HeatmapMonth[] = [];
  const columns = Math.ceil(cells.length / 7);
  for (let column = 0; column < columns; column += 1) {
    const days = cells.slice(column * 7, column * 7 + 7);
    const first = days.find((day) => day.date.endsWith('-01'));
    const date = first?.date ?? (column === 0 ? days[0]?.date : undefined);
    const label = date ? SHORT_MONTHS[Number(date.slice(5, 7)) - 1] : undefined;
    if (!label) continue;
    const previous = months[months.length - 1];
    if (previous && column - previous.column < 3) {
      // Only the first column's label gives way, to the month that starts right after it.
      if (previous.column !== 0 || !first) continue;
      months.pop();
    }
    months.push({ column, label });
  }
  return months;
}

/**
 * The year whose recap Me offers. January looks back on the year that just ended, and so does a year
 * with nothing in it yet; last year needs something in it too.
 */
export function recapYear(events: readonly ActivityEvent[], today: Date): number {
  const year = today.getFullYear();
  const has = (wanted: number) => events.some((event) => new Date(event.created_at).getFullYear() === wanted);
  return has(year - 1) && (today.getMonth() === 0 || !has(year)) ? year - 1 : year;
}

/** Formats watched minutes as rounded hours ("0 h" when zero, at least "1 h" when > 0). */
export function formatHoursWatched(minutes: number): string {
  if (minutes <= 0) return '0 h';
  return `${Math.max(1, Math.round(minutes / 60))} h`;
}

export interface ScoreBar {
  score: number;
  count: number;
  pct: number;
}

/** Converts the 10-element `scoreSpread` array into chart bars scaled to the tallest bar. */
export function scoreBars(spread: readonly number[]): ScoreBar[] {
  const counts = Array.from({ length: 10 }, (_, i) => Math.max(0, spread[i] ?? 0));
  const max = Math.max(...counts, 0);
  return counts.map((count, i) => ({
    score: i + 1,
    count,
    pct: max > 0 ? Math.round((count / max) * 100) : 0,
  }));
}

/** Name of the tier after `level`, or null at top level. */
export function nextLevelName(level: number): string | null {
  return LEVEL_TIERS.find((tier) => tier.level === level + 1)?.name ?? null;
}
