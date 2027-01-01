import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, paths } from '../../api/endpoints';
import { describeError } from '../../api/http';
import type { Gallery, LoggedSession, Moment, Ranking, Rewatch, Series, WatchSession } from '../../api/types';
import {
  coverOf,
  episodeCounts,
  nextEpisode,
  releaseOf,
  releasesOf,
  showScore,
  showStatus,
  statusOf,
  type Release,
} from '../../data/library';
import { useLogEpisode, useStartWatching } from '../../data/sessions';
import { releaseKey, releaseTabLabel, selectRelease, withReleaseParam } from '../../data/showReleases';
import { refreshAfterWrite } from '../../data/refresh';
import { useApi } from '../../data/useApi';
import { CoverPicker } from '../../gallery/CoverPicker';
import { useMomentOpener } from '../../moments/useMomentOpener';
import { ReleaseDialog } from '../../titles/ReleaseDialog';
import { ShowDetailsDialog } from '../../titles/ShowDetailsDialog';
import { today } from '../../titles/titles';
import { Dialog } from '../../ui/Dialog';
import { EpisodeLoggedBar } from '../../ui/EpisodeLoggedBar';
import { GeneratedCover } from '../../ui/GeneratedCover';
import { MetaLine } from '../../ui/MetaLine';
import { StatusDot } from '../../ui/StatusDot';
import { TintedHero } from '../../ui/TintedHero';
import { showCurrentTab } from '../../ui/showCurrentTab';
import { rovingTabIndex } from '../../ui/tabs';
import { useToast } from '../../ui/Toast';
import { ErrorState, Loading } from '../../ui/states';
import { NotFound } from '../PlacePage';
import { ShowEpisodes } from './ShowEpisodes';
import { ShowGallery } from './ShowGallery';
import { ShowMoments } from './ShowMoments';
import { ShowOverview } from './ShowOverview';
import { ShowRewatches } from './ShowRewatches';
import './show.css';
import { SLOT, bg, sized } from '../../ui/images';
import { usePageTitle } from '../../ui/usePageTitle';

const TABS = ['overview', 'episodes', 'moments', 'gallery', 'rewatches'] as const;
type Tab = (typeof TABS)[number];

/**
 * The show's place in each of its genres: the all-time order filtered to the genre
 * (README §5), so it is the number of shows in that genre ranked above it, plus one.
 */
export function genreRanks(series: Series, ranking: Ranking | undefined, allShows: Series[] | undefined) {
  if (!ranking || !allShows) return [];
  const genresOf = new Map(allShows.map((s) => [s.id, new Set(s.genres.map((g) => g.id))]));
  const ordered = ranking.entries.filter((e) => e.target.type === 'series').map((e) => e.target.id);
  const at = ordered.indexOf(series.id);
  if (at < 0) return [];
  return series.genres
    .map((genre) => ({
      genre,
      rank: 1 + ordered.slice(0, at).filter((id) => genresOf.get(id)?.has(genre.id)).length,
    }))
    .sort((a, b) => a.rank - b.rank || a.genre.name.localeCompare(b.genre.name));
}

