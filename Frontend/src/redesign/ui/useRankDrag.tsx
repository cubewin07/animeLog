import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { RankTarget } from '../api/types';
import { announce, collapse, dragLayout, gapIndexAt, samePlace, startsDrag, type RowBox } from './reorder';
import './rankDrag.css';

export type DragSource = { from: 'list'; index: number } | { from: 'shelf' };

export interface RankDragState {
  key: string;
  target: RankTarget;
  source: DragSource;
  gap: number;
  /** A keyboard drag: no floating card, the row moves itself. */
  keyboard: boolean;
  /** The pointer is back over the shelf: letting go there puts the card back. */
  overShelf: boolean;
}

export interface RankDrag {
  /** Spread onto a draggable card: a ranked row or a shelf card. */
  cardProps(
    key: string,
    target: RankTarget,
    source: DragSource
  ): {
    'data-drag-key': string;
    tabIndex: 0;
    'aria-roledescription': 'draggable card';
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
    onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
    onBlur: () => void;
  };
  /** Put on the ranking's <ol>; its rows carry data-drag-key. */
  listRef: (element: HTMLOListElement | null) => void;
  state: RankDragState | null;
  /** How far a ranked row slides right now (px). */
  shiftOf(key: string): number;
  /** Where the gap is drawn inside the <ol>, and the place it stands for. */
  placeholder: { top: number; height: number; place: number } | null;
  /** The lifted card and the screen-reader region. Render once. */
  overlay: ReactNode;
}

interface Measure {
  rows: RowBox[]; // every ranked row, page coordinates
  listTop: number; // the <ol>'s top, page coordinates
  keys: string[];
  h: number; // dragged card height plus the space between rows
  fromIndex: number | null;
  offsetY: number; // pointer to the card's top
  offsetX: number;
  width: number;
  cardHeight: number;
}

const EDGE = 72;
const MAX_SCROLL = 18;
const FALLBACK_ROW = 96;

