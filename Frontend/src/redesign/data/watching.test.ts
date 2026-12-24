import { describe, expect, it } from 'vitest';
import type { EpisodeNote, JournalEntry, Moment, Movie, Season, Series } from '../api/types';
import type { ActivityEvent } from './progression/journal';
import {
  DROPPED,
  ON_HOLD,
  episodeTicks,
  toGoLine,
  lastThought,
  countPlanned,
  daysAgoIso,
  formatRelativeAge,
  journalAttribution,
  journalKindLabel,
  pickJournalEntry,
  releaseSubtitle,
  releasesByStatus,
  todayIsoDate,
  upNext,
  upNextMeta,
  watchingGroups,
  weeklyCounts,
  weeklySummary,
} from './watching';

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
    expectation: null,
    context: null,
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
    expectation: null,
    context: null,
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
    expect(daysAgoIso(7, new Date(2026, 5, 15, 12, 0))).toBe('2026-06-08');
  });
});

function makeEvent(overrides: Partial<ActivityEvent> = {}): ActivityEvent {
  return {
    id: 1,
    kind: 'EPISODE_PROGRESS',
    target_type: 'season',
    target_id: 10,
    title: 'Frieren · Season 1',
    delta: 1,
    backfilled: false,
    created_at: '2026-06-14T10:00:00Z',
    ...overrides,
  };
}

function makeMoment(id: number, createdAt: string): Moment {
  return {
    id,
    uuid: `u-${id}`,
    kind: 'SCENE',
    series: 1,
    series_title: 'Frieren',
    season: 10,
    movie: null,
    episode_number: 1,
    timestamp_seconds: null,
    text: 'Scene',
    why: '',
    characters: [],
    images: [],
    rank: null,
    source: 'MANUAL',
    client_id: null,
    created_at: createdAt,
    updated_at: createdAt,
  };
}

describe('weeklyCounts and weeklySummary', () => {
  const now = new Date('2026-06-15T12:00:00Z');

  it('formats all non-zero counts over the last 7 days', () => {
    const activity: ActivityEvent[] = [
      makeEvent({ id: 1, kind: 'EPISODE_PROGRESS', delta: 4, created_at: '2026-06-14T10:00:00Z' }),
      makeEvent({ id: 2, kind: 'NOTE_WRITTEN', delta: 1, created_at: '2026-06-13T10:00:00Z' }),
      makeEvent({ id: 3, kind: 'EPISODE_PROGRESS', delta: 5, backfilled: true, created_at: '2026-06-14T10:00:00Z' }),
      makeEvent({ id: 4, kind: 'EPISODE_PROGRESS', delta: 9, created_at: '2026-06-01T10:00:00Z' }),
    ];
    const moments: Moment[] = [
      makeMoment(1, '2026-06-14T08:00:00Z'),
      makeMoment(2, '2026-06-12T08:00:00Z'),
      makeMoment(3, '2026-06-08T12:00:00Z'),
      makeMoment(4, '2026-06-08T11:59:59Z'),
    ];

    expect(weeklyCounts({ activity, moments, now })).toEqual({ episodes: 4, moments: 3, thoughts: 1 });
    expect(weeklySummary({ activity, moments, now })).toBe(
      'This week: 4 episodes, 3 moments saved, 1 thought written.'
    );
  });

  it('omits zero parts, handles singulars, clamps undo deltas, and returns null when empty', () => {
    expect(
      weeklySummary({
        activity: [makeEvent({ kind: 'EPISODE_PROGRESS', delta: 1, created_at: '2026-06-15T10:00:00Z' })],
        moments: [],
        now,
      })
    ).toBe('This week: 1 episode.');

    expect(
      weeklySummary({
        activity: [
          makeEvent({ id: 1, kind: 'EPISODE_PROGRESS', delta: 1, created_at: '2026-06-15T10:00:00Z' }),
          makeEvent({ id: 2, kind: 'EPISODE_PROGRESS', delta: -1, created_at: '2026-06-15T10:01:00Z' }),
        ],
        moments: [],
        now,
      })
    ).toBeNull();

    expect(weeklySummary({ activity: [], moments: [], now })).toBeNull();
  });
});

function makeJournalEntry(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: 'lesson-1',
    kind: 'lesson',
    text: 'You have no enemies.',
    date: '2026-03-10',
    rating: 9,
    series: { id: 1, title: 'Vinland Saga', japanese_title: null, cover_url: null },
    release: { type: 'season', id: 10, title: 'Season 1' },
    episode_number: null,
    moment: null,
    character: null,
    ...overrides,
  };
}

