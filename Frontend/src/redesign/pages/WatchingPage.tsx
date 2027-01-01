import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, paths } from "../api/endpoints";
import { describeError } from "../api/http";
import type {
  JournalPageResponse,
  Lesson,
  LoggedSession,
  Moment,
  MomentKind,
  Series,
  WatchSession,
} from "../api/types";
import {
  COMPLETED,
  WATCHING,
  coverOf,
  episodeLine,
  inProgress,
  nextEpisode,
  progressOf,
  releaseName,
  releaseOf,
  type Release,
} from "../data/library";
import type { ActivityEvent } from "../data/progression/journal";
import { useLogEpisode, useStartWatching } from "../data/sessions";
import { refreshAfterWrite } from "../data/refresh";
import { useApi } from "../data/useApi";
import {
  DROPPED,
  ON_HOLD,
  countPlanned,
  daysAgoIso,
  episodeTicks,
  formatRelativeAge,
  journalAttribution,
  journalKindLabel,
  pickJournalEntry,
  releaseSubtitle,
  releasesByStatus,
  toGoLine,
  lastThought,
  todayIsoDate,
  upNext,
  upNextMeta,
  watchingGroups,
  weeklySummary,
} from "../data/watching";
import { useMomentOpener } from "../moments/useMomentOpener";
import { EpisodeLoggedBar } from "../ui/EpisodeLoggedBar";
import { GeneratedCover } from "../ui/GeneratedCover";
import { LetterPrompt } from "../ui/Letter";
import { StatusDot } from "../ui/StatusDot";
import { TintedHero } from "../ui/TintedHero";
import { MomentCard, MomentGrid } from "../ui/MomentCard";
import { Async } from "../ui/states";
import { useToast } from "../ui/Toast";
import { LessonCard } from "./LessonCard";
import "./watching.css";
import { SLOT, bg, sized } from "../ui/images";
import { MetaLine } from "../ui/MetaLine";
import { usePageTitle } from "../ui/usePageTitle";

interface CardConflict {
  key: string;
  message: string;
  sessionId: number;
}

function releaseKey(release: Release): string {
  return `${release.type}-${releaseOf(release).id}`;
}

function matchesLogged(
  release: Release,
  logged: LoggedSession | null,
): logged is LoggedSession {
  if (!logged) return false;
  return release.type === "season"
    ? logged.season === release.season.id
    : logged.movie === release.movie.id;
}

