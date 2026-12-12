import { describe, expect, it } from 'vitest';
import { keyOf } from './RankingList';

describe('keyOf', () => {
  it('names a target by type and id', () => {
    expect(keyOf({ type: 'season', id: 4 })).toBe('season-4');
  });
});
