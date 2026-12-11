import { describe, expect, it } from 'vitest';
import type { Movie, Season, Series } from '../api/types';
import { countPlanned, todayIsoDate, upNext, upNextMeta } from './watching';

function makeSeason(overrides: Partial<Season> = {}): Season {
  return {
    id: 1,
    series: 1,
    title: 'Season 1',
    season_number: 1,
    status: 'PLAN_TO_WATCH',
    progress: 0,
    total_episodes: 11,
    rating: null,
    notes: null,
    start_date: null,
    finish_date: null,
    created_at: '2026-08-25T10:00:00Z',
    episode_notes: [],
    cover_image: null,
    image_url: null,
    ...overrides,
  };
}

function makeMovie(overrides: Partial<Movie> = {}): Movie {
  return {
    id: 100,
    series: 1,
    title: 'Movie',
    status: 'PLAN_TO_WATCH',
    progress_minutes: 0,
    total_minutes: 120,
    rating: null,
    notes: null,
    start_date: null,
    finish_date: null,
    created_at: '2026-09-01T10:00:00Z',
    cover_image: null,
    image_url: null,
    ...overrides,
  };
}

function makeSeries(id: number, title: string, seasons: Season[] = [], movies: Movie[] = []): Series {
  return {
    id,
    title,
    japanese_title: null,
    romaji_title: null,
    cover_image: null,
    image_url: null,
    genres: [],
    seasons,
    movies,
    favorite_characters: [],
  };
}

describe('upNext', () => {
  it('selects PLAN_TO_WATCH seasons and movies newest first, capped at 4', () => {
    const list: Series[] = [
      makeSeries(1, 'Watching Show', [makeSeason({ id: 1, status: 'WATCHING', created_at: '2026-12-01T00:00:00Z' })]),
      makeSeries(2, 'Oldest Planned', [makeSeason({ id: 2, created_at: '2026-01-01T00:00:00Z' })]),
      makeSeries(3, 'Second Planned', [makeSeason({ id: 3, created_at: '2026-03-01T00:00:00Z' })]),
      makeSeries(4, 'Third Planned', [makeSeason({ id: 4, created_at: '2026-05-01T00:00:00Z' })]),
      makeSeries(5, 'Fourth Planned', [], [makeMovie({ id: 5, created_at: '2026-07-01T00:00:00Z' })]),
      makeSeries(6, 'Newest Planned', [makeSeason({ id: 6, created_at: '2026-09-01T00:00:00Z' })]),
    ];

    expect(countPlanned(list)).toBe(5);
    expect(upNext(list).map((r) => r.series.title)).toEqual([
      'Newest Planned',
      'Fourth Planned',
      'Third Planned',
      'Second Planned',
    ]);
    expect(upNext(list, 2).map((r) => r.series.title)).toEqual(['Newest Planned', 'Fourth Planned']);
  });
});

describe('upNextMeta', () => {
  it('formats episode/movie count and added date', () => {
    const s1 = makeSeason({ total_episodes: 11, created_at: '2026-08-25T10:00:00Z' });
    const sOne = makeSeason({ total_episodes: 1, created_at: '2026-01-05T10:00:00Z' });
    const sUnknown = makeSeason({ total_episodes: null, created_at: '2026-02-14T10:00:00Z' });
    const m = makeMovie({ total_minutes: 120, created_at: '2026-09-03T10:00:00Z' });
    const mNoMin = makeMovie({ total_minutes: null, created_at: '2026-09-03T10:00:00Z' });

    const series = makeSeries(1, 'Ping Pong');
    expect(upNextMeta({ type: 'season', series, season: s1 })).toBe('11 episodes · added 25 Aug');
    expect(upNextMeta({ type: 'season', series, season: sOne })).toBe('1 episode · added 5 Jan');
    expect(upNextMeta({ type: 'season', series, season: sUnknown })).toBe('Series · added 14 Feb');
    expect(upNextMeta({ type: 'movie', series, movie: m })).toBe('Movie · 120 min · added 3 Sep');
    expect(upNextMeta({ type: 'movie', series, movie: mNoMin })).toBe('Movie · added 3 Sep');
  });
});

describe('todayIsoDate', () => {
  it('formats local YYYY-MM-DD', () => {
    expect(todayIsoDate(new Date(2026, 0, 5, 22, 15))).toBe('2026-01-05');
  });
});
