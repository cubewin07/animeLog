import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { paths } from '../../api/endpoints';
import type { Gallery, Moment, Ranking, Series, WatchSession } from '../../api/types';
import {
  COMPLETED,
  coverOf,
  episodeCounts,
  nextEpisode,
  releaseOf,
  releasesOf,
  showScore,
  showStatus,
} from '../../data/library';
import { useStartWatching } from '../../data/sessions';
import { useApi } from '../../data/useApi';
import { CoverPicker } from '../../gallery/CoverPicker';
import { ShowDetailsDialog } from '../../titles/ShowDetailsDialog';
import { Dialog } from '../../ui/Dialog';
import { GeneratedCover } from '../../ui/GeneratedCover';
import { StatusDot } from '../../ui/StatusDot';
import { TintedHero } from '../../ui/TintedHero';
import { ErrorState, Loading } from '../../ui/states';
import { NotFound } from '../PlacePage';
import { ShowEpisodes } from './ShowEpisodes';
import { ShowGallery } from './ShowGallery';
import { ShowMoments } from './ShowMoments';
import { ShowOverview } from './ShowOverview';
import './show.css';
import { SLOT, bg, sized } from '../../ui/images';

const TABS = ['overview', 'episodes', 'moments', 'gallery'] as const;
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

function WatchButton({ series }: { series: Series }) {
  const { start, starting } = useStartWatching();
  const { data: session } = useApi<WatchSession | null>(paths.currentSession());
  if (session && session.series === series.id) {
    return (
      <Link className="btn btn-watch" to={`/watch/${session.id}`}>
        Back to {session.episode_number ? `episode ${session.episode_number}` : 'the movie'}
      </Link>
    );
  }
  const release = releasesOf(series).find(
    (r) => releaseOf(r).status !== COMPLETED && (r.type === 'movie' || nextEpisode(r.season) !== null)
  );
  if (!release) return null;
  const next = release.type === 'season' ? nextEpisode(release.season) : null;
  return (
    <button
      type="button"
      className="btn btn-watch"
      disabled={starting}
      onClick={() =>
        void start(
          release.type === 'season'
            ? { season: release.season.id, episode_number: next ?? undefined }
            : { movie: release.movie.id }
        )
      }
    >
      {release.type === 'season' ? `Watch episode ${next}` : `Watch ${release.movie.title}`}
    </button>
  );
}

function Hero({ series }: { series: Series }) {
  const ranking = useApi<Ranking>(paths.ranking('anime'));
  const shows = useApi<Series[]>(paths.series());
  const [choosingCover, setChoosingCover] = useState(false);
  const [editing, setEditing] = useState(false);
  const cover = coverOf(series);
  const score = showScore(series);
  const rank = ranking.data?.entries.find((e) => e.target.type === 'series' && e.target.id === series.id)?.rank;
  const bestGenre = useMemo(() => genreRanks(series, ranking.data, shows.data)[0], [series, ranking.data, shows.data]);
  const { watched, total } = episodeCounts(series);
  const finished = showStatus(series) === 'finished';

  return (
    <TintedHero variant="full" series={{ title: series.title, image_url: cover }} className="show-hero-band">
      <div className="show-hero-inner show-hero">
        {cover ? (
          <div
            className="show-hero-cover im"
            style={bg(sized(cover, SLOT.hero))}
            role="img"
            aria-label={`${series.title} cover`}
          />
        ) : (
          <button type="button" className="show-hero-cover is-generated" onClick={() => setChoosingCover(true)}>
            <GeneratedCover title={series.title} japaneseTitle={series.japanese_title} slot="hero" decorative />
            <span className="show-hero-cover-chip">+ Choose a cover</span>
          </button>
        )}
        <div>
          {series.japanese_title && (
            <p className="eyebrow" lang="ja">
              {series.japanese_title}
            </p>
          )}
          <p className="dim show-status">
            <StatusDot status={showStatus(series)} />
            {series.genres.length > 0 && ` · ${series.genres.map((g) => g.name).join(' · ')}`}
          </p>
          <h1>{series.title}</h1>
          <dl className="stats">
            <div>
              <dt>Score</dt>
              <dd>{score ?? '—'}</dd>
            </div>
            <div>
              <dt>All-time</dt>
              <dd className={rank === 1 ? 'is-first' : undefined}>{rank ? `#${rank}` : '—'}</dd>
            </div>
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
            <WatchButton series={series} />
            <button type="button" className="btn" onClick={() => setChoosingCover(true)}>
              Change cover
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setEditing(true)}>
              Edit show
            </button>
          </div>
        </div>
        {editing && <ShowDetailsDialog series={series} onClose={() => setEditing(false)} />}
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

function SectionTabs({ series, tab }: { series: Series; tab: Tab }) {
  const moments = useApi<Moment[]>(paths.moments({ series: series.id }));
  const gallery = useApi<Gallery>(paths.seriesGallery(series.id));
  const { total, watched } = episodeCounts(series);
  const counts: Record<Tab, number | undefined> = {
    overview: undefined,
    episodes: total ?? watched,
    moments: moments.data?.length,
    gallery: gallery.data?.counts.all,
  };
  const label: Record<Tab, string> = {
    overview: 'Overview',
    episodes: 'Episodes',
    moments: 'Moments',
    gallery: 'Gallery',
  };
  return (
    <nav className="section-tabs" aria-label="Show sections">
      {TABS.map((key) => (
        <Link
          key={key}
          to={key === 'overview' ? `/show/${series.id}` : `/show/${series.id}/${key}`}
          aria-current={tab === key ? 'page' : undefined}
        >
          {label[key]}
          {counts[key] !== undefined && <span className="dim num">{counts[key]}</span>}
        </Link>
      ))}
    </nav>
  );
}

/** /show/:id[/episodes|moments|gallery]: overview first, details behind tabs (README §3). */
export function ShowPage() {
  const params = useParams();
  const showId = params.showId ?? '';
  const sub = (params['*'] ?? '').split('/')[0];
  const valid = /^\d+$/.test(showId) && (sub === '' || (TABS as readonly string[]).includes(sub));
  const tab: Tab = (TABS as readonly string[]).includes(sub) ? (sub as Tab) : 'overview';
  const show = useApi<Series>(valid ? paths.oneSeries(showId) : null);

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
  return (
    <main>
      <Hero series={series} />
      <div className="page show-content">
        {show.error !== undefined && <ErrorState error={show.error} onRetry={() => void show.reload()} />}
        <SectionTabs series={series} tab={tab} />
        {tab === 'overview' && <ShowOverview series={series} />}
        {tab === 'episodes' && <ShowEpisodes series={series} />}
        {tab === 'moments' && <ShowMoments series={series} />}
        {tab === 'gallery' && <ShowGallery series={series} />}
      </div>
    </main>
  );
}
