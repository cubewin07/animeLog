import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { paths } from '../api/endpoints';
import type { Moment, Ranking, Series } from '../api/types';
import {
  coverOf,
  episodeCounts,
  releasesOf,
  seasonLine,
  showScore,
  showStatus,
  STATUS_WORD,
  statusOf,
  WATCHING,
  progressOf,
} from '../data/library';
import { useApi } from '../data/useApi';
import { AddShowDialog } from '../titles/AddShowDialog';
import { GeneratedCover } from '../ui/GeneratedCover';
import { Async } from '../ui/states';
import { StatusDot } from '../ui/StatusDot';
import './library.css';
import { SLOT, sized, useLazyBackground } from '../ui/images';

type Filter = 'all' | 'watching' | 'finished';
type Sort = 'rank' | 'score' | 'az';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'watching', label: 'Watching' },
  { key: 'finished', label: 'Finished' },
];

function countBySeries(moments: Moment[] | undefined) {
  const counts = new Map<number, number>();
  for (const moment of moments ?? []) counts.set(moment.series, (counts.get(moment.series) ?? 0) + 1);
  return counts;
}

function ShowCard({ series, rank, moments }: { series: Series; rank: number | null; moments: number }) {
  const cover = coverOf(series);
  const score = showScore(series);
  const status = showStatus(series);
  const watching = releasesOf(series).find((release) => statusOf(release) === WATCHING);
  const { watched, total } = episodeCounts(series);
  const [ref, style] = useLazyBackground<HTMLSpanElement>(sized(cover, SLOT.wall));

  const details = (
    /* Hover and keyboard focus reveal the details; on touch the card stays clean. */
    <span className="show-card-more" aria-hidden="true">
      <span className="show-card-stats">
        {score !== null && (
          <span>
            <b>{score}</b>score
          </span>
        )}
        {rank !== null && (
          <span>
            <b>#{rank}</b>all-time
          </span>
        )}
      </span>
      {series.genres.length > 0 && <span>{series.genres.map((g) => g.name).join(' · ')}</span>}
      <span>
        {moments ? `${moments} moment${moments === 1 ? '' : 's'} saved` : 'No moments yet'} ·{' '}
        <StatusDot status={status} />
      </span>
      {watching && (
        <span className="show-card-progress">
          <i style={{ width: `${progressOf(watching) * 100}%` }} />
        </span>
      )}
    </span>
  );

  return (
    <Link className="show-card" to={`/show/${series.id}`}>
      {cover ? (
        <span ref={ref} className="show-card-cover im" style={style} role="img" aria-label={`${series.title} cover`}>
          {details}
        </span>
      ) : (
        <GeneratedCover
          title={series.title}
          japaneseTitle={series.japanese_title}
          slot="wall"
          className="show-card-cover"
        >
          {details}
        </GeneratedCover>
      )}
      <b className="show-card-name">{series.title}</b>
      <span className="show-card-line num">{seasonLine(series)}</span>
      <span className="visually-hidden">
        {[
          score !== null && `Score ${score}`,
          rank !== null && `number ${rank} all-time`,
          STATUS_WORD[status],
          total ? `${watched} of ${total} episodes` : null,
        ]
          .filter(Boolean)
          .join(', ')}
      </span>
    </Link>
  );
}

/** Library: a wall of covers. Filter All / Watching / Finished, sort by rank, score or A–Z (README §3). */
export function LibraryPage() {
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const filter = (['watching', 'finished'].includes(params.get('show') ?? '') ? params.get('show') : 'all') as Filter;
  const sort = (['score', 'az'].includes(params.get('sort') ?? '') ? params.get('sort') : 'rank') as Sort;
  const shows = useApi<Series[]>(paths.series());
  const ranking = useApi<Ranking>(paths.ranking('anime'));
  const moments = useApi<Moment[]>(paths.moments());

  const ranks = useMemo(() => {
    const map = new Map<number, number>();
    for (const entry of ranking.data?.entries ?? []) {
      if (entry.target.type === 'series') map.set(entry.target.id, entry.rank);
    }
    return map;
  }, [ranking.data]);
  const counts = useMemo(() => countBySeries(moments.data), [moments.data]);

  const setParam = (key: string, value: string, fallback: string) => {
    const next = new URLSearchParams(params);
    if (value === fallback) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const dialogOpen = adding || params.get('add') === '1';

  const closeDialog = () => {
    setAdding(false);
    if (params.has('add')) setParam('add', '', '');
  };

  return (
    <main className="page">
      <div className="page-head">
        <h1>Library</h1>
        <button type="button" className="btn" onClick={() => setAdding(true)}>
          + Add show
        </button>
      </div>
      {dialogOpen && <AddShowDialog onClose={closeDialog} />}
      <Async
        resource={shows}
        empty={
          <>
            No shows yet.{' '}
            <button type="button" className="link-btn" onClick={() => setAdding(true)}>
              Add your first one
            </button>
            .
          </>
        }
        isEmpty={(list) => list.length === 0}
      >
        {(list) => {
          const visible = list.filter((series) => filter === 'all' || showStatus(series) === filter);
          const rankOf = (s: Series) => ranks.get(s.id) ?? Number.MAX_SAFE_INTEGER;
          visible.sort((a, b) => {
            if (sort === 'score') return (showScore(b) ?? -1) - (showScore(a) ?? -1) || a.title.localeCompare(b.title);
            if (sort === 'az') return a.title.localeCompare(b.title);
            return rankOf(a) - rankOf(b) || a.title.localeCompare(b.title);
          });
          const count = (key: Filter) =>
            key === 'all' ? list.length : list.filter((s) => showStatus(s) === key).length;
          return (
            <>
              <div className="toolbar">
                <div className="segments" role="group" aria-label="Show">
                  {FILTERS.map(({ key, label }) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={filter === key}
                      onClick={() => setParam('show', key, 'all')}
                    >
                      {key === 'all' ? label : <StatusDot status={key} label={label} />}{' '}
                      <span className="dim num">{count(key)}</span>
                    </button>
                  ))}
                </div>
                <label className="visually-hidden" htmlFor="library-sort">
                  Sort
                </label>
                <select
                  id="library-sort"
                  className="select"
                  value={sort}
                  onChange={(event) => setParam('sort', event.target.value, 'rank')}
                >
                  <option value="rank">Sort by my rank</option>
                  <option value="score">Sort by score</option>
                  <option value="az">Sort A–Z</option>
                </select>
              </div>
              {visible.length === 0 ? (
                <p className="empty">Nothing here yet.</p>
              ) : (
                <div className="wall">
                  {visible.map((series) => (
                    <ShowCard
                      key={series.id}
                      series={series}
                      rank={ranks.get(series.id) ?? null}
                      moments={counts.get(series.id) ?? 0}
                    />
                  ))}
                </div>
              )}
            </>
          );
        }}
      </Async>
    </main>
  );
}
