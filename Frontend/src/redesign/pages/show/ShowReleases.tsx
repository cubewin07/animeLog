import { useState } from 'react';
import type { Series } from '../../api/types';
import { releaseOf, releasesOf, type Release } from '../../data/library';
import { ReleaseDialog } from '../../titles/ReleaseDialog';
import { type ReleaseType } from '../../titles/titles';
import { MetaLine } from '../../ui/MetaLine';
import { StatusDot } from '../../ui/StatusDot';

function lengthLine(release: Release) {
  if (release.type === 'movie') {
    const { progress_minutes: watched, total_minutes: total } = release.movie;
    return total ? `Movie · ${watched} of ${total} min` : 'Movie';
  }
  const { progress, total_episodes: total } = release.season;
  return total ? `${progress} of ${total} episodes` : `${progress} episodes watched`;
}

/** Seasons and movies: each with its status and an Edit button, then + Add a season / + Add a movie. */
export function ShowReleases({ series }: { series: Series }) {
  const [editing, setEditing] = useState<Release | null>(null);
  const [adding, setAdding] = useState<ReleaseType | null>(null);
  const releases = releasesOf(series);

  return (
    <section>
      <h2>Seasons and movies</h2>
      {releases.length > 0 && (
        <ul className="releases">
          {releases.map((release) => {
            const item = releaseOf(release);
            return (
              <li key={`${release.type}-${item.id}`} className="release-row">
                <span>
                  <b>{item.title}</b>
                  <span className="dim num">
                    <MetaLine parts={[<StatusDot key="status" status={item.status} />, lengthLine(release)]} />
                  </span>
                </span>
                <span className={`release-score num${item.rating ? '' : ' dim'}`} aria-label={item.rating ? `Score ${item.rating} out of 10` : undefined}>
                  {item.rating ? `${item.rating}/10` : 'No score'}
                </span>
                <button
                  type="button"
                  className="btn btn-quiet"
                  aria-label={`Edit ${item.title}`}
                  onClick={() => setEditing(release)}
                >
                  Edit
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="actions release-adds">
        <button type="button" className="btn" onClick={() => setAdding('season')}>
          + Add a season
        </button>
        <button type="button" className="btn" onClick={() => setAdding('movie')}>
          + Add a movie
        </button>
      </div>
      {editing && <ReleaseDialog series={series} release={editing} onClose={() => setEditing(null)} />}
      {adding && <ReleaseDialog series={series} type={adding} onClose={() => setAdding(null)} />}
    </section>
  );
}
