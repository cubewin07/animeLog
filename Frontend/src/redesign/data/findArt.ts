import type { Character, Series } from '../api/types';
import { coverOf } from './library';

/** One show or character that has no picture yet. */
export interface ArtTarget {
  key: string;
  kind: 'show' | 'character';
  id: number;
  name: string;
  /** For characters: the show they belong to, shown beside the name. */
  seriesTitle?: string;
  /** For shows: drawn on the generated cover that stands in until a picture is chosen. */
  japaneseTitle?: string | null;
}

/** A picture found on MyAnimeList for a target. */
export interface ArtMatch {
  title: string;
  subtitle: string | null;
  imageUrl: string;
}

export type ArtResult =
  | { state: 'looking' }
  | { state: 'found'; match: ArtMatch }
  | { state: 'none' }
  | { state: 'error'; message: string }
  | { state: 'saving'; match: ArtMatch }
  | { state: 'used' }
  | { state: 'skipped' };

/** About one MyAnimeList lookup a second (Jikan allows 3/s; this stays well under). */
export const LOOKUP_GAP_MS = 1100;

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

/** Shows with no cover anywhere, then characters with no portrait; each group A–Z. */
export function missingArt(seriesList: readonly Series[], characters: readonly Character[]): ArtTarget[] {
  const shows = seriesList
    .filter((series) => !coverOf(series))
    .map<ArtTarget>((series) => ({
      key: `show-${series.id}`,
      kind: 'show',
      id: series.id,
      name: series.title,
      japaneseTitle: series.japanese_title,
    }))
    .sort(byName);
  const people = characters
    .filter((person) => !person.image_url)
    .map<ArtTarget>((person) => ({
      key: `character-${person.id}`,
      kind: 'character',
      id: person.id,
      name: person.name,
      seriesTitle: person.series_title,
    }))
    .sort(byName);
  return [...shows, ...people];
}

/** The next target that hasn't been looked up yet, or null when the queue is done. */
export function nextToLookUp(
  targets: readonly ArtTarget[],
  results: Readonly<Record<string, ArtResult | undefined>>
): ArtTarget | null {
  return targets.find((target) => results[target.key] === undefined) ?? null;
}

/** How many targets still wait for a lookup, and how many got a picture. */
export function artProgress(
  targets: readonly ArtTarget[],
  results: Readonly<Record<string, ArtResult | undefined>>
): { waiting: number; used: number } {
  let waiting = 0;
  let used = 0;
  for (const target of targets) {
    const result = results[target.key];
    if (result === undefined) waiting += 1;
    else if (result.state === 'used') used += 1;
  }
  return { waiting, used };
}
