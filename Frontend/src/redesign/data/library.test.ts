import { describe, expect, it } from 'vitest';
import type { Movie, Season, Series } from '../api/types';
import { coverOf, episodeLine, inProgress, nextEpisode, progressOf, releaseName, releasesOf } from './library';

function season(overrides: Partial<Season> = {}): Season {
  return {
    id: 1,
    series: 1,
    title: 'Season 1',
    season_number: 1,
    status: 'WATCHING',
    progress: 14,
    total_episodes: 28,
    rating: null,
    notes: null,
    finish_date: null,
    episode_notes: [],
    cover_image: null,
    image_url: null,
    ...overrides,
  };
}

function movie(overrides: Partial<Movie> = {}): Movie {
  return {
    id: 9,
    series: 1,
    title: 'The Movie',
    status: 'PLAN_TO_WATCH',
    progress_minutes: 0,
    total_minutes: 120,
    rating: null,
    notes: null,
    cover_image: null,
    image_url: null,
    ...overrides,
  };
}

function series(overrides: Partial<Series> = {}): Series {
  return {
    id: 1,
    title: 'Frieren',
    japanese_title: null,
    romaji_title: null,
    cover_image: null,
    image_url: null,
    genres: [],
    seasons: [season()],
    movies: [],
    favorite_characters: [],
    ...overrides,
  };
}

describe('library helpers', () => {
  it('orders seasons by number, then movies', () => {
    const show = series({
      seasons: [season({ id: 2, season_number: 2 }), season({ id: 1, season_number: 1 })],
      movies: [movie()],
    });
    expect(releasesOf(show).map((r) => (r.type === 'season' ? r.season.id : `m${r.movie.id}`))).toEqual([1, 2, 'm9']);
  });

  it('finds the next episode and stops after the last', () => {
    expect(nextEpisode(season({ progress: 14 }))).toBe(15);
    expect(nextEpisode(season({ progress: 28 }))).toBeNull();
    expect(nextEpisode(season({ progress: 3, total_episodes: null }))).toBe(4);
  });

  it('describes the next episode', () => {
    const [release] = releasesOf(series());
    expect(episodeLine(release)).toBe('Episode 15 of 28');
    expect(progressOf(release)).toBe(0.5);
  });

  it('names the season only when a show has more than one release', () => {
    expect(releaseName(releasesOf(series())[0])).toBe('Frieren');
    const two = series({ seasons: [season(), season({ id: 2, season_number: 2, title: 'Season 2' })] });
    expect(releaseName(releasesOf(two)[1])).toBe('Frieren · Season 2');
  });

  it('keeps only releases marked Watching', () => {
    const shows = [series(), series({ id: 2, seasons: [season({ status: 'COMPLETED' })] })];
    expect(inProgress(shows)).toHaveLength(1);
  });

  it('prefers the chosen show cover over a season image', () => {
    const show = series({ image_url: 'show.jpg', seasons: [season({ image_url: 'season.jpg' })] });
    expect(coverOf(show)).toBe('show.jpg');
    expect(coverOf(series({ seasons: [season({ image_url: 'season.jpg' })] }))).toBe('season.jpg');
  });
});
