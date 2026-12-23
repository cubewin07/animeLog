import { describe, expect, it } from 'vitest';
import type { Season, Series } from '../api/types';
import type { Release } from '../data/library';
import { ACTION_PLACES, highlight, toActions, toOptions } from './searchModel';

function makeSeason(overrides: Partial<Season> = {}): Season {
  return {
    id: 10,
    series: 1,
    title: 'Season 1',
    season_number: 1,
    status: 'WATCHING',
    progress: 14,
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
  };
}

function makeWatchingRelease(id: number, title: string, seasonOverrides: Partial<Season> = {}): Release {
  const season = makeSeason({ id: id * 10, series: id, ...seasonOverrides });
  const series: Series = {
    id,
    title,
    japanese_title: null,
    romaji_title: null,
    cover_image: null,
    image_url: null,
    genres: [],
    seasons: [season],
    movies: [],
    favorite_characters: [],
  };
  return { type: 'season', series, season };
}

describe('highlight', () => {
  it('marks every match, ignoring case', () => {
    expect(highlight("Himmel's statue for himmel", 'HIMMEL')).toEqual([
      { text: 'Himmel', match: true },
      { text: "'s statue for ", match: false },
      { text: 'himmel', match: true },
    ]);
  });

  it('leaves text alone without a query or a match', () => {
    expect(highlight('Frieren', '  ')).toEqual([{ text: 'Frieren', match: false }]);
    expect(highlight('Frieren', 'okabe')).toEqual([{ text: 'Frieren', match: false }]);
  });
});

describe('toOptions', () => {
  it('lists groups in order with where each result opens', () => {
    const options = toOptions({
      q: 'f',
      shows: [{ id: 1, title: 'Frieren', subtitle: '葬送のフリーレン', image_url: null }],
      characters: [{ id: 2, name: 'Fern', series: { id: 1, title: 'Frieren' }, image_url: null }],
      moments: [
        { id: 3, kind: 'LINE', text: 'Hi', series: { id: 1, title: 'Frieren' }, episode_number: 4, image_url: null },
      ],
      notes: [
        { type: 'episode', id: 4, series: { id: 1, title: 'Frieren' }, title: 'Season 1 · Ep 1', snippet: 'f', image_url: null },
      ],
    });
    expect(options.map((o) => [o.group, o.href])).toEqual([
      ['Shows', '/show/1'],
      ['Characters', '/character/2'],
      ['Moments', '/show/1/moments?moment=3'],
      ['Journal', '/show/1'],
    ]);
    expect(options[2].detail).toBe('Frieren · Ep 4');
  });
});

describe('toActions', () => {
  it('puts Open <Show> first when a typed query matches a watching show', () => {
    const watching = [
      makeWatchingRelease(1, 'Frieren', { id: 10, progress: 14, total_episodes: 28 }),
      makeWatchingRelease(2, 'Vinland Saga', { id: 20, progress: 3, total_episodes: 24 }),
    ];

    const actions = toActions('FRIE', { watching });
    expect(actions.every((a) => a.group === 'Actions')).toBe(true);
    expect(actions.map((a) => a.title)).toEqual([
      'Open Frieren',
      'Log Frieren episode 15',
      'Watch Frieren episode 15 with the clock',
      'Add a scene to Frieren',
      'Add a line to Frieren',
      'Add a character moment to Frieren',
    ]);
    expect(actions[0].href).toBe('/show/1');
    expect(actions[1].action).toEqual({
      type: 'log',
      seriesId: 1,
      seriesTitle: 'Frieren',
      seasonId: 10,
      episodeNumber: 15,
    });
    expect(actions[2].action).toEqual({
      type: 'watch',
      seasonId: 10,
      episodeNumber: 15,
    });
    expect(actions[4].action).toEqual({
      type: 'moment',
      kind: 'LINE',
      seriesId: 1,
      seriesTitle: 'Frieren',
      seasonId: 10,
      episodeNumber: 14,
    });
  });

  it('keeps Log first when the input is empty and includes routed places', () => {
    const watching = [makeWatchingRelease(1, 'Frieren', { id: 10, progress: 14, total_episodes: 28 })];

    const fromWatching = toActions('', { watching });
    expect(fromWatching.map((a) => a.title)).toEqual([
      'Log Frieren episode 15',
      'Watch Frieren episode 15 with the clock',
      'Add a scene to Frieren',
      'Add a line to Frieren',
      'Add a character moment to Frieren',
      'Open Frieren',
      ...ACTION_PLACES.map((p) => `Go to ${p.label}`),
    ]);

    const completedTarget = {
      seriesId: 9,
      seriesTitle: 'Mushishi',
      seasonId: 90,
      episodeNumber: 26,
      who: 'Ginko',
    };
    const fromRoute = toActions('   ', { watching, activeTarget: completedTarget });
    expect(fromRoute.map((a) => a.title)).toEqual([
      'Add a scene to Mushishi',
      'Add a line to Mushishi',
      'Add a character moment to Mushishi',
      'Open Mushishi',
      ...ACTION_PLACES.map((p) => `Go to ${p.label}`),
    ]);
    expect(fromRoute[1].action).toMatchObject({ type: 'moment', kind: 'LINE', who: 'Ginko' });

    const noActive = toActions('', { watching, activeTarget: null });
    expect(noActive.map((a) => a.title)).toEqual(ACTION_PLACES.map((p) => `Go to ${p.label}`));
  });

  it('matches routed place names (including Me, Journal, Settings) and returns [] for unmatched queries', () => {
    const watching = [makeWatchingRelease(1, 'Frieren')];

    expect(toActions('set', { watching }).map((a) => a.title)).toEqual(['Go to Settings']);
    expect(toActions('me', { watching }).map((a) => a.title)).toEqual(['Go to Me']);
    expect(toActions('jour', { watching }).map((a) => a.title)).toEqual(['Go to Journal']);
    expect(toActions('cowboy', { watching })).toEqual([]);
    expect(toActions('go to jour', { watching }).map((a) => a.title)).toEqual(['Go to Journal']);
    expect(toActions('log frie', { watching }).map((a) => a.title)).toEqual([
      expect.stringMatching(/^Log Frieren.* episode \d+$/),
    ]);
    expect(toActions('log cowboy', { watching })).toEqual([]);
  });

  it('deduplicates Open and moment actions when a show has multiple watching seasons', () => {
    const s1 = makeSeason({ id: 11, series: 1, title: 'Season 1', season_number: 1, progress: 10 });
    const s2 = makeSeason({ id: 12, series: 1, title: 'Season 2', season_number: 2, progress: 2 });
    const series: Series = {
      id: 1,
      title: 'Frieren',
      japanese_title: null,
      romaji_title: null,
      cover_image: null,
      image_url: null,
      genres: [],
      seasons: [s1, s2],
      movies: [],
      favorite_characters: [],
    };
    const watching: Release[] = [
      { type: 'season', series, season: s1 },
      { type: 'season', series, season: s2 },
    ];

    const titles = toActions('frieren', { watching, places: [] }).map((a) => a.title);
    expect(titles).toEqual([
      'Open Frieren',
      'Log Frieren episode 11',
      'Watch Frieren episode 11 with the clock',
      'Add a scene to Frieren',
      'Add a line to Frieren',
      'Add a character moment to Frieren',
      'Log Frieren episode 3',
      'Watch Frieren episode 3 with the clock',
    ]);
  });
});
