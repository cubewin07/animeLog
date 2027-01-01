/**
 * Payloads of the moments-redesign API (Backend/animeLog/serializers_moments.py and
 * the existing series/character serializers). Plain DRF JSON, same field names.
 */

export interface ImageRef {
  id: number;
  url: string | null;
  thumb_url: string | null;
  title: string;
  alt_text: string;
}

/** Stored values; the API also accepts the lower-case words. */
export type MomentKind = 'SCENE' | 'LINE' | 'CHARACTER';

export interface CharacterRef {
  id: number;
  name: string;
  image_url: string | null;
}

export interface Moment {
  id: number;
  uuid: string;
  kind: MomentKind;
  series: number;
  series_title: string;
  season: number | null;
  movie: number | null;
  episode_number: number | null;
  timestamp_seconds: number | null;
  text: string;
  why: string;
  characters: CharacterRef[];
  images: ImageRef[];
  rank: number | null;
  source: string;
  source_meta?: Record<string, unknown>;
  client_id: string | null;
  clip_public_id?: string;
  clip_bytes?: number | null;
  clip_duration_seconds?: number | null;
  clip_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MomentInput {
  kind: MomentKind;
  series: number;
  season?: number | null;
  movie?: number | null;
  episode_number?: number | null;
  timestamp_seconds?: number | null;
  text: string;
  why?: string;
  character_ids?: number[];
  character_names?: string[];
  image_ids?: number[];
  client_id?: string;
}

export interface WatchSession {
  id: number;
  uuid: string;
  season: number | null;
  movie: number | null;
  series: number;
  series_title: string;
  release_title: string;
  cover_url: string | null;
  episode_number: number | null;
  total_episodes: number | null;
  started_at: string;
  running_since: string | null;
  elapsed_seconds: number;
  is_running: boolean;
  finished_at: string | null;
  episode_score: number | null;
  thought: string;
  source: string;
  client_id: string | null;
}

export interface LoggedSession extends WatchSession {
  release_progress: number;
  release_status: string;
  completed_release: boolean;
  episode_note: number | null;
}

export type FinishedSession = LoggedSession;

export interface AmendedSession extends WatchSession {
  episode_note: number | null;
}

export interface UnloggedRelease {
  release_progress: number;
  release_status: string;
}

export interface ClientToken {
  id: number;
  name: string;
  prefix: string;
  scopes: string[];
  is_active: boolean;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

export interface CreatedClientToken extends ClientToken {
  token: string;
}

export interface ExternalId {
  id: number;
  provider: string;
  value: string;
  series: number;
  series_title: string;
  season: number | null;
  season_title: string | null;
  movie: number | null;
  movie_title: string | null;
  created_at: string;
}

export type RankKind = 'ANIME' | 'SCENE' | 'LINE' | 'CHARACTER_MOMENT' | 'CHARACTER';
export type RankKindSlug = 'anime' | 'scene' | 'line' | 'character-moment' | 'character';
export type RankTargetType = 'series' | 'season' | 'movie' | 'moment' | 'character';

export interface TargetKey {
  type: RankTargetType;
  id: number;
}

export interface RankTarget extends TargetKey {
  series: number | null;
  title: string;
  subtitle: string;
  image_url: string | null;
  moment_kind?: MomentKind;
}

export interface RankSlice {
  genre?: number | null;
  series?: number | null;
  list?: number | null;
}

export interface Ranking {
  kind: RankKind;
  slug: RankKindSlug;
  label: string;
  slice: { genre: number | null; series: number | null; list: number | null };
  entries: { rank: number; target: RankTarget }[];
  unranked: RankTarget[];
  lists: { id: number; name: string }[];
}

export interface RankingSummary {
  kind: RankKind;
  slug: RankKindSlug;
  label: string;
  ranked: number;
  unranked: number;
}

export interface RankList {
  id: number;
  uuid: string;
  name: string;
  kind: RankKind;
  kind_slug: RankKindSlug;
  item_count: number;
  created_at: string;
}

export type GallerySource = 'series' | 'scene' | 'line' | 'character';

export interface GalleryItem extends ImageRef {
  created_at: string;
  source: GallerySource;
  role: 'cover' | 'portrait' | 'episode' | null;
  series: { id: number; title: string } | null;
  moment: { id: number; kind: MomentKind; episode_number: number | null } | null;
  character: { id: number; name: string } | null;
}

export interface Gallery {
  counts: Record<'all' | GallerySource, number>;
  results: GalleryItem[];
}

export interface SearchResults {
  q: string;
  shows: { id: number; title: string; subtitle: string; image_url: string | null }[];
  characters: { id: number; name: string; series: { id: number; title: string }; image_url: string | null }[];
  moments: {
    id: number;
    kind: MomentKind;
    text: string;
    series: { id: number; title: string };
    episode_number: number | null;
    image_url: string | null;
  }[];
  notes: {
    type: 'episode' | 'season' | 'movie';
    id: number;
    series: { id: number; title: string };
    title: string;
    snippet: string;
    image_url: string | null;
  }[];
}

/** One result from /api/lookup/?type=anime (MyAnimeList through Jikan). */
export interface AnimeLookup {
  source_id: number | null;
  title: string;
  japanese_title: string | null;
  romaji_title: string | null;
  media_type: 'season' | 'movie';
  format: string | null;
  total_episodes: number | null;
  total_minutes: number | null;
  score: number | null;
  status: string | null;
  synopsis: string;
  studios: string[];
  genres: string[];
  cover_url: string;
}

/** A character found on MyAnimeList (Jikan), as /api/lookup/?type=character returns it. */
export interface CharacterLookup {
  source: string;
  source_id: number | null;
  name: string;
  name_kanji: string | null;
  about: string;
  portrait_url: string;
}

export interface Genre {
  id: number;
  name: string;
}

export interface EpisodeNote {
  id: number;
  season: number;
  episode_number: number;
  episode_title: string | null;
  note: string;
  rating: number | null;
  created_at: string;
}

/** The parts of the existing /api/series/ payload the new shell reads. */
export interface Season {
  id: number;
  series: number;
  title: string;
  season_number: number | null;
  status: string;
  progress: number;
  total_episodes: number | null;
  rating: number | null;
  notes: string | null;
  /** A letter to yourself from when you started, shown again at the end. */
  expectation: string | null;
  /** Your life at the time: who you watched with, where, what was going on. */
  context: string | null;
  start_date: string | null;
  finish_date: string | null;
  created_at: string;
  episode_notes: EpisodeNote[];
  cover_image: number | null;
  image_url: string | null;
  studios?: Genre[];
}

export interface Movie {
  id: number;
  series: number;
  title: string;
  status: string;
  progress_minutes: number;
  total_minutes: number | null;
  rating: number | null;
  notes: string | null;
  /** A letter to yourself from when you started, shown again at the end. */
  expectation: string | null;
  /** Your life at the time: who you watched with, where, what was going on. */
  context: string | null;
  start_date: string | null;
  finish_date: string | null;
  created_at: string;
  cover_image: number | null;
  image_url: string | null;
  studios?: Genre[];
}

export interface Character {
  id: number;
  series: number;
  series_title: string;
  name: string;
  why: string | null;
  cover_image: number | null;
  images: { id: number; url: string | null }[];
  image_url: string | null;
}

export interface Series {
  id: number;
  title: string;
  japanese_title: string | null;
  romaji_title: string | null;
  cover_image: number | null;
  image_url: string | null;
  created_at?: string;
  genres: Genre[];
  studios?: Genre[];
  seasons: Season[];
  movies: Movie[];
  favorite_characters: Character[];
}

export interface CharacterOverview extends Character {
  rank: number | null;
  counts: { moments: number; scenes: number; lines: number; character_moments: number; images: number };
  best_moments: Moment[];
  gallery_preview: GalleryItem[];
}

export type JournalEntryKind = 'episode' | 'lesson' | 'moment' | 'character' | 'rewatch';

export interface JournalEntry {
  id: string;
  kind: JournalEntryKind;
  text: string;
  date: string | null;
  rating: number | null;
  series: {
    id: number;
    title: string;
    japanese_title: string | null;
    cover_url: string | null;
  };
  release: {
    type: 'season' | 'movie';
    id: number;
    title: string;
  } | null;
  episode_number: number | null;
  moment: {
    id: number;
    kind: MomentKind;
    text: string;
    timestamp_seconds: number | null;
    image_url: string | null;
  } | null;
  character: {
    id: number;
    name: string;
    image_url: string | null;
  } | null;
}

export interface JournalPageResponse {
  count: number;
  results: JournalEntry[];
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
  start_date: string | null;
  finish_date: string | null;
  rating: number | null;
  notes: string | null;
  /** Your life at the time. */
  context: string | null;
}

export interface RewatchInput {
  target_type?: RewatchTargetType;
  target_id?: number;
  start_date?: string | null;
  finish_date?: string | null;
  rating?: number | null;
  notes?: string | null;
  context?: string | null;
}

/** Another watch near the one you look at. */
export interface AroundWatch {
  key: string;
  is_rewatch: boolean;
  series: { id: number; title: string; cover_url: string | null };
  /** Null when the whole show was watched again. */
  release: { type: 'season' | 'movie'; id: number; title: string } | null;
  from: string;
  to: string;
  ongoing: boolean;
  rating: number | null;
}

/** The days of a watch; both null when it has no dates. */
export interface Around {
  from: string | null;
  to: string | null;
  ongoing: boolean;
  watches: AroundWatch[];
  /** Further watches near it that are not listed. */
  more: number;
}

/** What Pulse recorded over a span of days. */
export interface WorkDays {
  /** Days with anything recorded. */
  days: number;
  commits: number;
  focus_min: number;
  active_min: number;
  /** `owner/name`, the busiest first. */
  projects: string[];
}

export type QuestionKind = 'lesson' | 'episode' | 'rewatch' | 'character' | 'moment' | 'letter';

export type LessonVerdict = 'STILL_TRUE' | 'DIFFERENT' | 'REVISED';
export type LessonTargetType = 'season' | 'movie' | 'episode';

/** An old lesson, thought or takeaway that comes back today. */
export interface Lesson {
  target_type: LessonTargetType;
  target_id: number;
  /** Your newest wording of it. */
  text: string;
  /** What you first wrote. */
  original: string;
  date: string;
  rating: number | null;
  series: { id: number; title: string; cover_url: string | null };
  release: { type: 'season' | 'movie'; id: number; title: string };
  episode_number: number | null;
}

export interface LessonRevision {
  id: number;
  target_type: LessonTargetType;
  target_id: number;
  verdict: LessonVerdict;
  text: string;
  created_at: string;
}

export interface ThenAndNow {
  title: string;
  /** The first and the latest score, when there are two. */
  drift: [number, number] | null;
  passes: {
    /** The rewatch's id; null for the first watch. */
    rewatch: number | null;
    rating: number | null;
    notes: string;
    /** Your life at the time; empty when nothing was written. */
    context: string;
    date: string | null;
    change: number | null;
  }[];
}

export interface CurvePoint {
  episode: number;
  rating: number;
  note: string;
}

export interface EpisodeCurve {
  episodes: number;
  first: CurvePoint[];
  rewatches: CurvePoint[][];
}

export interface NamedCount {
  name: string;
  count: number;
}

export interface JournalStats {
  activeWatching: number;
  totalCompleted: number;
  totalLessons: number;
  rewatchesCount: number;
  charactersCount: number;
  episodesWatched: number;
  minutesWatched: number;
  momentCounts: {
    scene: number;
    line: number;
    character: number;
  };
  scoreSpread: number[];
  topGenres: NamedCount[];
  topStudios: NamedCount[];
}

export interface RecapSeries {
  id: number;
  title: string;
  japanese_title: string | null;
  cover_url: string | null;
}

export interface RecapMoment {
  id: number;
  kind: MomentKind;
  text: string;
  why: string;
  episode_number: number | null;
  image_url: string | null;
  character: CharacterRef | null;
  series: RecapSeries;
}

export interface RecapCharacter {
  id: number;
  name: string;
  why: string;
  image_url: string | null;
  moment_count: number;
  series: RecapSeries;
}

export interface RecapShow {
  id: number;
  title: string;
  japanese_title: string | null;
  cover_url: string | null;
  score: number | null;
  finished_release: {
    type: 'season' | 'movie';
    id: number;
    title: string;
    finish_date: string;
  };
}

export interface Recap {
  year: number;
  episodes: number;
  minutes: number;
  moment_counts: Record<MomentKind, number>;
  thin: boolean;
  line: RecapMoment | null;
  scene: RecapMoment | null;
  character_moment: RecapMoment | null;
  character: RecapCharacter | null;
  show: RecapShow | null;
}