/** One drag for rankings: mouse, finger, pen and keyboard (DESIGN: rankings shelf). */
export function useRankDrag({
  total,
  onDrop,
  onShelfDrop,
  renderLifted,
  disabled = false,
}: {
  total: number;
  onDrop: (target: RankTarget, gap: number) => void;
  /** A ranked row let go over the shelf: take it off. Without this, it just goes back. */
  onShelfDrop?: (target: RankTarget) => void;
  renderLifted: (target: RankTarget) => ReactNode;
  disabled?: boolean;
}): RankDrag {
  const [state, setState] = useState<RankDragState | null>(null);
  const [message, setMessage] = useState('');
  const [keyboard, setKeyboard] = useState(false);
  const list = useRef<HTMLOListElement | null>(null);
  const lifted = useRef<HTMLDivElement | null>(null);
  const measure = useRef<Measure | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const live = useRef<RankDragState | null>(null);
  const frame = useRef(0);
  const cleanup = useRef<(() => void) | null>(null);
  const latest = useRef({ onDrop, onShelfDrop, total });
  latest.current = { onDrop, onShelfDrop, total };

  const listRef = useCallback((element: HTMLOListElement | null) => {
    list.current = element;
  }, []);

  const maxGap = (source: DragSource) => (source.from === 'list' ? latest.current.total - 1 : latest.current.total);

  const setLive = (next: RankDragState | null) => {
    live.current = next;
    setState(next);
  };

  /** Read every ranked row's position once, when the drag starts. */
  const measureFrom = (card: HTMLElement, source: DragSource, clientX: number, clientY: number): Measure => {
    const rowEls = list.current ? Array.from(list.current.querySelectorAll<HTMLElement>(':scope > [data-drag-key]')) : [];
    const rows = rowEls.map((el) => {
      const rect = el.getBoundingClientRect();
      return { top: rect.top + window.scrollY, height: rect.height };
    });
    const space = rows.length > 1 ? Math.max(0, rows[1].top - rows[0].top - rows[0].height) : 0;
    const box = card.getBoundingClientRect();
    const fromIndex = source.from === 'list' ? source.index : null;
    const rowHeight = fromIndex !== null ? rows[fromIndex]?.height : (rows[0]?.height ?? FALLBACK_ROW);
    const listTop = list.current ? list.current.getBoundingClientRect().top + window.scrollY : 0;
    return {
      rows,
      listTop,
      keys: rowEls.map((el) => el.dataset.dragKey ?? ''),
      h: (rowHeight ?? FALLBACK_ROW) + space,
      fromIndex,
      offsetY: clientY - box.top,
      offsetX: clientX - box.left,
      width: box.width,
      cardHeight: box.height,
    };
  };

  const isOverShelf = () =>
    !!document.elementFromPoint(pointer.current.x, pointer.current.y)?.closest('[data-rank-shelf]');

  const placeLifted = () => {
    const m = measure.current;
    if (!m || !lifted.current) return;
    lifted.current.style.transform = `translate3d(${pointer.current.x - m.offsetX}px, ${pointer.current.y - m.offsetY}px, 0)`;
  };

  /** The gap under the dragged card's middle, against the rows with the dragged one taken out. */
  const gapNow = () => {
    const m = measure.current;
    if (!m || !live.current) return 0;
    // A ranked row is judged by its middle (it keeps its shape); a shelf card, whose shape
    // differs from a row (tall on phones), by the pointer itself.
    const middle =
      m.fromIndex !== null
        ? pointer.current.y + window.scrollY - m.offsetY + m.cardHeight / 2
        : pointer.current.y + window.scrollY;
    const gap = gapIndexAt(middle, collapse(m.rows, m.fromIndex, m.h));
    return Math.max(0, Math.min(gap, maxGap(live.current.source)));
  };

  const updateGap = () => {
    const current = live.current;
    if (!current) return;
    const gap = gapNow();
    const overShelf = isOverShelf();
    if (gap !== current.gap || overShelf !== current.overShelf) setLive({ ...current, gap, overShelf });
  };

  const finish = (drop: boolean, viaKeyboard = false) => {
    const current = live.current;
    cleanup.current?.();
    cleanup.current = null;
    cancelAnimationFrame(frame.current);
    document.documentElement.classList.remove('is-rank-dragging');
    measure.current = null;
    setLive(null);
    setKeyboard(false);
    if (!current) return;
    const from = current.source.from === 'list' ? current.source.index : null;
    if (drop && current.overShelf && from !== null && latest.current.onShelfDrop) {
      latest.current.onShelfDrop(current.target);
    } else if (drop && !current.overShelf && !samePlace(from, current.gap)) {
      latest.current.onDrop(current.target, current.gap);
      if (viaKeyboard) setMessage(announce('drop', current.target.title, current.gap + 1, latest.current.total));
      // The card comes back as a ranked row with the same key: keep the keyboard focus on it.
      if (viaKeyboard)
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            document.querySelector<HTMLElement>(`[data-drag-key="${current.key}"]`)?.focus()
          )
        );
    } else if (viaKeyboard) {
      setMessage(announce('cancel', current.target.title, current.gap + 1, latest.current.total));
    }
  };

  /** Scroll while the pointer is near the top or bottom edge, faster the closer it is. */
  const autoScroll = () => {
    const y = pointer.current.y;
    let step = 0;
    if (y < EDGE) step = -MAX_SCROLL * (1 - y / EDGE);
    else if (y > window.innerHeight - EDGE) step = MAX_SCROLL * (1 - (window.innerHeight - y) / EDGE);
    if (step) {
      window.scrollBy(0, step);
      updateGap();
    }
    frame.current = requestAnimationFrame(autoScroll);
  };

  const begin = (card: HTMLElement, key: string, target: RankTarget, source: DragSource) => {
    measure.current = measureFrom(card, source, pointer.current.x, pointer.current.y);
    const gap = source.from === 'list' ? source.index : latest.current.total;
    setLive({ key, target, source, gap, keyboard: false, overShelf: false });
    document.documentElement.classList.add('is-rank-dragging');
    requestAnimationFrame(() => {
      placeLifted();
      updateGap();
    });
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(autoScroll);
  };

  const onPointerDown = (key: string, target: RankTarget, source: DragSource) => (event: ReactPointerEvent<HTMLElement>) => {
    // One drag at a time: a second finger or a press during a drag is ignored.
    if (disabled || live.current || cleanup.current || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button, a, input, textarea, select')) return;
    const card = event.currentTarget;
    const kind = event.pointerType === 'touch' ? 'touch' : event.pointerType === 'pen' ? 'pen' : 'mouse';
    const pointerId = event.pointerId;
    const start = { x: event.clientX, y: event.clientY, at: performance.now() };
    pointer.current = { x: event.clientX, y: event.clientY };
    let started = false;
    let suppressClick = false;

    const startIfReady = () => {
      if (started) return;
      const moved = Math.hypot(pointer.current.x - start.x, pointer.current.y - start.y);
      if (startsDrag(kind, moved, performance.now() - start.at)) {
        started = true;
        suppressClick = true;
        begin(card, key, target, source);
      }
    };

    const timer = kind === 'touch' ? window.setTimeout(startIfReady, 260) : 0;

    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      // The button came up where the page couldn't see it (another window, a context menu).
      if (kind === 'mouse' && e.buttons === 0) return cancel();
      pointer.current = { x: e.clientX, y: e.clientY };
      if (!started) {
        // A finger that moves before the press is long enough is scrolling the page: let it go.
        if (kind === 'touch' && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 10) return stop();
        startIfReady();
        return;
      }
      placeLifted();
      updateGap();
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (started) finish(true);
      stop();
    };
    const cancelFor = (e: PointerEvent) => {
      if (e.pointerId === pointerId) cancel();
    };
    function cancel() {
      if (started) finish(false);
      stop();
    }
    const key_ = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && started) {
        e.preventDefault();
        cancel();
      }
    };
    // Once a finger drag has started, the page must not scroll under it.
    const touchMove = (e: TouchEvent) => {
      if (started) e.preventDefault();
    };
    const click = (e: MouseEvent) => {
      if (suppressClick) {
        e.stopPropagation();
        e.preventDefault();
        suppressClick = false;
      }
    };
    function stop() {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancelFor);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('contextmenu', cancel);
      window.removeEventListener('keydown', key_);
      document.removeEventListener('touchmove', touchMove);
      // The click that follows a drag's pointerup lands on the card: swallow it once.
      window.setTimeout(() => window.removeEventListener('click', click, true), 0);
      if (cleanup.current === stop) cleanup.current = null;
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancelFor);
    window.addEventListener('blur', cancel);
    window.addEventListener('contextmenu', cancel);
    window.addEventListener('keydown', key_);
    window.addEventListener('click', click, true);
    document.addEventListener('touchmove', touchMove, { passive: false });
    cleanup.current = stop;
  };

  /** Where the gap is, in page coordinates, for a given gap index. */
  const gapTopFor = (m: Measure, gap: number) => {
    const others = m.rows.length - (m.fromIndex !== null ? 1 : 0);
    if (others === 0) return m.rows[0]?.top ?? m.listTop;
    return dragLayout(m.rows, m.fromIndex, gap, m.h).placeholderTop;
  };

  /** A keyboard drag scrolls so the row (or the gap) stays on screen, clear of the top bar and phone tabs. */
  const keepInView = (gap: number, source: DragSource) => {
    const m = measure.current;
    if (!m) return;
    const top = gapTopFor(m, gap);
    const height = source.from === 'list' ? m.rows[source.index].height : (m.rows[0]?.height ?? FALLBACK_ROW);
    const margin = 96;
    const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    if (top - window.scrollY < margin) window.scrollTo({ top: top - margin, behavior });
    else if (top + height - window.scrollY > window.innerHeight - margin)
      window.scrollTo({ top: top + height - window.innerHeight + margin, behavior });
  };

  /** Focus leaving a picked-up card puts it back, so a stray Space can't leave a drag hanging. */
  const onBlur = (key: string) => () => {
    if (live.current?.keyboard && live.current.key === key) finish(false, true);
  };

  const onKeyDown = (key: string, target: RankTarget, source: DragSource) => (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return; // keys on the buttons inside belong to them
    const current = live.current;
    if (!current) {
      if (event.key !== ' ' || disabled) return;
      event.preventDefault();
      const card = event.currentTarget;
      const box = card.getBoundingClientRect();
      pointer.current = { x: box.left, y: box.top };
      measure.current = measureFrom(card, source, box.left, box.top);
      const gap = source.from === 'list' ? source.index : latest.current.total;
      setKeyboard(true);
      setLive({ key, target, source, gap, keyboard: true, overShelf: false });
      setMessage(announce('pick', target.title, gap + 1, latest.current.total + (source.from === 'shelf' ? 1 : 0)));
      return;
    }
    if (current.key !== key) return;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      // Home and End jump to the first and last place: a long list shouldn't take forty presses.
      const wanted =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? maxGap(current.source)
            : current.gap + (event.key === 'ArrowUp' ? -1 : 1);
      const gap = Math.max(0, Math.min(wanted, maxGap(current.source)));
      if (gap !== current.gap) {
        setLive({ ...current, gap });
        keepInView(gap, current.source);
        setMessage(announce('move', current.target.title, gap + 1, latest.current.total + (current.source.from === 'shelf' ? 1 : 0)));
      }
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      finish(true, true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      finish(false, true);
    }
  };

  // Leaving the page mid-drag must not leave listeners or the dragging class behind.
  useEffect(
    () => () => {
      cleanup.current?.();
      cancelAnimationFrame(frame.current);
      document.documentElement.classList.remove('is-rank-dragging');
    },
    []
  );

  const m = measure.current;
  const layout = state && m && !state.overShelf ? dragLayout(m.rows, m.fromIndex, state.gap, m.h) : null;
  // With no other rows the gap is the top of the list itself.
  const gapTop = layout && m && state ? gapTopFor(m, state.gap) : 0;

  const shiftOf = (key: string) => {
    if (!layout || !m || !state) return 0;
    const index = m.keys.indexOf(key);
    if (index === -1) return 0;
    // With the keyboard there is no floating card: the row itself moves into the gap.
    if (state.keyboard && key === state.key) return gapTop - m.rows[index].top;
    return layout.shifts[index];
  };

  const placeholder =
    layout && m && state
      ? {
          top: gapTop - m.listTop,
          height: m.fromIndex !== null ? m.rows[m.fromIndex].height : (m.rows[0]?.height ?? FALLBACK_ROW),
          place: state.gap + 1,
        }
      : null;

  const liftedStyle: CSSProperties | undefined = m ? { width: m.width } : undefined;
  const overlay = (
    <>
      <p className="visually-hidden" role="status" aria-live="assertive">
        {message}
      </p>
      {state &&
        !keyboard &&
        createPortal(
          <div ref={lifted} className="rank-lifted" style={liftedStyle} aria-hidden="true">
            {renderLifted(state.target)}
          </div>,
          document.body
        )}
    </>
  );

  return {
    cardProps: (key, target, source) => ({
      'data-drag-key': key,
      tabIndex: 0,
      'aria-roledescription': 'draggable card',
      onPointerDown: onPointerDown(key, target, source),
      onKeyDown: onKeyDown(key, target, source),
      onBlur: onBlur(key),
    }),
    listRef,
    state,
    shiftOf,
    placeholder,
    overlay,
  };
}
