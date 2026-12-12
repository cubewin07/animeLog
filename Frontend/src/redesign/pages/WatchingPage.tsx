import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, paths } from "../api/endpoints";
import { describeError } from "../api/http";
import type {
  JournalPageResponse,
  LoggedSession,
  Moment,
  MomentKind,
  Series,
  WatchSession,
} from "../api/types";
import {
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
import { invalidate } from "../data/store";
import { useApi } from "../data/useApi";
import {
  countPlanned,
  daysAgoIso,
  episodeTicks,
  formatRelativeAge,
  journalAttribution,
  journalKindLabel,
  pickJournalEntry,
  releaseSubtitle,
  toGoLine,
  lastThought,
  todayIsoDate,
  upNext,
  upNextMeta,
  weeklySummary,
} from "../data/watching";
import { useMomentOpener } from "../moments/useMomentOpener";
import { EpisodeLoggedBar } from "../ui/EpisodeLoggedBar";
import { GeneratedCover } from "../ui/GeneratedCover";
import { StatusDot } from "../ui/StatusDot";
import { TintedHero } from "../ui/TintedHero";
import { MomentCard, MomentGrid } from "../ui/MomentCard";
import { Async } from "../ui/states";
import { useToast } from "../ui/Toast";
import "./watching.css";
import { SLOT, bg, sized } from "../ui/images";
import { tidyMeta } from "../ui/metaText";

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
  );
}

function UpNext({ seriesList }: { seriesList: readonly Series[] }) {
  const toast = useToast();
  const [startingKey, setStartingKey] = useState<string | null>(null);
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
      await invalidate("/series/", "/search/");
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
                    {tidyMeta(upNextMeta(release))}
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
  const today = useMemo(() => new Date(), []);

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

/** Watching: shows in progress as large cover cards, Up next & journal resurface, then recent moments. */
export function WatchingPage() {
  const shows = useApi<Series[]>(paths.series());
  const { data: session } = useApi<WatchSession | null>(paths.currentSession());
  const since = useMemo(() => daysAgoIso(8), []);
  const activity = useApi<ActivityEvent[]>(paths.activity(since));
  const moments = useApi<Moment[]>(paths.moments());
  const { log, logging } = useLogEpisode();
  const opener = useMomentOpener();
  const [logged, setLogged] = useState<LoggedSession | null>(null);
  const [conflict, setConflict] = useState<CardConflict | null>(null);
  const summary = weeklySummary({
    activity: activity.data,
    moments: moments.data,
  });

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

  return (
    <main className="page">
      <header className="watching-head">
        <h1>Watching</h1>
        {summary && <p className="watching-summary">{summary}</p>}
      </header>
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
      <div className="watching-band">
        <UpNext seriesList={shows.data ?? []} />
        <FromYourJournal
          currentSeriesId={inProgress(shows.data ?? [])[0]?.series.id ?? null}
        />
      </div>
      <MomentsLately />
      {opener.element}
    </main>
  );
}
