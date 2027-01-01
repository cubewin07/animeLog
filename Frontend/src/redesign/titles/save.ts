import { api, paths } from '../api/endpoints';
import type { Genre } from '../api/types';
import { refreshAfterWrite } from '../data/refresh';
import { matchNames } from './titles';

/** Ids for these genre or studio names, creating the ones that don't exist yet. */
export async function idsForNames(kind: 'genres' | 'studios', names: string[]): Promise<number[]> {
  if (!names.length) return [];
  const existing = await api.get<Genre[]>(kind === 'genres' ? paths.genres() : paths.studios());
  const { ids, missing } = matchNames(existing, names);
  for (const name of missing) ids.push((await api.names.create(kind, name)).id);
  return ids;
}

/** A cover from MyAnimeList, or a file you dropped, as an image id. */
export type CoverChoice = { kind: 'remote'; url: string } | { kind: 'file'; file: File; preview: string } | null;

export async function coverId(choice: CoverChoice, title: string): Promise<number | null> {
  if (!choice) return null;
  if (choice.kind === 'remote') return (await api.images.importUrl(choice.url, title)).id;
  return (await api.images.upload(choice.file)).id;
}

/** Everything that shows a show, a season or a movie. */
export const refreshTitles = () =>
  refreshAfterWrite('/series/', '/sessions/', '/moments/', '/rankings/', '/gallery/', '/characters/', '/rewatches/', '/rank-lists/');
