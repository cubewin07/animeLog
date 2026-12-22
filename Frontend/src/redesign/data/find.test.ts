import { describe, expect, it } from 'vitest';
import { matches } from './find';

describe('matches', () => {
  it('matches every word in any order across fields, ignoring case', () => {
    expect(matches('smith erwin', 'Erwin Smith')).toBe(true);
    expect(matches('erwin titan', 'Erwin Smith', 'Attack on Titan')).toBe(true);
    expect(matches('erwin frieren', 'Erwin Smith', 'Attack on Titan')).toBe(false);
  });

  it('ignores accents and lets an empty query match everything', () => {
    expect(matches('pokemon', 'Pokémon')).toBe(true);
    expect(matches('   ', 'Anything')).toBe(true);
    expect(matches('x', null, undefined)).toBe(false);
  });
});
