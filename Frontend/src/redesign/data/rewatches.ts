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
    if (season && rewatch.episode_number) {
      // One episode again: compare with what you thought of that episode, not of the season.
      const first = season.episode_notes.find((n) => n.episode_number === rewatch.episode_number);
      return {
        title: `${season.title} · Episode ${rewatch.episode_number}`,
        date: first?.created_at ?? null,
        rating: first?.rating ?? null,
        notes: first?.note ?? null,
      };
    }
    if (season) {
      return {
        title: season.title,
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

/** The season or movie (and episode) this rewatch is of; null when it's of the whole show. */
export function rewatchedRelease(
  rewatch: Rewatch
): { type: 'season' | 'movie'; id: number; episode: number | null } | null {
  const episode = rewatch.episode_number ?? null;
  const season = rewatch.season_id ?? (rewatch.target_type === 'season' ? rewatch.target_id : null);
  if (season !== null) return { type: 'season', id: season, episode };
  const movie = rewatch.movie_id ?? (rewatch.target_type === 'movie' ? rewatch.target_id : null);
  return movie !== null ? { type: 'movie', id: movie, episode: null } : null;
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
