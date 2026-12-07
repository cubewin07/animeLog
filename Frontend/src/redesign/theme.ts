/**
 * Theme preference (D6): System, Light or Dark.
 * Saved in localStorage and applied as data-theme on <html>. index.html applies
 * it before first paint; this module changes it at runtime.
 */

export type ThemePreference = 'system' | 'light' | 'dark';

export const THEME_KEY = 'animelog:theme';

export function readTheme(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): ThemePreference {
  try {
    const value = storage?.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(theme: ThemePreference, root: HTMLElement = document.documentElement): void {
  if (theme === 'system') {
    delete root.dataset.theme;
  } else {
    root.dataset.theme = theme;
  }
}

export function saveTheme(theme: ThemePreference): void {
  try {
    if (theme === 'system') {
      localStorage.removeItem(THEME_KEY);
    } else {
      localStorage.setItem(THEME_KEY, theme);
    }
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
  applyTheme(theme);
}
