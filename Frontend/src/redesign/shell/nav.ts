/** The six places (DESIGN §4), and which URLs belong to each for the tab highlight. */
export const PLACES = [
  { label: 'Watching', to: '/', owns: ['/', '/watch/'] },
  { label: 'Library', to: '/library', owns: ['/library', '/show/'] },
  { label: 'Characters', to: '/characters', owns: ['/characters', '/character/'] },
  { label: 'Gallery', to: '/gallery', owns: ['/gallery'] },
  { label: 'Favorites', to: '/favorites', owns: ['/favorites'] },
  { label: 'Journal', to: '/journal', owns: ['/journal'] },
] as const;

export type PlaceLabel = (typeof PLACES)[number]['label'];

/** The place a path belongs to. `pathname` is inside the app (no /new prefix). */
export function placeFor(pathname: string): PlaceLabel | null {
  for (const place of PLACES) {
    for (const prefix of place.owns) {
      if (prefix === '/' ? pathname === '/' : pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`)) {
        return place.label;
      }
    }
  }
  return null;
}
