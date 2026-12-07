import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, paths } from '../api/endpoints';
import { ApiError, describeError } from '../api/http';
import type { WatchSession } from '../api/types';
import { useToast } from '../ui/Toast';
import { invalidate, setData } from './store';

/** Seconds on the episode clock, ticking once a second while it runs. */
export function useClock(session: WatchSession | null | undefined): number {
  // elapsed_seconds was true when the response was made; count on from then.
  const base = useMemo(
    () => (session ? { seconds: session.elapsed_seconds, at: Date.now(), running: session.is_running } : null),
    [session]
  );
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!base?.running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [base]);

  if (!base) return 0;
  if (!base.running) return base.seconds;
  return base.seconds + Math.max(0, Math.floor((now - base.at) / 1000));
}

/** Store a session everywhere it is shown: its own page and the live pill. */
export function keepSession(session: WatchSession) {
  setData(paths.session(session.id), session);
  setData(paths.currentSession(), session.finished_at ? null : session);
}

function openSessionOf(error: unknown): WatchSession | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const body = error.body as { open_session?: WatchSession | null } | null;
  return body?.open_session ?? null;
}

/**
 * Start the clock on an episode and go to the watch page. If another episode is
 * still open, say so and offer to go back to it instead of starting a second one.
 */
export function useStartWatching() {
  const navigate = useNavigate();
  const toast = useToast();
  const [starting, setStarting] = useState(false);

  const start = useCallback(
    async (input: { season?: number; movie?: number; episode_number?: number }) => {
      setStarting(true);
      try {
        const session = await api.sessions.start(input);
        keepSession(session);
        navigate(`/watch/${session.id}`);
      } catch (error) {
        const open = openSessionOf(error);
        if (open) {
          const what = open.episode_number ? `episode ${open.episode_number}` : open.release_title;
          toast(`${open.series_title} ${what} is still open`, {
            label: 'Go back to it',
            run: () => navigate(`/watch/${open.id}`),
          });
        } else {
          toast(describeError(error));
        }
      } finally {
        setStarting(false);
      }
    },
    [navigate, toast]
  );

  return { start, starting };
}

/** After a session ends, everything that shows progress, notes or the live pill is out of date. */
export function refreshAfterSession() {
  return invalidate('/sessions/', '/series/', '/search/', '/moments/');
}
