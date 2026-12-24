import { describe, expect, it } from 'vitest';
import { announce, collapse, dragLayout, gapIndexAt, moveInto, samePlace, startsDrag } from './reorder';

const rows = (...tops: number[]) => tops.map((top) => ({ top, height: 100 }));

describe('gapIndexAt', () => {
  it('drops into an empty ranking at 0', () => {
    expect(gapIndexAt(500, [])).toBe(0);
  });

  it('goes before the first row whose middle is below the pointer', () => {
    const three = rows(0, 100, 200);
    expect(gapIndexAt(40, three)).toBe(0);
    expect(gapIndexAt(160, three)).toBe(2);
    expect(gapIndexAt(990, three)).toBe(3);
  });

  it('works in page coordinates after the page has scrolled', () => {
    expect(gapIndexAt(640, rows(500, 600, 700))).toBe(1);
  });
});

describe('samePlace', () => {
  it('is true when a ranked row is dropped back where it was', () => {
    expect(samePlace(2, 2)).toBe(true);
    expect(samePlace(2, 1)).toBe(false);
  });

  it('is never true for a card from the shelf', () => {
    expect(samePlace(null, 0)).toBe(false);
  });
});

describe('startsDrag', () => {
  it('needs 6px of movement with a mouse or pen', () => {
    expect(startsDrag('mouse', 5, 0)).toBe(false);
    expect(startsDrag('mouse', 6, 0)).toBe(true);
    expect(startsDrag('pen', 6, 0)).toBe(true);
  });

  it('needs a 250ms press with a finger, and a moving finger is a scroll', () => {
    expect(startsDrag('touch', 0, 200)).toBe(false);
    expect(startsDrag('touch', 4, 260)).toBe(true);
    expect(startsDrag('touch', 12, 260)).toBe(false);
  });
});

describe('moveInto', () => {
  const same = (a: string, b: string) => a === b;

  it('moves an item that is already there', () => {
    expect(moveInto(['a', 'b', 'c'], 'a', 2, same)).toEqual(['b', 'c', 'a']);
  });

  it('inserts a new item', () => {
    expect(moveInto(['a', 'b'], 'x', 0, same)).toEqual(['x', 'a', 'b']);
  });

  it('clamps a gap past the end', () => {
    expect(moveInto(['a', 'b'], 'x', 9, same)).toEqual(['a', 'b', 'x']);
  });
});

describe('announce', () => {
  it('says what happened, for a screen reader', () => {
    expect(announce('pick', 'Frieren', 2, 5)).toBe(
      'Picked up Frieren. Place 2 of 5. Use arrow keys, Home or End for first or last, Space to drop, Escape to cancel.'
    );
    expect(announce('move', 'Frieren', 3, 5)).toBe('Place 3 of 5.');
    expect(announce('drop', 'Frieren', 1, 5)).toBe('Frieren dropped at place 1.');
    expect(announce('cancel', 'Frieren', 1, 5)).toBe('Frieren put back.');
  });
});

describe('collapse', () => {
  it('leaves the dragged row out and closes its space', () => {
    expect(collapse(rows(0, 100, 200), 0, 100)).toEqual(rows(0, 100));
    expect(collapse(rows(0, 100, 200), 1, 100)).toEqual(rows(0, 100));
  });

  it('keeps every row for a card from the shelf', () => {
    expect(collapse(rows(0, 100), null, 100)).toEqual(rows(0, 100));
  });
});

describe('dragLayout', () => {
  it('slides the rows between the old place and the gap, and puts the placeholder in the gap', () => {
    // Row 0 dragged to the bottom (gap 2 of the two rows left): rows 1 and 2 move up.
    expect(dragLayout(rows(0, 100, 200), 0, 2, 100)).toEqual({ shifts: [0, -100, -100], placeholderTop: 200 });
    // Row 2 dragged to the top: rows 0 and 1 move down.
    expect(dragLayout(rows(0, 100, 200), 2, 0, 100)).toEqual({ shifts: [100, 100, 0], placeholderTop: 0 });
  });

  it('opens a gap for a shelf card and pushes the rest down', () => {
    expect(dragLayout(rows(0, 100, 200), null, 1, 100)).toEqual({ shifts: [0, 100, 100], placeholderTop: 100 });
    expect(dragLayout(rows(0, 100), null, 2, 100)).toEqual({ shifts: [0, 0], placeholderTop: 200 });
    expect(dragLayout([], null, 0, 100)).toEqual({ shifts: [], placeholderTop: 0 });
  });
});
