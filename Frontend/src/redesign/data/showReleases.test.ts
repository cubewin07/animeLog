import { describe, expect, it } from 'vitest';
import type { Movie, Season, Series } from '../api/types';
import {
  parseReleaseParam,
  releaseKey,
  releaseTabLabel,
  selectRelease,
  withReleaseParam,
} from './showReleases';

const season = (overrides: Partial<Season> = {}): Season => ({
  id: 1,
  series: 1,
  title: 'Season 1',
  season_number: 1,
  status: 'COMPLETED',
  progress: 25,
  total_episodes: 25,
  rating: 9,
  notes: null,
  expectation: null,
  context: null,
  start_date: null,
  finish_date: null,
  created_at: '2026-01-01T00:00:00Z',
  episode_notes: [],
  cover_image: null,
  image_url: null,
  ...overrides,
});

const movie = (overrides: Partial<Movie> = {}): Movie => ({
  id: 5,
  series: 1,
  title: 'Dawn of the Deep Soul',
  status: 'PLAN_TO_WATCH',
  progress_minutes: 0,
  total_minutes: 105,
  rating: null,
  notes: null,
  expectation: null,
  context: null,
  start_date: null,
  finish_date: null,
  created_at: '2026-02-01T00:00:00Z',
  cover_image: null,
  image_url: null,
  ...overrides,
});

const series = (overrides: Partial<Series> = {}): Series => ({
  id: 1,
  title: 'Attack on Titan',
  japanese_title: null,
  romaji_title: null,
  cover_image: null,
  image_url: null,
  genres: [],
  seasons: [
    season({ id: 1, season_number: 1, title: 'Season 1', total_episodes: 25 }),
    season({ id: 2, season_number: 2, title: 'Season 2', total_episodes: 12 }),
  ],
  movies: [movie()],
  favorite_characters: [],
  ...overrides,
});

describe('parseReleaseParam', () => {
  it('parses season-N and movie-N and rejects invalid values', () => {
    expect(parseReleaseParam('season-3')).toEqual({ type: 'season', id: 3 });
    expect(parseReleaseParam('movie-12')).toEqual({ type: 'movie', id: 12 });
    expect(parseReleaseParam('season-0')).toBeNull();
    expect(parseReleaseParam('episode-1')).toBeNull();
    expect(parseReleaseParam('')).toBeNull();
    expect(parseReleaseParam(null)).toBeNull();
  });
});

describe('selectRelease', () => {
  it('honours a matching ?release= param first', () => {
    const picked = selectRelease(series(), 'season-1');
    expect(picked?.type).toBe('season');
    expect(releaseKey(picked!)).toBe('season-1');

    const pickedMovie = selectRelease(series(), 'movie-5');
    expect(pickedMovie?.type).toBe('movie');
    expect(releaseKey(pickedMovie!)).toBe('movie-5');
  });

  it('defaults to the Watching release, else the latest release, else null', () => {
    const watchingShow = series({
      seasons: [
        season({ id: 1, season_number: 1, status: 'WATCHING' }),
        season({ id: 2, season_number: 2, status: 'PLAN_TO_WATCH' }),
      ],
    });
    expect(releaseKey(selectRelease(watchingShow, 'season-999')!)).toBe('season-1');
    expect(releaseKey(selectRelease(series(), null)!)).toBe('movie-5');
    expect(selectRelease(series({ seasons: [], movies: [] }), null)).toBeNull();
  });
});

describe('releaseTabLabel and withReleaseParam', () => {
  it('formats season and movie tab labels and appends ?release=', () => {
    const [s, , m] = [
      { type: 'season' as const, series: series(), season: season() },
      { type: 'season' as const, series: series(), season: season({ id: 2, total_episodes: null }) },
      { type: 'movie' as const, series: series(), movie: movie() },
    ];
    expect(releaseTabLabel(s)).toBe('Season 1 · 25 ep');
    expect(releaseTabLabel(m)).toBe('Dawn of the Deep Soul · 105 min');
    expect(withReleaseParam('/show/1/episodes', s)).toBe('/show/1/episodes?release=season-1');
    expect(withReleaseParam('/show/1/rewatches?start=1', m)).toBe('/show/1/rewatches?start=1&release=movie-5');
    expect(withReleaseParam('/show/1', null)).toBe('/show/1');
  });

  it('leaves the show title off a season named after it', () => {
    const own = series();
    const named = season({ title: `${own.title}: Season 2`, total_episodes: 12 });
    expect(releaseTabLabel({ type: 'season', series: own, season: named })).toBe('Season 2 · 12 ep');
    const numbered = season({ title: `${own.title} 2`, total_episodes: 12 });
    expect(releaseTabLabel({ type: 'season', series: own, season: numbered })).toBe(`${own.title} 2 · 12 ep`);
    const same = season({ title: own.title, total_episodes: 12 });
    expect(releaseTabLabel({ type: 'season', series: own, season: same })).toBe(`${own.title} · 12 ep`);
  });
});
