import { useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../api/endpoints';
import type { JournalStats } from '../api/types';
import { buildHeatmap, formatHoursWatched, heatmapMonths, nextLevelName, scoreBars } from '../data/me';
import { useShowProgress } from '../data/progressPref';
import type { ActivityEvent } from '../data/progression/journal';
import { useProgression } from '../data/useProgression';
import { useApi } from '../data/useApi';
import { daysAgoIso } from '../data/watching';
import { ErrorState, Loading } from '../ui/states';
import './me.css';
import { useMediaQuery } from '../ui/useMediaQuery';
import { usePageTitle } from '../ui/usePageTitle';

/** Me: level and XP, 6-cell watch/moment stats, a year's activity heatmap (half on phones), score spread, and achievements. */
export function MePage() {
  usePageTitle('Me');
  const [showProgress] = useShowProgress();
  // A wide screen has room for the whole year; a phone shows the last half of it.
  const weeks = useMediaQuery('(min-width: 821px)') ? 52 : 26;
  const since = useMemo(() => daysAgoIso(52 * 7), []);
  const stats = useApi<JournalStats>(paths.stats());
  const recentActivity = useApi<ActivityEvent[]>(paths.activity(since));
  const { progress, pending: progPending, error: progError, reload: reloadProg } = useProgression();

  const currentYear = new Date().getFullYear();
  const heatmap = useMemo(() => buildHeatmap(recentActivity.data ?? [], new Date(), weeks), [recentActivity.data, weeks]);
  const months = useMemo(() => heatmapMonths(heatmap.cells), [heatmap.cells]);
  // On a phone the weeks scroll sideways: open on the latest ones, at the right (DESIGN §5.7).
  const showRecentWeeks = useCallback((scroller: HTMLDivElement | null) => {
    if (scroller) scroller.scrollLeft = scroller.scrollWidth;
  }, []);
  const bars = useMemo(() => scoreBars(stats.data?.scoreSpread ?? []), [stats.data?.scoreSpread]);
  const hasScores = bars.some((b) => b.count > 0);

  if (stats.pending || progPending || recentActivity.pending) {
    return (
      <main className="page">
        <h1>Me</h1>
        <Loading label="Loading stats" />
      </main>
    );
  }

  if (!stats.data || !progress) {
    return (
      <main className="page">
        <h1>Me</h1>
        <ErrorState
          error={stats.error ?? progError ?? recentActivity.error}
          onRetry={() => {
            void stats.reload();
            void recentActivity.reload();
            void reloadProg();
          }}
        />
      </main>
    );
  }

  const nextTier = nextLevelName(progress.level.level);
  const { momentCounts } = stats.data;

  return (
    <main className="page me-page">
      <div className="me-head">
        <div className="me-level-block">
          <h1>Me</h1>
          {showProgress && (
            <>
              <div className="me-level-line">
                <span className="me-level-title">
                  Level {progress.level.level} · {progress.level.name}
                </span>
                <span className="me-xp-copy num">
                  {progress.level.xp.toLocaleString()} XP
                  {progress.level.xpToNext > 0 && nextTier
                    ? ` · ${progress.level.xpToNext.toLocaleString()} to ${nextTier}`
                    : ' · Top level'}
                </span>
              </div>
              {nextTier && (
                <div
                  className="me-xp-track"
                  role="progressbar"
                  aria-label="XP to the next level"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress.level.progressPct)}
                >
                  <i style={{ width: `${progress.level.progressPct}%` }} />
                </div>
              )}
            </>
          )}
        </div>
        <div className="me-actions">
          <Link className="btn btn-primary" to={`/me/recap/${currentYear}`}>
            Your {currentYear} recap
          </Link>
          {showProgress && (
            <Link className="btn btn-quiet" to="/settings">
              Turn XP off in Settings
            </Link>
          )}
        </div>
      </div>

      <section className="me-stats" aria-label="Journal stats">
        <div className="me-stat">
          <b className="num">{stats.data.episodesWatched.toLocaleString()}</b>
          <span>episodes</span>
        </div>
        <div className="me-stat">
          <b className="num">{formatHoursWatched(stats.data.minutesWatched)}</b>
          <span>watched, about</span>
        </div>
        {showProgress && (
          <div className="me-stat">
            <b className="num">
              {progress.streak.currentStreak} {progress.streak.currentStreak === 1 ? 'day' : 'days'}
            </b>
            <span>streak, 1 day off a week</span>
          </div>
        )}
        <div className="me-stat">
          <b className="num is-scene">{momentCounts.scene}</b>
          <span>scenes</span>
        </div>
        <div className="me-stat">
          <b className="num is-line">{momentCounts.line}</b>
          <span>lines</span>
        </div>
        <div className="me-stat">
          <b className="num is-character">{momentCounts.character}</b>
          <span>character moments</span>
        </div>
      </section>

      <section className="me-heatmap-section">
        <div className="me-section-head">
          <h2>Last {weeks} weeks</h2>
          <span className="dim">Any episode, moment or note counts</span>
        </div>
        <div className={`me-heatmap-scroll is-${weeks}`} ref={showRecentWeeks}>
          <div className="me-heatmap-months" aria-hidden="true">
            {months.map((month) => (
              <span key={month.column} style={{ gridColumnStart: month.column + 1 }}>
                {month.label}
              </span>
            ))}
          </div>
          <div className={`me-heatmap is-${weeks}`} role="img" aria-label={heatmap.summary}>
            {heatmap.cells.map((cell) => (
              <span
                key={cell.date}
                className={`me-cell is-l${cell.level}`}
                title={`${cell.date}: ${cell.count}`}
              />
            ))}
          </div>
        </div>
      </section>

      <div className="me-columns">
        <section className="me-scores-section">
          <h2>How you score</h2>
          {hasScores ? (
            <>
              <div className="me-bars" aria-hidden="true">
                {bars.map((bar) => (
                  <div key={bar.score} className="me-bar-col">
                    <span className="me-bar-count num">{bar.count > 0 ? bar.count : ''}</span>
                    <div className="me-bar-fill" style={{ height: `${bar.pct}%` }} />
                  </div>
                ))}
              </div>
              <div className="me-bar-labels num" aria-hidden="true">
                {bars.map((bar) => (
                  <span key={bar.score}>{bar.score}</span>
                ))}
              </div>
              <ul className="visually-hidden">
                {bars.map((bar) => (
                  <li key={bar.score}>
                    Score {bar.score}: {bar.count}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="empty">No scores recorded yet.</p>
          )}

          {(stats.data.topGenres.length > 0 || stats.data.topStudios.length > 0) && (
            <div className="me-tops">
              {stats.data.topGenres.length > 0 && (
                <div>
                  <h3>Top genres</h3>
                  <ul className="me-top-list">
                    {stats.data.topGenres.map((g) => (
                      <li key={g.name}>
                        <span>{g.name}</span>
                        <span className="dim num">{g.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {stats.data.topStudios.length > 0 && (
                <div>
                  <h3>Top studios</h3>
                  <ul className="me-top-list">
                    {stats.data.topStudios.map((s) => (
                      <li key={s.name}>
                        <span>{s.name}</span>
                        <span className="dim num">{s.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="me-achievements-section">
          <h2>
            Achievements{' '}
            <span className="dim num">
              {progress.unlockedCount} / {progress.totalAchievements}
            </span>
          </h2>
          <ul className="me-achievements">
            {progress.achievements.map((a) => (
              <li key={a.id} className={a.unlocked ? 'is-earned' : undefined}>
                <span>
                  <b>{a.name}</b>
                  <span className="dim"> · {a.detail}</span>
                </span>
                <span className="me-ach-status num">
                  {a.unlocked ? 'Earned' : a.current > 0 ? `${a.current} / ${a.goal}` : 'Not yet'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
