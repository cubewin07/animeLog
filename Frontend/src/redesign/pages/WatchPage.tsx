import { GeneratedCover } from '../ui/GeneratedCover';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { LoggedSession, Moment, MomentKind, Series, WatchSession } from '../api/types';
import { isCompletedWatch } from '../data/episodeLog';
import { findRelease, type Release } from '../data/library';
import { keepSession, refreshAfterSession, useClock, useStartWatching } from '../data/sessions';
import { useApi } from '../data/useApi';
import { releaseSubtitle } from '../data/watching';
import { AddButtons } from '../moments/AddButtons';
import type { NewMomentContext } from '../moments/draft';
import { useMomentOpener } from '../moments/useMomentOpener';
import { EpisodeLoggedBar } from '../ui/EpisodeLoggedBar';
import { formatTimestamp } from '../ui/format';
import { isTyping } from '../ui/keys';
import { MomentCard, MomentGrid } from '../ui/MomentCard';
import { Async, ErrorState, Loading } from '../ui/states';
import { useToast } from '../ui/Toast';
import { FinishedShow } from './FinishedShow';
import { NotFound } from './PlacePage';
import './watching.css';
import { SLOT, bg, sized } from '../ui/images';
import { usePageTitle } from '../ui/usePageTitle';

const KEYS: Record<string, MomentKind> = { s: 'SCENE', l: 'LINE', c: 'CHARACTER' };

function EpisodeMoments({ session, onOpen }: { session: WatchSession; onOpen: (moment: Moment) => void }) {
  const moments = useApi<Moment[]>(
    paths.moments(
      session.season
        ? { season: session.season, episode: session.episode_number ?? undefined }
        : { movie: session.movie ?? undefined }
    )
  );
  return (
    <Async resource={moments} empty="Nothing saved from this episode yet." isEmpty={(list) => list.length === 0}>
      {(list) => (
        <MomentGrid>
          {list.map((moment) => (
            <MomentCard key={moment.id} moment={moment} onOpen={onOpen} />
          ))}
        </MomentGrid>
      )}
    </Async>
  );
}

