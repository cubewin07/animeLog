import { Fragment, useState, type ReactNode } from 'react';
import type { RankTarget, TargetKey } from '../api/types';
import { ordinal } from './format';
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

function Thumb({ target, large }: { target: RankTarget; large: boolean }) {
  const [ref, style] = useLazyBackground<HTMLSpanElement>(sized(target.image_url, SLOT.thumb));
  const shape =
    target.type === 'character' || target.moment_kind === 'CHARACTER'
      ? 'is-portrait'
      : target.type === 'moment'
        ? 'is-frame'
        : 'is-cover';
  const className = `rank-thumb ${shape}${large ? ' is-large' : ''}`;
  if (!target.image_url) return <span className={`${className} hold`} aria-hidden="true" />;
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
  const [over, setOver] = useState<{ key: string; half: 'top' | 'bottom' } | null>(null);
  const draggedTarget = entries.find((entry) => keyOf(entry.target) === dragging)?.target;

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
              className={`rank-row${dragging === key ? ' is-dragging' : ''}${dropClass}${large ? ' is-top' : ''}`}
              onDragOver={(event) => {
                if (!dragging || dragging === key) return;
                event.preventDefault();
                const box = event.currentTarget.getBoundingClientRect();
                setOver({ key, half: event.clientY < box.top + box.height / 2 ? 'top' : 'bottom' });
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (draggedTarget && over && dragging !== key) {
                  onDrop?.(draggedTarget, over.half === 'top' ? { before: entry.target } : { after: entry.target });
                }
                setDragging(null);
                setOver(null);
              }}
            >
              {onDrop ? (
                <span
                  className="rank-handle"
                  draggable={!busy}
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
