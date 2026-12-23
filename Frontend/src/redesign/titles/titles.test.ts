import { describe, expect, it } from 'vitest';
import type { Movie, Season } from '../api/types';
import {
  checkRelease,
  matchNames,
  newRelease,
  nextSeasonNumber,
  releaseFromLookup,
  releaseFromMovie,
  releaseFromSeason,
  releaseInput,
  today,
  withStatus,
  type AnimeLookup,
} from './titles';

const season = (overrides: Partial<Season> = {}): Season => ({
  id: 1,
  series: 1,
  title: 'Season 1',
  season_number: 1,
  status: 'WATCHING',
  progress: 4,
  total_episodes: 12,
  rating: null,
  notes: null,
  expectation: null,
  context: null,
  start_date: '2026-11-01',
  finish_date: null,
  created_at: '2026-11-01T00:00:00Z',
  episode_notes: [],
  cover_image: null,
  image_url: null,
  ...overrides,
});

const lookup = (overrides: Partial<AnimeLookup> = {}): AnimeLookup => ({
  source_id: 1,
  title: 'Sousou no Frieren',
  japanese_title: '葬送のフリーレン',
  romaji_title: null,
  media_type: 'season',
  format: 'TV',
  total_episodes: 28,
  total_minutes: null,
  score: 9.3,
  status: 'Finished Airing',
  synopsis: '',
  studios: ['Madhouse'],
  genres: ['Adventure', 'Fantasy'],
  cover_url: 'https://cdn.myanimelist.net/x.jpg',
  ...overrides,
});

describe('new seasons', () => {
  it('numbers the next season after the highest one', () => {
    expect(nextSeasonNumber()).toBe(1);
    expect(nextSeasonNumber({ seasons: [season(), season({ id: 2, season_number: 3 })] })).toBe(4);
  });

  it('names a new season by its number and leaves movies unnamed', () => {
    expect(newRelease('season', { seasons: [season()] })).toMatchObject({
      title: 'Season 2',
      number: '2',
      progress: '0',
    });
    expect(newRelease('movie').title).toBe('');
  });

  it('takes the length from MyAnimeList', () => {
    expect(releaseFromLookup(lookup())).toMatchObject({ type: 'season', title: 'Season 1', total: '28' });
    expect(
      releaseFromLookup(lookup({ media_type: 'movie', title: 'Frieren: The Movie', total_minutes: 110 }))
    ).toMatchObject({
      type: 'movie',
      title: 'Frieren: The Movie',
      total: '110',
    });
  });
});

describe('editing', () => {
  it('reads a season and a movie back into the form', () => {
    expect(releaseFromSeason(season())).toMatchObject({
      number: '1',
      total: '12',
      progress: '4',
      startDate: '2026-11-01',
    });
    const movie = {
      id: 2,
      series: 1,
      title: 'Movie',
      status: 'COMPLETED',
      progress_minutes: 90,
      total_minutes: 90,
      rating: 8,
      notes: 'Lesson',
      expectation: null,
      context: null,
      start_date: null,
      finish_date: '2026-10-01',
      created_at: '',
      cover_image: null,
      image_url: null,
    } satisfies Movie;
    expect(releaseFromMovie(movie)).toMatchObject({
      type: 'movie',
      total: '90',
      rating: '8',
      finishDate: '2026-10-01',
    });
  });

  it('moves the progress with the status and clears plan-to-watch fields', () => {
    const draft = releaseFromSeason(season({ rating: 9 }));
    expect(withStatus(draft, 'COMPLETED').progress).toBe('12');
    expect(withStatus({ ...draft, total: '' }, 'COMPLETED').progress).toBe('4');
    expect(withStatus(draft, 'PLAN_TO_WATCH')).toMatchObject({
      progress: '0',
      startDate: '',
      finishDate: '',
      rating: '',
    });
    expect(withStatus(draft, 'ON_HOLD').progress).toBe('4');
    expect(withStatus(draft, 'DROPPED').progress).toBe('4');
  });

  it('fills empty dates with today and keeps the ones you set', () => {
    const draft = { ...releaseFromSeason(season()), startDate: '' };
    expect(withStatus(draft, 'COMPLETED', '2026-12-07').finishDate).toBe('2026-12-07');
    expect(withStatus({ ...draft, finishDate: '2026-12-01' }, 'COMPLETED', '2026-12-07').finishDate).toBe('2026-12-01');
    expect(withStatus(draft, 'WATCHING', '2026-12-07').startDate).toBe('2026-12-07');
    expect(withStatus({ ...draft, startDate: '2026-11-01' }, 'WATCHING', '2026-12-07').startDate).toBe('2026-11-01');
    expect(today(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('checkRelease', () => {
  it('accepts a plain new season', () => {
    expect(checkRelease(newRelease('season'))).toEqual({});
  });

  it('explains each problem in words', () => {
    const errors = checkRelease({
      ...newRelease('season'),
      title: ' ',
      number: '0',
      total: '12',
      progress: '13',
      startDate: '2026-12-02',
      finishDate: '2026-12-01',
    });
    expect(errors).toEqual({
      title: 'Give the season a name.',
      number: 'Use a whole number from 1.',
      progress: "That's more than the 12 episodes it has.",
      finishDate: 'The finish date is before the start date.',
    });
    expect(checkRelease({ ...newRelease('movie'), title: 'M', total: 'abc' }).total).toBe(
      'Use a whole number of minutes from 1, or leave it empty.'
    );
  });
});

describe('releaseInput', () => {
  it('builds the season and movie bodies for every status', () => {
    expect(releaseInput({ ...newRelease('season'), total: '12', rating: '9', notes: ' ' })).toEqual({
      title: 'Season 1',
      status: 'PLAN_TO_WATCH',
      start_date: null,
      finish_date: null,
      rating: null,
      notes: null,
      expectation: null,
      context: null,
      season_number: 1,
      total_episodes: 12,
      progress: 0,
    });
    expect(
      releaseInput(withStatus({ ...newRelease('season'), total: '12', rating: '9' }, 'COMPLETED', '2026-12-07'))
    ).toEqual({
      title: 'Season 1',
      status: 'COMPLETED',
      start_date: null,
      finish_date: '2026-12-07',
      rating: 9,
      notes: null,
      expectation: null,
      context: null,
      season_number: 1,
      total_episodes: 12,
      progress: 12,
    });
    expect(
      releaseInput(withStatus({ ...newRelease('season'), total: '12', progress: '5' }, 'WATCHING', '2026-12-07'))
    ).toMatchObject({
      status: 'WATCHING',
      start_date: '2026-12-07',
      progress: 5,
    });
    expect(
      releaseInput({ ...newRelease('movie'), title: 'Film', status: 'ON_HOLD', total: '', progress: '30' })
    ).toMatchObject({
      title: 'Film',
      status: 'ON_HOLD',
      total_minutes: null,
      progress_minutes: 30,
    });
  });
});

describe('matchNames', () => {
  it('finds existing names ignoring case and lists the rest once', () => {
    const existing = [
      { id: 1, name: 'Fantasy' },
      { id: 2, name: 'Drama' },
    ];
    expect(matchNames(existing, ['fantasy', 'Adventure', 'Adventure', ' ', 'Drama'])).toEqual({
      ids: [1, 2],
      missing: ['Adventure'],
    });
  });
});
