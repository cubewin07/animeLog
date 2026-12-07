import { describe, expect, it } from 'vitest';
import { readTheme, THEME_KEY } from './theme';

const store = (value: string | null) => ({ getItem: (key: string) => (key === THEME_KEY ? value : null) });

describe('readTheme', () => {
  it('reads a saved light or dark choice', () => {
    expect(readTheme(store('light'))).toBe('light');
    expect(readTheme(store('dark'))).toBe('dark');
  });

  it('falls back to the system setting', () => {
    expect(readTheme(store(null))).toBe('system');
    expect(readTheme(store('sepia'))).toBe('system');
    expect(readTheme(undefined)).toBe('system');
    expect(
      readTheme({
        getItem: () => {
          throw new Error('blocked');
        },
      })
    ).toBe('system');
  });
});
