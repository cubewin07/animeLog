import { describe, expect, it } from 'vitest';
import { SHOW_PROGRESS_KEY, readShowProgress, writeShowProgress } from './progressPref';

function createStore(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe('progressPref', () => {
  it('defaults to true when unset or invalid or storage is blocked', () => {
    expect(readShowProgress(createStore())).toBe(true);
    expect(readShowProgress(createStore({ [SHOW_PROGRESS_KEY]: 'yes' }))).toBe(true);
    expect(readShowProgress(undefined)).toBe(true);
    expect(
      readShowProgress({
        getItem: () => {
          throw new Error('blocked');
        },
      })
    ).toBe(true);
  });

  it('persists and reads false and true cleanly', () => {
    const store = createStore();
    writeShowProgress(false, store);
    expect(readShowProgress(store)).toBe(false);

    writeShowProgress(true, store);
    expect(readShowProgress(store)).toBe(true);

    expect(readShowProgress(createStore({ [SHOW_PROGRESS_KEY]: 'false' }))).toBe(false);
  });
});
