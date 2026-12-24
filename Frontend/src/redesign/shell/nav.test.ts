import { describe, expect, it } from 'vitest';
import { placeFor } from './nav';

describe('placeFor', () => {
  it('highlights the place a page belongs to', () => {
    expect(placeFor('/')).toBe('Watching');
    expect(placeFor('/watch/4')).toBe('Watching');
    expect(placeFor('/show/2/moments')).toBe('Library');
    expect(placeFor('/library')).toBe('Library');
    expect(placeFor('/character/5')).toBe('Characters');
    expect(placeFor('/gallery/3')).toBe('Gallery');
    expect(placeFor('/favorites/line/all')).toBe('Favorites');
    expect(placeFor('/journal')).toBe('Journal');
  });

  it("doesn't match look-alike paths", () => {
    expect(placeFor('/libraryx')).toBeNull();
    expect(placeFor('/settings')).toBeNull();
  });
});
