import { describe, expect, it } from 'vitest';
import type { Ranking, RankTarget } from '../api/types';
import { indexIn, optimisticRemoved, optimisticView, placedMessage } from './rankings';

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

describe('optimisticRemoved', () => {
  it('puts the item back on the shelf and renumbers all-time', () => {
    const next = optimisticRemoved(view([1, 2, 3], [7]), show(2));
    expect(ids(next)).toEqual([1, 3]);
    expect(ranks(next)).toEqual([1, 2]);
    expect(next.unranked.map((t) => t.id)).toEqual([2, 7]);
  });

  it('keeps the all-time numbers in a genre view until the server answers', () => {
    const genre = { genre: 4, series: null, list: null };
    const next = optimisticRemoved(view([1, 2, 3], [], [2, 5, 9], genre), show(1));
    expect(ids(next)).toEqual([2, 3]);
    expect(ranks(next)).toEqual([5, 9]);
  });

  it("leaves a list's shelf alone: the item is still on the list", () => {
    const list = { genre: null, series: null, list: 3 };
    const next = optimisticRemoved(view([1, 2], [7], undefined, list), show(1));
    expect(ids(next)).toEqual([2]);
    expect(next.unranked.map((t) => t.id)).toEqual([7]);
  });

  it('changes nothing for something that is not ranked', () => {
    const before = view([1, 2], [7]);
    expect(optimisticRemoved(before, show(7))).toBe(before);
  });
});

describe('indexIn', () => {
  it('finds a ranked item, and says null for the shelf or a view not loaded', () => {
    expect(indexIn(view([4, 5, 6], [7]), show(6))).toBe(2);
    expect(indexIn(view([4, 5, 6], [7]), show(7))).toBeNull();
    expect(indexIn(undefined, show(4))).toBeNull();
  });
});

describe('placedMessage', () => {
  it('names the place, and the view when it is not all-time', () => {
    expect(placedMessage('Pluto', 3)).toBe('Pluto is now #3 all-time');
    expect(placedMessage('Pluto', 2, 'Drama')).toBe('Pluto is now #2 in Drama');
  });
});
