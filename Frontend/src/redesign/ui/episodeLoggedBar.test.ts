import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LoggedSession } from '../api/types';
import { EpisodeLoggedBar } from './EpisodeLoggedBar';

function makeLoggedSession(overrides: Partial<LoggedSession> = {}): LoggedSession {
  return {
    id: 1,
    uuid: 'u-1',
    season: 10,
    movie: null,
    series: 5,
    series_title: 'Frieren',
    release_title: 'Season 1',
    cover_url: null,
    episode_number: 14,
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
    release_progress: 14,
    release_status: 'WATCHING',
    completed_release: false,
    episode_note: null,
    ...overrides,
  };
}

describe('EpisodeLoggedBar', () => {
  it('renders as a labelled region with controls, polite live status, and dismiss button', () => {
    const html = renderToStaticMarkup(
      createElement(EpisodeLoggedBar, {
        session: makeLoggedSession(),
        onUndone: () => {},
        onAddMoment: () => {},
        onDismiss: () => {},
      })
    );

    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Episode 14 logged"');
    expect(html).toMatch(/role="group" aria-labelledby="([^"]+)"><span id="\1" class="logged-bar-label">Score</);
    expect(html).toContain('placeholder="One thought (optional)"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('+ Scene');
    expect(html).toContain('+ Line');
    expect(html).toContain('+ Character');
    expect(html).toContain('Undo');
    expect(html).toContain('aria-label="Dismiss"');
  });

  it('labels movie sessions as Movie logged', () => {
    const html = renderToStaticMarkup(
      createElement(EpisodeLoggedBar, {
        session: makeLoggedSession({ season: null, movie: 3, episode_number: null, total_episodes: null }),
        onUndone: () => {},
        onAddMoment: () => {},
        onDismiss: () => {},
      })
    );

    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Movie logged"');
  });
});
