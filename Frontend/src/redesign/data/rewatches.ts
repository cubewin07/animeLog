import type { Rewatch, RewatchTargetType, Series } from '../api/types';
import { releaseOf, showScore, type Release } from './library';

export interface OriginalWatch {
  title: string;
  date: string | null;
  rating: number | null;
  notes: string | null;
}

/** Finds the original release ("Then") that a rewatch is revisiting. */
export function originalForRewatch(rewatch: Rewatch, series: Series): OriginalWatch {
  if (rewatch.target_type === 'season' || rewatch.target_type === 'episode' || rewatch.season_id != null) {
    const id = rewatch.season_id ?? rewatch.target_id;
    const season = series.seasons.find((s) => s.id === id);
    if (season) {
      return {
        title: rewatch.episode_number ? `${season.title} · Episode ${rewatch.episode_number}` : season.title,
        date: season.finish_date ?? season.start_date,
        rating: season.rating,
        notes: season.notes,
      };
    }
  }

  if (rewatch.target_type === 'movie' || rewatch.movie_id != null) {
    const id = rewatch.movie_id ?? rewatch.target_id;
    const movie = series.movies.find((m) => m.id === id);
    if (movie) {
      return {
        title: movie.title,
        date: movie.finish_date ?? movie.start_date,
        rating: movie.rating,
        notes: movie.notes,
      };
    }
  }

  const firstRelease = series.seasons[0] ?? series.movies[0];
  return {
    title: rewatch.release_title ?? series.title,
    date: firstRelease?.finish_date ?? firstRelease?.start_date ?? null,
    rating: showScore(series),
    notes: firstRelease?.notes ?? null,
  };
}

export function rewatchTargetPayload(release: Release): { target_type: RewatchTargetType; target_id: number } {
  return {
    target_type: release.type,
    target_id: releaseOf(release).id,
  };
}

export function formatWatchDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const iso = value.length === 10 ? `${value}T12:00:00` : value;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}
