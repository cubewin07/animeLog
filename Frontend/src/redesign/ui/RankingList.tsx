import { GeneratedPortrait } from './GeneratedPortrait';
import { Fragment, useState, type PointerEvent, type ReactNode } from 'react';
import type { RankTarget, TargetKey } from '../api/types';
import { ordinal } from './format';
import { GeneratedCover } from './GeneratedCover';
import { ArrowDownIcon, ArrowUpIcon, CloseIcon, GripIcon } from './icons';
import './ranking.css';
import { SLOT, sized, useLazyBackground } from './images';

export interface RankingEntry {
  rank: number;
  target: RankTarget;
}

export type DropPlace = { before: TargetKey } | { after: TargetKey };

interface RankingListProps {
  entries: RankingEntry[];
  /** Big portraits for a character top three (DESIGN §3). */
  variant?: 'default' | 'characters';
  /** The unranked item being placed: shows a "Place here" slot between every row. */
  placing?: RankTarget | null;
  onPlaceAt?: (index: number) => void;
  onMove: (target: RankTarget, step: -1 | 1) => void;
  onDrop?: (target: RankTarget, place: DropPlace) => void;
  /** Shown in your own lists: takes the item off the list. */
  onRemove?: (target: RankTarget) => void;
  /** Extra line under the title, e.g. why a character matters. */
  detail?: (target: RankTarget) => ReactNode;
  busy?: boolean;
  /** True when this is a genre, show or list view of the all-time order. */
  isSlice?: boolean;
}

export const keyOf = (target: TargetKey) => `${target.type}-${target.id}`;

type Half = 'top' | 'bottom';

/** Which half of a row a pointer is over: the top half drops before it, the bottom half after. */
export function halfOf(clientY: number, box: { top: number; height: number }): Half {
  return clientY < box.top + box.height / 2 ? 'top' : 'bottom';
}

/** The ranking row under a finger, if any. */
function rowAt(x: number, y: number): { key: string; half: Half } | null {
  const row = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-rank-key]');
  if (!row?.dataset.rankKey) return null;
  return { key: row.dataset.rankKey, half: halfOf(y, row.getBoundingClientRect()) };
}

/** While a finger drags near the top or bottom of the screen, the page scrolls with it. */
function scrollNearEdge(y: number) {
  const edge = 72;
  if (y < edge) window.scrollBy(0, -14);
  else if (y > window.innerHeight - edge) window.scrollBy(0, 14);
}

/** Touch and pen drag with the handle; the mouse uses native drag and drop. */
const isMouse = (event: PointerEvent) => event.pointerType === 'mouse';

/** Native drag only where the main pointer is a mouse; on touch it would fight the finger drag. */
const nativeDrag = () =>
  typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(pointer: fine)').matches;

function Thumb({ target, large }: { target: RankTarget; large: boolean }) {
  const [ref, style] = useLazyBackground<HTMLSpanElement>(sized(target.image_url, SLOT.thumb));
  const shape =
    target.type === 'character' || target.moment_kind === 'CHARACTER'
      ? 'is-portrait'
      : target.type === 'moment'
        ? 'is-frame'
        : 'is-cover';
  const className = `rank-thumb ${shape}${large ? ' is-large' : ''}`;
  if (!target.image_url) {
    if (shape === 'is-cover') {
      return <GeneratedCover title={target.title} slot="compact" className={className} decorative />;
    }
    if (target.type === 'character') {
      return <GeneratedPortrait name={target.title} showTitle={target.subtitle} className={className} decorative />;
    }
    return <span className={`${className} hold`} aria-hidden="true" />;
  }
  return <span ref={ref} className={`${className} im`} style={style} aria-hidden="true" />;
}

function PlaceSlot({ index, onPlaceAt, title }: { index: number; onPlaceAt?: (index: number) => void; title: string }) {
  return (
    <li className="rank-slot-row">
      <button type="button" className="rank-slot" onClick={() => onPlaceAt?.(index)}>
        Place {title} here
      </button>
    </li>
  );
}

