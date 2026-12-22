import type { MomentKind, SearchResults } from '../api/types';
import { nextEpisode, releaseName, type Release } from '../data/library';
import type { CaptureTarget } from './captureContext';
import { PLACES } from './nav';

export const ACTION_PLACES = [...PLACES, { label: 'Me', to: '/me' }, { label: 'Settings', to: '/settings' }] as const;

export type SearchGroup = 'Actions' | 'Shows' | 'Characters' | 'Moments' | 'Journal';

export type SearchAction =
  | {
      type: 'log';
      seriesId: number;
      seriesTitle: string;
      seasonId?: number;
      movieId?: number;
      episodeNumber?: number;
    }
  | {
      type: 'watch';
      seasonId?: number;
      movieId?: number;
      episodeNumber?: number;
    }
  | {
      type: 'moment';
      kind: MomentKind;
      seriesId: number;
      seriesTitle: string;
      seasonId?: number;
      movieId?: number;
      episodeNumber?: number;
      who?: string;
    };

export interface SearchOption {
  id: string;
  group: SearchGroup;
  title: string;
  detail: string;
  href?: string;
  image: string | null;
  shape: 'cover' | 'portrait' | 'frame';
  kind?: MomentKind;
  badge?: string;
  action?: SearchAction;
}

const MOMENT_ACTIONS: { kind: MomentKind; label: string; badge: string }[] = [
  { kind: 'SCENE', label: 'Add a scene to', badge: 'S' },
  { kind: 'LINE', label: 'Add a line to', badge: 'L' },
  { kind: 'CHARACTER', label: 'Add a character moment to', badge: 'C' },
];

function releaseLogWatchActions(release: Release): SearchOption[] {
  const title = release.series.title;
  if (release.type === 'season') {
    const next = nextEpisode(release.season);
    if (next === null) return [];
    return [
      {
        id: `action-log-season-${release.season.id}`,
        group: 'Actions',
        title: `Log ${title} episode ${next}`,
        detail: releaseName(release),
        image: null,
        shape: 'cover',
        badge: '+',
        action: {
          type: 'log',
          seriesId: release.series.id,
          seriesTitle: title,
          seasonId: release.season.id,
          episodeNumber: next,
        },
      },
      {
        id: `action-watch-season-${release.season.id}`,
        group: 'Actions',
        title: `Watch ${title} episode ${next} with the clock`,
        detail: releaseName(release),
        image: null,
        shape: 'cover',
        badge: '●',
        action: {
          type: 'watch',
          seasonId: release.season.id,
          episodeNumber: next,
        },
      },
    ];
  }

  return [
    {
      id: `action-log-movie-${release.movie.id}`,
      group: 'Actions',
      title: `Log ${title}`,
      detail: releaseName(release),
      image: null,
      shape: 'cover',
      badge: '+',
      action: {
        type: 'log',
        seriesId: release.series.id,
        seriesTitle: title,
        movieId: release.movie.id,
      },
    },
    {
      id: `action-watch-movie-${release.movie.id}`,
      group: 'Actions',
      title: `Watch ${title} with the clock`,
      detail: releaseName(release),
      image: null,
      shape: 'cover',
      badge: '●',
      action: {
        type: 'watch',
        movieId: release.movie.id,
      },
    },
  ];
}

function openShowAction(seriesId: number, seriesTitle: string): SearchOption {
  return {
    id: `action-open-${seriesId}`,
    group: 'Actions',
    title: `Open ${seriesTitle}`,
    detail: 'Show',
    href: `/show/${seriesId}`,
    image: null,
    shape: 'cover',
    badge: '→',
  };
}

function momentActions(target: CaptureTarget): SearchOption[] {
  return MOMENT_ACTIONS.map((item) => ({
    id: `action-moment-${target.seriesId}-${item.kind}`,
    group: 'Actions',
    title: `${item.label} ${target.seriesTitle}`,
    detail: 'Moment',
    image: null,
    shape: 'cover',
    kind: item.kind,
    badge: item.badge,
    action: {
      type: 'moment',
      kind: item.kind,
      seriesId: target.seriesId,
      seriesTitle: target.seriesTitle,
      seasonId: target.seasonId,
      movieId: target.movieId,
      episodeNumber: target.episodeNumber,
      who: target.who,
    },
  }));
}

function targetFromRelease(release: Release): CaptureTarget {
  return {
    seriesId: release.series.id,
    seriesTitle: release.series.title,
    seasonId: release.type === 'season' ? release.season.id : undefined,
    movieId: release.type === 'movie' ? release.movie.id : undefined,
    episodeNumber:
      release.type === 'season' && release.season.progress > 0 ? release.season.progress : undefined,
  };
}

function placeOption(place: { label: string; to: string }): SearchOption {
  return {
    id: `action-place-${place.to}`,
    group: 'Actions',
    title: `Go to ${place.label}`,
    detail: 'Place',
    href: place.to,
    image: null,
    shape: 'cover',
    badge: '→',
  };
}

/**
 * Pure action items for ⌘K:
 * - Empty query: contextual actions for `activeTarget` (else the first watching release) plus routed places.
 * - Non-empty query: matching watching shows and routed places (case-insensitive substring),
 *   and actions typed as words: "log frieren", "go to journal".
 */
export function toActions(
  query: string,
  context: {
    watching: readonly Release[];
    activeTarget?: CaptureTarget | null;
    places?: readonly { label: string; to: string }[];
  }
): SearchOption[] {
  const needle = query.trim().toLowerCase();
  const places = context.places ?? ACTION_PLACES;

  if (!needle) {
    const target =
      context.activeTarget !== undefined
        ? context.activeTarget
        : context.watching[0]
          ? targetFromRelease(context.watching[0])
          : null;

    const options: SearchOption[] = [];
    if (target) {
      const matchingWatching = context.watching.filter((release) => {
        if (release.series.id !== target.seriesId) return false;
        if (target.seasonId != null) return release.type === 'season' && release.season.id === target.seasonId;
        if (target.movieId != null) return release.type === 'movie' && release.movie.id === target.movieId;
        return true;
      });
      for (const release of matchingWatching) {
        options.push(...releaseLogWatchActions(release));
      }
      options.push(...momentActions(target), openShowAction(target.seriesId, target.seriesTitle));
    }
    for (const place of places) {
      options.push(placeOption(place));
    }
    return options;
  }

  const options: SearchOption[] = [];
  const seenSeries = new Set<number>();

  const words = needle.split(/\s+/);
  const typedAsWords = (option: SearchOption) => {
    if (words.length < 2) return false;
    const title = option.title.toLowerCase().split(/\s+/);
    return words.every((word) => title.some((part) => part.startsWith(word)));
  };

  for (const release of context.watching) {
    const found = release.series.title.toLowerCase().includes(needle);
    const firstForSeries = !seenSeries.has(release.series.id);
    seenSeries.add(release.series.id);
    const candidates = [
      ...(firstForSeries ? [openShowAction(release.series.id, release.series.title)] : []),
      ...releaseLogWatchActions(release),
      ...(firstForSeries ? momentActions(targetFromRelease(release)) : []),
    ];
    options.push(...candidates.filter((option) => found || typedAsWords(option)));
  }

  for (const place of places) {
    const option = placeOption(place);
    if (place.label.toLowerCase().includes(needle) || typedAsWords(option)) options.push(option);
  }

  return options;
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
      group: 'Journal',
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
