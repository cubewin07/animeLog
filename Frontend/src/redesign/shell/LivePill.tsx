import { Link } from 'react-router-dom';
import { paths } from '../api/endpoints';
import type { WatchSession } from '../api/types';
import { useApi } from '../data/useApi';

/** The red dot in the top bar while an episode is open: "Frieren · ep 15". */
export function LivePill() {
  const { data: session } = useApi<WatchSession | null>(paths.currentSession());
  if (!session) return null;
  const what = session.episode_number ? `ep ${session.episode_number}` : session.release_title;
  return (
    <Link className="live-pill" to={`/watch/${session.id}`} aria-label={`Back to ${session.series_title}, ${what}`}>
      <span className={session.is_running ? 'live-dot is-running' : 'live-dot'} aria-hidden="true" />
      <span className="live-text">
        {session.series_title} · {what}
      </span>
    </Link>
  );
}