function OpenSession({
  session,
  release,
  onFinished,
}: {
  session: WatchSession;
  release: Release | undefined;
  onFinished: (done: LoggedSession) => void;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const seconds = useClock(session);
  const opener = useMomentOpener();
  const [finishing, setFinishing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const cover = session.cover_url;
  const episode = session.episode_number;
  // A movie's title is already the heading; a season's name says which season this is.
  const subtitle = release && episode ? releaseSubtitle(release) : null;
  // Where you left off: your thought on the episode before this one, if you wrote one (DESIGN §5.2).
  const previous =
    release?.type === 'season' && episode
      ? release.season.episode_notes.find((n) => n.episode_number === episode - 1 && n.note.trim())
      : undefined;

  const add = (kind: MomentKind) =>
    opener.create({
      kind,
      series: session.series,
      seriesTitle: session.series_title,
      season: session.season,
      movie: session.movie,
      episode,
      seconds,
    } satisfies NewMomentContext);

  // S / L / C: a new moment stamped with the clock, unless you're typing or a dialog is open.
  useEffect(() => {
    if (finishing || opener.isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      if (document.querySelector('dialog[open]')) return;
      const kind = KEYS[event.key.toLowerCase()];
      if (!kind) return;
      event.preventDefault();
      add(kind);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const toggle = async () => {
    setBusy(true);
    try {
      keepSession(await (session.is_running ? api.sessions.pause(session.id) : api.sessions.resume(session.id)));
    } catch (error) {
      toast(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    setBusy(true);
    try {
      await api.sessions.discard(session.id);
      // Leave first, so the deleted session isn't fetched again.
      navigate('/');
      toast('Episode closed without saving');
      await refreshAfterSession();
    } catch (error) {
      toast(describeError(error));
      setBusy(false);
    }
  };

  const finishNow = async () => {
    setFinishing(true);
    try {
      const done = await api.sessions.finish(session.id, {});
      if (done.completed_release) {
        // Fetch the finished season first, so this page turns straight into "You finished …".
        await refreshAfterSession();
        keepSession(done);
        return;
      }
      keepSession(done);
      void refreshAfterSession();
      onFinished(done);
    } catch (error) {
      toast(describeError(error));
      setFinishing(false);
    }
  };

  return (
    <main className="page">
      <section className="session-head">
        {cover ? (
          <span
            className="session-cover im"
            style={bg(sized(cover, SLOT.hero))}
            role="img"
            aria-label={`${session.series_title} cover`}
          />
        ) : (
          <GeneratedCover
            title={session.series_title}
            japaneseTitle={release?.series.japanese_title}
            slot="hero"
            className="session-cover"
          />
        )}
        <div>
          <p className="eyebrow">
            <Link to={`/show/${session.series}`}>{session.series_title}</Link>
            {subtitle && ` · ${subtitle}`}
          </p>
          <h1>{episode ? `Episode ${episode}` : session.release_title}</h1>
        </div>
        <div>
          <div
            className={`session-clock${session.is_running ? '' : ' is-paused'}`}
            role="timer"
            aria-label={`Clock at ${formatTimestamp(seconds)}${session.is_running ? '' : ', paused'}`}
          >
            {formatTimestamp(seconds)}
          </div>
          <div className="actions">
            <button type="button" className="btn btn-quiet" disabled={busy || finishing} onClick={() => void toggle()}>
              {session.is_running ? 'Pause' : 'Resume'}
            </button>
            <button
              type="button"
              className="btn btn-watch"
              disabled={busy || finishing}
              onClick={() => void finishNow()}
            >
              {finishing ? 'Finishing…' : `Finish ${episode ? 'episode' : 'movie'}`}
            </button>
          </div>
        </div>
      </section>

      {previous && (
        <figure className="session-previous">
          <figcaption className="dim num">
            Your thought on episode {previous.episode_number}
            {previous.rating ? ` · ${previous.rating}/10` : ''}
          </figcaption>
          <blockquote className="quote">{previous.note}</blockquote>
        </figure>
      )}

      <AddButtons onAdd={add} keys />

      <EpisodeMoments session={session} onOpen={opener.open} />
      <p className="dim session-note">
        The clock stamps each moment. Pause it with the video, or change the time when you save.
      </p>
      <p className="session-note">
        {confirmDiscard ? (
          <span className="actions">
            <span>Close this episode without saving a score? Moments you saved stay.</span>
            <button type="button" className="btn" disabled={busy || finishing} onClick={() => void discard()}>
              Yes, close it
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setConfirmDiscard(false)}>
              Keep it open
            </button>
          </span>
        ) : (
          <button type="button" className="btn btn-quiet" disabled={finishing} onClick={() => setConfirmDiscard(true)}>
            Close without saving
          </button>
        )}
      </p>
      {opener.element}
    </main>
  );
}

/** A finished episode you come back to: its score, thought and moments. */
function SavedEpisode({
  session,
  release,
  logged,
  onUndone,
  onDismiss,
}: {
  session: WatchSession;
  release?: Release;
  logged?: LoggedSession | null;
  onUndone?: () => void;
  onDismiss?: () => void;
}) {
  const opener = useMomentOpener();
  const { start, starting } = useStartWatching();
  // Just finished an episode with more to go: the next one is one click away.
  const total = release?.type === 'season' ? release.season.total_episodes : null;
  const next =
    logged && release?.type === 'season' && session.episode_number && (!total || session.episode_number < total)
      ? session.episode_number + 1
      : null;
  const what = session.episode_number ? `Episode ${session.episode_number}` : session.release_title;
  // A movie's title is already the heading; a season's name says which season this was.
  const subtitle = release && session.episode_number ? releaseSubtitle(release) : null;
  const when = session.finished_at
    ? new Date(session.finished_at).toLocaleDateString(undefined, { dateStyle: 'long' })
    : '';
  return (
    <main className="page">
      <p className="eyebrow">
        <Link to={`/show/${session.series}`}>{session.series_title}</Link>
        {subtitle && ` · ${subtitle}`}
      </p>
      <h1>{what}</h1>
      <p className="dim">
        Watched {when}
        {session.episode_score ? ` · scored ${session.episode_score}` : ''}
      </p>
      {session.thought && <p className="quote">{session.thought}</p>}
      {logged && onUndone && onDismiss && (
        <EpisodeLoggedBar
          key={logged.id}
          session={logged}
          onUndone={onUndone}
          onDismiss={onDismiss}
          onAddMoment={(kind) =>
            opener.create({
              kind,
              series: session.series,
              seriesTitle: session.series_title,
              season: session.season,
              movie: session.movie,
              episode: session.episode_number,
            })
          }
        />
      )}
      {logged && (
        <p className="actions watch-next">
          {next && release?.type === 'season' && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={starting}
              onClick={() => void start({ season: release.season.id, episode_number: next })}
            >
              Watch episode {next} with clock
            </button>
          )}
          <Link className={next ? 'btn btn-quiet' : 'btn'} to="/">
            Back to Watching
          </Link>
        </p>
      )}
      <h2>Moments</h2>
      <EpisodeMoments session={session} onOpen={opener.open} />
      {opener.element}
    </main>
  );
}

/** /watch/:sessionId: the open episode, "You finished …" after the last one, or a saved episode. */
export function WatchPage() {
  const { sessionId = '' } = useParams();
  const navigate = useNavigate();
  const [justLogged, setJustLogged] = useState<LoggedSession | null>(null);
  const session = useApi<WatchSession>(/^\d+$/.test(sessionId) ? paths.session(sessionId) : null);
  const show = useApi<Series>(session.data ? paths.oneSeries(session.data.series) : null);
  const watched = session.data;
  usePageTitle(
    watched &&
      (watched.episode_number ? `Episode ${watched.episode_number}, ${watched.series_title}` : watched.series_title)
  );

  if (!/^\d+$/.test(sessionId)) return <NotFound />;
  if (session.pending) {
    return (
      <main className="page">
        <Loading label="Loading the episode" />
      </main>
    );
  }
  if (!session.data) {
    return (
      <main className="page">
        <h1>Episode</h1>
        <ErrorState error={session.error} onRetry={() => void session.reload()} />
      </main>
    );
  }

  const data = session.data;
  const release = show.data
    ? findRelease(show.data, data.season ? 'season' : 'movie', (data.season ?? data.movie) as number)
    : undefined;
  if (!data.finished_at) {
    return <OpenSession session={data} release={release} onFinished={setJustLogged} />;
  }
  if (!show.data) {
    return (
      <main className="page">
        {show.error !== undefined ? <ErrorState error={show.error} onRetry={() => void show.reload()} /> : <Loading />}
      </main>
    );
  }
  const wasLast = isCompletedWatch(data, release);
  if (wasLast && release) return <FinishedShow series={show.data} release={release} />;
  return (
    <SavedEpisode
      session={data}
      release={release}
      logged={justLogged?.id === data.id ? justLogged : null}
      onUndone={() => {
        setJustLogged(null);
        navigate('/');
      }}
      onDismiss={() => setJustLogged(null)}
    />
  );
}
