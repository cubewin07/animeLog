import { useRef, useState, type DragEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { paths } from '../api/endpoints';
import type { Gallery, GallerySource, Series } from '../api/types';
import { coverOf } from '../data/library';
import { useApi } from '../data/useApi';
import { NotFound } from '../pages/PlacePage';
import { Dropzone } from '../ui/Dropzone';
import { GeneratedCover } from '../ui/GeneratedCover';
import { imageFiles } from '../ui/files';
import { Async } from '../ui/states';
import { AddImagesDialog } from './AddImagesDialog';
import { altOf, ownerOf, useGalleryViewer } from './useGalleryViewer';
import './gallery.css';
import { SLOT, bg, sized } from '../ui/images';

const SOURCES: { key: 'all' | GallerySource; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'series', label: 'Series art' },
  { key: 'scene', label: 'Scenes' },
  { key: 'line', label: 'Lines' },
  { key: 'character', label: 'Characters' },
];

/** Gallery: every image you saved, by show and source, and the place to add new ones (README §3). */
export function GalleryPage() {
  const { showId } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const valid = showId === undefined || /^\d+$/.test(showId);
  const series = showId ? Number(showId) : undefined;
  const source = SOURCES.find((s) => s.key !== 'all' && s.key === params.get('source'))?.key ?? 'all';
  const shows = useApi<Series[]>(paths.series());
  const gallery = useApi<Gallery>(valid ? paths.gallery({ series }) : null);
  const viewer = useGalleryViewer();
  const [adding, setAdding] = useState<File[] | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const current = shows.data?.find((s) => s.id === series);

  if (!valid) return <NotFound />;

  const chooseSource = (key: string) => {
    const next = new URLSearchParams(params);
    if (key === 'all') next.delete('source');
    else next.set('source', key);
    setParams(next, { replace: true });
  };

  // Drop screenshots anywhere on the page, not only on the box.
  const onDragOver = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files') || adding) return;
    event.preventDefault();
    setDragging(true);
  };
  const onDrop = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files') || adding) return;
    event.preventDefault();
    setDragging(false);
    const files = imageFiles(event.dataTransfer);
    if (files.length) setAdding(files);
  };

  return (
    <main
      className={`page gallery-page${dragging ? ' is-dragging' : ''}`}
      onDragOver={onDragOver}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <div className="gallery-head">
        <h1>Gallery</h1>
        <button type="button" className="btn btn-primary" onClick={() => picker.current?.click()}>
          + Add images
        </button>
        <input
          ref={picker}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(event) => {
            const files = imageFiles(event.target.files);
            event.target.value = '';
            if (files.length) setAdding(files);
          }}
        />
      </div>

      <nav className="picker" aria-label="Show">
        <Link className="picker-item" to="/gallery" aria-current={series === undefined ? 'page' : undefined}>
          <span className="picker-cover picker-all">All</span>
          <span className="picker-name">All shows</span>
        </Link>
        {(shows.data ?? []).map((s) => {
          const cover = coverOf(s);
          return (
            <Link
              key={s.id}
              className="picker-item"
              to={`/gallery/${s.id}${source === 'all' ? '' : `?source=${source}`}`}
              aria-current={series === s.id ? 'page' : undefined}
            >
              {cover ? (
                <span className="picker-cover im" style={bg(sized(cover, SLOT.thumb))} aria-hidden="true" />
              ) : (
                <GeneratedCover
                  title={s.title}
                  japaneseTitle={s.japanese_title}
                  slot="compact"
                  className="picker-cover"
                  decorative
                />
              )}
              <span className="picker-name">{s.title}</span>
            </Link>
          );
        })}
      </nav>

      <Async resource={gallery}>
        {(data) => {
          const items = source === 'all' ? data.results : data.results.filter((item) => item.source === source);
          return (
            <>
              <div className="toolbar">
                <div className="segments" role="group" aria-label="Source">
                  {SOURCES.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      aria-pressed={source === s.key}
                      onClick={() => chooseSource(s.key)}
                    >
                      {s.label} <span className="dim num">{data.counts[s.key]}</span>
                    </button>
                  ))}
                </div>
                {current && (
                  <Link className="btn" to={`/show/${current.id}`}>
                    Open {current.title}
                  </Link>
                )}
              </div>
              <div className="gallery-drop">
                <Dropzone catchPaste={!adding && !viewer.isOpen} onFiles={setAdding}>
                  Drop or paste screenshots here, or click to choose. Next you pick the show
                  {current ? ` (${current.title} is already selected)` : ''} and, if you like, a character.
                </Dropzone>
              </div>
              {items.length ? (
                <div className="masonry">
                  {items.map((item, i) => {
                    const owner = ownerOf(item);
                    const isCover = shows.data?.some((s) => s.cover_image === item.id && s.id === item.series?.id);
                    return (
                      <button
                        key={`${item.id}-${i}`}
                        type="button"
                        className="masonry-item"
                        aria-label={`${altOf(item)}${owner ? `, from ${owner.label}` : ''}`}
                        onClick={() => viewer.show(items, i)}
                      >
                        {item.thumb_url ? (
                          <img
                            src={sized(item.thumb_url, SLOT.tile) ?? undefined}
                            alt=""
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <span className="masonry-missing hold">No file</span>
                        )}
                        {owner && (
                          <span className="masonry-label" aria-hidden="true">
                            {owner.label}
                            {series === undefined && item.series && !owner.label.includes(item.series.title)
                              ? ` · ${item.series.title}`
                              : ''}
                          </span>
                        )}
                        {isCover && <span className="tile-badge masonry-badge">Cover</span>}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="empty">No images here yet.</p>
              )}
            </>
          );
        }}
      </Async>
      {viewer.element}
      {adding && (
        <AddImagesDialog
          files={adding}
          series={series}
          onClose={() => setAdding(null)}
          onSaved={(id) => navigate(`/gallery/${id}`)}
        />
      )}
    </main>
  );
}
