import { useCallback, useState, type CSSProperties } from 'react';

/**
 * How wide each kind of image slot is drawn, in CSS pixels (DESIGN §5 Images).
 * `sized` asks Cloudinary for twice that, so pictures stay sharp on retina screens.
 */
export const SLOT = {
  /** Library and Characters wall cards */
  wall: 340,
  /** The image viewer's stage */
  stage: 760,
  /** Gallery tiles on a show or character page */
  tile: 360,
  /** Cover and portrait pickers */
  pick: 300,
  /** Episode tiles */
  frame: 300,
  /** The picture on a moment card */
  card: 360,
  /** Show or character hero, Watching and the watch session */
  hero: 300,
  /** Recap story visuals */
  recap: 520,
  /** Shareable PNG cards (1080px canvas) */
  share: 540,
  /** Ranking rows and pickers' small covers */
  thumb: 112,
  /** Character chips, Notes covers, search results, the viewer's strip */
  small: 96,
} as const;

const UPLOAD = '/image/upload/';
/** Widths are rounded up to a step so that slots of similar size share one cached file. */
const STEP = 80;
/** A Cloudinary transformation segment, e.g. "c_limit,w_480,f_auto,q_auto". */
const TRANSFORMATION = /^(?:(?:c|w|h|f|q|g|ar|dpr|e|fl|t)_[^,/]+)(?:,(?:c|w|h|f|q|g|ar|dpr|e|fl|t)_[^,/]+)*$/;

/** A Cloudinary picture resized for a slot `width` CSS pixels wide. Other addresses are returned as they are. */
export function sized(url: string | null | undefined, width: number): string | null {
  if (!url) return null;
  const at = url.indexOf(UPLOAD);
  if (at < 0) return url;
  const head = url.slice(0, at + UPLOAD.length);
  let tail = url.slice(at + UPLOAD.length);
  const first = tail.split('/')[0];
  if (TRANSFORMATION.test(first)) tail = tail.slice(first.length + 1);
  const px = Math.ceil((width * 2) / STEP) * STEP;
  return `${head}c_limit,w_${px},f_auto,q_auto/${tail}`;
}

/** `background-image` for a picture, or nothing when there's none. */
export function bg(url: string | null | undefined): CSSProperties | undefined {
  return url ? { backgroundImage: `url("${url}")` } : undefined;
}

// One observer for every lazy picture on the page; it starts loading a screen ahead.
const waiting = new Map<Element, () => void>();
let observer: IntersectionObserver | null = null;

function watch(el: Element, onSeen: () => void): () => void {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        waiting.get(entry.target)?.();
        waiting.delete(entry.target);
        observer?.unobserve(entry.target);
      }
    },
    { rootMargin: '100% 0px' }
  );
  waiting.set(el, onSeen);
  observer.observe(el);
  return () => {
    waiting.delete(el);
    observer?.unobserve(el);
  };
}

/**
 * A background picture that loads only when its element comes near the screen,
 * for long walls and lists. Until then the slot shows `--hold` (the `.im` class).
 */
export function useLazyBackground<T extends HTMLElement>(
  url: string | null | undefined
): [(el: T | null) => (() => void) | undefined, CSSProperties | undefined] {
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  const ref = useCallback(
    (el: T | null) => {
      if (!el || seen) return undefined;
      return watch(el, () => setSeen(true));
    },
    [seen]
  );
  return [ref, seen ? bg(url) : undefined];
}