function ReleaseActions({
  series,
  selected,
  onLogged,
}: {
  series: Series;
  selected: Release | null;
  onLogged: (session: LoggedSession) => void;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const { start, starting } = useStartWatching();
  const { log, logging } = useLogEpisode();
  const { data: session } = useApi<WatchSession | null>(paths.currentSession());
  const [updatingStatus, setUpdatingStatus] = useState(false);

  if (session && session.series === series.id) {
    return (
      <Link className="btn btn-watch" to={`/watch/${session.id}`}>
        Back to {session.episode_number ? `episode ${session.episode_number}` : 'the movie'}
      </Link>
    );
  }
  if (!selected) return null;

  const status = statusOf(selected);
  const item = releaseOf(selected);
  const next = selected.type === 'season' ? nextEpisode(selected.season) : null;
  const payload =
    selected.type === 'season'
      ? { season: selected.season.id, episode_number: next ?? undefined }
      : { movie: selected.movie.id };

  if (status === 'COMPLETED') {
    return (
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => navigate(withReleaseParam(`/show/${series.id}/rewatches?start=1`, selected))}
      >
        Start a rewatch
      </button>
    );
  }

  const startWatching = async () => {
    setUpdatingStatus(true);
    try {
      await api.releases.update(selected.type, item.id, {
        status: 'WATCHING',
        ...(item.start_date ? {} : { start_date: today() }),
      });
      await refreshAfterWrite('/series/');
      toast(`Started watching ${item.title}`);
    } catch (error) {
      toast(describeError(error));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const markFinished = async () => {
    setUpdatingStatus(true);
    const set = async (status: string, finish_date: string | null) => {
      await api.releases.update(selected.type, item.id, { status, finish_date });
      await refreshAfterWrite('/series/');
    };
    try {
      await set('COMPLETED', item.finish_date ?? today());
      toast(`Marked ${item.title} as finished`, {
        label: 'Undo',
        undo: true,
        run: () => {
          void set('WATCHING', item.finish_date ?? null)
            .then(() => toast(`Moved ${item.title} to Watching`))
            .catch((error: unknown) => toast(describeError(error)));
        },
      });
    } catch (error) {
      toast(describeError(error));
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (status !== 'WATCHING') {
    return (
      <>
        <button type="button" className="btn btn-primary" disabled={updatingStatus} onClick={() => void startWatching()}>
          {updatingStatus ? 'Starting…' : 'Start watching'}
        </button>
        {(selected.type === 'movie' || next !== null) && (
          <button
            type="button"
            className="btn"
            disabled={starting}
            onClick={() => void start(payload)}
          >
            {selected.type === 'season' ? `Watch episode ${next} with clock` : `Watch ${item.title} with clock`}
          </button>
        )}
      </>
    );
  }

  // Every episode watched: what's left is to call it finished, as on Watching.
  if (selected.type === 'season' && next === null) {
    return (
      <button type="button" className="btn btn-primary" disabled={updatingStatus} onClick={() => void markFinished()}>
        {updatingStatus ? 'Finishing…' : 'Mark finished'}
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        className="btn btn-watch"
        disabled={logging}
        onClick={() => {
          void log(payload).then((logged) => {
            if (logged) onLogged(logged);
          });
        }}
      >
        {selected.type === 'season' ? `Log episode ${next}` : `Log ${item.title}`}
      </button>
      <button type="button" className="btn" disabled={starting} onClick={() => void start(payload)}>
        {selected.type === 'season' ? `Watch episode ${next} with clock` : `Watch ${item.title} with clock`}
      </button>
    </>
  );
}

function Hero({
  series,
  selected,
  onSelectRelease,
  onLogged,
}: {
  series: Series;
  selected: Release | null;
  onSelectRelease: (release: Release) => void;
  onLogged: (session: LoggedSession) => void;
}) {
  const ranking = useApi<Ranking>(paths.ranking('anime'));
  const shows = useApi<Series[]>(paths.series());
  const [choosingCover, setChoosingCover] = useState(false);
  const [editing, setEditing] = useState(false);
  const [addingRelease, setAddingRelease] = useState(false);
  const [scoring, setScoring] = useState(false);
  const cover = coverOf(series);
  const score = showScore(series);
  const rank = ranking.data?.entries.find((e) => e.target.type === 'series' && e.target.id === series.id)?.rank;
  // Started but not ranked yet: the ranking's shelf has it, and the hero offers the way there.
  const waiting =
    !rank && ranking.data?.unranked.some((t) => t.type === 'series' && t.id === series.id);
  const bestGenre = useMemo(() => genreRanks(series, ranking.data, shows.data)[0], [series, ranking.data, shows.data]);
  const { watched, total } = episodeCounts(series);
  const finished = showStatus(series) === 'finished';
  const releases = releasesOf(series);
  const activeKey = selected ? releaseKey(selected) : null;

  return (
    <TintedHero variant="full" bordered series={{ title: series.title, image_url: cover }} className="show-hero-band">
      <div className="show-hero-inner">
        <div className="show-hero">
          {cover ? (
            <div
              className="show-hero-cover im"
              style={bg(sized(cover, SLOT.hero))}
              role="img"
              aria-label={`${series.title} cover`}
            />
          ) : (
            <button
              type="button"
              className="show-hero-cover is-generated"
              tabIndex={-1}
              aria-hidden="true"
              onClick={() => setChoosingCover(true)}
            >
              <GeneratedCover title={series.title} japaneseTitle={series.japanese_title} slot="hero" decorative />
            </button>
          )}
          <div>
            {series.japanese_title && (
              <p className="eyebrow" lang="ja">
                {series.japanese_title}
              </p>
            )}
            <p className="dim show-status">
              <MetaLine
                parts={[
                  <StatusDot key="status" status={showStatus(series)} />,
                  ...series.genres.map((g) => g.name),
                ]}
              />
            </p>
            <h1>{series.title}</h1>
            <dl className="stats">
              {score !== null ? (
                <div>
                  <dt>Score</dt>
                  <dd>{score}</dd>
                </div>
              ) : (
                finished &&
                selected && (
                  <div>
                    <dt>Score</dt>
                    <dd className="stat-action">
                      <button type="button" className="link-btn" onClick={() => setScoring(true)}>
                        Score it
                      </button>
                    </dd>
                  </div>
                )
              )}
              {rank && (
                <div>
                  <dt>All-time</dt>
                  <dd className={rank === 1 ? 'is-first' : undefined}>#{rank}</dd>
                </div>
              )}
              {waiting && (
                <div>
                  <dt>All-time</dt>
                  <dd className="stat-action">
                    <Link to={`/favorites/anime?place=series-${series.id}`}>Place it</Link>
                  </dd>
                </div>
              )}
              {bestGenre && (
                <div>
                  <dt>{bestGenre.genre.name}</dt>
                  <dd>#{bestGenre.rank}</dd>
                </div>
              )}
              <div>
                <dt>Episodes</dt>
                <dd className="num">{finished || !total ? (total ?? watched) : `${watched}/${total}`}</dd>
              </div>
            </dl>
            <div className="actions">
              <ReleaseActions series={series} selected={selected} onLogged={onLogged} />
              <button type="button" className="btn" onClick={() => setChoosingCover(true)}>
                {cover ? 'Change cover' : 'Choose a cover'}
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setEditing(true)}>
                Edit show
              </button>
            </div>
          </div>
        </div>
        <div className="release-switcher">
          <div
            className="release-tabs"
            role="tablist"
            aria-label="Seasons and movies"
            onKeyDown={(event) => {
              const current = releases.findIndex((release) => releaseKey(release) === activeKey);
              const target = rovingTabIndex(event.key, Math.max(current, 0), releases.length);
              if (target === null) return;
              event.preventDefault();
              onSelectRelease(releases[target]);
              const tabs = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
              tabs[target]?.focus();
            }}
          >
            {releases.map((release) => {
              const key = releaseKey(release);
              const selectedTab = key === activeKey;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  className="release-tab"
                  aria-selected={selectedTab}
                  tabIndex={selectedTab || (!activeKey && release === releases[0]) ? 0 : -1}
                  onClick={() => onSelectRelease(release)}
                >
                  {releaseTabLabel(release)}
                </button>
              );
            })}
          </div>
          <button type="button" className="release-tab is-add" onClick={() => setAddingRelease(true)}>
            + Season or movie
          </button>
        </div>
        {scoring && selected && (
          <ReleaseDialog series={series} release={selected} onClose={() => setScoring(false)} />
        )}
        {editing && <ShowDetailsDialog series={series} onClose={() => setEditing(false)} />}
        {addingRelease && (
          <ReleaseDialog series={series} allowTypeSwitch onClose={() => setAddingRelease(false)} />
        )}
        {choosingCover && (
          <Dialog title={`Choose a cover for ${series.title}`} size="wide" onClose={() => setChoosingCover(false)}>
            <p className="dim">Any image saved to {series.title} or to one of its moments.</p>
            <CoverPicker series={series} />
          </Dialog>
        )}
      </div>
    </TintedHero>
  );
}

function SectionTabs({ series, tab, selected }: { series: Series; tab: Tab; selected: Release | null }) {
  const moments = useApi<Moment[]>(paths.moments({ series: series.id }));
  const gallery = useApi<Gallery>(paths.seriesGallery(series.id));
  const rewatches = useApi<Rewatch[]>(paths.rewatches(series.id));
  const { total, watched } = episodeCounts(series);
  const counts: Record<Tab, number | undefined> = {
    overview: undefined,
    episodes: total ?? watched,
    moments: moments.data?.length,
    gallery: gallery.data?.counts.all,
    rewatches: rewatches.data?.length,
  };
  // Counts arrive after the row and widen it, so they bring the tab back into view too.
  const row = useRef<HTMLElement>(null);
  const widths = Object.values(counts).join();
  useEffect(() => showCurrentTab(row.current), [tab, widths]);
  const label: Record<Tab, string> = {
    overview: 'Overview',
    episodes: 'Episodes',
    moments: 'Moments',
    gallery: 'Gallery',
    rewatches: 'Rewatches',
  };
  return (
    <nav className="section-tabs" aria-label="Show sections" ref={row}>
      {TABS.map((key) => {
        const base = key === 'overview' ? `/show/${series.id}` : `/show/${series.id}/${key}`;
        return (
          <Link key={key} to={withReleaseParam(base, selected)} aria-current={tab === key ? 'page' : undefined}>
            {label[key]}
            {counts[key] !== undefined && <span className="dim num">{counts[key]}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

/** /show/:id[/episodes|moments|gallery]: overview first, details behind tabs (README §3). */
export function ShowPage() {
  const params = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const showId = params.showId ?? '';
  const sub = (params['*'] ?? '').split('/')[0];
  const valid = /^\d+$/.test(showId) && (sub === '' || (TABS as readonly string[]).includes(sub));
  const tab: Tab = (TABS as readonly string[]).includes(sub) ? (sub as Tab) : 'overview';
  const show = useApi<Series>(valid ? paths.oneSeries(showId) : null);
  usePageTitle(show.data?.title ?? (valid ? 'Show' : null));
  const [justLogged, setJustLogged] = useState<LoggedSession | null>(null);
  const opener = useMomentOpener();

  if (!valid) return <NotFound />;
  if (show.pending) {
    return (
      <main className="page">
        <Loading label="Loading the show" lines={5} />
      </main>
    );
  }
  if (!show.data) {
    return (
      <main className="page">
        <h1>Show</h1>
        <ErrorState error={show.error} onRetry={() => void show.reload()} />
      </main>
    );
  }

  const series = show.data;
  const selected = selectRelease(series, searchParams.get('release'));
  const activeLogged = justLogged && justLogged.series === series.id ? justLogged : null;

  const select = (release: Release) => {
    const next = new URLSearchParams(searchParams);
    next.set('release', releaseKey(release));
    setSearchParams(next, { replace: true });
    setJustLogged(null);
  };

  return (
    <main>
      <Hero series={series} selected={selected} onSelectRelease={select} onLogged={setJustLogged} />
      <div className="page show-content">
        {show.error !== undefined && <ErrorState error={show.error} onRetry={() => void show.reload()} />}
        {activeLogged && (
          <EpisodeLoggedBar
            session={activeLogged}
            onUndone={() => {
              setJustLogged(null);
              void show.reload();
            }}
            onAddMoment={(kind) => {
              const target = activeLogged.season
                ? { season: activeLogged.season, episode: activeLogged.episode_number ?? undefined }
                : { movie: activeLogged.movie ?? undefined };
              opener.create({ kind, series: series.id, seriesTitle: series.title, ...target });
            }}
            onDismiss={() => setJustLogged(null)}
          />
        )}
        <SectionTabs series={series} tab={tab} selected={selected} />
        {tab === 'overview' && <ShowOverview series={series} selected={selected} />}
        {tab === 'episodes' && <ShowEpisodes series={series} />}
        {tab === 'moments' && <ShowMoments series={series} />}
        {tab === 'gallery' && <ShowGallery series={series} />}
        {tab === 'rewatches' && <ShowRewatches series={series} selected={selected} />}
        {opener.element}
      </div>
    </main>
  );
}