/** Ranking rows (DESIGN §6): handle · numeral · picture · title · ↑/↓ (and × in your lists). */
export function RankingList({
  entries,
  variant = 'default',
  placing,
  onPlaceAt,
  onMove,
  onDrop,
  onRemove,
  detail,
  busy = false,
  isSlice = false,
}: RankingListProps) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<{ key: string; half: Half } | null>(null);
  const draggedTarget = entries.find((entry) => keyOf(entry.target) === dragging)?.target;

  const drop = (key: string) => {
    const onto = entries.find((entry) => keyOf(entry.target) === over?.key)?.target;
    if (draggedTarget && onto && over && over.key !== key) {
      onDrop?.(draggedTarget, over.half === 'top' ? { before: onto } : { after: onto });
    }
    setDragging(null);
    setOver(null);
  };

  return (
    <ol className={`ranking${variant === 'characters' ? ' is-characters' : ''}`} aria-busy={busy}>
      {placing && <PlaceSlot index={0} onPlaceAt={onPlaceAt} title={placing.title} />}
      {entries.map((entry, index) => {
        const key = keyOf(entry.target);
        const position = index + 1;
        const large = variant === 'characters' && index < 3;
        const dropClass = over?.key === key && dragging !== key ? ` is-over-${over.half}` : '';
        return (
          <Fragment key={key}>
            <li
              data-rank-key={key}
              className={`rank-row${dragging === key ? ' is-dragging' : ''}${dropClass}${large ? ' is-top' : ''}`}
              onDragOver={(event) => {
                if (!dragging || dragging === key) return;
                event.preventDefault();
                setOver({ key, half: halfOf(event.clientY, event.currentTarget.getBoundingClientRect()) });
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragging) drop(dragging);
              }}
            >
              {onDrop ? (
                <span
                  className="rank-handle"
                  draggable={!busy && nativeDrag()}
                  aria-hidden="true"
                  title="Drag to reorder"
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', key);
                    const row = event.currentTarget.closest('li');
                    if (row) event.dataTransfer.setDragImage(row, 24, 24);
                    setDragging(key);
                  }}
                  onDragEnd={() => {
                    setDragging(null);
                    setOver(null);
                  }}
                  onPointerDown={(event) => {
                    if (isMouse(event) || busy) return;
                    try {
                      event.currentTarget.setPointerCapture(event.pointerId);
                    } catch {
                      // The pointer is already gone; moves still reach the handle while the finger is on it.
                    }
                    setDragging(key);
                  }}
                  onPointerMove={(event) => {
                    if (isMouse(event) || dragging !== key) return;
                    const hit = rowAt(event.clientX, event.clientY);
                    setOver(hit && hit.key !== key ? hit : null);
                    scrollNearEdge(event.clientY);
                  }}
                  onPointerUp={(event) => {
                    if (!isMouse(event) && dragging === key) drop(key);
                  }}
                  onPointerCancel={() => {
                    setDragging(null);
                    setOver(null);
                  }}
                >
                  <GripIcon />
                </span>
              ) : (
                <span />
              )}
              <span
                className={`rank-numeral num${position === 1 ? ' is-first' : ''}`}
                aria-label={`Number ${position}`}
              >
                {position}
              </span>
              <Thumb target={entry.target} large={large} />
              <span className="rank-text">
                <b>{entry.target.title}</b>
                <small>
                  {[entry.target.subtitle, isSlice && entry.rank !== position ? `${ordinal(entry.rank)} all-time` : '']
                    .filter(Boolean)
                    .join(' · ')}
                </small>
                {detail?.(entry.target)}
              </span>
              <span className="rank-moves">
                <button
                  type="button"
                  aria-label={`Move ${entry.target.title} up`}
                  disabled={busy || index === 0}
                  onClick={() => onMove(entry.target, -1)}
                >
                  <ArrowUpIcon />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${entry.target.title} down`}
                  disabled={busy || index === entries.length - 1}
                  onClick={() => onMove(entry.target, 1)}
                >
                  <ArrowDownIcon />
                </button>
                {onRemove && (
                  <button
                    type="button"
                    aria-label={`Take ${entry.target.title} off this list`}
                    disabled={busy}
                    onClick={() => onRemove(entry.target)}
                  >
                    <CloseIcon />
                  </button>
                )}
              </span>
            </li>
            {placing && <PlaceSlot index={index + 1} onPlaceAt={onPlaceAt} title={placing.title} />}
          </Fragment>
        );
      })}
    </ol>
  );
}

interface UnrankedProps {
  items: RankTarget[];
  placing: RankTarget | null;
  onPlace: (target: RankTarget | null) => void;
  busy?: boolean;
}

/** "Not ranked yet": each item has a Place button that opens the slots above. */
export function UnrankedList({ items, placing, onPlace, busy = false }: UnrankedProps) {
  if (!items.length) return null;
  return (
    <ul className="unranked">
      {items.map((target) => {
        const active = placing ? keyOf(placing) === keyOf(target) : false;
        return (
          <li key={keyOf(target)} className="unranked-row">
            <span className="unranked-item">
              <Thumb target={target} large={false} />
              <span className="rank-text">
                <b>{target.title}</b>
                {target.subtitle && <small>{target.subtitle}</small>}
              </span>
            </span>
            <button
              type="button"
              className={active ? 'btn btn-quiet' : 'btn'}
              disabled={busy}
              aria-pressed={active}
              aria-label={active ? `Cancel placing ${target.title}` : `Place ${target.title}`}
              onClick={() => onPlace(active ? null : target)}
            >
              {active ? 'Cancel' : 'Place'}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
