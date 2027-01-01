import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { JournalEntry } from '../api/types';
import { journalRowMeta } from '../data/journal';
import { MetaLine } from '../ui/MetaLine';
import { journalKindLabel } from '../data/watching';
import { TintedHero } from '../ui/TintedHero';
import { CloseIcon } from '../ui/icons';
import { SLOT, sized } from '../ui/images';

export interface JournalReadDialogProps {
  entries: readonly JournalEntry[];
  index: number;
  onSelect: (id: string) => void;
  onClose: () => void;
}

const SWIPE_THRESHOLD = 48;

/**
 * Centered <dialog> for distraction-free reading of journal entries (?read=<id>).
 * Moves focus in on open and returns focus to the matching row (or opener) on close.
 */
export function JournalReadDialog({ entries, index, onSelect, onClose }: JournalReadDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  const currentIdRef = useRef(entries[index]?.id ?? '');
  const touchStartX = useRef<number | null>(null);

  const entry = entries[index];

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (entry) currentIdRef.current = entry.id;
  }, [entry]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    closeBtnRef.current?.focus();

    const onCancel = (event: Event) => {
      event.preventDefault();
      closeRef.current();
    };
    dialog.addEventListener('cancel', onCancel);

    return () => {
      dialog.removeEventListener('cancel', onCancel);
      if (dialog.open) dialog.close();
      const targetRow = currentIdRef.current
        ? document.querySelector<HTMLElement>(`[data-entry-id="${CSS.escape(currentIdRef.current)}"]`)
        : null;
      if (targetRow?.isConnected) {
        targetRow.focus();
      } else if (opener?.isConnected) {
        opener.focus();
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'ArrowLeft' && index > 0) {
        event.preventDefault();
        onSelect(entries[index - 1].id);
      } else if (event.key === 'ArrowRight' && index < entries.length - 1) {
        event.preventDefault();
        onSelect(entries[index + 1].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [entries, index, onSelect]);

  if (!entry) return null;

  const { label, tone } = journalKindLabel(entry);
  const frameUrl = entry.moment?.image_url ? sized(entry.moment.image_url, SLOT.card) : null;
  const portraitUrl =
    !frameUrl && entry.kind === 'character' && entry.character?.image_url
      ? sized(entry.character.image_url, SLOT.hero)
      : null;
  const isLineCard = !frameUrl && !portraitUrl && entry.moment?.kind === 'LINE';

  return (
    <dialog
      ref={dialogRef}
      className="read-dialog"
      aria-label="Read mode"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onTouchStart={(event) => {
        touchStartX.current = event.changedTouches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const startX = touchStartX.current;
        touchStartX.current = null;
        if (startX === null) return;
        const endX = event.changedTouches[0]?.clientX ?? startX;
        const delta = endX - startX;
        if (delta <= -SWIPE_THRESHOLD && index < entries.length - 1) {
          onSelect(entries[index + 1].id);
        } else if (delta >= SWIPE_THRESHOLD && index > 0) {
          onSelect(entries[index - 1].id);
        }
      }}
    >
      <TintedHero
        series={{ title: entry.series.title, image_url: entry.series.cover_url }}
        variant="card"
        as="div"
        className="read-hero"
      >
        <div className="read-top">
          <span className="read-count num">
            Read mode · {index + 1} of {entries.length}
          </span>
          <button
            ref={closeBtnRef}
            type="button"
            className="icon-btn read-close"
            aria-label="Close"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>

        {frameUrl && (
          <div className="read-visual">
            <img src={frameUrl} alt={entry.moment?.text || entry.series.title} />
          </div>
        )}
        {isLineCard && (
          <div className="read-visual is-line">
            <span>{entry.moment?.text || entry.text}</span>
          </div>
        )}
        {portraitUrl && (
          <div className="read-visual is-portrait">
            <img src={portraitUrl} alt={entry.character?.name || entry.series.title} />
          </div>
        )}

        <p className="read-text">{entry.text}</p>

        <p className="read-meta num">
          <MetaLine
            parts={[
              <b key="kind" className={`journal-kind is-${tone}`}>
                {label}
              </b>,
              ...journalRowMeta(entry).split(' · '),
            ]}
          />
        </p>

        <div className="read-foot">
          <button
            type="button"
            className="read-nav"
            aria-label="Previous entry"
            disabled={index <= 0}
            onClick={() => onSelect(entries[index - 1].id)}
          >
            ←
          </button>
          <button
            type="button"
            className="read-nav"
            aria-label="Next entry"
            disabled={index >= entries.length - 1}
            onClick={() => onSelect(entries[index + 1].id)}
          >
            →
          </button>
          <Link className="read-show-link" to={`/show/${entry.series.id}`}>
            Open the show
          </Link>
        </div>
      </TintedHero>
    </dialog>
  );
}
