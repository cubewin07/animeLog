import type { MomentKind, SearchResults } from '../api/types';

export type SearchGroup = 'Shows' | 'Characters' | 'Moments' | 'Notes';

export interface SearchOption {
  id: string;
  group: SearchGroup;
  title: string;
  detail: string;
  href: string;
  image: string | null;
  shape: 'cover' | 'portrait' | 'frame';
  kind?: MomentKind;
}

const episode = (n: number | null) => (n ? ` · Ep ${n}` : '');

/** Search results as one list in display order, for arrow-key navigation. */
export function toOptions(results: SearchResults): SearchOption[] {
  return [
    ...results.shows.map<SearchOption>((show) => ({
      id: `show-${show.id}`,
      group: 'Shows',
      title: show.title,
      detail: show.subtitle,
      href: `/show/${show.id}`,
      image: show.image_url,
      shape: 'cover',
    })),
    ...results.characters.map<SearchOption>((person) => ({
      id: `character-${person.id}`,
      group: 'Characters',
      title: person.name,
      detail: person.series.title,
      href: `/character/${person.id}`,
      image: person.image_url,
      shape: 'portrait',
    })),
    ...results.moments.map<SearchOption>((moment) => ({
      id: `moment-${moment.id}`,
      group: 'Moments',
      title: moment.text,
      detail: `${moment.series.title}${episode(moment.episode_number)}`,
      href: `/show/${moment.series.id}/moments?moment=${moment.id}`,
      image: moment.image_url,
      shape: moment.kind === 'CHARACTER' ? 'portrait' : 'frame',
      kind: moment.kind,
    })),
    ...results.notes.map<SearchOption>((note) => ({
      id: `note-${note.type}-${note.id}`,
      group: 'Notes',
      title: note.snippet,
      detail: `${note.series.title} · ${note.title}`,
      href: `/show/${note.series.id}`,
      image: note.image_url,
      shape: 'cover',
    })),
  ];
}

export interface TextPart {
  text: string;
  match: boolean;
}

/** Split `text` around case-insensitive matches of `query`, for <mark>. */
export function highlight(text: string, query: string): TextPart[] {
  const q = query.trim();
  if (!q) return [{ text, match: false }];
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const parts: TextPart[] = [];
  let at = 0;
  for (let found = lower.indexOf(needle); found !== -1; found = lower.indexOf(needle, at)) {
    if (found > at) parts.push({ text: text.slice(at, found), match: false });
    parts.push({ text: text.slice(found, found + q.length), match: true });
    at = found + q.length;
  }
  if (at < text.length) parts.push({ text: text.slice(at), match: false });
  return parts;
}
