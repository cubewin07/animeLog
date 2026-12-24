/**
 * Everything you wrote, newest first: episode thoughts and lessons (README §3 Notes).
 * Built from the /api/series/ payload, so there is nothing extra to fetch.
 */
import type { Series } from '../api/types';
import { coverOf } from './library';

export interface Note {
  key: string;
  kind: 'episode' | 'lesson';
  date: string;
  series: { id: number; title: string; japanese_title: string | null; cover: string | null };
  /** "Episode 16", "Season 2 · Episode 4", "Lesson", "Season 1 lesson". */
  where: string;
  text: string;
}

export function notesOf(seriesList: Series[]): Note[] {
  const notes: Note[] = [];
  for (const series of seriesList) {
    const ref = { id: series.id, title: series.title, japanese_title: series.japanese_title, cover: coverOf(series) };
    const many = series.seasons.length + series.movies.length > 1;
    for (const season of series.seasons) {
      for (const note of season.episode_notes) {
        if (!note.note.trim()) continue;
        notes.push({
          key: `ep-${note.id}`,
          kind: 'episode',
          date: note.created_at,
          series: ref,
          where: many ? `${season.title} · Episode ${note.episode_number}` : `Episode ${note.episode_number}`,
          text: note.note.trim(),
        });
      }
      if (season.notes?.trim()) {
        notes.push({
          key: `season-${season.id}`,
          kind: 'lesson',
          date: season.finish_date ? `${season.finish_date}T12:00:00` : season.created_at,
          series: ref,
          where: many ? `${season.title} lesson` : 'Lesson',
          text: season.notes.trim(),
        });
      }
    }
    for (const movie of series.movies) {
      if (!movie.notes?.trim()) continue;
      notes.push({
        key: `movie-${movie.id}`,
        kind: 'lesson',
        date: movie.created_at,
        series: ref,
        where: `${movie.title} lesson`,
        text: movie.notes.trim(),
      });
    }
  }
  return notes.sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
}
