/**
 * The /api/ shapes the XP, streak and achievements read (the old app's types,
 * kept for progression only).
 */
export type AnimeStatus =
  | 'WATCHING'
  | 'COMPLETED'
  | 'ON_HOLD'
  | 'DROPPED'
  | 'PLAN_TO_WATCH';

export interface Genre {
  id: number;
  name: string;
}

export interface Studio {
  id: number;
  name: string;
}

export interface ImageAsset {
  id: number;
  file: string;
  url: string;
  title: string;
  alt_text?: string | null;
  folder?: number | null;
  folder_name?: string | null;
  created_at: string;
}

export interface EpisodeNote {
  id: number;
  season: number;
  season_title?: string;
  episode_number: number;
  episode_title: string | null;
  cover_image?: number | null;
  cover_image_url?: string | null;
  image_url?: string | null;
  note: string;
  rating: number | null;
  created_at: string;
}

export type RewatchTargetType = 'series' | 'season' | 'movie' | 'episode';

export interface Rewatch {
  id: number;
  target_type: RewatchTargetType;
  target_id: number;
  release_title?: string;
  series_title?: string;
  episode_number?: number | null;
  episode_title?: string | null;
  series_id?: number | null;
  season_id?: number | null;
  movie_id?: number | null;
  // Legacy / convenience optional fields
  season?: number | null;
  movie?: number | null;
  start_date: string | null;
  finish_date: string | null;
  rating: number | null;
  notes: string | null;
}

export interface FavoriteCharacter {
  id: number;
  series: number;
  series_title?: string;
  name: string;
  why: string | null;
  cover_image?: number | null;
  cover_image_url?: string | null;
  images?: ImageAsset[];
  image_url?: string | null;
}

export interface AnimeSeason {
  id: number;
  series: number;
  series_title?: string;
  title: string;
  season_number: number;
  cover_image?: number | null;
  cover_image_url?: string | null;
  image_url?: string | null;
  status: AnimeStatus;
  progress: number;
  total_episodes: number | null;
  rating: number | null;
  start_date: string | null;
  finish_date: string | null;
  notes: string | null;
  created_at: string;
  studios: Studio[];
  episode_notes?: EpisodeNote[];
  rewatches?: Rewatch[];
}

export interface AnimeMovie {
  id: number;
  series: number;
  series_title?: string;
  title: string;
  cover_image?: number | null;
  cover_image_url?: string | null;
  image_url?: string | null;
  status: AnimeStatus;
  progress_minutes: number;
  total_minutes: number | null;
  rating: number | null;
  start_date: string | null;
  finish_date: string | null;
  notes: string | null;
  created_at: string;
  studios: Studio[];
  rewatches?: Rewatch[];
}

export interface AnimeSeries {
  id: number;
  title: string;
  japanese_title?: string | null;
  romaji_title?: string | null;
  cover_image?: number | null;
  cover_image_url?: string | null;
  image_url?: string | null;
  created_at: string;
  genres: Genre[];
  studios: Studio[];
  seasons: AnimeSeason[];
  movies: AnimeMovie[];
  favorite_characters?: FavoriteCharacter[];
  rewatches?: Rewatch[];
}

export type ActivityKind =
  | 'EPISODE_PROGRESS'
  | 'MOVIE_PROGRESS'
  /** Archived: books were removed (D5), their past events stay. */
  | 'BOOK_PROGRESS'
  | 'NOTE_WRITTEN'
  | 'CHARACTER_ADDED'
  | 'REWATCH_LOGGED'
  | 'COMPLETED';

export interface ActivityEvent {
  id: number;
  kind: ActivityKind;
  target_type: string;
  target_id: number;
  title: string;
  delta: number;
  backfilled: boolean;
  created_at: string;
}
