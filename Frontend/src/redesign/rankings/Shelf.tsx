import { useId } from 'react';
import type { RankTarget } from '../api/types';
import { keyOf, Thumb } from '../ui/RankingList';
import type { RankDrag } from '../ui/useRankDrag';
import './shelf.css';

interface ShelfProps {
  items: RankTarget[];
  drag: RankDrag;
  onAddToEnd: (target: RankTarget) => void;
  busy?: boolean;
  title?: string;
}

/**
 * What isn't ranked yet (DESIGN §6 Shelf). Drag a card into the ranking where it belongs,
 * or put it at the bottom with Add to the end.
 */
export function Shelf({ items, drag, onAddToEnd, busy = false, title = 'Not ranked yet' }: ShelfProps) {
  const headingId = useId();
  return (
    <section className="shelf" aria-labelledby={headingId} data-rank-shelf="">
      <h2 id={headingId} className="shelf-title">
        {title} <span className="num dim">{items.length}</span>
      </h2>
      {items.length ? (
        <>
          <p className="shelf-hint dim">Drag one into the ranking.</p>
          <ul className="shelf-cards">
            {items.map((target) => {
              const key = keyOf(target);
              const lifted = drag.state?.key === key && !drag.state.keyboard;
              return (
                <li
                  key={key}
                  {...drag.cardProps(key, target, { from: 'shelf' })}
                  className={`shelf-card${lifted ? ' is-lifted' : ''}${drag.state?.key === key && drag.state.keyboard ? ' is-held' : ''}`}
                >
                  <Thumb target={target} large={false} />
                  <span className="shelf-text">
                    <b>{target.title}</b>
                    {target.subtitle && <small>{target.subtitle}</small>}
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
