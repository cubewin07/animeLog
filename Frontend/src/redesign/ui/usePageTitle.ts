import { useEffect } from 'react';

/** Names the browser tab after the page ("Library · AnimeLog"). Say nothing while the name isn't known yet. */
export function usePageTitle(name: string | null | undefined) {
  useEffect(() => {
    if (name) document.title = `${name} · AnimeLog`;
  }, [name]);
}
