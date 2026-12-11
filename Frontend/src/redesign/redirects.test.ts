import { describe, expect, it } from 'vitest';
import { redirectFor } from './redirects';

describe('redirectFor', () => {
  it.each([
    ['/new', '/'],
    ['/new/', '/'],
    ['/new/show/3/episodes', '/show/3/episodes'],
    ['/anime', '/library'],
    ['/anime/4', '/show/4'],
    ['/books', '/library'],
    ['/books/2', '/library'],
    ['/characters/7', '/character/7'],
    ['/notes', '/journal'],
    ['/reflections', '/journal'],
    ['/rewatches', '/journal'],
    ['/me', '/journal'],
    ['/me/recap/2025', '/journal'],
    ['/settings/find-art', '/settings'],
    ['/media', '/settings'],
  ])('sends %s to %s', (from, to) => {
    expect(redirectFor(from)).toBe(to);
  });

  it('leaves the new addresses alone', () => {
    for (const path of ['/', '/library', '/characters', '/character/7', '/show/1', '/journal', '/settings', '/newish', '/animes']) {
      expect(redirectFor(path)).toBeNull();
    }
  });
});
