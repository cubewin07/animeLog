import { describe, expect, it } from 'vitest';
import { fnv1a } from '../ui/tint';
import { pickResurfaced, type ResurfaceEntry } from './resurface';

interface SampleEntry extends ResurfaceEntry {
  text: string;
}

const today = new Date(2026, 5, 15, 10, 30); // 2026-06-15 local

function makeEntry(id: string, seriesId: number, date: string, text = id): SampleEntry {
  return { id, seriesId, date, text };
}

describe('pickResurfaced', () => {
  it('returns null for an empty list or when all entries are under 30 days old', () => {
    expect(pickResurfaced([], today)).toBeNull();

    const tooRecent: SampleEntry[] = [
      makeEntry('today', 1, '2026-06-15'),
      makeEntry('29-days', 1, '2026-05-17'),
      makeEntry('future', 1, '2026-07-01'),
    ];
    expect(pickResurfaced(tooRecent, today, 1)).toBeNull();
  });

  it('treats exactly 30 days old as eligible and ignores 29 days old', () => {
    const entries: SampleEntry[] = [
      makeEntry('29-days', 1, '2026-05-17'),
      makeEntry('30-days', 2, '2026-05-16'),
    ];
    expect(pickResurfaced(entries, today, 1)?.id).toBe('30-days');
  });

  it('prefers the most recent same-month-and-day entry from an earlier year over show and daily picks', () => {
    const entries: SampleEntry[] = [
      makeEntry('anniv-2023', 2, '2023-06-15', 'Three years ago'),
      makeEntry('anniv-2025', 3, '2025-06-15', 'Last year'),
      makeEntry('current-show', 1, '2026-05-01', 'Current show'),
      makeEntry('other', 4, '2026-04-01', 'Other'),
    ];

    const picked = pickResurfaced(entries, today, 1);
    expect(picked?.id).toBe('anniv-2025');
    expect(picked?.text).toBe('Last year');
  });

  it('falls back to the most recent eligible entry for currentSeriesId when no anniversary matches', () => {
    const entries: SampleEntry[] = [
      makeEntry('show-too-new', 1, '2026-05-25'),
      makeEntry('show-older', 1, '2026-03-10'),
      makeEntry('show-newest-eligible', 1, '2026-05-05'),
      makeEntry('other-show', 2, '2026-05-10'),
    ];

    expect(pickResurfaced(entries, today, 1)?.id).toBe('show-newest-eligible');
  });

  it('uses a stable daily pick seeded by YYYY-MM-DD over entries sorted by id and can change the next day', () => {
    const entries: SampleEntry[] = [
      makeEntry('e-4', 10, '2026-01-01'),
      makeEntry('e-1', 11, '2026-01-02'),
      makeEntry('e-3', 12, '2026-01-03'),
      makeEntry('e-2', 13, '2026-01-04'),
      makeEntry('e-5', 14, '2026-01-05'),
      makeEntry('e-6', 15, '2026-01-06'),
    ];
    const snapshot = [...entries];

    const morning = pickResurfaced(entries, new Date(2026, 5, 15, 8, 0), 999);
    const evening = pickResurfaced([...entries].reverse(), new Date(2026, 5, 15, 23, 59), null);
    expect(morning).not.toBeNull();
    expect(morning?.id).toBe(evening?.id);

    const sortedIds = entries.map((e) => e.id).sort();
    expect(morning?.id).toBe(sortedIds[fnv1a('2026-06-15') % sortedIds.length]);

    const nextDay = pickResurfaced(entries, new Date(2026, 5, 16, 8, 0), null);
    expect(nextDay).not.toBeNull();
    expect(nextDay?.id).toBe(sortedIds[fnv1a('2026-06-16') % sortedIds.length]);
    expect(nextDay?.id).not.toBe(morning?.id);

    // Original array is untouched and extra fields pass through.
    expect(entries).toEqual(snapshot);
  });

  it('ignores entries with invalid dates', () => {
    const entries: SampleEntry[] = [
      makeEntry('bad-1', 1, 'not-a-date'),
      makeEntry('bad-2', 1, '2025-02-30'),
      makeEntry('valid', 2, '2026-04-01', 'Kept'),
    ];

    expect(pickResurfaced(entries, today, 1)?.id).toBe('valid');
  });
});
