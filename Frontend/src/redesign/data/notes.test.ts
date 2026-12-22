import { describe, expect, it } from 'vitest';
import type { Series } from '../api/types';
import { notesOf } from './notes';

const show = {
  id: 1,
  title: 'Frieren',
  image_url: null,
  seasons: [
    {
      id: 1,
      title: 'Season 1',
      notes: 'Time spent together is never wasted.',
      finish_date: '2026-03-01',
      created_at: '2026-01-01T00:00:00Z',
      image_url: null,
      episode_notes: [
        { id: 7, episode_number: 16, note: 'The statue scene.', created_at: '2026-02-10T20:00:00Z' },
        { id: 8, episode_number: 17, note: '  ', created_at: '2026-02-11T20:00:00Z' },
      ],
    },
  ],
  movies: [],
} as unknown as Series;

describe('notesOf', () => {
  it('lists thoughts and lessons, newest first, skipping blank ones', () => {
    const notes = notesOf([show]);
    expect(notes.map((n) => [n.kind, n.where, n.text])).toEqual([
      ['lesson', 'Lesson', 'Time spent together is never wasted.'],
      ['episode', 'Episode 16', 'The statue scene.'],
    ]);
  });

  it('names the season when a show has more than one', () => {
    const two = {
      ...show,
      seasons: [...show.seasons, { ...show.seasons[0], id: 2, title: 'Season 2', episode_notes: [] }],
    };
    expect(notesOf([two as Series]).map((n) => n.where)).toContain('Season 1 · Episode 16');
  });
});
