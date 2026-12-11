import { useCallback, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { GalleryItem, Series } from '../api/types';
import { invalidate } from '../data/store';
import { useApi } from '../data/useApi';
import { ImageViewer, type ViewerImage } from '../ui/ImageViewer';
import { KIND_INFO } from '../ui/kinds';
import { useToast } from '../ui/Toast';

/** "Scene · Steins;Gate ep 12", a character's name, or the show: where an image came from. */
export function ownerOf(item: GalleryItem): ViewerImage['owner'] {
  if (item.character) return { label: item.character.name, href: `/character/${item.character.id}` };
  if (item.moment && item.series) {
    const ep = item.moment.episode_number ? ` ep ${item.moment.episode_number}` : '';
    return {
      label: `${KIND_INFO[item.moment.kind].word} · ${item.series.title}${ep}`,
      href: `/show/${item.series.id}/moments?moment=${item.moment.id}`,
    };
  }
  return item.series ? { label: item.series.title, href: `/show/${item.series.id}` } : undefined;
}

export function altOf(item: GalleryItem): string {
  return item.alt_text || item.title || (item.character ? item.character.name : (item.series?.title ?? 'Image'));
}

function nickname(name: string) {
  return name.split(/\s+/)[0] || name;
}

/** Re-read everything a new cover or portrait shows up in. */
export function refreshPictures() {
  return invalidate('/series/', '/characters/', '/gallery/', '/search/', '/rankings/', '/sessions/');
}

function ItemActions({ item }: { item: GalleryItem }) {
  const toast = useToast();
  const show = useApi<Series>(item.series ? paths.oneSeries(item.series.id) : null);
  const [busy, setBusy] = useState(false);

  const run = async (change: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await change();
      await refreshPictures();
      toast(done);
    } catch (error) {
      toast(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const series = item.series;
  const person = item.character;
  const portraitId = show.data?.favorite_characters.find((c) => c.id === person?.id)?.cover_image;
  const isPortrait = show.data ? portraitId === item.id : item.role === 'portrait';
  const isCover = show.data?.cover_image === item.id;

  return (
    <>
      {person &&
        (isPortrait ? (
          <span className="dim">{person.name}'s portrait</span>
        ) : (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() =>
              void run(() => api.characters.setPortrait(person.id, item.id), `${person.name}'s portrait changed`)
            }
          >
            Use as {nickname(person.name)}'s portrait
          </button>
        ))}
      {series &&
        (isCover ? (
          <span className="dim">This is the cover</span>
        ) : (
          <button
            type="button"
            className="btn"
            disabled={busy || !show.data}
            onClick={() => void run(() => api.series.setCover(series.id, item.id), `Cover of ${series.title} changed`)}
          >
            Use as cover
          </button>
        ))}
      {item.moment && series && (
        <Link className="btn btn-primary" to={`/show/${series.id}/moments?moment=${item.moment.id}`}>
          Open the {KIND_INFO[item.moment.kind].word.toLowerCase()}
        </Link>
      )}
    </>
  );
}

/** The image viewer over a list of gallery items, with Use as cover / portrait. Render `element` once. */
export function useGalleryViewer() {
  const [open, setOpen] = useState<{ items: GalleryItem[]; index: number } | null>(null);
  const show = useCallback((items: GalleryItem[], index: number) => setOpen({ items, index }), []);
  const close = useCallback(() => setOpen(null), []);

  let element: ReactNode = null;
  if (open) {
    const byId = new Map(open.items.map((item) => [item.id, item]));
    element = (
      <ImageViewer
        title="Image"
        startIndex={open.index}
        images={open.items.map((item) => ({
          id: item.id,
          url: item.url,
          thumbUrl: item.thumb_url,
          alt: altOf(item),
          owner: ownerOf(item),
        }))}
        actions={(image) => {
          const item = byId.get(image.id);
          return item ? <ItemActions item={item} /> : null;
        }}
        onClose={close}
      />
    );
  }
  return { show, close, element, isOpen: open !== null };
}
