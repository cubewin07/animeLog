import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { paths } from '../api/endpoints';
import type { Series } from '../api/types';
import { notesOf } from '../data/notes';
import { useApi } from '../data/useApi';
import { computeProgression } from '../data/progression';
import type { ActivityEvent, AnimeSeries, FavoriteCharacter, Rewatch } from '../data/progression/journal';
import { GeneratedCover } from '../ui/GeneratedCover';
import { Async } from '../ui/states';
import './notes.css';
import { SLOT, bg, sized } from '../ui/images';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'episode', label: 'Episode thoughts' },
  { key: 'lesson', label: 'Lessons' },
] as const;

/** The quiet XP (D1): one line under the title and a Progress section at the bottom. Nowhere else. */
function useProgress(series: Series[] | undefined) {
  const characters = useApi<FavoriteCharacter[]>(paths.characters());
  const rewatches = useApi<Rewatch[]>('/rewatches/');
  const activity = useApi<ActivityEvent[]>('/activity/');
  return useMemo(() => {
    if (!series || !characters.data || !rewatches.data || !activity.data) return null;
    return computeProgression({
      seriesList: series as unknown as AnimeSeries[],
      characterList: characters.data,
      rewatchList: rewatches.data,
      activityList: activity.data,
    });
  }, [series, characters.data, rewatches.data, activity.data]);
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Notes: everything you wrote, newest first, and your progress kept out of the way (README §3). */
export function NotesPage() {
  const shows = useApi<Series[]>(paths.series());
  const progress = useProgress(shows.data);
  const [params, setParams] = useSearchParams();
  const filter = FILTERS.find((f) => f.key === params.get('show'))?.key ?? 'all';
  const notes = useMemo(() => notesOf(shows.data ?? []), [shows.data]);
  const shown = filter === 'all' ? notes : notes.filter((n) => n.kind === filter);

  return (
    <main className="page">
      <h1>Notes</h1>
      {progress && (
        <p className="dim notes-level num">
          Level {progress.level.level} · {progress.level.xp.toLocaleString()} XP · {progress.streak.currentStreak}-day
          streak
        </p>
      )}
      <Async resource={shows}>
        {() => (
          <>
            <div className="toolbar">
              <div className="segments" role="group" aria-label="Show">
                {FILTERS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    aria-pressed={filter === f.key}
                    onClick={() => setParams(f.key === 'all' ? {} : { show: f.key }, { replace: true })}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            {shown.length ? (
              <ol className="notes">
                {shown.map((note) => (
                  <li key={note.key} className="note">
                    <time className="dim num" dateTime={note.date}>
                      {formatDate(note.date)}
                    </time>
                    <Link
                      to={note.kind === 'episode' ? `/show/${note.series.id}/episodes` : `/show/${note.series.id}`}
                      className={note.series.cover ? 'note-cover im' : 'note-cover'}
                      style={note.series.cover ? bg(sized(note.series.cover, SLOT.small)) : undefined}
                      aria-label={`Open ${note.series.title}`}
                    >
                      {!note.series.cover && (
                        <GeneratedCover
                          title={note.series.title}
                          japaneseTitle={note.series.japanese_title}
                          slot="compact"
                          decorative
                        />
                      )}
                    </Link>
                    <div>
                      <p className="note-where">
                        <b>{note.series.title}</b> <span className="dim">· {note.where}</span>
                      </p>
                      <p className="note-text">{note.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="empty">
                Nothing written yet. Finish an episode with one thought, or write what a show left you with when you
                finish it.
              </p>
            )}
          </>
        )}
      </Async>

      {progress && (
        <section className="progress" aria-labelledby="progress-title">
          <h2 id="progress-title">Progress</h2>
          <p className="progress-level">
            <b>Level {progress.level.level}</b> {progress.level.name}
            <span className="dim num">
              {' '}
              ·{' '}
              {progress.level.xpToNext > 0
                ? `${progress.level.xpToNext.toLocaleString()} XP to the next level`
                : 'Top level'}
            </span>
          </p>
          <div
            className="progress-bar"
            role="progressbar"
            aria-label="Level progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress.level.progressPct)}
          >
            <i style={{ width: `${progress.level.progressPct}%` }} />
          </div>
          <p className="dim num">
            {progress.unlockedCount} of {progress.totalAchievements} achievements · longest streak{' '}
            {progress.streak.longestStreak} days
          </p>
          <ul className="achievements">
            {progress.achievements.map((a) => (
              <li key={a.id} className={a.unlocked ? 'is-unlocked' : undefined}>
                <b>{a.name}</b>
                <span className="dim">{a.detail}</span>
                <span className="dim num">{a.unlocked ? 'Done' : `${a.current} of ${a.goal}`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
