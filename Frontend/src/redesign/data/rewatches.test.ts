import { describe, expect, it } from 'vitest';
import type { Movie, Rewatch, Season, Series } from '../api/types';
import { originalForRewatch, rewatchTargetPayload, rewatchedRelease } from './rewatches';

const season: Season = {
  id: 3,
  series: 1,
  title: 'Season 3',
  season_number: 3,
  status: 'COMPLETED',
  progress: 22,
  total_episodes: 22,
  rating: 10,
  notes: "Erwin's charge.",
  expectation: null,
  context: null,
  start_date: '2023-03-01',
  finish_date: '2023-03-20',
  created_at: '2023-03-01T00:00:00Z',
  episode_notes: [],
  cover_image: null,
  image_url: null,
};

const movie: Movie = {
  id: 7,
  series: 1,
  title: 'The Final Chapters',
  status: 'COMPLETED',
  progress_minutes: 90,
  total_minutes: 90,
  rating: 9,
  notes: 'Nothing left unsaid.',
  expectation: null,
  context: null,
  start_date: '2024-03-01',
  finish_date: '2024-03-10',
  created_at: '2024-03-01T00:00:00Z',
  cover_image: null,
  image_url: null,
};

const series: Series = {
  id: 1,
  title: 'Attack on Titan',
  japanese_title: null,
  romaji_title: null,
  cover_image: null,
  image_url: null,
  genres: [],
  seasons: [season],
  movies: [movie],
  favorite_characters: [],
};

const baseRewatch: Rewatch = {
  id: 10,
  target_type: 'season',
  target_id: 3,
  start_date: '2026-08-01',
  finish_date: '2026-08-15',
  rating: 10,
  notes: 'Hits harder knowing the ending.',
        context: null,
};

describe('originalForRewatch', () => {
  it('pairs a season rewatch with that season original date, score and note', () => {
    expect(originalForRewatch(baseRewatch, series)).toEqual({
      title: 'Season 3',
      date: '2023-03-20',
      rating: 10,
      notes: "Erwin's charge.",
    });
  });

  it('pairs a movie rewatch with that movie original date, score and note', () => {
    expect(
      originalForRewatch({ ...baseRewatch, target_type: 'movie', target_id: 7, season_id: null, movie_id: 7 }, series)
    ).toEqual({
      title: 'The Final Chapters',
      date: '2024-03-10',
      rating: 9,
      notes: 'Nothing left unsaid.',
    });
  });

  it('falls back to series average and first release for series-level rewatches', () => {
    expect(
      originalForRewatch({ ...baseRewatch, target_type: 'series', target_id: 1 }, series)
    ).toEqual({
      title: 'Attack on Titan',
      date: '2023-03-20',
      rating: 9.5,
      notes: "Erwin's charge.",
    });
  });
});

describe('an episode rewatch', () => {
  const note = { id: 1, season: 3, episode_number: 4, episode_title: null, note: 'The wall.', rating: 8, created_at: '2023-01-05T09:00:00Z' };
  const again = { ...baseRewatch, episode_number: 4 };

  it('is compared with that episode, not the season', () => {
    const noted = { ...series, seasons: [{ ...season, episode_notes: [note] }] };
    expect(originalForRewatch(again, noted)).toEqual({
      title: 'Season 3 · Episode 4',
      date: note.created_at,
      rating: 8,
      notes: 'The wall.',
    });
    expect(originalForRewatch(again, series)).toMatchObject({ rating: null, notes: null });
  });

  it('knows which release and episode it is of', () => {
    expect(rewatchedRelease(again)).toEqual({ type: 'season', id: 3, episode: 4 });
    expect(rewatchedRelease({ ...baseRewatch, target_type: 'movie', target_id: 7 })).toEqual({ type: 'movie', id: 7, episode: null });
    expect(rewatchedRelease({ ...baseRewatch, target_type: 'series', target_id: 1 })).toBeNull();
  });
});

describe('rewatchTargetPayload', () => {
  it('builds target_type and target_id from a Release', () => {
    expect(rewatchTargetPayload({ type: 'season', series, season })).toEqual({ target_type: 'season', target_id: 3 });
    expect(rewatchTargetPayload({ type: 'movie', series, movie })).toEqual({ target_type: 'movie', target_id: 7 });
  });
});
