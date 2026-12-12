import { describe, expect, it } from 'vitest';
import type { Ranking, RankTarget } from '../api/types';
import { optimisticView } from './rankings';

const show = (id: number): RankTarget => ({ type: 'series', id, series: id, title: `Show ${id}`, subtitle: '', image_url: null });

function view(ranked: number[], unranked: number[], ranks?: number[], slice: Ranking['slice'] = { genre: null, series: null, list: null }): Ranking {
  return {
    kind: 'ANIME',
    slug: 'anime',
    label: 'Anime',
    slice,
    entries: ranked.map((id, i) => ({ rank: ranks ? ranks[i] : i + 1, target: show(id) })),
    unranked: unranked.map(show),
    lists: [],
  } as Ranking;
}

const ids = (v: Ranking) => v.entries.map((e) => e.target.id);
const ranks = (v: Ranking) => v.entries.map((e) => e.rank);

describe('optimisticView', () => {
  it('moves a ranked entry and renumbers the ranks', () => {
    const next = optimisticView(view([1, 2, 3], []), show(1), 2);
    expect(ids(next)).toEqual([2, 3, 1]);
    expect(ranks(next)).toEqual([1, 2, 3]);
  });

  it('takes a shelf item off the shelf and into the ranking', () => {
    const next = optimisticView(view([1, 2], [7, 8]), show(7), 1);
    expect(ids(next)).toEqual([1, 7, 2]);
    expect(ranks(next)).toEqual([1, 2, 3]);
    expect(next.unranked.map((t) => t.id)).toEqual([8]);
  });

  it('clamps an index past the end to the end', () => {
    expect(ids(optimisticView(view([1, 2], [7]), show(7), 9))).toEqual([1, 2, 7]);
  });

  it('keeps all-time ranks in a genre view, so "Nth all-time" does not flicker', () => {
    const genre = { genre: 3, series: null, list: null };
    const next = optimisticView(view([1, 2, 3], [], [2, 5, 9], genre), show(3), 0);
    expect(ids(next)).toEqual([3, 1, 2]);
    expect(ranks(next)).toEqual([2, 5, 9]);
  });
});
