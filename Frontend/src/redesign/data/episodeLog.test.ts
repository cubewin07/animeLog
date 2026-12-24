import { describe, expect, it } from 'vitest';
import type { Movie, Season, Series } from '../api/types';
import {
  conflictMessage,
  isCompletedWatch,
  loggedHeading,
  nextScore,
  thoughtAmendPayload,
  unloggedMessage,
} from './episodeLog';
import type { Release } from './library';

const series = { id: 1, title: 'Frieren', seasons: [], movies: [] } as unknown as Series;

function seasonRelease(overrides: Partial<Season> = {}): Release {
  return {
    type: 'season',
    series,
    season: {
      id: 10,
      series: 1,
      title: 'Season 1',
      season_number: 1,
      status: 'COMPLETED',
      progress: 28,
      total_episodes: 28,
      rating: null,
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
    },
  };
}

function movieRelease(overrides: Partial<Movie> = {}): Release {
  return {
    type: 'movie',
    series,
    movie: {
      id: 20,
      series: 1,
      title: 'Movie',
      status: 'COMPLETED',
      progress_minutes: 120,
      total_minutes: 120,
      rating: null,
      notes: null,
      expectation: null,
      context: null,
      start_date: null,
      finish_date: null,
      created_at: '2026-01-01T00:00:00Z',
      cover_image: null,
      image_url: null,
      ...overrides,
    },
  };
}

describe('episodeLog helpers', () => {
  it('formats logged and unlogged copy for episodes and movies', () => {
    expect(loggedHeading({ episode_number: 14 })).toBe('Episode 14 logged');
    expect(loggedHeading({ episode_number: null })).toBe('Movie logged');
    expect(unloggedMessage({ episode_number: 14 })).toBe('Episode 14 unlogged');
    expect(unloggedMessage({ episode_number: null })).toBe('Movie unlogged');
  });

  it('toggles scores cleanly including clearing the active score', () => {
    expect(nextScore(null, 8)).toBe(8);
    expect(nextScore(8, 9)).toBe(9);
    expect(nextScore(8, 8)).toBeNull();
  });

  it('returns an amend payload only when the trimmed thought changes', () => {
    expect(thoughtAmendPayload('', '')).toBeNull();
    expect(thoughtAmendPayload('   ', '')).toBeNull();
    expect(thoughtAmendPayload('  Quiet ending. ', 'Quiet ending.')).toBeNull();
    expect(thoughtAmendPayload('  Quiet ending. ', '')).toEqual({ thought: 'Quiet ending.' });
    expect(thoughtAmendPayload('', 'Quiet ending.')).toEqual({ thought: '' });
  });

  it('formats conflict messages for running episodes and movies', () => {
    expect(conflictMessage({ episode_number: 4, series_title: 'Frieren' })).toBe(
      'Episode 4 of Frieren is running'
    );
    expect(conflictMessage({ episode_number: null, series_title: 'Spirited Away' })).toBe(
      'Spirited Away is running'
    );
  });

  it('detects completed watches for both clocked and quick-logged sessions', () => {
    expect(isCompletedWatch({ episode_number: 28 }, seasonRelease())).toBe(true);
    expect(isCompletedWatch({ episode_number: 14 }, seasonRelease())).toBe(false);
    expect(isCompletedWatch({ episode_number: 28 }, seasonRelease({ status: 'WATCHING' }))).toBe(false);
    expect(isCompletedWatch({ episode_number: null }, movieRelease())).toBe(true);
    expect(isCompletedWatch({ episode_number: null }, movieRelease({ status: 'WATCHING' }))).toBe(false);
    expect(isCompletedWatch({ episode_number: 28 }, undefined)).toBe(false);
  });
});
