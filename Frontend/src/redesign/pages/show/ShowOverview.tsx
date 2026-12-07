import { Link } from 'react-router-dom';
import { paths } from '../../api/endpoints';
import type { Gallery, Moment, Series } from '../../api/types';
import { releaseOf, releasesOf } from '../../data/library';
import { useApi } from '../../data/useApi';
import { AddImagesTile } from '../../gallery/AddImagesTile';
import { useGalleryViewer } from '../../gallery/useGalleryViewer';
import { useUpload } from '../../gallery/useUpload';
import { useMomentOpener } from '../../moments/useMomentOpener';
import { MomentCard, MomentGrid } from '../../ui/MomentCard';
import { Async } from '../../ui/states';
import { ShowReleases } from './ShowReleases';

/** Ranked moments first (best rank on top), then the newest. */
export function bestMoments(moments: Moment[], count: number) {
  return [...moments]
    .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || b.created_at.localeCompare(a.created_at))
    .slice(0, count);
}

function Lessons({ series }: { series: Series }) {
  const many = releasesOf(series).length > 1;
  const lessons = releasesOf(series)
    .map((release) => ({ title: releaseOf(release).title, notes: releaseOf(release).notes?.trim() }))
    .filter((lesson) => lesson.notes);
  if (!lessons.length) return null;
  return (
    <section>
      <h2>What it left me with</h2>
      <div className="lessons">
        {lessons.map((lesson) => (
          <figure key={lesson.title} className="lesson">
            <blockquote className="quote">{lesson.notes}</blockquote>
            {many && <figcaption className="dim">{lesson.title}</figcaption>}
          </figure>
        ))}
      </div>
    </section>
  );
}

function Characters({ series }: { series: Series }) {
  const people = series.favorite_characters;
  if (!people.length) return null;
  return (
    <section>
      <h2>
        Characters <Link to={`/characters?series=${series.id}`}>All characters</Link>
      </h2>
      <div className="char-row">
        {people.map((person) => (
          <Link key={person.id} className="char-chip" to={`/character/${person.id}`}>
            {person.image_url ? (
              <span className="im" style={{ backgroundImage: `url(${person.image_url})` }} aria-hidden="true" />
            ) : (
              <span className="hold" aria-hidden="true">
                No portrait
              </span>
            )}
            <span>{person.name}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function GalleryPreview({ series }: { series: Series }) {
  const gallery = useApi<Gallery>(paths.seriesGallery(series.id));
  const viewer = useGalleryViewer();
  const { upload } = useUpload();
  return (
    <section>
      <h2>
        Gallery{' '}
        {gallery.data && gallery.data.counts.all > 5 && (
          <Link to={`/gallery/${series.id}`}>All {gallery.data.counts.all} images</Link>
        )}
      </h2>
      <Async resource={gallery}>
        {(data) => (
          <div className="tiles">
            {data.results.slice(0, 5).map((item, i) => (
              <button
                key={`${item.id}-${i}`}
                type="button"
                className="tile im"
                style={item.thumb_url ? { backgroundImage: `url(${item.thumb_url})` } : undefined}
                aria-label={`Open image ${i + 1}`}
                onClick={() => viewer.show(data.results, i)}
              >
                {series.cover_image === item.id && <span className="tile-badge">Cover</span>}
              </button>
            ))}
            <AddImagesTile onFiles={(files) => void upload(files, { series: series.id }, series.title)} />
          </div>
        )}
      </Async>
      {viewer.element}
    </section>
  );
}

export function ShowOverview({ series }: { series: Series }) {
  const moments = useApi<Moment[]>(paths.moments({ series: series.id }));
  const opener = useMomentOpener();
  return (
    <>
      <Lessons series={series} />
      <section>
        <h2>
          Moments{' '}
          {moments.data && moments.data.length > 3 && (
            <Link to={`/show/${series.id}/moments`}>All {moments.data.length}</Link>
          )}
        </h2>
        <Async
          resource={moments}
          empty={
            <>
              Nothing saved yet. Open an <Link to={`/show/${series.id}/episodes`}>episode</Link> to add a scene, a line
              or a character moment.
            </>
          }
          isEmpty={(list) => list.length === 0}
        >
          {(list) => (
            <MomentGrid>
              {bestMoments(list, 3).map((moment) => (
                <MomentCard key={moment.id} moment={moment} onOpen={opener.open} />
              ))}
            </MomentGrid>
          )}
        </Async>
      </section>
      <Characters series={series} />
      <GalleryPreview series={series} />
      <ShowReleases series={series} />
      {opener.element}
    </>
  );
}
