/** Drag maths for rankings: no React and no DOM, so it can be tested on its own. */

/** A row's place on the page: its rect's top plus scrollY, so it stays right while the page scrolls. */
export interface RowBox {
  top: number;
  height: number;
}

/**
 * Where a dragged card would land, from 0 (top) to rows.length (bottom).
 * `rows` leaves out the card being dragged. The card goes before the first row whose middle is below the pointer.
 */
export function gapIndexAt(pointerY: number, rows: RowBox[]): number {
  const index = rows.findIndex((row) => pointerY < row.top + row.height / 2);
  return index === -1 ? rows.length : index;
}

/** A ranked row dropped back into its own gap: nothing to change. A shelf card (null) always moves. */
export function samePlace(fromIndex: number | null, gap: number): boolean {
  return fromIndex !== null && gap === fromIndex;
}

/** Mouse and pen drag after 6px of movement; a finger after a 250ms press that hasn't moved (moving is a scroll). */
export function startsDrag(kind: 'mouse' | 'pen' | 'touch', moved: number, heldMs: number): boolean {
  if (kind === 'touch') return heldMs >= 250 && moved < 10;
  return moved >= 6;
}

/** A new list with `item` taken out (if it's there) and put back at `gap`. */
export function moveInto<T>(list: T[], item: T, gap: number, same: (a: T, b: T) => boolean): T[] {
  const rest = list.filter((entry) => !same(entry, item));
  const at = Math.max(0, Math.min(gap, rest.length));
  return [...rest.slice(0, at), item, ...rest.slice(at)];
}

/** What a screen reader hears during a keyboard drag. */
export function announce(kind: 'pick' | 'move' | 'drop' | 'cancel', title: string, place: number, total: number): string {
  switch (kind) {
    case 'pick':
      return `Picked up ${title}. Place ${place} of ${total}. Use arrow keys, Home or End for first or last, Space to drop, Escape to cancel.`;
    case 'move':
      return `Place ${place} of ${total}.`;
    case 'drop':
      return `${title} dropped at place ${place}.`;
    case 'cancel':
      return `${title} put back.`;
  }
}

/** The rows as they'd sit with the dragged one taken out: rows below it move up by its height `h`. */
export function collapse(rows: RowBox[], fromIndex: number | null, h: number): RowBox[] {
  if (fromIndex === null) return rows;
  return rows
    .filter((_, index) => index !== fromIndex)
    .map((row, index) => (index >= fromIndex ? { ...row, top: row.top - h } : row));
}

/**
 * How far each row slides while a card hovers over `gap`, and where the placeholder sits.
 * `h` is the dragged card's height plus the space between rows. The dragged row itself doesn't
 * move (it's hidden), so its shift is 0.
 */
export function dragLayout(
  rows: RowBox[],
  fromIndex: number | null,
  gap: number,
  h: number
): { shifts: number[]; placeholderTop: number } {
  const collapsed = collapse(rows, fromIndex, h);
  const shifts = rows.map((row, index) => {
    if (index === fromIndex) return 0;
    const at = fromIndex !== null && index > fromIndex ? index - 1 : index;
    return collapsed[at].top + (at >= gap ? h : 0) - row.top;
  });
  const last = collapsed[collapsed.length - 1];
  const placeholderTop = gap < collapsed.length ? collapsed[gap].top : last ? last.top + h : 0;
  return { shifts, placeholderTop };
}
