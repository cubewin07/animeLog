import { describe, expect, it } from 'vitest';
import type { Moment } from '../api/types';
import { checkDraft, draftFromMoment, draftToInput, newDraft, parseTime, showFirst } from './draft';

const base = { kind: 'LINE' as const, series: 3, seriesTitle: 'Steins;Gate', season: 4, episode: 12, seconds: 725 };

describe('parseTime', () => {
  it('reads minutes and seconds, and hours', () => {
    expect(parseTime('12:05')).toBe(725);
    expect(parseTime('1:02:03')).toBe(3723);
    expect(parseTime('45')).toBe(45);
    expect(parseTime(' ')).toBeNull();
  });

  it('refuses what is not a time', () => {
    expect(parseTime('12:75')).toBeUndefined();
    expect(parseTime('ep 4')).toBeUndefined();
    expect(parseTime('1:2:3:4')).toBeUndefined();
  });
});

describe('drafts', () => {
  it('starts from the session: episode and time stamped', () => {
    const draft = newDraft(base);
    expect(draft.episode).toBe('12');
    expect(draft.time).toBe('12:05');
  });

  it('asks for the text, and a name for a character moment', () => {
    expect(checkDraft(newDraft(base))).toEqual({ text: 'Write the line.' });
    expect(checkDraft({ ...newDraft({ ...base, kind: 'CHARACTER' }), text: 'Stood up' })).toEqual({
      who: 'Say whose moment it is.',
    });
    expect(checkDraft({ ...newDraft(base), text: 'El Psy Kongroo', time: '9:99' }).time).toBeDefined();
  });

  it('builds the payload with the name and images in card order', () => {
    const draft = { ...newDraft(base), text: ' El Psy Kongroo ', who: 'Okabe' };
    expect(draftToInput(draft, [7, 3])).toMatchObject({
      kind: 'LINE',
      series: 3,
      season: 4,
      episode_number: 12,
      timestamp_seconds: 725,
      text: 'El Psy Kongroo',
      character_names: ['Okabe'],
      character_ids: [],
      image_ids: [7, 3],
    });
  });

  it('keeps the other characters of a moment you edit, and leaves a scene’s alone', () => {
    const moment = {
      id: 5,
      kind: 'LINE',
      series: 3,
      series_title: 'Steins;Gate',
      season: 4,
      movie: null,
      episode_number: 12,
      timestamp_seconds: null,
      text: 'Tuturu',
      why: '',
      characters: [
        { id: 1, name: 'Mayuri', image_url: null },
        { id: 2, name: 'Okabe', image_url: null },
      ],
      images: [],
    } as unknown as Moment;
    const draft = draftFromMoment(moment);
    expect(draft.who).toBe('Mayuri');
    expect(draftToInput(draft, [])).toMatchObject({ character_ids: [2], character_names: ['Mayuri'] });
    expect(draftToInput({ ...draft, kind: 'SCENE' }, [])).not.toHaveProperty('character_names');
  });

  it('moves an image to the front', () => {
    const images = ['a', 'b', 'c'].map((key) => ({ key, preview: null }));
    expect(showFirst(images, 2).map((i) => i.key)).toEqual(['c', 'a', 'b']);
    expect(showFirst(images, 0)).toBe(images);
  });
});
