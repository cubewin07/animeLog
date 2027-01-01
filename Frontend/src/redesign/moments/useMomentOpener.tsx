import { useCallback, useState, type ReactNode } from 'react';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Moment, Series } from '../api/types';
import { refreshAfterWrite } from '../data/refresh';
import { useApi } from '../data/useApi';
import { ImageViewer, type ViewerImage } from '../ui/ImageViewer';
import { KIND_INFO } from '../ui/kinds';
import { useToast } from '../ui/Toast';
import { draftFromMoment, newDraft, type Draft, type NewMomentContext } from './draft';
import { MomentEditor } from './MomentEditor';

type Open = { mode: 'view'; moment: Moment; index: number } | { mode: 'edit'; draft: Draft };

function nickname(name: string) {
  return name.split(/\s+/)[0] || name;
}

/** "Use as cover", "Use as Kurisu's portrait", "Edit" for one image of a moment. */
function MomentImageActions({ moment, image, onEdit }: { moment: Moment; image: ViewerImage; onEdit: () => void }) {
  const toast = useToast();
  const show = useApi<Series>(paths.oneSeries(moment.series));
  const [busy, setBusy] = useState(false);
  const person = moment.characters[0];
  const isCover = show.data?.cover_image === image.id;
  const isPortrait = show.data?.favorite_characters.find((c) => c.id === person?.id)?.cover_image === image.id;

  const run = async (change: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await change();
      await refreshAfterWrite('/series/', '/characters/', '/gallery/', '/rankings/');
      toast(done);
    } catch (error) {
      toast(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {person && isPortrait && <span className="dim">{person.name}'s portrait</span>}
      {person && !isPortrait && (
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() =>
            void run(() => api.characters.setPortrait(person.id, image.id), `${person.name}'s portrait changed`)
          }
        >
          Use as {nickname(person.name)}'s portrait
        </button>
      )}
      {isCover ? (
        <span className="dim">This is the cover</span>
      ) : (
        <button
          type="button"
          className="btn"
          disabled={busy || !show.data}
          onClick={() =>
            void run(() => api.series.setCover(moment.series, image.id), `Cover of ${moment.series_title} changed`)
          }
        >
          Use as cover
        </button>
      )}
      <button type="button" className="btn btn-primary" onClick={onEdit}>
        Edit
      </button>
    </>
  );
}

/**
 * Opening a moment: the image viewer when it has images, the editor when it doesn't
 * (DESIGN §6). Render `element` once in the page.
 */
export function useMomentOpener(options: { onSaved?: (moment: Moment) => void } = {}) {
  const [current, setCurrent] = useState<Open | null>(null);
  const { onSaved } = options;

  const open = useCallback((moment: Moment, index = 0) => {
    setCurrent(
      moment.images.length ? { mode: 'view', moment, index } : { mode: 'edit', draft: draftFromMoment(moment) }
    );
  }, []);
  const edit = useCallback((moment: Moment) => setCurrent({ mode: 'edit', draft: draftFromMoment(moment) }), []);
  const create = useCallback((context: NewMomentContext) => setCurrent({ mode: 'edit', draft: newDraft(context) }), []);
  const close = useCallback(() => setCurrent(null), []);

  let element: ReactNode = null;
  if (current?.mode === 'edit') {
    element = (
      <MomentEditor key={current.draft.id ?? 'new'} initial={current.draft} onClose={close} onSaved={onSaved} />
    );
  } else if (current?.mode === 'view') {
    const { moment } = current;
    const ep = moment.episode_number ? ` · episode ${moment.episode_number}` : '';
    element = (
      <ImageViewer
        title={`${KIND_INFO[moment.kind].word}${ep}`}
        startIndex={current.index}
        images={moment.images.map((image) => ({
          id: image.id,
          url: image.url,
          thumbUrl: image.thumb_url,
          alt: image.alt_text || moment.text,
          owner: { label: `${moment.series_title}${ep}`, href: `/show/${moment.series}/moments?moment=${moment.id}` },
        }))}
        actions={(image) => (
          <>
            <p className="viewer-text">{moment.text}</p>
            {moment.why && <p className="quote viewer-why">{moment.why}</p>}
            <MomentImageActions moment={moment} image={image} onEdit={() => edit(moment)} />
          </>
        )}
        onClose={close}
      />
    );
  }

  return { open, edit, create, close, element, isOpen: current !== null };
}
