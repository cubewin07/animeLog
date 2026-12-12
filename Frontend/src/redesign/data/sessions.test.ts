import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/http';
import type { AmendedSession, LoggedSession, UnloggedRelease, WatchSession } from '../api/types';
import { amendSession, logEpisode, openSessionOf, unlogSession } from './sessions';
import { load, peek, resetCache, subscribe } from './store';

function makeSession(overrides: Partial<LoggedSession> = {}): LoggedSession {
  return {
    id: 42,
    uuid: 'uuid-42',
    season: 7,
    movie: null,
    series: 3,
    series_title: 'Frieren',
    release_title: 'Season 1',
    cover_url: null,
    episode_number: 15,
    total_episodes: 28,
    started_at: '2026-12-11T08:00:00Z',
    running_since: null,
    elapsed_seconds: 0,
    is_running: false,
    finished_at: '2026-12-11T08:00:00Z',
    episode_score: null,
    thought: '',
    source: 'WEB',
    client_id: null,
    release_progress: 15,
    release_status: 'WATCHING',
    completed_release: false,
    episode_note: null,
    ...overrides,
  };
}

function mockFetch(status: number, body: unknown) {
  const fetchSpy = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  );
  vi.stubGlobal('fetch', fetchSpy);
  vi.stubGlobal('document', { cookie: '' });
  return fetchSpy;
}

describe('sessions client helpers', () => {
  beforeEach(() => {
    resetCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('logEpisode posts to /api/sessions/log/, refreshes invalidated slices, and caches the session', async () => {
    const logged = makeSession();
    const seriesFetcher = vi.fn().mockResolvedValue([]);
    const searchFetcher = vi.fn().mockResolvedValue({});
    const momentsFetcher = vi.fn().mockResolvedValue([]);
    const currentFetcher = vi.fn().mockResolvedValue(null);
    const otherFetcher = vi.fn().mockResolvedValue([]);

    await load('/series/', seriesFetcher);
    await load('/search/?q=fri', searchFetcher);
    await load('/moments/', momentsFetcher);
    await load('/sessions/current/', currentFetcher);
    await load('/rankings/anime/', otherFetcher);

    const stopSeries = subscribe('/series/', () => {});
    const stopCurrent = subscribe('/sessions/current/', () => {});
    const stopOther = subscribe('/rankings/anime/', () => {});

    const fetchSpy = mockFetch(201, logged);
    const result = await logEpisode({ season: 7, episode_number: 15 });

    expect(result).toEqual(logged);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/sessions/log/',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ season: 7, episode_number: 15 }),
      })
    );
    expect(peek<LoggedSession>('/sessions/42/').data).toEqual(logged);
    expect(seriesFetcher).toHaveBeenCalledTimes(2);
    expect(currentFetcher).toHaveBeenCalledTimes(2);
    expect(otherFetcher).toHaveBeenCalledTimes(1);

    await load('/search/?q=fri');
    await load('/moments/');
    expect(searchFetcher).toHaveBeenCalledTimes(2);
    expect(momentsFetcher).toHaveBeenCalledTimes(2);

    stopSeries();
    stopCurrent();
    stopOther();
  });

  it('amendSession patches /api/sessions/{id}/, caches the updated session, and invalidates', async () => {
    const amended: AmendedSession = {
      ...makeSession({ episode_score: 9, thought: 'Quiet and moving.', episode_note: 101 }),
    };
    const seriesFetcher = vi.fn().mockResolvedValue([]);
    await load('/series/', seriesFetcher);
    const stop = subscribe('/series/', () => {});

    const fetchSpy = mockFetch(200, amended);
    const result = await amendSession(42, { episode_score: 9, thought: 'Quiet and moving.' });

    expect(result).toEqual(amended);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/sessions/42/',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ episode_score: 9, thought: 'Quiet and moving.' }),
      })
    );
    expect(peek<AmendedSession>('/sessions/42/').data).toEqual(amended);
    expect(seriesFetcher).toHaveBeenCalledTimes(2);

    stop();
  });

  it('unlogSession posts to /api/sessions/{id}/unlog/ and invalidates session slices', async () => {
    const unlogged: UnloggedRelease = { release_progress: 14, release_status: 'WATCHING' };
    const seriesFetcher = vi.fn().mockResolvedValue([]);
    await load('/series/', seriesFetcher);
    const stop = subscribe('/series/', () => {});

    const fetchSpy = mockFetch(200, unlogged);
    const result = await unlogSession(42);

    expect(result).toEqual(unlogged);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/sessions/42/unlog/',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({}),
      })
    );
    expect(seriesFetcher).toHaveBeenCalledTimes(2);

    stop();
  });

  it('openSessionOf extracts open_session from 409 ApiError and returns null otherwise', () => {
    const open = makeSession({ id: 9, finished_at: null, is_running: true }) as WatchSession;
    expect(openSessionOf(new ApiError(409, 'Conflict', {}, { detail: 'Running', open_session: open }))).toEqual(open);
    expect(openSessionOf(new ApiError(400, 'Bad request', {}, { open_session: open }))).toBeNull();
    expect(openSessionOf(new ApiError(409, 'Conflict', {}, {}))).toBeNull();
    expect(openSessionOf(new Error('boom'))).toBeNull();
  });
});
