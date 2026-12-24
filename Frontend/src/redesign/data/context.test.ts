import { describe, expect, it } from 'vitest';
import type { AroundWatch } from '../api/types';
import { spanText, watchDetail, workLine } from './context';
import { formatWatchDate } from './rewatches';

const day = (iso: string) => formatWatchDate(iso);

describe('spanText', () => {
  it('names a span, a single day or what still runs', () => {
    expect(spanText({ from: '2026-03-01', to: '2026-03-20', ongoing: false })).toBe(`${day('2026-03-01')} – ${day('2026-03-20')}`);
    expect(spanText({ from: '2026-03-01', to: '2026-03-01', ongoing: false })).toBe(day('2026-03-01'));
    expect(spanText({ from: '2026-03-01', to: '2026-06-01', ongoing: true })).toBe(`since ${day('2026-03-01')}`);
  });
});

describe('watchDetail', () => {
  const watch: AroundWatch = {
    key: 'season-1',
    is_rewatch: false,
    series: { id: 1, title: 'Mushishi', cover_url: null },
    release: { type: 'season', id: 1, title: 'Season 1' },
    from: '2026-03-01',
    to: '2026-03-20',
    ongoing: false,
    rating: 9,
  };

  it('leaves out what says nothing new', () => {
    expect(watchDetail(watch)).toBe('Season 1 · 9/10');
    expect(watchDetail({ ...watch, release: { type: 'movie', id: 1, title: 'Mushishi' }, rating: null })).toBe('');
    expect(watchDetail({ ...watch, release: null, is_rewatch: true, rating: null })).toBe('rewatch');
  });
});

describe('workLine', () => {
  const none = { days: 1, commits: 0, focus_min: 0, active_min: 0, projects: [] };

  it('says what you worked on and how much', () => {
    expect(workLine({ ...none, days: 12, commits: 40, focus_min: 550, projects: ['me/pulse', 'local/notes', 'me/app'] })).toBe(
      'You were working on pulse, notes, and app: 40 commits and 9 h in focus on 12 days.'
    );
    expect(workLine({ ...none, commits: 1, projects: ['me/pulse'] })).toBe('You were working on pulse: 1 commit on 1 day.');
    expect(workLine({ ...none, projects: ['me/pulse'] })).toBe('You were working on pulse.');
  });

  it('falls back to time at the Mac, then to nothing', () => {
    expect(workLine({ ...none, active_min: 45 })).toBe('You had 45 min at your Mac on 1 day.');
    expect(workLine(none)).toBeNull();
    expect(workLine(null)).toBeNull();
  });
});
