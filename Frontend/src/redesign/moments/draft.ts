/**
 * The moment editor's working copy, and how it turns into an API payload.
 * Kept apart from the component so the rules are easy to test.
 */
import type { Moment, MomentInput, MomentKind } from '../api/types';
import { formatTimestamp } from '../ui/format';

export interface DraftImage {
  /** Stable React key. */
  key: string;
  /** Saved image id; missing until a new file is uploaded on save. */
  id?: number;
  /** A thumbnail to show: the saved thumbnail or an object URL for a new file. */
  preview: string | null;
  file?: File;
}

export interface Draft {
  id?: number;
  kind: MomentKind;
  series: number;
  seriesTitle: string;
  season: number | null;
  movie: number | null;
  episode: string;
  time: string;
  text: string;
  /** One name: who said the line, or whose moment it is. */
  who: string;
  why: string;
  images: DraftImage[];
  /** Characters beyond the first, kept as they are when you edit. */
  otherCharacterIds: number[];
}

export interface NewMomentContext {
  kind: MomentKind;
  series: number;
  seriesTitle: string;
  season?: number | null;
  movie?: number | null;
  episode?: number | null;
  seconds?: number | null;
  who?: string;
}

export function newDraft(context: NewMomentContext): Draft {
  return {
    kind: context.kind,
    series: context.series,
    seriesTitle: context.seriesTitle,
    season: context.season ?? null,
    movie: context.movie ?? null,
    episode: context.episode ? String(context.episode) : '',
    time: formatTimestamp(context.seconds ?? null),
    text: '',
    who: context.who ?? '',
    why: '',
    images: [],
    otherCharacterIds: [],
  };
}

export function draftFromMoment(moment: Moment): Draft {
  const [first, ...others] = moment.characters;
  return {
    id: moment.id,
    kind: moment.kind,
    series: moment.series,
    seriesTitle: moment.series_title,
    season: moment.season,
    movie: moment.movie,
    episode: moment.episode_number ? String(moment.episode_number) : '',
    time: formatTimestamp(moment.timestamp_seconds),
    text: moment.text,
    who: first?.name ?? '',
    why: moment.why,
    images: moment.images.map((image) => ({ key: `saved-${image.id}`, id: image.id, preview: image.thumb_url })),
    otherCharacterIds: others.map((c) => c.id),
  };
}

/**
 * "12:05" -> 725, "1:02:03" -> 3723, "" -> null. Anything else is undefined (not a time).
 * Minutes and seconds past the first part must be under 60.
 */
export function parseTime(value: string): number | null | undefined {
  const text = value.trim();
  if (!text) return null;
  if (!/^\d+(:\d{1,2}){0,2}$/.test(text)) return undefined;
  const parts = text.split(':').map(Number);
  if (parts.slice(1).some((part) => part >= 60)) return undefined;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

export type DraftErrors = Partial<Record<'text' | 'who' | 'episode' | 'time', string>>;

export function checkDraft(draft: Draft): DraftErrors {
  const errors: DraftErrors = {};
  if (!draft.text.trim()) {
    errors.text = {
      SCENE: 'Say what happens.',
      LINE: 'Write the line.',
      CHARACTER: 'Say what they did.',
    }[draft.kind];
  }
  if (draft.kind === 'CHARACTER' && !draft.who.trim()) errors.who = 'Say whose moment it is.';
  if (draft.episode && !(Number(draft.episode) >= 1 && Number.isInteger(Number(draft.episode)))) {
    errors.episode = 'Use an episode number, like 14.';
  }
  if (parseTime(draft.time) === undefined) errors.time = 'Write the time as minutes and seconds, like 12:05.';
  return errors;
}

/** The payload for POST or PATCH, given the ids of the draft's images in card order. */
export function draftToInput(draft: Draft, imageIds: number[]): MomentInput {
  const who = draft.who.trim();
  const input: MomentInput = {
    kind: draft.kind,
    series: draft.series,
    season: draft.season,
    movie: draft.movie,
    episode_number: draft.episode ? Number(draft.episode) : null,
    timestamp_seconds: parseTime(draft.time) ?? null,
    text: draft.text.trim(),
    why: draft.why.trim(),
    image_ids: imageIds,
  };
  // A scene doesn't name anyone in the editor; keep whoever it had.
  if (draft.kind !== 'SCENE' || draft.id === undefined) {
    input.character_ids = draft.otherCharacterIds;
    input.character_names = who ? [who] : [];
  }
  return input;
}

/** A Moment-shaped stand-in so the editor can show the real card as a preview. */
export function previewOf(draft: Draft): Moment {
  return {
    id: draft.id ?? 0,
    uuid: '',
    kind: draft.kind,
    series: draft.series,
    series_title: draft.seriesTitle,
    season: draft.season,
    movie: draft.movie,
    episode_number: draft.episode ? Number(draft.episode) || null : null,
    timestamp_seconds: parseTime(draft.time) ?? null,
    text: draft.text || { SCENE: 'What happens', LINE: 'The line', CHARACTER: 'What they did' }[draft.kind],
    why: draft.why,
    characters: draft.who.trim() ? [{ id: 0, name: draft.who.trim(), image_url: null }] : [],
    images: draft.images.map((image, i) => ({
      id: image.id ?? -i - 1,
      url: image.preview,
      thumb_url: image.preview,
      title: '',
      alt_text: '',
    })),
    rank: null,
    source: 'MANUAL',
    client_id: null,
    created_at: '',
    updated_at: '',
  };
}

/** Move the image at `index` to the front: it becomes the one shown on the card. */
export function showFirst(images: DraftImage[], index: number): DraftImage[] {
  if (index <= 0 || index >= images.length) return images;
  return [images[index], ...images.slice(0, index), ...images.slice(index + 1)];
}
