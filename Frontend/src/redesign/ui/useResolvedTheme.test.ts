import { describe, expect, it } from 'vitest';
import { resolveTheme } from './useResolvedTheme';

describe('resolveTheme', () => {
  it('prefers explicit data-theme values over system preference', () => {
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
  });

  it('falls back to prefersDark when data-theme is unset or unrecognized', () => {
    expect(resolveTheme(null, true)).toBe('dark');
    expect(resolveTheme(null, false)).toBe('light');
    expect(resolveTheme(undefined, true)).toBe('dark');
    expect(resolveTheme('', false)).toBe('light');
    expect(resolveTheme('system', true)).toBe('dark');
  });
});
