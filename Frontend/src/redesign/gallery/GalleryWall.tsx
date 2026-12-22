import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { GalleryItem, Series } from '../api/types';
import { SLOT, sized } from '../ui/images';
import { useMediaQuery } from '../ui/useMediaQuery';
import { columnCount, fillColumns } from './columns';
import { altOf, ownerOf } from './useGalleryViewer';

/** Images added to the page each time you near the bottom. */
const BATCH = 48;

/**
 * The gallery's masonry, a batch at a time as you scroll. New pictures go to the shortest columns,
 * so the ones you're looking at never change place.
 * Give it a `key` for the show and source, so a new view starts from the top.
 */
export function GalleryWall({
  items,
  shows,
  allShows,
  onOpen,
}: {
  items: GalleryItem[];
  shows: Series[];
  /** Every show at once: labels then say which show a picture is from. */
  allShows: boolean;
  onOpen: (index: number) => void;
}) {
  const wall = useRef<HTMLDivElement>(null);
  const phone = useMediaQuery('(max-width: 820px)');
  const [columns, setColumns] = useState<number[][]>([]);
  const count = columns.reduce((sum, column) => sum + column.length, 0);

  const more = useCallback(() => {
    // Measured, not guessed: by now the last batch has mostly loaded at its real shape.
    const heights = [...(wall.current?.children ?? [])].map((column) => {
      const last = column.lastElementChild as HTMLElement | null;
      return last ? (last.offsetTop + last.offsetHeight) / column.clientWidth : 0;
    });
    setColumns((current) => {
      const placed = current.reduce((sum, column) => sum + column.length, 0);
      return fillColumns(current, heights, placed, Math.min(placed + BATCH, items.length));
    });
  }, [items.length]);

  // Lays the wall out before first paint, and again when the window fits another number of columns
  // or the pictures change (one added or deleted), keeping as many on the page as there were.
  useLayoutEffect(() => {
    const node = wall.current;
    if (!node) return;
    const layOut = (force: boolean) => {
      const n = columnCount(node.clientWidth, phone);
      setColumns((current) => {
        if (!force && current.length === n) return current;
        const shown = Math.max(BATCH, current.reduce((sum, column) => sum + column.length, 0));
        const empty = Array.from({ length: n }, () => []);
        return fillColumns(empty, [], 0, Math.min(shown, items.length));
      });
    };
    layOut(true);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => layOut(false));
    observer.observe(node);
    return () => observer.disconnect();
  }, [items.length, phone]);

  const watchEnd = useCallback(
    (node: HTMLElement | null) => {
      if (!node || typeof IntersectionObserver === 'undefined') return;
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          observer.disconnect();
          more();
        },
        { rootMargin: '800px 0px' }
      );
      observer.observe(node);
      return () => observer.disconnect();
    },
    [more]
  );

  return (
    <>
      <div className="masonry" ref={wall}>
        {columns.map((column, c) => (
          <div className="masonry-column" key={c}>
            {column.map((i) => {
              const item = items[i];
              if (!item) return null;
              const owner = ownerOf(item);
              const isCover = shows.some((s) => s.cover_image === item.id && s.id === item.series?.id);
              return (
                <button
                  key={`${item.id}-${i}`}
                  type="button"
                  className="masonry-item"
                  aria-label={`${altOf(item)}${owner ? `, from ${owner.label}` : ''}`}
                  onClick={() => onOpen(i)}
                >
                  {item.thumb_url ? (
                    <img src={sized(item.thumb_url, SLOT.tile) ?? undefined} alt="" loading="lazy" decoding="async" />
                  ) : (
                    <span className="masonry-missing hold">No file</span>
                  )}
                  {owner && (
                    <span className="masonry-label" aria-hidden="true">
                      {owner.label}
                      {allShows && item.series && !owner.label.includes(item.series.title)
                        ? ` · ${item.series.title}`
                        : ''}
                    </span>
                  )}
                  {isCover && <span className="tile-badge masonry-badge">Cover</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {count < items.length && (
        // A new key per batch, so the observer is set up again while the button is still in view.
        <p className="masonry-more" key={count} ref={watchEnd}>
          <button type="button" className="btn" onClick={more}>
            Show more images
          </button>
        </p>
      )}
    </>
  );
}
