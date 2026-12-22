import { useCallback, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { GalleryItem, Series } from '../api/types';
import { invalidate } from '../data/store';
import { refreshAfterWrite } from '../data/refresh';
import { useApi } from '../data/useApi';
import { ImageViewer, type ViewerImage } from '../ui/ImageViewer';
import { KIND_INFO } from '../ui/kinds';
import { useToast } from '../ui/Toast';
import '../moments/editor.css';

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
  return refreshAfterWrite('/series/', '/characters/', '/gallery/', '/rankings/', '/sessions/');
}

function ItemActions({ item, onDeleted }: { item: GalleryItem; onDeleted: (id: number) => void }) {
  const toast = useToast();
  const show = useApi<Series>(item.series ? paths.oneSeries(item.series.id) : null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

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

  // What goes blank when this image does, said in the warning before anything is deleted.
  const uses = [
    isCover && series ? `the cover of ${series.title}` : '',
    isPortrait && person ? `${person.name}'s portrait` : '',
    item.moment && series ? `a ${KIND_INFO[item.moment.kind].word.toLowerCase()} from ${series.title}` : '',
  ].filter(Boolean);

  const remove = async () => {
    setBusy(true);
    try {
      await api.images.remove(item.id);
      await refreshPictures();
      await invalidate('/moments/');
      toast('Image deleted');
      onDeleted(item.id);
    } catch (error) {
      toast(describeError(error));
      setBusy(false);
    }
  };

  if (confirming) {
    return (
      <div className="viewer-confirm" role="alert">
        <p>
          <strong>Delete this image for good?</strong>{' '}
          {uses.length > 0 && <>It’s {uses.join(' and ')}, and that place will be left without it. </>}
          It’s removed from your library and your Cloudinary storage, and this can’t be undone.
        </p>
        <div className="actions">
          <button type="button" className="btn editor-delete" disabled={busy} onClick={() => void remove()}>
            Yes, delete it for good
          </button>
          <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => setConfirming(false)}>
            Keep it
          </button>
        </div>
      </div>
    );
  }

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
      <button type="button" className="btn btn-quiet editor-delete-ask" onClick={() => setConfirming(true)}>
        Delete image
      </button>
    </>
  );
}

/** The image viewer over a list of gallery items, with Use as cover / portrait. Render `element` once. */
export function useGalleryViewer() {
  const [open, setOpen] = useState<{ items: GalleryItem[]; index: number } | null>(null);
  const show = useCallback((items: GalleryItem[], index: number) => setOpen({ items, index }), []);
  const close = useCallback(() => setOpen(null), []);
  // After a delete, stay in the viewer on the next image; close it when none are left.
  const dropped = useCallback(
    (id: number) =>
      setOpen((current) => {
        if (!current) return null;
        const at = current.items.findIndex((item) => item.id === id);
        const items = current.items.filter((item) => item.id !== id);
        return items.length ? { items, index: Math.min(Math.max(at, 0), items.length - 1) } : null;
      }),
    []
  );

  let element: ReactNode = null;
  if (open) {
    const byId = new Map(open.items.map((item) => [item.id, item]));
    element = (
      <ImageViewer
        key={open.items.map((item) => item.id).join(',')}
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
          return item ? <ItemActions key={item.id} item={item} onDeleted={dropped} /> : null;
        }}
        onClose={close}
      />
    );
  }
  return { show, close, element, isOpen: open !== null };
}
