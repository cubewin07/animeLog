import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { paths } from '../api/endpoints';
import type { Character, MomentKind, Series } from '../api/types';
import { peek } from '../data/store';
import { useApi } from '../data/useApi';
import { useMomentOpener } from '../moments/useMomentOpener';
import { isTyping } from '../ui/keys';
import { useToast } from '../ui/Toast';
import { captureTarget } from './captureContext';

const KEYS: Record<string, MomentKind> = {
  s: 'SCENE',
  l: 'LINE',
  c: 'CHARACTER',
};

const SHOW_ROUTE = /^\/show\/(\d+)(?:\/|$)/;
const CHARACTER_ROUTE = /^\/character\/(\d+)(?:\/|$)/;

/**
 * Global S / L / C shortcut handler mounted once in Layout.
 * Prefills the moment editor from the current page's show or the most recently active Watching show.
 */
export function useCaptureKeys() {
  const { pathname } = useLocation();
  const toast = useToast();
  const { create, element, isOpen } = useMomentOpener();

  // Keep the show list warm in the shared cache so S / L / C works from any page.
  useApi<Series[]>(paths.series());

  useEffect(() => {
    if (pathname.startsWith('/watch/') || isOpen) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (isTyping(event.target)) return;
      if (document.querySelector('dialog[open]')) return;

      const kind = KEYS[event.key.toLowerCase()];
      if (!kind) return;

      event.preventDefault();

      const showMatch = SHOW_ROUTE.exec(pathname);
      const charMatch = CHARACTER_ROUTE.exec(pathname);
      const target = captureTarget(pathname, {
        seriesList: peek<Series[]>(paths.series()).data,
        currentShow: showMatch ? peek<Series>(paths.oneSeries(showMatch[1])).data : undefined,
        currentCharacter: charMatch ? peek<Character>(paths.character(Number(charMatch[1]))).data : undefined,
        characters: peek<Character[]>(paths.characters()).data,
      });

      if (!target) {
        toast('Open a show first to add a moment');
        return;
      }

      create({
        kind,
        series: target.seriesId,
        seriesTitle: target.seriesTitle,
        season: target.seasonId ?? null,
        movie: target.movieId ?? null,
        episode: target.episodeNumber ?? null,
        who: target.who,
      });
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pathname, create, isOpen, toast]);

  return { element };
}
