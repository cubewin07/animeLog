import { describe, expect, it } from 'vitest';
import type { Season, Series } from '../api/types';
import { captureTarget } from './captureContext';

function makeSeason(overrides: Partial<Season> = {}): Season {
  return {
    id: 1,
    series: 1,
    title: 'Season 1',
    season_number: 1,
    status: 'WATCHING',
    progress: 5,
    total_episodes: 24,
    rating: null,
    notes: null,
    expectation: null,
    context: null,
    start_date: '2026-01-01',
    finish_date: null,
    created_at: '2026-01-01T00:00:00Z',
    episode_notes: [],
    cover_image: null,
    image_url: null,
    ...overrides,
  };
}

function makeSeries(id: number, title: string, seasons: Season[]): Series {
  return {
    id,
    title,
    japanese_title: null,
    romaji_title: null,
    cover_image: null,
    image_url: null,
    genres: [],
    seasons,
    movies: [],
    favorite_characters: [],
  };
}

describe('captureTarget', () => {
  it('picks the watching season (else latest) on /show/:id routes with current progress', () => {
    const show = makeSeries(7, 'Frieren', [
      makeSeason({ id: 70, series: 7, season_number: 1, status: 'WATCHING', progress: 14 }),
      makeSeason({ id: 71, series: 7, season_number: 2, status: 'COMPLETED', progress: 12 }),
    ]);
    expect(captureTarget('/show/7/moments', { currentShow: show })).toEqual({
      seriesId: 7,
      seriesTitle: 'Frieren',
      seasonId: 70,
      episodeNumber: 14,
    });

    const completedShow = makeSeries(8, 'Mushishi', [
      makeSeason({ id: 80, series: 8, season_number: 1, status: 'COMPLETED', progress: 26 }),
      makeSeason({ id: 81, series: 8, season_number: 2, status: 'COMPLETED', progress: 0 }),
    ]);
    expect(captureTarget('/show/8', { seriesList: [completedShow] })).toEqual({
      seriesId: 8,
      seriesTitle: 'Mushishi',
      seasonId: 81,
    });

    expect(captureTarget('/show/999', { seriesList: [show] })).toBeNull();
  });

  it('resolves the character show and name on /character/:id routes', () => {
    const show = makeSeries(7, 'Frieren', [
      makeSeason({ id: 70, series: 7, season_number: 1, status: 'WATCHING', progress: 9 }),
    ]);
    const character = { id: 12, series: 7, series_title: 'Frieren', name: 'Himmel' };

    expect(captureTarget('/character/12/gallery', { currentCharacter: character, seriesList: [show] })).toEqual({
      seriesId: 7,
      seriesTitle: 'Frieren',
      seasonId: 70,
      episodeNumber: 9,
      who: 'Himmel',
    });

    expect(captureTarget('/character/12', { currentCharacter: character })).toEqual({
      seriesId: 7,
      seriesTitle: 'Frieren',
      who: 'Himmel',
    });

    expect(captureTarget('/character/999', { seriesList: [show] })).toBeNull();
  });

  it('falls back to the most recently active Watching season elsewhere, or null when idle', () => {
    const older = makeSeries(1, 'Older Show', [
      makeSeason({
        id: 10,
        series: 1,
        status: 'WATCHING',
        progress: 4,
        created_at: '2026-01-01T00:00:00Z',
      }),
    ]);
    const active = makeSeries(2, 'Active Show', [
      makeSeason({
        id: 20,
        series: 2,
        status: 'WATCHING',
        progress: 11,
        created_at: '2026-01-02T00:00:00Z',
        episode_notes: [
          {
            id: 5,
            season: 20,
            episode_number: 11,
            episode_title: null,
            note: 'Great scene',
            rating: 9,
            created_at: '2026-06-01T20:00:00Z',
          },
        ],
      }),
    ]);
    const finished = makeSeries(3, 'Done Show', [
      makeSeason({
        id: 30,
        series: 3,
        status: 'COMPLETED',
        progress: 12,
        created_at: '2026-12-01T00:00:00Z',
      }),
    ]);

    expect(captureTarget('/library', { seriesList: [older, active, finished] })).toEqual({
      seriesId: 2,
      seriesTitle: 'Active Show',
      seasonId: 20,
      episodeNumber: 11,
    });

    expect(captureTarget('/', { seriesList: [finished] })).toBeNull();
    expect(captureTarget('/notes', {})).toBeNull();
  });
});
