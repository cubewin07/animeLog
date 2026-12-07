import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Moment, MomentKind, Series, WatchSession } from '../api/types';
import { COMPLETED, findRelease, nextEpisode, releaseOf, type Release } from '../data/library';
import { keepSession, refreshAfterSession, useClock, useStartWatching } from '../data/sessions';
import { useApi } from '../data/useApi';
import type { NewMomentContext } from '../moments/draft';
import { useMomentOpener } from '../moments/useMomentOpener';
import { formatTimestamp } from '../ui/format';
import { KIND_INFO } from '../ui/kinds';
import { MomentCard, MomentGrid } from '../ui/MomentCard';
import { Async, ErrorState, Loading } from '../ui/states';
import { useToast } from '../ui/Toast';
import { FinishedShow } from './FinishedShow';
import { NotFound } from './PlacePage';
import './watching.css';

const KEYS: Record<string, MomentKind> = { s: 'SCENE', l: 'LINE', c: 'CHARACTER' };
const ADD_CLASS: Record<MomentKind, string> = { SCENE: 'is-scene', LINE: 'is-line', CHARACTER: 'is-character' };

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return (
    !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
  );
}

/** "Add scene", "Add line", "Add character moment", each with its key. */
export function AddButtons({ onAdd, keys = false }: { onAdd: (kind: MomentKind) => void; keys?: boolean }) {
  return (
    <div className="adds">
      {(['SCENE', 'LINE', 'CHARACTER'] as MomentKind[]).map((kind) => {
        const { Icon, word } = KIND_INFO[kind];
        return (
          <button key={kind} type="button" className={`add-kind ${ADD_CLASS[kind]}`} onClick={() => onAdd(kind)}>
            <Icon />
            Add {word.toLowerCase()}
            {keys && <kbd aria-hidden="true">{kind[0]}</kbd>}
          </button>
        );
      })}
    </div>
  );
}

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

function FinishPanel({
  session,
  onCancel,
  onFinished,
}: {
  session: WatchSession;
  onCancel: () => void;
  onFinished: (session: WatchSession, completed: boolean) => Promise<void>;
}) {
  const [score, setScore] = useState<number | null>(null);
  const [thought, setThought] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const what = session.episode_number ? `Episode ${session.episode_number}` : session.release_title;

  const save = async () => {
    setSaving(true);
    setFailure(null);
    try {
      const finished = await api.sessions.finish(session.id, { episode_score: score, thought });
      await onFinished(finished, finished.completed_release);
    } catch (error) {
      setFailure(describeError(error));
      setSaving(false);
    }
  };

  return (
    <section className="panel" aria-labelledby="finish-title">
      <h2 id="finish-title" className="panel-title">
        {what} done. How was it?
      </h2>
      <div className="rate" role="group" aria-label="Episode score, 1 to 10">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" aria-pressed={score === n} onClick={() => setScore(score === n ? null : n)}>
            {n}
          </button>
        ))}
      </div>
      <label className="visually-hidden" htmlFor="finish-thought">
        One thought about this episode
      </label>
      <textarea
        id="finish-thought"
        className="field"
        rows={2}
        placeholder="One thought about this episode (optional)"
        value={thought}
        onChange={(event) => setThought(event.target.value)}
      />
      {failure && (
        <p role="alert" className="field-error">
          {failure}
        </p>
      )}
      <div className="actions">
        <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void save()}>
          {saving ? 'Saving…' : `Save ${what.toLowerCase()}`}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onCancel}>
          Keep watching
        </button>
      </div>
    </section>
  );
}

