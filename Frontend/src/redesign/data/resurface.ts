import { fnv1a } from '../ui/tint';

export interface ResurfaceEntry {
  id: string;
  seriesId: number;
  date: string;
}

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;
const MIN_AGE_DAYS = 30;

interface ParsedDate {
  year: number;
  month: number;
  day: number;
  dayNum: number;
  timeMs: number;
  key: string;
}

function buildParsedDate(year: number, month: number, day: number, timeMs?: number): ParsedDate | null {
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  const key = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return {
    year,
    month,
    day,
    dayNum: Math.floor(utcMs / MS_PER_DAY),
    timeMs: timeMs ?? utcMs,
    key,
  };
}

function parseDateInput(input: Date | string): ParsedDate | null {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    return buildParsedDate(input.getFullYear(), input.getMonth() + 1, input.getDate(), input.getTime());
  }

  const trimmed = input.trim();
  if (!trimmed) return null;

  const dateOnly = DATE_ONLY_RE.exec(trimmed);
  if (dateOnly) {
    return buildParsedDate(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]));
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return buildParsedDate(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate(), parsed.getTime());
}

interface Candidate<T extends ResurfaceEntry> {
  entry: T;
  parsed: ParsedDate;
}

function compareIds(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function compareNewest<T extends ResurfaceEntry>(a: Candidate<T>, b: Candidate<T>): number {
  return (
    b.parsed.dayNum - a.parsed.dayNum ||
    b.parsed.timeMs - a.parsed.timeMs ||
    compareIds(a.entry.id, b.entry.id)
  );
}

/**
 * Picks a journal entry at least 30 days old to resurface on `today`:
 * 1. Most recent entry from the same month and day in an earlier year.
 * 2. Most recent entry from `currentSeriesId`.
 * 3. Deterministic daily pick seeded by `YYYY-MM-DD` over entries sorted by `id`.
 */
export function pickResurfaced<T extends ResurfaceEntry>(
  entries: readonly T[],
  today: Date,
  currentSeriesId?: number | null
): T | null {
  const todayDate = parseDateInput(today);
  if (!todayDate || entries.length === 0) return null;

  const eligible: Candidate<T>[] = [];
  for (const entry of entries) {
    const parsed = parseDateInput(entry.date);
    if (!parsed) continue;
    if (todayDate.dayNum - parsed.dayNum < MIN_AGE_DAYS) continue;
    eligible.push({ entry, parsed });
  }

  if (eligible.length === 0) return null;

  const anniversary = eligible
    .filter(
      ({ parsed }) =>
        parsed.month === todayDate.month &&
        parsed.day === todayDate.day &&
        parsed.year < todayDate.year
    )
    .sort(compareNewest);
  if (anniversary.length > 0) return anniversary[0].entry;

  if (currentSeriesId != null) {
    const forShow = eligible
      .filter(({ entry }) => entry.seriesId === currentSeriesId)
      .sort(compareNewest);
    if (forShow.length > 0) return forShow[0].entry;
  }

  const byId = [...eligible].sort((a, b) => compareIds(a.entry.id, b.entry.id));
  const index = fnv1a(todayDate.key) % byId.length;
  return byId[index].entry;
}
