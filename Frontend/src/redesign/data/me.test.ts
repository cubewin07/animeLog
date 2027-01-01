import { describe, expect, it, vi } from 'vitest';
import { buildHeatmap, formatHoursWatched, heatmapMonths, nextLevelName, recapYear, scoreBars } from './me';
import type { ActivityEvent } from './progression/journal';

function makeEvent(overrides: Partial<ActivityEvent> = {}): ActivityEvent {
  return {
    id: 1,
    kind: 'EPISODE_PROGRESS',
    target_type: 'season',
    target_id: 1,
    title: 'Frieren',
    delta: 1,
    backfilled: false,
    created_at: '2026-06-15T12:00:00Z',
    ...overrides,
  };
}

describe('recapYear', () => {
  const lastYear = makeEvent({ created_at: '2026-12-20T12:00:00Z' });
  const thisYear = makeEvent({ created_at: '2027-01-02T12:00:00Z' });

  it('looks back on the year that just ended in January, and until the new one has something in it', () => {
    expect(recapYear([lastYear, thisYear], new Date(2027, 0, 20))).toBe(2026);
    expect(recapYear([lastYear], new Date(2027, 1, 3))).toBe(2026);
    expect(recapYear([lastYear, thisYear], new Date(2027, 1, 3))).toBe(2027);
  });

  it('stays with this year when last year was empty', () => {
    expect(recapYear([thisYear], new Date(2027, 0, 20))).toBe(2027);
    expect(recapYear([], new Date(2027, 0, 1))).toBe(2027);
  });
});

describe('buildHeatmap', () => {
  const today = new Date(2026, 5, 15); // 2026-06-15

  it('builds 182 cells ending on today, skips backfilled events, and buckets intensity 0..3', () => {
    const events: ActivityEvent[] = [
      makeEvent({ id: 1, delta: 1, created_at: '2026-06-15' }),
      makeEvent({ id: 2, delta: 2, created_at: '2026-06-14' }),
      makeEvent({ id: 3, delta: 5, created_at: '2026-06-13' }),
      makeEvent({ id: 4, delta: 4, backfilled: true, created_at: '2026-06-12' }),
      makeEvent({ id: 5, delta: 1, created_at: '2026-06-11' }),
      makeEvent({ id: 6, delta: -1, created_at: '2026-06-11' }),
    ];

    const result = buildHeatmap(events, today, 26);
    expect(result.cells).toHaveLength(182);
    expect(result.cells[result.cells.length - 1]).toEqual({ date: '2026-06-15', count: 1, level: 1 });
    expect(result.cells[result.cells.length - 2]).toEqual({ date: '2026-06-14', count: 2, level: 2 });
    expect(result.cells[result.cells.length - 3]).toEqual({ date: '2026-06-13', count: 5, level: 3 });
    expect(result.cells[result.cells.length - 4]).toEqual({ date: '2026-06-12', count: 0, level: 0 });
    expect(result.cells[result.cells.length - 5]).toEqual({ date: '2026-06-11', count: 0, level: 0 });
    expect(result.activeDays).toBe(3);
    expect(result.totalEvents).toBe(8);
    expect(result.summary).toBe('Activity calendar for the last 26 weeks: 3 active days, 8 entries.');
  });
});

describe('heatmapMonths', () => {
  it('labels the column holding each 1st, and the first column only when there is room', () => {
    // 26 weeks ending 2026-06-15 start on 2025-12-16: "Dec" gives way to "Jan" two columns later.
    const { cells } = buildHeatmap([], new Date(2026, 5, 15), 26);
    expect(heatmapMonths(cells)).toEqual([
      { column: 2, label: 'Jan' },
      { column: 6, label: 'Feb' },
      { column: 10, label: 'Mar' },
      { column: 15, label: 'Apr' },
      { column: 19, label: 'May' },
      { column: 23, label: 'Jun' },
    ]);
  });

  it('keeps the first month when the next starts three or more columns later', () => {
    // 52 weeks ending 2026-12-16 start on 2025-12-18; January starts in column 2, so "Dec" goes.
    const year = heatmapMonths(buildHeatmap([], new Date(2026, 11, 16), 52).cells);
    expect(year[0]).toEqual({ column: 2, label: 'Jan' });
    expect(year).toHaveLength(12);
    // 10 weeks ending 2026-06-28 start on 2026-04-20: May starts in column 1, "Apr" gives way.
    expect(heatmapMonths(buildHeatmap([], new Date(2026, 5, 28), 10).cells)).toEqual([
      { column: 1, label: 'May' },
      { column: 6, label: 'Jun' },
    ]);
    // 8 weeks ending 2026-03-29 start on 2026-02-02: "Feb" keeps its place, March is far enough.
    expect(heatmapMonths(buildHeatmap([], new Date(2026, 2, 29), 8).cells)).toEqual([
      { column: 0, label: 'Feb' },
      { column: 3, label: 'Mar' },
    ]);
  });
});

describe('formatHoursWatched', () => {
  it('formats minutes to rounded hours with 0 h and 1 h floors', () => {
    expect(formatHoursWatched(0)).toBe('0 h');
    expect(formatHoursWatched(24)).toBe('1 h');
    expect(formatHoursWatched(149)).toBe('2 h');
    expect(formatHoursWatched(4440)).toBe('74 h');
  });
});

describe('scoreBars and nextLevelName', () => {
  it('scales score bars 1..10 against the max count and handles empty spreads', () => {
    expect(scoreBars([0, 0, 0, 0, 0, 0, 0, 0, 2, 4])).toEqual([
      { score: 1, count: 0, pct: 0 },
      { score: 2, count: 0, pct: 0 },
      { score: 3, count: 0, pct: 0 },
      { score: 4, count: 0, pct: 0 },
      { score: 5, count: 0, pct: 0 },
      { score: 6, count: 0, pct: 0 },
      { score: 7, count: 0, pct: 0 },
      { score: 8, count: 0, pct: 0 },
      { score: 9, count: 2, pct: 50 },
      { score: 10, count: 4, pct: 100 },
    ]);

    expect(scoreBars([]).every((b) => b.count === 0 && b.pct === 0)).toBe(true);
  });

  it('returns the next level title or null at top level', () => {
    expect(nextLevelName(1)).toBe('Regular');
    expect(nextLevelName(6)).toBeNull();
  });
});

describe('buildHeatmap across a clock change', () => {
  it('has every calendar day once, even where daylight saving ends', () => {
    vi.stubEnv('TZ', 'Australia/Sydney'); // clocks went back on 5 April 2026
    try {
      const { cells } = buildHeatmap([], new Date(2026, 11, 12), 52);
      const dates = cells.map((c) => c.date);
      expect(new Set(dates).size).toBe(52 * 7);
      expect(dates.filter((d) => d === '2026-04-05')).toHaveLength(1);
      expect(dates).toContain('2026-04-06');
      expect(dates.at(-1)).toBe('2026-12-12');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
