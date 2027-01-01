import { describe, expect, it } from 'vitest';
import type { Season, Series } from '../api/types';
import { similarShows } from './similar';

const GENRES = ['Comedy', 'Romance', 'Drama', 'Psychological', 'Sci-Fi', 'Horror'];
const named = (name: string) => ({ id: GENRES.indexOf(name) + 1, name });

let nextId = 1;
function show(
  title: string,
  genres: string[],
  { status = 'WATCHING', rating = null, studio }: { status?: string; rating?: number | null; studio?: string } = {}
): Series {
  const id = nextId++;
  const season = { id, series: id, title: 'Season 1', season_number: 1, status, rating, studios: studio ? [{ id: studio.length, name: studio }] : [] };
  return {
    id,
    title,
    japanese_title: null,
    romaji_title: null,
    cover_image: null,
    image_url: null,
    genres: genres.map(named),
    seasons: [season as unknown as Season],
    movies: [],
    favorite_characters: [],
  };
}
const titles = (found: { series: Series }[]) => found.map((match) => match.series.title);

describe('similarShows', () => {
  it('counts a rare shared genre for more than a common one', () => {
    const me = show('Me', ['Comedy', 'Psychological']);
    const common = show('Common', ['Comedy']);
    const rare = show('Rare', ['Psychological']);
    const filler = ['A', 'B', 'C'].map((t) => show(t, ['Comedy', 'Romance']));
    expect(titles(similarShows(me, [me, common, rare, ...filler])).slice(0, 2)).toEqual(['Rare', 'Common']);
  });

  it('breaks ties by studio, then finished, then score, then title', () => {
    const me = show('Me', ['Drama'], { studio: 'Madhouse' });
    const library = [
      me,
      show('Zeta', ['Drama']),
      show('Alpha', ['Drama']),
      show('Scored', ['Drama'], { rating: 7 }),
      show('Finished', ['Drama'], { status: 'COMPLETED' }),
      show('Same studio', ['Drama'], { studio: 'Madhouse' }),
    ];
    expect(titles(similarShows(me, library))).toEqual(['Same studio', 'Finished', 'Scored', 'Alpha', 'Zeta']);
  });

  it('sees a tie whatever order the genres come in', () => {
    const all = ['Comedy', 'Romance', 'Drama', 'Psychological', 'Sci-Fi'];
    const me = show('Me', all);
    const extra = [show('x', ['Comedy']), show('y', ['Comedy', 'Romance']), show('z', ['Sci-Fi'])];
    const b = show('B', [...all].reverse(), { status: 'COMPLETED' });
    const a = show('A', all);
    expect(titles(similarShows(me, [me, a, b, ...extra])).slice(0, 2)).toEqual(['B', 'A']);
  });

  it('leaves out itself, shows you have not started and shows with nothing in common', () => {
    const me = show('Me', ['Drama']);
    const empty = { ...show('No releases', ['Drama']), seasons: [] };
    const library = [me, show('Planned', ['Drama'], { status: 'PLAN_TO_WATCH' }), empty, show('Other', ['Horror'])];
    expect(similarShows(me, library)).toEqual([]);
  });

  it('lists the shared genres, rarest first', () => {
    const me = show('Me', ['Comedy', 'Drama', 'Psychological']);
    const match = show('Match', ['Comedy', 'Horror', 'Psychological']);
    const found = similarShows(me, [me, match, show('x', ['Comedy'])]);
    expect(found[0].series.title).toBe('Match');
    expect(found[0].shared.map((g) => g.name)).toEqual(['Psychological', 'Comedy']);
  });

  it('stops at the limit, and finds nothing for a show without genres', () => {
    const me = show('Me', ['Drama']);
    const library = [me, ...Array.from({ length: 9 }, (_, i) => show(`Show ${i}`, ['Drama']))];
    expect(similarShows(me, library)).toHaveLength(6);
    expect(similarShows(show('Bare', []), library)).toEqual([]);
  });
});