describe('journal resurfacing helpers', () => {
  const today = new Date(2026, 5, 15); // 2026-06-15

  it('skips null-date entries and passes series.id to pickResurfaced', () => {
    const entries: JournalEntry[] = [
      makeJournalEntry({ id: 'no-date', date: null, series: { id: 2, title: 'Frieren', japanese_title: null, cover_url: null } }),
      makeJournalEntry({ id: 'recent', date: '2026-06-01', series: { id: 2, title: 'Frieren', japanese_title: null, cover_url: null } }),
      makeJournalEntry({ id: 'old-frieren', date: '2026-04-01', series: { id: 2, title: 'Frieren', japanese_title: null, cover_url: null } }),
      makeJournalEntry({ id: 'old-other', date: '2026-02-01', series: { id: 3, title: 'Mushishi', japanese_title: null, cover_url: null } }),
    ];

    expect(pickJournalEntry(entries, today, 2)?.id).toBe('old-frieren');
    expect(pickJournalEntry([entries[0], entries[1]], today, 2)).toBeNull();
  });

  it('formats kind labels, attributions, and relative ages', () => {
    const lesson = makeJournalEntry();
    expect(journalKindLabel(lesson)).toEqual({ label: 'Lesson', tone: 'line' });
    expect(journalAttribution(lesson)).toBe('Vinland Saga, Season 1');

    const line = makeJournalEntry({
      kind: 'moment',
      episode_number: 24,
      series: { id: 4, title: 'Steins;Gate', japanese_title: null, cover_url: null },
      release: null,
      moment: { id: 9, kind: 'LINE', text: 'El Psy Kongroo.', timestamp_seconds: null, image_url: null },
      character: { id: 5, name: 'Rintaro Okabe', image_url: null },
    });
    expect(journalKindLabel(line)).toEqual({ label: 'Line · Rintaro Okabe', tone: 'line' });
    expect(journalAttribution(line)).toBe('Steins;Gate · Episode 24');

    expect(formatRelativeAge('2025-06-15', today)).toBe('1 year ago');
    expect(formatRelativeAge('2026-03-10', today)).toBe('3 months ago');
  });
});

describe('episodeTicks and toGoLine', () => {
  const seasonRelease = (progress: number, total: number | null) => {
    const season = makeSeason({ progress, total_episodes: total });
    const series = makeSeries(1, 'Frieren', [season]);
    return { type: 'season' as const, season, series };
  };

  it('marks watched episodes and stops at the total', () => {
    expect(episodeTicks(seasonRelease(2, 4))).toEqual([true, true, false, false]);
    expect(toGoLine(seasonRelease(14, 28))).toBe('14 to go');
  });

  it('gives no strip for an unknown or very long season', () => {
    expect(episodeTicks(seasonRelease(3, null))).toBeNull();
    expect(episodeTicks(seasonRelease(3, 61))).toBeNull();
    expect(toGoLine(seasonRelease(3, null))).toBeNull();
  });

  it('says nothing to go when the season is done', () => {
    expect(toGoLine(seasonRelease(12, 12))).toBeNull();
  });
});

describe('lastThought', () => {
  const note = (episode_number: number, text: string): EpisodeNote => ({
    id: episode_number,
    season: 1,
    episode_number,
    episode_title: null,
    note: text,
    rating: null,
    created_at: '2026-08-01T00:00:00Z',
  });
  const release = (progress: number, notes: EpisodeNote[]) => {
    const season = { ...makeSeason({ progress, total_episodes: 28 }), episode_notes: notes };
    return { type: 'season' as const, season, series: makeSeries(1, 'Frieren', [season]) };
  };

  it('is the thought on the latest watched episode that has one', () => {
    const notes = [note(3, 'Early.'), note(8, 'Aura.'), note(12, ''), note(20, 'Not watched yet?')];
    expect(lastThought(release(17, notes))?.episode_number).toBe(8);
  });

  it('is nothing when no watched episode has a thought, or for a movie', () => {
    expect(lastThought(release(17, [note(20, 'Later.')]))).toBeNull();
    expect(lastThought(release(0, []))).toBeNull();
  });
});

