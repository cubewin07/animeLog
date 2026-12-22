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
    ['/journal', '/notes'],
    ['/reflections', '/notes'],
    ['/rewatches', '/notes'],
    ['/me', '/notes'],
    ['/me/recap/2025', '/notes'],
    ['/settings/find-art', '/settings'],
    ['/media', '/settings'],
  ])('sends %s to %s', (from, to) => {
    expect(redirectFor(from)).toBe(to);
  });

  it('leaves the new addresses alone', () => {
    for (const path of ['/', '/library', '/characters', '/character/7', '/show/1', '/settings', '/newish', '/animes']) {
      expect(redirectFor(path)).toBeNull();
    }
  });
});
