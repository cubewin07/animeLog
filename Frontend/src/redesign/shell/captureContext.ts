import type { Character, Movie, Season, Series } from '../api/types';
import { WATCHING } from '../data/library';

export interface CaptureTarget {
  seriesId: number;
  seriesTitle: string;
  seasonId?: number;
  movieId?: number;
  episodeNumber?: number;
  who?: string;
}

type CharacterSummary = Pick<Character, 'id' | 'series' | 'series_title' | 'name'>;

export interface CaptureData {
  seriesList?: readonly Series[] | null;
  currentShow?: Series | null;
  currentCharacter?: CharacterSummary | null;
  characters?: readonly CharacterSummary[] | null;
}

const SHOW_ROUTE = /^\/show\/(\d+)(?:\/|$)/;
const CHARACTER_ROUTE = /^\/character\/(\d+)(?:\/|$)/;

function seasonActivity(season: Season): string {
  let latest = season.start_date ? `${season.start_date}T00:00:00Z` : season.created_at;
  if (season.created_at > latest) latest = season.created_at;
  for (const note of season.episode_notes) {
    if (note.created_at > latest) latest = note.created_at;
  }
  return latest;
}

function movieActivity(movie: Movie): string {
  const start = movie.start_date ? `${movie.start_date}T00:00:00Z` : '';
  return start > movie.created_at ? start : movie.created_at;
}

function compareSeasonsLatest(a: Season, b: Season): number {
  return (
    (b.season_number ?? 0) - (a.season_number ?? 0) ||
    seasonActivity(b).localeCompare(seasonActivity(a)) ||
    b.id - a.id
  );
}

function compareMoviesLatest(a: Movie, b: Movie): number {
  return movieActivity(b).localeCompare(movieActivity(a)) || b.id - a.id;
}

function seasonTarget(series: Series, season: Season, who?: string): CaptureTarget {
  const target: CaptureTarget = {
    seriesId: series.id,
    seriesTitle: series.title,
    seasonId: season.id,
  };
  if (season.progress > 0) target.episodeNumber = season.progress;
  if (who) target.who = who;
  return target;
}

function movieTarget(series: Series, movie: Movie, who?: string): CaptureTarget {
  const target: CaptureTarget = {
    seriesId: series.id,
    seriesTitle: series.title,
    movieId: movie.id,
  };
  if (who) target.who = who;
  return target;
}

function targetForSeries(series: Series, who?: string): CaptureTarget {
  const watchingSeasons = series.seasons.filter((s) => s.status === WATCHING);
  if (watchingSeasons.length > 0) {
    const chosen = [...watchingSeasons].sort(compareSeasonsLatest)[0];
    return seasonTarget(series, chosen, who);
  }
  if (series.seasons.length > 0) {
    const chosen = [...series.seasons].sort(compareSeasonsLatest)[0];
    return seasonTarget(series, chosen, who);
  }
  const watchingMovies = series.movies.filter((m) => m.status === WATCHING);
  if (watchingMovies.length > 0) {
    const chosen = [...watchingMovies].sort(compareMoviesLatest)[0];
    return movieTarget(series, chosen, who);
  }
  if (series.movies.length > 0) {
    const chosen = [...series.movies].sort(compareMoviesLatest)[0];
    return movieTarget(series, chosen, who);
  }
  return who ? { seriesId: series.id, seriesTitle: series.title, who } : { seriesId: series.id, seriesTitle: series.title };
}

function findSeries(id: number, data: CaptureData): Series | undefined {
  if (data.currentShow?.id === id) return data.currentShow;
  return data.seriesList?.find((s) => s.id === id);
}

function findCharacter(id: number, data: CaptureData): CharacterSummary | undefined {
  if (data.currentCharacter?.id === id) return data.currentCharacter;
  const fromList = data.characters?.find((c) => c.id === id);
  if (fromList) return fromList;
  for (const show of data.seriesList ?? []) {
    const found = show.favorite_characters?.find((c) => c.id === id);
    if (found) return found;
  }
  return undefined;
}

/**
 * Picks which show/release S, L, or C should prefill the moment editor with:
 * - `/show/:id` -> that show (watching season, else latest season/movie)
 * - `/character/:id` -> that character's show (plus character name)
 * - elsewhere -> the most recently active Watching season (or movie), or null.
 */
export function captureTarget(pathname: string, data: CaptureData): CaptureTarget | null {
  const showMatch = SHOW_ROUTE.exec(pathname);
  if (showMatch) {
    const show = findSeries(Number(showMatch[1]), data);
    return show ? targetForSeries(show) : null;
  }

  const charMatch = CHARACTER_ROUTE.exec(pathname);
  if (charMatch) {
    const character = findCharacter(Number(charMatch[1]), data);
    if (!character) return null;
    const show = findSeries(character.series, data);
    if (show) return targetForSeries(show, character.name);
    return {
      seriesId: character.series,
      seriesTitle: character.series_title,
      who: character.name,
    };
  }

  const watchingSeasons: { series: Series; season: Season; activity: string }[] = [];
  for (const series of data.seriesList ?? []) {
    for (const season of series.seasons) {
      if (season.status === WATCHING) {
        watchingSeasons.push({ series, season, activity: seasonActivity(season) });
      }
    }
  }
  if (watchingSeasons.length > 0) {
    watchingSeasons.sort((a, b) => b.activity.localeCompare(a.activity) || b.season.id - a.season.id);
    const { series, season } = watchingSeasons[0];
    return seasonTarget(series, season);
  }

  const watchingMovies: { series: Series; movie: Movie; activity: string }[] = [];
  for (const series of data.seriesList ?? []) {
    for (const movie of series.movies) {
      if (movie.status === WATCHING) {
        watchingMovies.push({ series, movie, activity: movieActivity(movie) });
      }
    }
  }
  if (watchingMovies.length > 0) {
    watchingMovies.sort((a, b) => b.activity.localeCompare(a.activity) || b.movie.id - a.movie.id);
    const { series, movie } = watchingMovies[0];
    return movieTarget(series, movie);
  }

  return null;
}