function OpenSession({ session, release }: { session: WatchSession; release: Release | undefined }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { start } = useStartWatching();
  const seconds = useClock(session);
  const opener = useMomentOpener();
  const [finishing, setFinishing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const cover = session.cover_url;
  const episode = session.episode_number;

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
      await refreshAfterSession();
      toast('Episode closed without saving');
      navigate('/');
    } catch (error) {
      toast(describeError(error));
      setBusy(false);
    }
  };

  const finished = async (done: WatchSession, completed: boolean) => {
    if (completed) {
      // Fetch the finished season first, so this page turns straight into "You finished …".
      await refreshAfterSession();
      keepSession(done);
      return;
    }
    keepSession(done);
    void refreshAfterSession();
    const what = done.episode_number ? `Episode ${done.episode_number}` : done.release_title;
    const next =
      release?.type === 'season' ? nextEpisode({ ...release.season, progress: done.episode_number ?? 0 }) : null;
    toast(
      `${what} of ${done.series_title} saved`,
      next !== null && release?.type === 'season'
        ? { label: `Watch episode ${next}`, run: () => void start({ season: release.season.id, episode_number: next }) }
        : undefined
    );
    navigate('/');
  };

  return (
    <main className="page">
      <section className="session-head">
        {cover ? (
          <span
            className="session-cover im"
            style={{ backgroundImage: `url(${cover})` }}
            role="img"
            aria-label={`${session.series_title} cover`}
          />
        ) : (
          <span className="session-cover hold" aria-hidden="true" />
        )}
        <div>
          <p className="eyebrow">
            <Link to={`/show/${session.series}`}>{session.series_title}</Link>
            {release &&
              release.series.seasons.length + release.series.movies.length > 1 &&
              ` · ${session.release_title}`}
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
            <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => void toggle()}>
              {session.is_running ? 'Pause' : 'Resume'}
            </button>
            {!finishing && (
              <button type="button" className="btn btn-watch" onClick={() => setFinishing(true)}>
                Finish {episode ? 'episode' : 'movie'}
              </button>
            )}
          </div>
        </div>
      </section>

      {finishing ? (
        <FinishPanel session={session} onCancel={() => setFinishing(false)} onFinished={finished} />
      ) : (
        <AddButtons onAdd={add} keys />
      )}

      <EpisodeMoments session={session} onOpen={opener.open} />
      <p className="dim session-note">
        The clock stamps each moment. Pause it with the video, or change the time when you save.
      </p>
      <p className="session-note">
        {confirmDiscard ? (
          <span className="actions">
            <span>Close this episode without saving a score? Moments you saved stay.</span>
            <button type="button" className="btn" disabled={busy} onClick={() => void discard()}>
              Yes, close it
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setConfirmDiscard(false)}>
              Keep it open
            </button>
          </span>
        ) : (
          <button type="button" className="btn btn-quiet" onClick={() => setConfirmDiscard(true)}>
            Close without saving
          </button>
        )}
      </p>
      {opener.element}
    </main>
  );
}

/** A finished episode you come back to: its score, thought and moments. */
function SavedEpisode({ session }: { session: WatchSession }) {
  const opener = useMomentOpener();
  const what = session.episode_number ? `Episode ${session.episode_number}` : session.release_title;
  const when = session.finished_at
    ? new Date(session.finished_at).toLocaleDateString(undefined, { dateStyle: 'long' })
    : '';
  return (
    <main className="page">
      <p className="eyebrow">
        <Link to={`/show/${session.series}`}>{session.series_title}</Link>
      </p>
      <h1>{what}</h1>
      <p className="dim">
        Watched {when}
        {session.episode_score ? ` · scored ${session.episode_score}` : ''}
      </p>
      {session.thought && <p className="quote">{session.thought}</p>}
      <h2>Moments</h2>
      <EpisodeMoments session={session} onOpen={opener.open} />
      {opener.element}
    </main>
  );
}

/** /watch/:sessionId: the open episode, "You finished …" after the last one, or a saved episode. */
export function WatchPage() {
  const { sessionId = '' } = useParams();
  const session = useApi<WatchSession>(/^\d+$/.test(sessionId) ? paths.session(sessionId) : null);
  const show = useApi<Series>(session.data ? paths.oneSeries(session.data.series) : null);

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
  if (!data.finished_at) return <OpenSession session={data} release={release} />;
  if (!show.data) {
    return (
      <main className="page">
        {show.error !== undefined ? <ErrorState error={show.error} onRetry={() => void show.reload()} /> : <Loading />}
      </main>
    );
  }
  const total = release?.type === 'season' ? release.season.total_episodes : null;
  const wasLast =
    release && releaseOf(release).status === COMPLETED && (!data.episode_number || data.episode_number === total);
  return wasLast && release ? <FinishedShow series={show.data} release={release} /> : <SavedEpisode session={data} />;
}
