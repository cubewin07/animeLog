import { describe, expect, it } from 'vitest';
import type { Character, Series } from '../api/types';
import { artProgress, missingArt, nextToLookUp, type ArtResult } from './findArt';

function series(id: number, title: string, image_url: string | null = null): Series {
  return {
    id,
    title,
    japanese_title: null,
    romaji_title: null,
    cover_image: null,
    image_url,
    genres: [],
    seasons: [],
    movies: [],
    favorite_characters: [],
  };
}

function person(id: number, name: string, image_url: string | null = null): Character {
  return { id, series: 1, series_title: 'Frieren', name, why: null, cover_image: null, images: [], image_url };
}

describe('missingArt', () => {
  it('lists shows without a cover, then characters without a portrait, each A–Z', () => {
    const targets = missingArt(
      [series(1, 'Vinland Saga'), series(2, 'Frieren', 'https://img/f.jpg'), series(3, 'Mushishi')],
      [person(7, 'Stark'), person(8, 'Himmel', 'https://img/h.jpg'), person(9, 'Fern')]
    );
    expect(targets.map((t) => t.key)).toEqual(['show-3', 'show-1', 'character-9', 'character-7']);
    expect(targets[2]).toMatchObject({ kind: 'character', name: 'Fern', seriesTitle: 'Frieren' });
  });

  it('is empty when everything has a picture', () => {
    expect(missingArt([series(1, 'Frieren', 'https://img/f.jpg')], [])).toEqual([]);
  });
});

describe('nextToLookUp and artProgress', () => {
  const targets = missingArt([series(1, 'A'), series(2, 'B'), series(3, 'C')], []);

  it('takes targets in order, skipping any that already have a result', () => {
    expect(nextToLookUp(targets, {})?.key).toBe('show-1');
    const results: Record<string, ArtResult> = { 'show-1': { state: 'none' }, 'show-2': { state: 'skipped' } };
    expect(nextToLookUp(targets, results)?.key).toBe('show-3');
    expect(nextToLookUp(targets, { ...results, 'show-3': { state: 'used' } })).toBeNull();
  });

  it('counts what waits and what got a picture', () => {
    expect(artProgress(targets, { 'show-1': { state: 'used' }, 'show-2': { state: 'looking' } })).toEqual({
      waiting: 1,
      used: 1,
    });
  });
});
