import { describe, expect, it } from 'vitest';
import { columnCount, fillColumns } from './columns';

describe('gallery columns', () => {
  it('fits 210px columns up to four, and two on a phone', () => {
    expect([columnCount(1324, false), columnCount(700, false), columnCount(100, false)]).toEqual([4, 3, 1]);
    expect(columnCount(358, true)).toBe(2);
  });

  it('fills left to right, then tops up the shortest without moving what is there', () => {
    const first = fillColumns([[], []], [], 0, 4);
    expect(first).toEqual([
      [0, 2],
      [1, 3],
    ]);
    expect(fillColumns(first, [5, 2], 4, 6)).toEqual([
      [0, 2],
      [1, 3, 4, 5],
    ]);
  });
});