function isOpenFor(session: WatchSession | null | undefined, release: Release) {
  if (!session) return false;
  return release.type === "season"
    ? session.season === release.season.id
    : session.movie === release.movie.id;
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
  const open = isOpenFor(session, release);
  const next = release.type === "season" ? nextEpisode(release.season) : null;
  const canStart = release.type === "movie" || next !== null;
  const ticks = episodeTicks(release);
  const toGo = toGoLine(release);
  const last = lastThought(release);
  const subtitle = releaseSubtitle(release);
  const progress = progressOf(release);

  return (
    <div className="cw-item">
      <TintedHero
        as="article"
        variant="card"
        series={{ title: release.series.title, image_url: cover }}
        className={last ? "cw has-last" : "cw"}
        aria-labelledby={`cw-title-${releaseKey(release)}`}
      >
        <div className="cw-main">
          <Link
            className="cw-cover"
            to={`/show/${release.series.id}`}
            tabIndex={-1}
            aria-hidden="true"
          >
            {cover ? (
              <span className="cw-image im" style={bg(sized(cover, SLOT.wall))} />
            ) : (
              <GeneratedCover
                title={release.series.title}
                japaneseTitle={release.series.japanese_title}
                slot="watching"
                decorative
              />
            )}
          </Link>
          <div className="cw-body">
            <p className="cw-status">
              <StatusDot status="WATCHING" label="Watching" />
              {subtitle && (
                <span className="cw-sub" title={subtitle}>
                  · {subtitle}
                </span>
              )}
            </p>
            <h3 id={`cw-title-${releaseKey(release)}`} title={release.series.title}>
              <Link className="cw-title-link" to={`/show/${release.series.id}`}>
                {release.series.title}
              </Link>
            </h3>
            <p className="cw-line num">
              {open && session ? (
                `Episode ${session.episode_number ?? ""} is running`
              ) : (
                <>
                  {episodeLine(release)}
                  {toGo && <span className="cw-togo"> · {toGo}</span>}
                </>
              )}
            </p>
            {ticks ? (
              <ol
                className={ticks.length > 28 ? "cw-ticks is-dense" : "cw-ticks"}
                aria-hidden="true"
              >
                {ticks.map((watched, i) => (
                  <li key={i} className={watched ? "is-watched" : undefined} />
                ))}
              </ol>
            ) : (
              <div className="cw-progress" aria-hidden="true">
                <i
                  className={progress > 0 ? "is-started" : undefined}
                  style={{ width: `${progress * 100}%` }}
                />
              </div>
            )}
          </div>
          {last && (
            <figure className="cw-last">
              <figcaption className="cw-last-label">
                Your last thought · episode {last.episode_number}
                {last.rating ? (
                  <span className="num"> · {last.rating}/10</span>
                ) : null}
              </figcaption>
              <blockquote>{last.note}</blockquote>
            </figure>
          )}
        </div>
        <footer className="cw-footer">
          <div className="actions">
            {open && session ? (
              <Link className="btn btn-watch" to={`/watch/${session.id}`}>
                Back to{" "}
                {session.episode_number
                  ? `episode ${session.episode_number}`
                  : "the movie"}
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
                    {release.type === "season"
                      ? `Log episode ${next}`
                      : "Log movie"}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={starting || logging}
                    onClick={() =>
                      void start(
                        release.type === "season"
                          ? {
                              season: release.season.id,
                              episode_number: next ?? undefined,
                            }
                          : { movie: release.movie.id },
                      )
                    }
                  >
                    {release.type === "season"
                      ? `Watch episode ${next} with clock`
                      : "Watch movie with clock"}
                  </button>
                </>
              )
            )}
            <Link
              className="btn btn-quiet cw-open"
              to={`/show/${release.series.id}`}
            >
              Open show
            </Link>
          </div>
        </footer>
      </TintedHero>
      {(logged || conflict) && (
        <div className="cw-after">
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
              {conflict.message}{" "}
              <Link to={`/watch/${conflict.sessionId}`}>Open session</Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function UpNext({ seriesList }: { seriesList: readonly Series[] }) {
  const toast = useToast();
  const [startingKey, setStartingKey] = useState<string | null>(null);
  // Just started from here: a moment to write why, before the first episode.
  const [started, setStarted] = useState<Release | null>(null);
  const rows = upNext(seriesList);
  const totalPlanned = countPlanned(seriesList);

  const startWatching = async (release: Release) => {
    const key = releaseKey(release);
    setStartingKey(key);
    try {
      await api.releases.update(release.type, releaseOf(release).id, {
        status: WATCHING,
        start_date: todayIsoDate(),
      });
      if (!releaseOf(release).expectation?.trim()) setStarted(release);
      await refreshAfterWrite("/series/");
    } catch (error) {
      toast(describeError(error));
    } finally {
      setStartingKey(null);
    }
  };

  return (
    <section className="watching-upnext">
      <h2>
        Up next{" "}
        {totalPlanned > 0 && (
          <Link to="/library">Plan to watch · {totalPlanned}</Link>
        )}
      </h2>
      {started && (
        <LetterPrompt
          key={releaseKey(started)}
          release={started}
          onDone={() => setStarted(null)}
        />
      )}
      {rows.length > 0 && (
        <div className="upnext-list">
          {rows.map((release) => {
            const key = releaseKey(release);
            const cover = coverOf(release.series, release);
            return (
              <div key={key} className="upnext-row">
                {cover ? (
                  <span
                    className="upnext-cover im"
                    style={bg(sized(cover, SLOT.small))}
                    aria-hidden="true"
                  />
                ) : (
                  <GeneratedCover
                    title={release.series.title}
                    japaneseTitle={release.series.japanese_title}
                    slot="compact"
                    className="upnext-cover"
                    decorative
                  />
                )}
                <div className="upnext-info">
                  <Link
                    className="upnext-title"
                    to={`/show/${release.series.id}`}
                  >
                    {releaseName(release)}
                  </Link>
                  <span className="upnext-meta">
                    <MetaLine parts={upNextMeta(release)} />
                  </span>
                </div>
                <button
                  type="button"
                  className="btn"
                  disabled={startingKey === key}
                  onClick={() => void startWatching(release)}
                >
                  {startingKey === key ? "Starting…" : "Start watching"}
                </button>
              </div>
            );
          })}
        </div>
      )}
      <Link className="upnext-add" to="/library?add=1">
        + Add a show to watch next
      </Link>
    </section>
  );
}

function FromYourJournal({
  currentSeriesId,
}: {
  currentSeriesId: number | null;
}) {
  const journal = useApi<JournalPageResponse>(paths.journal({ limit: 200 }));
  const lesson = useApi<{ lesson: Lesson | null }>(paths.lessonToday());
  const today = useMemo(() => new Date(), []);

  if (lesson.pending) return null;
  if (lesson.data?.lesson) {
    const { lesson: back } = lesson.data;
    return (
      <LessonCard
        key={`${back.target_type}-${back.target_id}`}
        lesson={back}
        today={today}
      />
    );
  }
  if (!journal.data) return null;
  const picked = pickJournalEntry(journal.data.results, today, currentSeriesId);
  if (!picked || !picked.date) return null;

  const { label, tone } = journalKindLabel(picked);
  return (
    <section className="watching-resurface">
      <h2>
        From your journal{" "}
        <Link to={`/show/${picked.series.id}`}>Read more</Link>
      </h2>
      <Link className="resurface-card" to={`/show/${picked.series.id}`}>
        <div className="resurface-frame">
          <span>{picked.text}</span>
        </div>
        <div className="resurface-meta">
          <span>
            <b className={`resurface-kind is-${tone}`}>{label}</b> ·{" "}
            {journalAttribution(picked)}
          </span>
          <span>{formatRelativeAge(picked.date, today)}</span>
        </div>
      </Link>
    </section>
  );
}

function MomentsLately() {
  const moments = useApi<Moment[]>(paths.moments());
  const opener = useMomentOpener();
  return (
    <section>
      <h2>
        Moments lately <Link to="/favorites">Favorites</Link>
      </h2>
      <Async
        resource={moments}
        empty="No moments saved yet. Start an episode and press S, L or C to keep a scene, a line or a character moment."
        isEmpty={(list) => list.length === 0}
      >
        {(list) => (
          <MomentGrid>
            {list.slice(0, 6).map((moment) => (
              <MomentCard
                key={moment.id}
                moment={moment}
                onOpen={(m) => opener.open(m)}
              />
            ))}
          </MomentGrid>
        )}
      </Async>
      {opener.element}
    </section>
  );
}

type WatchingSectionFilter =
  | "all"
  | "active"
  | "just_started"
  | "all_watched"
  | "on_hold"
  | "finished"
  | "dropped";

const DEFAULT_SECTION_LIMIT = 6;

function shelfMetaLine(release: Release, kind: "all_watched" | "on_hold" | "finished" | "dropped"): string {
  const item = releaseOf(release);
  const parts: string[] = [];
  if (kind === "finished") {
    if (item.rating != null) parts.push(`${item.rating}/10`);
    if (release.type === "season" && release.season.total_episodes) {
      parts.push(`${release.season.total_episodes} episodes`);
    } else if (release.type === "movie") {
      parts.push("Movie");
    }
    return parts.join(" · ") || "Finished";
  }
  const ep = episodeLine(release);
  if (ep) parts.push(ep);
  if (item.rating != null) parts.push(`${item.rating}/10`);
  return parts.join(" · ");
}

function StatusShelfSection({
  title,
  count,
  releases,
  kind,
  libraryStatus,
  showAll,
  busyKey,
  onAction,
  headAction,
}: {
  title: string;
  count: number;
  releases: readonly Release[];
  kind: "all_watched" | "on_hold" | "finished" | "dropped";
  libraryStatus?: string;
  showAll: boolean;
  busyKey: string | null;
  onAction?: (release: Release) => void;
  /** A button for the whole section, beside its title. */
  headAction?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  if (releases.length === 0) return null;

  const isExpanded = showAll || expanded;
  const visible = isExpanded ? releases : releases.slice(0, DEFAULT_SECTION_LIMIT);
  const hasMore = !showAll && releases.length > DEFAULT_SECTION_LIMIT;

  const statusToken =
    kind === "all_watched"
      ? "WATCHING"
      : kind === "on_hold"
        ? "ON_HOLD"
        : kind === "finished"
          ? "COMPLETED"
          : "DROPPED";
  const statusLabel =
    kind === "all_watched"
      ? "All watched"
      : kind === "on_hold"
        ? "On hold"
        : kind === "finished"
          ? "Finished"
          : "Dropped";

  const actionLabel =
    kind === "all_watched"
      ? "Mark finished"
      : kind === "on_hold"
        ? "Resume"
        : kind === "dropped"
          ? "Pick back up"
          : null;

  const busyLabel =
    kind === "all_watched" ? "Finishing…" : "Moving…";

  return (
    <section className="watching-section">
      <div className="watching-section-head">
        <h2>
          <span>
            {title} <span className="watching-count num">{count}</span>
          </span>
          <span className="watching-section-links">
            {hasMore && (
              <button
                type="button"
                className="link"
                onClick={() => setExpanded((prev) => !prev)}
              >
                {expanded ? "Show fewer" : `Show all ${count}`}
              </button>
            )}
            {libraryStatus && (
              <Link to={`/library?status=${libraryStatus}`}>View in Library</Link>
            )}
            {headAction}
          </span>
        </h2>
      </div>
      <div className="status-shelf-grid">
        {visible.map((release) => {
          const key = releaseKey(release);
          const cover = coverOf(release.series, release);
          const subtitle = releaseSubtitle(release);
          const isBusy = busyKey === key;
          return (
            <article key={key} className="status-shelf-card">
              <Link
                className="status-shelf-cover"
                to={`/show/${release.series.id}`}
                tabIndex={-1}
                aria-hidden="true"
              >
                {cover ? (
                  <span className="status-shelf-image im" style={bg(sized(cover, SLOT.small))} />
                ) : (
                  <GeneratedCover
                    title={release.series.title}
                    japaneseTitle={release.series.japanese_title}
                    slot="compact"
                    decorative
                  />
                )}
              </Link>
              <div className="status-shelf-body">
                <p className="status-shelf-status">
                  <StatusDot status={statusToken} label={statusLabel} />
                  {subtitle && (
                    <span className="cw-sub" title={subtitle}>
                      · {subtitle}
                    </span>
                  )}
                </p>
                <h3 title={release.series.title}>
                  <Link className="cw-title-link" to={`/show/${release.series.id}`}>
                    {release.series.title}
                  </Link>
                </h3>
                <p className="status-shelf-meta num">
                  <MetaLine parts={shelfMetaLine(release, kind)} />
                </p>
              </div>
              {actionLabel && onAction && (
                <div className="status-shelf-actions">
                  <button
                    type="button"
                    className="btn status-shelf-btn"
                    disabled={isBusy}
                    onClick={() => onAction(release)}
                  >
                    {isBusy ? busyLabel : actionLabel}
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

/** Watching: grouped by watch stage and status, with Up next, journal resurface, and recent moments. */
export function WatchingPage() {
  usePageTitle("Watching");
  const shows = useApi<Series[]>(paths.series());
  const { data: session } = useApi<WatchSession | null>(paths.currentSession());
  const since = useMemo(() => daysAgoIso(8), []);
  const activity = useApi<ActivityEvent[]>(paths.activity(since));
  const moments = useApi<Moment[]>(paths.moments());
  const { log, logging } = useLogEpisode();
  const opener = useMomentOpener();
  const toast = useToast();
  const [logged, setLogged] = useState<LoggedSession | null>(null);
  const [conflict, setConflict] = useState<CardConflict | null>(null);
  const [sectionFilter, setSectionFilter] = useState<WatchingSectionFilter>("all");
  const [expandedActive, setExpandedActive] = useState(false);
  const [expandedJustStarted, setExpandedJustStarted] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const summary = weeklySummary({
    activity: activity.data,
    moments: moments.data,
  });

  const seriesList = shows.data ?? [];
  const sittings = useApi<WatchSession[]>(paths.finishedSessions());
  const groups = useMemo(
    // The episode you just logged doesn't move its card until you're done with its bar.
    () =>
      watchingGroups(
        seriesList,
        session,
        (sittings.data ?? []).filter((s) => s.id !== logged?.id),
      ),
    [seriesList, session, sittings.data, logged],
  );
  const onHold = useMemo(() => releasesByStatus(seriesList, ON_HOLD), [seriesList]);
  const finished = useMemo(() => releasesByStatus(seriesList, COMPLETED), [seriesList]);
  const dropped = useMemo(() => releasesByStatus(seriesList, DROPPED), [seriesList]);

  const filterTabs: { key: WatchingSectionFilter; label: string; count?: number }[] = useMemo(() => {
    const tabs: { key: WatchingSectionFilter; label: string; count?: number }[] = [
      { key: "all", label: "All" },
    ];
    if (groups.active.length > 0) {
      tabs.push({ key: "active", label: "Watching now", count: groups.active.length });
    }
    if (groups.justStarted.length > 0) {
      tabs.push({ key: "just_started", label: "Just started", count: groups.justStarted.length });
    }
    if (groups.allWatched.length > 0) {
      tabs.push({ key: "all_watched", label: "All watched", count: groups.allWatched.length });
    }
    if (onHold.length > 0) {
      tabs.push({ key: "on_hold", label: "On hold", count: onHold.length });
    }
    if (finished.length > 0) {
      tabs.push({ key: "finished", label: "Finished", count: finished.length });
    }
    if (dropped.length > 0) {
      tabs.push({ key: "dropped", label: "Dropped", count: dropped.length });
    }
    return tabs;
  }, [groups, onHold.length, finished.length, dropped.length]);

  const effectiveFilter = filterTabs.some((t) => t.key === sectionFilter)
    ? sectionFilter
    : "all";

  const logRelease = async (release: Release) => {
    const key = releaseKey(release);
    setConflict(null);
    const next = release.type === "season" ? nextEpisode(release.season) : null;
    const result = await log(
      release.type === "season"
        ? { season: release.season.id, episode_number: next ?? undefined }
        : { movie: release.movie.id },
      {
        onConflict: (c) => setConflict({ key, ...c }),
      },
    );
    if (result) setLogged(result);
  };

  const updateReleaseStatus = async (
    release: Release,
    nextStatus: string,
    extra: Record<string, string> = {},
    toastMessage: string,
  ) => {
    const key = releaseKey(release);
    setBusyKey(key);
    try {
      await api.releases.update(release.type, releaseOf(release).id, {
        status: nextStatus,
        ...extra,
      });
      await refreshAfterWrite("/series/");
      toast(toastMessage);
    } catch (error) {
      toast(describeError(error));
    } finally {
      setBusyKey(null);
    }
  };

  const [finishingAll, setFinishingAll] = useState(false);

  /** Catching up: everything fully watched becomes Finished. No finish date is made up. */
  const finishAllWatched = async () => {
    const ids = groups.allWatched.map((release) => releaseOf(release).id);
    const refresh = () => refreshAfterWrite("/series/");
    setFinishingAll(true);
    try {
      const { seasons } = await api.releases.finishWatched(ids);
      await refresh();
      const many = `${seasons.length} season${seasons.length === 1 ? "" : "s"}`;
      if (!seasons.length) {
        toast("Nothing left to mark finished");
        return;
      }
      toast(`${many} marked finished`, {
        label: "Undo",
        undo: true,
        run: () => {
          void api.releases
            .reopen(seasons)
            .then(refresh)
            .then(() => toast(`${many} back in Watching`))
            .catch((error: unknown) => toast(describeError(error)));
        },
      });
    } catch (error) {
      toast(describeError(error));
    } finally {
      setFinishingAll(false);
    }
  };

  const finishAllButton = groups.allWatched.length > 1 && (
    <button
      type="button"
      className="btn"
      disabled={finishingAll || busyKey !== null}
      onClick={() => void finishAllWatched()}
    >
      {finishingAll ? "Finishing…" : `Mark all ${groups.allWatched.length} finished`}
    </button>
  );

  const renderContinueCards = (releases: readonly Release[]) => (
    <div className="cw-grid">
      {releases.map((release) => {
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
  );

  const visibleActive =
    effectiveFilter === "active" || expandedActive
      ? groups.active
      : groups.active.slice(0, DEFAULT_SECTION_LIMIT);

  const visibleJustStarted =
    effectiveFilter === "just_started" || expandedJustStarted
      ? groups.justStarted
      : groups.justStarted.slice(0, DEFAULT_SECTION_LIMIT);

  const showSection = (key: WatchingSectionFilter) =>
    effectiveFilter === "all" || effectiveFilter === key;

  return (
    <main className="page">
      <header className="watching-head">
        <h1>Watching</h1>
        {summary && <p className="watching-summary">{summary}</p>}
      </header>

      {filterTabs.length > 2 && (
        <nav className="watching-filter" aria-label="Filter watching sections">
          <div className="segments">
            {filterTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                aria-pressed={effectiveFilter === tab.key}
                onClick={() => setSectionFilter(tab.key)}
              >
                {tab.label}
                {tab.count != null && (
                  <span className="watching-tab-count num"> {tab.count}</span>
                )}
              </button>
            ))}
          </div>
        </nav>
      )}

      {effectiveFilter === "all" && (
        <Async
          resource={shows}
          empty={
            <>
              Nothing in progress yet. Start one from Up next, or{" "}
              <Link to="/library?add=1">+ Add a show</Link>.
            </>
          }
          isEmpty={(list) => inProgress(list).length === 0}
        >
          {() => (
            <>
              {groups.active.length > 0 && (
                <section className="watching-section is-first">
                  {(groups.justStarted.length > 0 || groups.allWatched.length > 0) && (
                    <div className="watching-section-head">
                      <h2>
                        <span>
                          Watching now{" "}
                          <span className="watching-count num">
                            {groups.active.length}
                          </span>
                        </span>
                        {groups.active.length > DEFAULT_SECTION_LIMIT && (
                          <button
                            type="button"
                            className="link"
                            onClick={() => setExpandedActive((prev) => !prev)}
                          >
                            {expandedActive
                              ? "Show fewer"
                              : `Show all ${groups.active.length}`}
                          </button>
                        )}
                      </h2>
                    </div>
                  )}
                  {renderContinueCards(visibleActive)}
                </section>
              )}

              {groups.justStarted.length > 0 && (
                <section
                  className={
                    groups.active.length === 0
                      ? "watching-section is-first"
                      : "watching-section"
                  }
                >
                  {(groups.active.length > 0 || groups.allWatched.length > 0) && (
                    <div className="watching-section-head">
                      <h2>
                        <span>
                          Just started{" "}
                          <span className="watching-count num">
                            {groups.justStarted.length}
                          </span>
                        </span>
                        {groups.justStarted.length > DEFAULT_SECTION_LIMIT && (
                          <button
                            type="button"
                            className="link"
                            onClick={() =>
                              setExpandedJustStarted((prev) => !prev)
                            }
                          >
                            {expandedJustStarted
                              ? "Show fewer"
                              : `Show all ${groups.justStarted.length}`}
                          </button>
                        )}
                      </h2>
                    </div>
                  )}
                  {renderContinueCards(visibleJustStarted)}
                </section>
              )}

              <StatusShelfSection
                title="All episodes watched"
                count={groups.allWatched.length}
                releases={groups.allWatched}
                kind="all_watched"
                headAction={finishAllButton}
                showAll={false}
                busyKey={busyKey}
                onAction={(release) =>
                  void updateReleaseStatus(
                    release,
                    COMPLETED,
                    { finish_date: todayIsoDate() },
                    `Marked ${releaseName(release)} as finished`,
                  )
                }
              />
            </>
          )}
        </Async>
      )}

      {effectiveFilter === "active" && groups.active.length > 0 && (
        <section className="watching-section is-first">
          {renderContinueCards(groups.active)}
        </section>
      )}

      {effectiveFilter === "just_started" && groups.justStarted.length > 0 && (
        <section className="watching-section is-first">
          {renderContinueCards(groups.justStarted)}
        </section>
      )}

      {effectiveFilter === "all_watched" && (
        <StatusShelfSection
          title="All episodes watched"
          count={groups.allWatched.length}
          releases={groups.allWatched}
          kind="all_watched"
          headAction={finishAllButton}
          showAll
          busyKey={busyKey}
          onAction={(release) =>
            void updateReleaseStatus(
              release,
              COMPLETED,
              { finish_date: todayIsoDate() },
              `Marked ${releaseName(release)} as finished`,
            )
          }
        />
      )}

      {effectiveFilter === "all" && (
        <div className="watching-band">
          <UpNext seriesList={seriesList} />
          <FromYourJournal
            currentSeriesId={
              groups.active[0]?.series.id ??
              groups.justStarted[0]?.series.id ??
              null
            }
          />
        </div>
      )}

      {showSection("on_hold") && (
        <StatusShelfSection
          title="On hold"
          count={onHold.length}
          releases={onHold}
          kind="on_hold"
          libraryStatus="on_hold"
          showAll={effectiveFilter === "on_hold"}
          busyKey={busyKey}
          onAction={(release) =>
            void updateReleaseStatus(
              release,
              WATCHING,
              {},
              `Moved ${releaseName(release)} to Watching`,
            )
          }
        />
      )}

      {showSection("finished") && (
        <StatusShelfSection
          title="Recently finished"
          count={finished.length}
          releases={finished}
          kind="finished"
          libraryStatus="finished"
          showAll={effectiveFilter === "finished"}
          busyKey={busyKey}
        />
      )}

      {showSection("dropped") && (
        <StatusShelfSection
          title="Dropped"
          count={dropped.length}
          releases={dropped}
          kind="dropped"
          libraryStatus="dropped"
          showAll={effectiveFilter === "dropped"}
          busyKey={busyKey}
          onAction={(release) =>
            void updateReleaseStatus(
              release,
              WATCHING,
              {},
              `Moved ${releaseName(release)} to Watching`,
            )
          }
        />
      )}

      {effectiveFilter === "all" && <MomentsLately />}
      {opener.element}
    </main>
  );
}
