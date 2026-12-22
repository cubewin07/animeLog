import { useId, useState, type ReactNode } from 'react';
import type { RankTarget } from '../api/types';
import { matches } from '../data/find';
import { FindBox } from '../ui/FindBox';
import { keyOf, Thumb } from '../ui/RankingList';
import type { RankDrag } from '../ui/useRankDrag';
import './shelf.css';

/** A shelf this short is quicker to read than to search. */
const FIND_FROM = 9;
/** Cards drawn at once: a long shelf is for searching, not for scrolling to the end of. */
const PAGE = 40;

interface ShelfProps {
  items: RankTarget[];
  drag: RankDrag;
  onAddToEnd: (target: RankTarget) => void;
  busy?: boolean;
  title?: string;
  /** Extra line on each card, e.g. your score: the same facts a ranked row shows. */
  detail?: (target: RankTarget) => ReactNode;
  /** What a ranked row is taken off when it's let go here: "the ranking" or a list's name. */
  takesOff?: string;
  /** The card a "Place it" link led here for (its key): it stands out until something is ranked. */
  pointedAt?: string | null;
}

/**
 * What isn't ranked yet (DESIGN §6 Shelf). Drag a card into the ranking where it belongs,
 * or put it at the bottom with Add to the end.
 */
export function Shelf({
  items,
  drag,
  onAddToEnd,
  busy = false,
  title = 'Not ranked yet',
  detail,
  takesOff,
  pointedAt = null,
}: ShelfProps) {
  const headingId = useId();
  // A ranked row held over the shelf: letting go takes it off.
  const taking = Boolean(takesOff && drag.state && !drag.state.keyboard && drag.state.source.from === 'list');
  const over = taking && Boolean(drag.state?.overShelf);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const searchable = items.length >= FIND_FROM;
  const found =
    searchable && query ? items.filter((t) => matches(query, t.title, t.subtitle)) : items;
  // The card a "Place it" link points at is drawn however far down it sits.
  const pointedIndex = pointedAt ? found.findIndex((t) => keyOf(t) === pointedAt) : -1;
  const visible = found.slice(0, Math.max(limit, pointedIndex + 1));
  const waiting = found.length - visible.length;
  return (
    <section
      className={`shelf${taking ? ' is-taking' : ''}${over ? ' is-over' : ''}`}
      aria-labelledby={headingId}
      data-rank-shelf=""
    >
      <h2 id={headingId} className="shelf-title">
        {title}{' '}
        <span className="num dim">{found === items ? items.length : `${found.length} of ${items.length}`}</span>
      </h2>
      {/* Laid over the cards, so the shelf keeps its size and the ranking doesn't move mid-drag. */}
      {taking && (
        <p className="shelf-drop">{over ? `Let go to take it off ${takesOff}.` : `Drop here to take it off ${takesOff}.`}</p>
      )}
      {items.length ? (
        <>
          <p className="shelf-hint dim">Drag one into the ranking.</p>
          {searchable && (
            <FindBox
              label="Find one to rank"
              value={query}
              onChange={(next) => {
                setQuery(next);
                setLimit(PAGE);
              }}
            />
          )}
          {!found.length && <p className="empty">Nothing here matches “{query}”.</p>}
          <ul className="shelf-cards">
            {visible.map((target) => {
              const key = keyOf(target);
              const lifted = drag.state?.key === key && !drag.state.keyboard;
              return (
                <li
                  key={key}
                  {...drag.cardProps(key, target, { from: 'shelf' })}
                  className={`shelf-card${lifted ? ' is-lifted' : ''}${drag.state?.key === key && drag.state.keyboard ? ' is-held' : ''}${pointedAt === key ? ' is-pointed' : ''}`}
                >
                  <Thumb target={target} large={false} />
                  <span className="shelf-text">
                    <b>{target.title}</b>
                    {target.subtitle && <small>{target.subtitle}</small>}
                    {detail?.(target)}
                  </span>
                  <button
                    type="button"
                    className="btn btn-quiet shelf-add"
                    disabled={busy}
                    aria-label={`Add to the end: ${target.title}`}
                    onClick={() => onAddToEnd(target)}
                  >
                    Add to the end
                  </button>
                </li>
              );
            })}
            {waiting > 0 && (
              <li className="shelf-more">
                <button type="button" className="btn" onClick={() => setLimit(visible.length + PAGE)}>
                  Show {Math.min(waiting, PAGE)} more
                </button>
              </li>
            )}
          </ul>
        </>
      ) : (
        <p className="empty">Everything here is ranked.</p>
      )}
    </section>
  );
}

/** The lifted card that follows the pointer: the same face as a shelf card or a ranked row. */
export function LiftedCard({ target }: { target: RankTarget }) {
  return (
    <div className="lifted-card">
      <Thumb target={target} large={false} />
      <span className="shelf-text">
        <b>{target.title}</b>
        {target.subtitle && <small>{target.subtitle}</small>}
      </span>
    </div>
  );
}
