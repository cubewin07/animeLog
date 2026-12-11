import { useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../api/endpoints';
import type { LoggedSession, Moment, MomentKind, Series, WatchSession } from '../api/types';
import {
  coverOf,
  episodeLine,
  inProgress,
  nextEpisode,
  progressOf,
  releaseName,
  releaseOf,
  type Release,
} from '../data/library';
import { useLogEpisode, useStartWatching } from '../data/sessions';
import { useApi } from '../data/useApi';
import { useMomentOpener } from '../moments/useMomentOpener';
import { EpisodeLoggedBar } from '../ui/EpisodeLoggedBar';
import { MomentCard, MomentGrid } from '../ui/MomentCard';
import { Async } from '../ui/states';
import './watching.css';
import { SLOT, bg, sized } from '../ui/images';

interface CardConflict {
  key: string;
  message: string;
  sessionId: number;
}

function releaseKey(release: Release): string {
  return `${release.type}-${releaseOf(release).id}`;
}

function matchesLogged(release: Release, logged: LoggedSession | null): logged is LoggedSession {
  if (!logged) return false;
  return release.type === 'season' ? logged.season === release.season.id : logged.movie === release.movie.id;
}

function isOpenFor(session: WatchSession | null | undefined, release: Release) {
  if (!session) return false;
  return release.type === 'season' ? session.season === release.season.id : session.movie === release.movie.id;
}

function ContinueCard({
  release,
  session,
  logged,
  conflict,
  logging,
  onLog,
  onUndone,
  onDismissBar,
  onAddMoment,
}: {
  release: Release;
  session: WatchSession | null | undefined;
  logged: LoggedSession | null;
  conflict: CardConflict | null;
  logging: boolean;
  onLog: () => void;
  onUndone: () => void;
  onDismissBar: () => void;
  onAddMoment: (kind: MomentKind) => void;
}) {
  const { start, starting } = useStartWatching();
  const cover = coverOf(release.series, release);
  const name = releaseName(release);
  const open = isOpenFor(session, release);
  const next = release.type === 'season' ? nextEpisode(release.season) : null;
  const canStart = release.type === 'movie' || next !== null;

  return (
    <div className="cw-item">
      <article className={`cw${cover ? '' : ' no-image'}`}>
        {cover && (
          <span
            className="cw-image im"
            style={bg(sized(cover, SLOT.hero))}
            role="img"
            aria-label={`${release.series.title} cover`}
          />
        )}
        {release.series.japanese_title && (
          <span className="cw-jp" lang="ja" aria-hidden="true">
            {release.series.japanese_title}
          </span>
        )}
        <div className="cw-over">
          <h3>{name}</h3>
          <p className="cw-line num">
            {open && session ? `Episode ${session.episode_number ?? ''} is running` : episodeLine(release)}
          </p>
          <div className="cw-progress" aria-hidden="true">
            <i style={{ width: `${progressOf(release) * 100}%` }} />
          </div>
          <div className="actions">
            {open && session ? (
              <Link className="btn btn-watch" to={`/watch/${session.id}`}>
                Back to {session.episode_number ? `episode ${session.episode_number}` : 'the movie'}
              </Link>
            ) : (
              canStart && (
                <>
                  <button
                    type="button"
                    className="btn btn-watch"
                    disabled={logging || starting}
                    onClick={onLog}
                  >
                    {release.type === 'season' ? `Log episode ${next}` : 'Log movie'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={starting || logging}
                    onClick={() =>
                      void start(
                        release.type === 'season'
                          ? { season: release.season.id, episode_number: next ?? undefined }
                          : { movie: release.movie.id }
                      )
                    }
                  >
                    {release.type === 'season' ? `Watch episode ${next} with clock` : 'Watch movie with clock'}
                  </button>
                </>
              )
            )}
            <Link className="btn cw-open" to={`/show/${release.series.id}`}>
              Open
            </Link>
          </div>
        </div>
      </article>
      {logged && (
        <EpisodeLoggedBar
          key={logged.id}
          session={logged}
          onUndone={onUndone}
          onDismiss={onDismissBar}
          onAddMoment={onAddMoment}
        />
      )}
      {conflict && (
        <p role="alert" className="cw-conflict">
          {conflict.message} <Link to={`/watch/${conflict.sessionId}`}>Open session</Link>
        </p>
      )}
    </div>
  );
}

function SavedLately() {
  const moments = useApi<Moment[]>(paths.moments());
  const opener = useMomentOpener();
  return (
    <section>
      <h2>
        Saved lately <Link to="/favorites">Favorites</Link>
      </h2>
      <Async
        resource={moments}
        empty="Nothing saved yet. Start an episode and press S, L or C to keep a scene, a line or a character moment."
        isEmpty={(list) => list.length === 0}
      >
        {(list) => (
          <MomentGrid>
            {list.slice(0, 6).map((moment) => (
              <MomentCard key={moment.id} moment={moment} onOpen={(m) => opener.open(m)} />
            ))}
          </MomentGrid>
        )}
      </Async>
      {opener.element}
    </section>
  );
}

/** Watching: shows in progress as large cover cards, then the last moments you saved (README §3). */
export function WatchingPage() {
  const shows = useApi<Series[]>(paths.series());
  const { data: session } = useApi<WatchSession | null>(paths.currentSession());
  const { log, logging } = useLogEpisode();
  const opener = useMomentOpener();
  const [logged, setLogged] = useState<LoggedSession | null>(null);
  const [conflict, setConflict] = useState<CardConflict | null>(null);
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  const logRelease = async (release: Release) => {
    const key = releaseKey(release);
    setConflict(null);
    const next = release.type === 'season' ? nextEpisode(release.season) : null;
    const result = await log(
      release.type === 'season'
        ? { season: release.season.id, episode_number: next ?? undefined }
        : { movie: release.movie.id },
      {
        onConflict: (c) => setConflict({ key, ...c }),
      }
    );
    if (result) setLogged(result);
  };

  return (
    <main className="page">
      <p className="eyebrow">{today}</p>
      <h1>Continue watching</h1>
      <Async
        resource={shows}
        empty={
          <>
            Nothing in progress. Pick a show in the <Link to="/library">Library</Link> and mark it as watching.
          </>
        }
        isEmpty={(list) => inProgress(list).length === 0}
      >
        {(list) => (
          <div className="cw-grid">
            {inProgress(list).map((release) => {
              const key = releaseKey(release);
              const barSession = matchesLogged(release, logged) ? logged : null;
              return (
                <ContinueCard
                  key={key}
                  release={release}
                  session={session}
                  logged={barSession}
                  conflict={conflict?.key === key ? conflict : null}
                  logging={logging}
                  onLog={() => void logRelease(release)}
                  onUndone={() => setLogged(null)}
                  onDismissBar={() => setLogged(null)}
                  onAddMoment={(kind) => {
                    if (!barSession) return;
                    opener.create({
                      kind,
                      series: barSession.series,
                      seriesTitle: barSession.series_title,
                      season: barSession.season,
                      movie: barSession.movie,
                      episode: barSession.episode_number,
                    });
                  }}
                />
              );
            })}
          </div>
        )}
      </Async>
      <SavedLately />
      {opener.element}
    </main>
  );
}