describe('watchingGroups', () => {
  it('splits WATCHING releases into active, justStarted, and allWatched', () => {
    const list: Series[] = [
      makeSeries(1, 'Frieren', [makeSeason({ id: 1, status: 'WATCHING', progress: 14, total_episodes: 28 })]),
      makeSeries(2, 'Mushishi', [makeSeason({ id: 2, status: 'WATCHING', progress: 1, total_episodes: 26 })]),
      makeSeries(3, 'New Show', [makeSeason({ id: 3, status: 'WATCHING', progress: 0, total_episodes: 12 })]),
      makeSeries(4, 'Tokyo Ghoul', [makeSeason({ id: 4, status: 'WATCHING', progress: 12, total_episodes: 12 })]),
      makeSeries(5, 'Your Name', [], [makeMovie({ id: 5, status: 'WATCHING', progress_minutes: 45, total_minutes: 106 })]),
      makeSeries(6, 'Unstarted Movie', [], [makeMovie({ id: 6, status: 'WATCHING', progress_minutes: 0, total_minutes: 90 })]),
      makeSeries(7, 'Paused Show', [makeSeason({ id: 7, status: 'ON_HOLD', progress: 4, total_episodes: 12 })]),
    ];

    const groups = watchingGroups(list);
    expect(groups.active.map((r) => r.series.title)).toEqual(['Frieren', 'Your Name']);
    expect(groups.justStarted.map((r) => r.series.title)).toEqual(['Mushishi', 'Unstarted Movie', 'New Show']);
    expect(groups.allWatched.map((r) => r.series.title)).toEqual(['Tokyo Ghoul']);
  });

  it('promotes a release with an open watch session to the front of active', () => {
    const list: Series[] = [
      makeSeries(1, 'Frieren', [makeSeason({ id: 1, status: 'WATCHING', progress: 20, total_episodes: 28 })]),
      makeSeries(2, 'Mushishi', [makeSeason({ id: 2, status: 'WATCHING', progress: 1, total_episodes: 26 })]),
    ];

    const groups = watchingGroups(list, {
      id: 99,
      uuid: 'u-99',
      season: 2,
      movie: null,
      series: 2,
      series_title: 'Mushishi',
      release_title: 'Season 1',
      cover_url: null,
      episode_number: 2,
      total_episodes: 26,
      started_at: '2026-08-01T10:00:00Z',
      running_since: '2026-08-01T10:00:00Z',
      elapsed_seconds: 0,
      is_running: true,
      finished_at: null,
      episode_score: null,
      thought: '',
      source: 'MANUAL',
      client_id: null,
    });

    expect(groups.active.map((r) => r.series.title)).toEqual(['Mushishi', 'Frieren']);
    expect(groups.justStarted).toEqual([]);
  });
});

describe('watchingGroups order', () => {
  const watching = (id: number, progress: number) =>
    makeSeries(id, `Show ${id}`, [makeSeason({ id, series: id, status: 'WATCHING', progress, total_episodes: 12 })]);
  const sitting = (season: number, finished_at: string) => ({
    season,
    movie: null,
    started_at: finished_at,
    finished_at,
  });

  it('puts what you sat down with last first, then the nearest to done', () => {
    const list = [watching(1, 11), watching(2, 3), watching(3, 5), watching(4, 9)];
    const groups = watchingGroups(list, null, [
      sitting(2, '2026-12-20T10:00:00Z'),
      sitting(3, '2026-12-21T10:00:00Z'),
      sitting(2, '2026-12-01T10:00:00Z'),
    ]);
    expect(groups.active.map((r) => r.series.id)).toEqual([3, 2, 1, 4]);
  });
});

describe('releasesByStatus', () => {
  it('filters releases by status and orders newest first', () => {
    const list: Series[] = [
      makeSeries(1, 'Paused A', [makeSeason({ id: 1, status: ON_HOLD, start_date: '2026-01-10' })]),
      makeSeries(2, 'Paused B', [makeSeason({ id: 2, status: ON_HOLD, start_date: '2026-05-10' })]),
      makeSeries(3, 'Dropped A', [makeSeason({ id: 3, status: DROPPED, created_at: '2026-03-01T00:00:00Z' })]),
      makeSeries(4, 'Finished A', [makeSeason({ id: 4, status: 'COMPLETED', finish_date: '2026-07-20' })]),
      makeSeries(5, 'Finished B', [makeSeason({ id: 5, status: 'COMPLETED', finish_date: '2026-09-02' })]),
    ];

    expect(releasesByStatus(list, ON_HOLD).map((r) => r.series.title)).toEqual(['Paused B', 'Paused A']);
    expect(releasesByStatus(list, DROPPED).map((r) => r.series.title)).toEqual(['Dropped A']);
    expect(releasesByStatus(list, 'COMPLETED').map((r) => r.series.title)).toEqual(['Finished B', 'Finished A']);
  });
});

describe('releaseSubtitle', () => {
  it('omits subtitle for single-release shows and strips redundant series-title prefixes', () => {
    const single = makeSeries(1, 'Frieren', [makeSeason({ id: 1, title: 'Season 1' })]);
    expect(releaseSubtitle({ type: 'season', series: single, season: single.seasons[0] })).toBeNull();

    const multi = makeSeries(2, 'I Got a Cheat Skill', [
      makeSeason({ id: 2, title: 'I Got a Cheat Skill: Real World' }),
      makeSeason({ id: 3, title: 'Season 2' }),
    ]);
    expect(releaseSubtitle({ type: 'season', series: multi, season: multi.seasons[0] })).toBe('Real World');
    expect(releaseSubtitle({ type: 'season', series: multi, season: multi.seasons[1] })).toBe('Season 2');
  });

  it('names a later season even when it is the only one logged', () => {
    const later = makeSeries(3, 'Vinland Saga', [makeSeason({ id: 4, title: 'Season 2', season_number: 2 })]);
    expect(releaseSubtitle({ type: 'season', series: later, season: later.seasons[0] })).toBe('Season 2');
  });
});
