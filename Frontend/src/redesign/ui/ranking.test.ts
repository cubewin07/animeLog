import { describe, expect, it } from 'vitest';
import { halfOf, keyOf } from './RankingList';

describe('halfOf', () => {
  const box = { top: 100, height: 60 };
  it('drops before a row from its top half and after it from the bottom half', () => {
    expect(halfOf(110, box)).toBe('top');
    expect(halfOf(129, box)).toBe('top');
    expect(halfOf(130, box)).toBe('bottom');
    expect(halfOf(159, box)).toBe('bottom');
  });
});

describe('keyOf', () => {
  it('names a target by type and id', () => {
    expect(keyOf({ type: 'season', id: 4 })).toBe('season-4');
  });
});
