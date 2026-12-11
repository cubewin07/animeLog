import type { WatchSession } from '../api/types';
import { COMPLETED, releaseOf, type Release } from './library';

/** Heading shown in EpisodeLoggedBar ("Episode 14 logged" or "Movie logged"). */
export function loggedHeading(session: Pick<WatchSession, 'episode_number'>): string {
  return session.episode_number != null ? `Episode ${session.episode_number} logged` : 'Movie logged';
}

/** Confirmation toast shown after unlogging a session. */
export function unloggedMessage(session: Pick<WatchSession, 'episode_number'>): string {
  return session.episode_number != null ? `Episode ${session.episode_number} unlogged` : 'Movie unlogged';
}

/** Toggles a 1–10 score button: clicking the active score clears it back to null. */
export function nextScore(current: number | null, picked: number): number | null {
  return current === picked ? null : picked;
}

/** Returns `{ thought }` to PATCH only when the trimmed thought actually changed. */
export function thoughtAmendPayload(draft: string, saved: string): { thought: string } | null {
  const next = draft.trim();
  if (next === saved.trim()) return null;
  return { thought: next };
}

/** Message shown when quick-logging hits a 409 because a clock session is open on that release. */
export function conflictMessage(open: Pick<WatchSession, 'episode_number' | 'series_title'>): string {
  return open.episode_number != null
    ? `Episode ${open.episode_number} of ${open.series_title} is running`
    : `${open.series_title} is running`;
}

/**
 * True when a finished session (with or without clock time) completed its release,
 * so /watch/:id should show the FinishedShow finale instead of SavedEpisode.
 */
export function isCompletedWatch(
  session: Pick<WatchSession, 'episode_number'>,
  release: Release | undefined
): boolean {
  if (!release || releaseOf(release).status !== COMPLETED) return false;
  if (release.type === 'movie') return session.episode_number == null;
  if (session.episode_number == null) return true;
  return session.episode_number === release.season.total_episodes;
}
