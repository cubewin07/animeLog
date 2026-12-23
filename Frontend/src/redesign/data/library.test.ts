import { describe, expect, it } from 'vitest';
import type { Movie, Season, Series } from '../api/types';
import {
  coverOf,
  episodeLine,
  rankingLine,
  filterAndSortShows,
  inProgress,
  lastWatchedAt,
  nextEpisode,
  parseLibraryFilter,
  parseLibrarySort,
  progressOf,
  releaseName,
  releasesOf,
  seasonLine,
  showScore,
  showStatus,
  statusCounts,
  STATUS_WORD,
} from './library';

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
    expectation: null,
    context: null,
    start_date: null,
    finish_date: null,
    created_at: '2026-01-01T00:00:00Z',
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

  it('sums up a show for its ranking row: your score, genres, episodes', () => {
    const show = series();
    expect(rankingLine({ ...show, genres: [{ id: 1, name: 'Fantasy' }, { id: 2, name: 'Drama' }] })).toBe(
      'Fantasy · Drama · 28 episodes'
    );
    expect(rankingLine({ ...show, genres: [], seasons: [{ ...show.seasons[0], rating: 9 }] })).toBe(
      '9/10 · 28 episodes'
    );
  });

  it('says how far you are, counting what you watched', () => {
    const [release] = releasesOf(series());
    expect(episodeLine(release)).toBe('14 of 28 watched');
    expect(episodeLine({ ...release, season: season({ progress: 0 }) } as typeof release)).toBe('Not started');
    expect(episodeLine({ ...release, season: season({ progress: 3, total_episodes: null }) } as typeof release)).toBe(
      '3 watched'
    );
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

describe('show summaries', () => {
  it('says where you are in the season you are watching', () => {
    expect(seasonLine(series())).toBe('Season 1 · Ep 14 of 28');
  });

  it('counts seasons, movies and episodes once finished', () => {
    const done = series({
      seasons: [
        season({ status: 'COMPLETED', total_episodes: 25 }),
        season({ id: 2, status: 'COMPLETED', total_episodes: 12 }),
      ],
      movies: [movie({ status: 'COMPLETED' })],
    });
    expect(seasonLine(done)).toBe('2 seasons · 1 movie · 37 episodes');
    expect(showStatus(done)).toBe('finished');
  });

  it('averages the scores you gave', () => {
    expect(showScore(series())).toBeNull();
    expect(showScore(series({ seasons: [season({ rating: 9 }), season({ id: 2, rating: 8 })] }))).toBe(8.5);
  });

  it('derives all five show statuses from releases (Watching first, else all Completed, else latest)', () => {
    expect(showStatus(series({ seasons: [] }))).toBe('plan_to_watch');
    expect(showStatus(series({ seasons: [season({ status: 'PLAN_TO_WATCH' })] }))).toBe('plan_to_watch');
    expect(showStatus(series({ seasons: [season({ status: 'ON_HOLD' })] }))).toBe('on_hold');
    expect(showStatus(series({ seasons: [season({ status: 'DROPPED' })] }))).toBe('dropped');
    expect(
      showStatus(
        series({
          seasons: [
            season({ id: 1, season_number: 1, status: 'COMPLETED' }),
            season({ id: 2, season_number: 2, status: 'ON_HOLD' }),
          ],
        })
      )
    ).toBe('on_hold');
    expect(
      showStatus(
        series({
          seasons: [
            season({ id: 1, season_number: 1, status: 'WATCHING' }),
            season({ id: 2, season_number: 2, status: 'PLAN_TO_WATCH' }),
          ],
        })
      )
    ).toBe('watching');
    expect(STATUS_WORD.plan_to_watch).toBe('Plan to watch');
    expect(STATUS_WORD.on_hold).toBe('On hold');
    expect(STATUS_WORD.dropped).toBe('Dropped');
  });

  it('parses filter and sort URL params and counts every status', () => {
    expect(parseLibraryFilter('on_hold')).toBe('on_hold');
    expect(parseLibraryFilter('planned')).toBe('plan_to_watch');
    expect(parseLibraryFilter('paused')).toBe('on_hold');
    expect(parseLibraryFilter('unknown')).toBe('all');
    expect(parseLibrarySort('recent')).toBe('recent');
    expect(parseLibrarySort('nope')).toBe('rank');

    const list = [
      series({ id: 1, seasons: [season({ status: 'WATCHING' })] }),
      series({ id: 2, seasons: [season({ status: 'PLAN_TO_WATCH' })] }),
      series({ id: 3, seasons: [season({ status: 'ON_HOLD' })] }),
      series({ id: 4, seasons: [season({ status: 'DROPPED' })] }),
      series({ id: 5, seasons: [season({ status: 'COMPLETED' })] }),
    ];
    expect(statusCounts(list)).toEqual({
      all: 5,
      watching: 1,
      plan_to_watch: 1,
      on_hold: 1,
      dropped: 1,
      finished: 1,
    });
  });

  it('filters and sorts shows by rank, score, last watched and title', () => {
    const a = series({
      id: 1,
      title: 'Alpha',
      seasons: [season({ status: 'COMPLETED', rating: 8, finish_date: '2026-01-10', created_at: '2026-01-01T00:00:00Z' })],
    });
    const b = series({
      id: 2,
      title: 'Beta',
      seasons: [season({ status: 'COMPLETED', rating: 10, finish_date: '2026-02-01', created_at: '2026-01-01T00:00:00Z' })],
    });
    const c = series({
      id: 3,
      title: 'Gamma',
      seasons: [season({ status: 'WATCHING', rating: 9, created_at: '2026-01-01T00:00:00Z' })],
    });
    const sessions = [
      { series: 3, started_at: '2026-03-01T10:00:00Z', finished_at: '2026-03-01T10:24:00Z' },
    ];
    const ranks = new Map<number, number>([
      [2, 1],
      [1, 2],
    ]);

    expect(lastWatchedAt(c, sessions)).toBe('2026-03-01T10:24:00Z');
    expect(filterAndSortShows([a, b, c], { filter: 'finished', sort: 'rank', ranks }).map((s) => s.id)).toEqual([2, 1]);
    expect(filterAndSortShows([a, b, c], { filter: 'all', sort: 'score', ranks }).map((s) => s.id)).toEqual([2, 3, 1]);
    expect(filterAndSortShows([a, b, c], { filter: 'all', sort: 'recent', ranks, sessions }).map((s) => s.id)).toEqual([
      3, 2, 1,
    ]);
    expect(filterAndSortShows([c, b, a], { filter: 'all', sort: 'az', ranks }).map((s) => s.id)).toEqual([1, 2, 3]);
  });
});
