import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../api/endpoints';
import type { Series } from '../../api/types';
import { coverOf } from '../../data/library';
import { similarShows, type SimilarShow } from '../../data/similar';
import { useApi } from '../../data/useApi';
import { ShowDetailsDialog } from '../../titles/ShowDetailsDialog';
import { GeneratedCover } from '../../ui/GeneratedCover';
import { SLOT, sized, useLazyBackground } from '../../ui/images';
import { Async } from '../../ui/states';
import '../library.css';
import './similarShows.css';

const SHARED_SHOWN = 3;

function SimilarCard({ match: { series, shared } }: { match: SimilarShow }) {
  const cover = coverOf(series);
  const [ref, style] = useLazyBackground<HTMLSpanElement>(sized(cover, SLOT.pick));
  return (
    <Link className="show-card" to={`/show/${series.id}`}>
      {cover ? (
        <span ref={ref} className="show-card-cover im" style={style} aria-hidden="true" />
      ) : (
        <GeneratedCover
          title={series.title}
          japaneseTitle={series.japanese_title}
          className="show-card-cover"
          decorative
        />
      )}
      <b className="show-card-name">{series.title}</b>{' '}
      <span className="show-card-line">
        {shared
          .slice(0, SHARED_SHOWN)
          .map((genre) => genre.name)
          .join(', ')}
      </span>
    </Link>
  );
}

/** Shows from your library like this one, for when a friend liked it too. */
export function SimilarShows({ series }: { series: Series }) {
  const headingId = useId();
  const library = useApi<Series[]>(paths.series());
  const [editing, setEditing] = useState(false);
  const matches = useMemo(() => similarShows(series, library.data ?? []), [series, library.data]);

  return (
    <section className="similar" aria-labelledby={headingId}>
      <h2 id={headingId}>Similar series</h2>
      {series.genres.length === 0 ? (
        <p className="dim">
          <button type="button" className="link-btn" onClick={() => setEditing(true)}>
            Add genres to {series.title}
          </button>{' '}
          to see shows like it here.
        </p>
      ) : (
        <Async
          resource={library}
          isEmpty={() => matches.length === 0}
          empty="Nothing else you’ve watched shares its genres yet."
        >
          {() => (
            <ul className="similar-list">
              {matches.map((match) => (
                <li key={match.series.id}>
                  <SimilarCard match={match} />
                </li>
              ))}
            </ul>
          )}
        </Async>
      )}
      {editing && <ShowDetailsDialog series={series} onClose={() => setEditing(false)} />}
    </section>
  );
}
