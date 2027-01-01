import { useEffect, useState } from 'react';
import type { Theme } from './tint';

const DARK_MEDIA = '(prefers-color-scheme: dark)';

/** Resolves the effective theme from `html[data-theme]` and `prefers-color-scheme`. */
export function resolveTheme(attr: string | null | undefined, prefersDark: boolean): Theme {
  if (attr === 'dark' || attr === 'light') return attr;
  return prefersDark ? 'dark' : 'light';
}

function currentTheme(): Theme {
  const attr = typeof document !== 'undefined' ? document.documentElement.getAttribute('data-theme') : null;
  const prefersDark =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(DARK_MEDIA).matches
      : false;
  return resolveTheme(attr, prefersDark);
}

/** Tracks the active `'dark' | 'light'` theme across Settings (`html[data-theme]`) and OS changes. */
export function useResolvedTheme(): Theme {
  const [theme, setTheme] = useState<Theme>(currentTheme);

  useEffect(() => {
    const sync = () => setTheme(currentTheme());
    sync();

    const media = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(DARK_MEDIA)
      : null;
    media?.addEventListener('change', sync);

    const observer =
      typeof MutationObserver !== 'undefined' && typeof document !== 'undefined'
        ? new MutationObserver(sync)
        : null;
    if (observer && typeof document !== 'undefined') {
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }

    return () => {
      media?.removeEventListener('change', sync);
      observer?.disconnect();
    };
  }, []);

  return theme;
}
