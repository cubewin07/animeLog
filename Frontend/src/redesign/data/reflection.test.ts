import { describe, expect, it } from 'vitest';
import type { CurvePoint, Lesson } from '../api/types';
import { changeLabel, driftLine, episodeTicks, lessonSource, nearestEpisode, passName, runs, scoredCount } from './reflection';

const point = (episode: number, rating = 8): CurvePoint => ({ episode, rating, note: '' });

describe('lessonSource', () => {
  it('names the show, the release, the episode and the score, without repeating a title', () => {
    const lesson = {
      series: { id: 1, title: 'Frieren', cover_url: null },
      release: { type: 'season', id: 2, title: 'Season 1' },
      episode_number: 3,
      rating: 9,
    } as Lesson;
    expect(lessonSource(lesson)).toBe('Frieren · Season 1 · episode 3 · 9/10');
    expect(
      lessonSource({ ...lesson, release: { type: 'movie', id: 2, title: 'Frieren' }, episode_number: null, rating: null })
    ).toBe('Frieren');
  });
});

describe('driftLine', () => {
  it('says how the score moved', () => {
    expect(driftLine([7, 9], 1)).toBe('7 → 9 after the rewatch');
    expect(driftLine([9, 8], 3)).toBe('9 → 8 after 3 rewatches');
    expect(driftLine([9, 9], 1)).toBe('Still 9 after the rewatch');
    expect(driftLine(null, 1)).toBeNull();
  });
  it('labels one change', () => {
    expect([2, -1, 0, null].map(changeLabel)).toEqual(['+2', '−1', 'same', null]);
  });
});

describe('the curve', () => {
  it('breaks the line at episodes without a score', () => {
    expect(runs([point(1), point(2), point(4), point(7), point(8)]).map((r) => r.map((p) => p.episode))).toEqual([
      [1, 2],
      [4],
      [7, 8],
    ]);
    expect(runs([])).toEqual([]);
  });
  it('labels the first and last episode and never crowds the end', () => {
    expect(episodeTicks(1, 10)).toEqual([1]);
    expect(episodeTicks(5, 10)).toEqual([1, 2, 3, 4, 5]);
    expect(episodeTicks(26, 15)).toEqual([1, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26]);
    expect(episodeTicks(28, 8)).toEqual([1, 5, 10, 15, 20, 25, 28]);
    expect(episodeTicks(26, 8)).toEqual([1, 5, 10, 15, 20, 26]);
    for (const n of [2, 12, 13, 24, 51, 366, 1100]) {
      const ticks = episodeTicks(n, 8);
      expect(ticks[0]).toBe(1);
      expect(ticks.at(-1)).toBe(n);
      expect(ticks.length).toBeLessThanOrEqual(10);
      expect(new Set(ticks).size).toBe(ticks.length);
    }
  });
  it('finds the closest scored episode on any line', () => {
    const curve = { episodes: 12, first: [point(1), point(5)], rewatches: [[point(9)]] };
    expect(nearestEpisode(curve, 8)).toBe(9);
    expect(nearestEpisode(curve, 2)).toBe(1);
    expect(nearestEpisode({ episodes: 12, first: [], rewatches: [] }, 2)).toBeNull();
    expect(scoredCount(curve)).toBe(3);
  });
  it('numbers rewatches only when there are several', () => {
    expect([passName(0, 2), passName(1, 2), passName(2, 3)]).toEqual(['First watch', 'Rewatch', 'Rewatch 2']);
  });
});
