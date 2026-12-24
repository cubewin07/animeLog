/**
 * Every call the new shell makes. Paths double as cache keys for useApi,
 * so invalidating "/rankings/" refreshes every ranking view on screen.
 */
import type { ImportCounts } from '../data/backup';
import { http, withQuery, type Query } from './http';
import type {
  AmendedSession,
  AnimeLookup,
  CharacterLookup,
  EpisodeNote,
  Character,
  CharacterOverview,
  ClientToken,
  CreatedClientToken,
  ExternalId,
  FinishedSession,
  Gallery,
  GallerySource,
  Genre,
  JournalEntry,
  JournalEntryKind,
  JournalPageResponse,
  JournalStats,
  LessonRevision,
  LessonTargetType,
  LessonVerdict,
  LoggedSession,
  Moment,
  MomentInput,
  MomentKind,
  Movie,
  NamedCount,
  QuestionKind,
  RankKindSlug,
  RankList,
  RankSlice,
  Ranking,
  RankingSummary,
  Rewatch,
  RewatchInput,
  Recap,
  RecapCharacter,
  RecapMoment,
  RecapSeries,
  RecapShow,
  SearchResults,
  Season,
  Series,
  TargetKey,
  UnloggedRelease,
  WatchSession,
} from './types';

/** What a season or movie accepts; numbers are already parsed (see titles/releaseInput). */
type ReleaseBody = Record<string, string | number | number[] | null>;

interface SeriesBody {
  title: string;
  japanese_title: string | null;
  romaji_title: string | null;
  genres: number[];
  cover_image: number | null;
}

/** GET paths, used as cache keys. */
export const paths = {
  moments: (
    filters: {
      kind?: MomentKind | string;
      series?: number;
      season?: number;
      movie?: number;
      episode?: number;
      character?: number;
      q?: string;
    } = {}
  ) => withQuery('/moments/', filters as Query),
  currentSession: () => '/sessions/current/',
  session: (id: number | string) => `/sessions/${id}/`,
  finishedSessions: () => withQuery('/sessions/', { open: false }),
  rankings: () => '/rankings/',
  ranking: (kind: RankKindSlug, slice: RankSlice = {}) => withQuery(`/rankings/${kind}/`, slice as Query),
  rankLists: (kind?: RankKindSlug) => withQuery('/rank-lists/', { kind }),
  gallery: (filters: { series?: number; source?: GallerySource; limit?: number } = {}) =>
    withQuery('/gallery/', filters as Query),
  clientTokens: () => '/client-tokens/',
  externalIds: (series?: number) => withQuery('/external-ids/', { series }),
  series: () => '/series/',
  oneSeries: (id: number | string) => `/series/${id}/`,
  seriesGallery: (id: number | string) => `/series/${id}/gallery/`,
  rewatches: (series?: number) => withQuery('/rewatches/', { series }),
  characters: (series?: number) => withQuery('/characters/', { series }),
  character: (id: number) => `/characters/${id}/`,
  characterMoments: (id: number) => `/characters/${id}/moments/`,
  characterGallery: (id: number) => `/characters/${id}/gallery/`,
  genres: () => '/genres/',
  studios: () => '/studios/',
  stats: () => '/stats/',
  activity: (since?: string) => withQuery('/activity/', { since }),
  journal: (
    params: { kind?: JournalEntryKind | string; q?: string; series?: number; limit?: number; offset?: number } = {}
  ) => withQuery('/journal/', params as Query),
  recap: (year: number | string) => `/recap/${year}/`,
  search: (q: string) => withQuery('/search/', { q }),
  lessonToday: () => '/lessons/today/',
  lessons: (series: number) => withQuery('/lessons/', { series }),
  thenAndNow: (type: 'season' | 'movie', id: number, episode?: number | null) =>
    withQuery(`/${type}s/${id}/then-and-now/`, { episode: episode ?? undefined }),
  around: (type: 'season' | 'movie' | 'rewatch', id: number) =>
    `/${type === 'rewatch' ? 'rewatches' : `${type}s`}/${id}/around/`,
  workDays: (start: string, end: string) => withQuery('/work-days/', { start, end }),
  curve: (season: number) => `/seasons/${season}/curve/`,
  questions: (params: { for: QuestionKind; series?: number; episode?: number; character?: string }) =>
    withQuery('/questions/', params as Query),
};

/** A delete answers with a token that puts it all back for the next hour (POST /undo/{token}/). */
export interface Undoable {
  undo?: string;
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => http.get<T>(path, undefined, signal),

  moments: {
    create: (input: MomentInput) => http.post<Moment>('/moments/', input),
    update: (id: number, input: Partial<MomentInput>) => http.patch<Moment>(`/moments/${id}/`, input),
    remove: (id: number) => http.delete<Undoable>(`/moments/${id}/`),
  },

  sessions: {
    start: (input: { season?: number; movie?: number; episode_number?: number; client_id?: string }) =>
      http.post<WatchSession>('/sessions/', input),
    log: (input: { season?: number; movie?: number; episode_number?: number; client_id?: string }) =>
      http.post<LoggedSession>('/sessions/log/', input),
    pause: (id: number) => http.post<WatchSession>(`/sessions/${id}/pause/`),
    resume: (id: number) => http.post<WatchSession>(`/sessions/${id}/resume/`),
    finish: (id: number, input: { episode_score?: number | null; thought?: string; advance_progress?: boolean }) =>
      http.post<FinishedSession>(`/sessions/${id}/finish/`, input),
    amend: (id: number, input: { episode_score?: number | null; thought?: string }) =>
      http.patch<AmendedSession>(`/sessions/${id}/`, input),
    unlog: (id: number) => http.post<UnloggedRelease>(`/sessions/${id}/unlog/`),
    discard: (id: number) => http.delete(`/sessions/${id}/`),
  },

  rankings: {
    place: (
      kind: RankKindSlug,
      target: TargetKey,
      where: { before?: TargetKey; after?: TargetKey; index?: number } = {},
      slice: RankSlice = {}
    ) => http.post<Ranking>(`/rankings/${kind}/place/`, { target, ...where, ...slice }),
    move: (kind: RankKindSlug, target: TargetKey, step: -1 | 1, slice: RankSlice = {}) =>
      http.post<Ranking>(`/rankings/${kind}/move/`, { target, step, ...slice }),
    remove: (kind: RankKindSlug, target: TargetKey, slice: RankSlice = {}) =>
      http.post<Ranking>(`/rankings/${kind}/remove/`, { target, ...slice }),
  },

  rankLists: {
    create: (name: string, kind: RankKindSlug) => http.post<RankList>('/rank-lists/', { name, kind }),
    rename: (id: number, name: string) => http.patch<RankList>(`/rank-lists/${id}/`, { name }),
    remove: (id: number) => http.delete<Undoable>(`/rank-lists/${id}/`),
    addItem: (id: number, target: TargetKey) => http.post<RankList>(`/rank-lists/${id}/items/`, { target }),
    removeItem: (id: number, target: TargetKey) =>
      http.delete<RankList & Undoable>(`/rank-lists/${id}/items/`, { target }),
  },

  gallery: {
    upload: (files: File[], target: { series: number; character?: number | null }) => {
      const form = new FormData();
      for (const file of files) form.append('files', file);
      form.append('series', String(target.series));
      if (target.character) form.append('character', String(target.character));
      return http.upload<Pick<Gallery, 'results'>>('/gallery/', form);
    },
  },

  backup: {
    exportJson: () => http.get<Record<string, unknown>>('/export/', { export_format: 'json' }),
    exportMarkdown: () => http.get<{ content: string }>('/export/', { export_format: 'markdown' }),
    importJson: (data: unknown) => http.post<{ imported: ImportCounts }>('/import/json/', data),
  },

  lookup: {
    /** MyAnimeList through Jikan, used to fill in a new show. */
    anime: (q: string, signal?: AbortSignal) =>
      http.get<{ results: AnimeLookup[] }>(withQuery('/lookup/', { type: 'anime', q }), undefined, signal),
    /** MyAnimeList characters through Jikan, used by Find art. */
    character: (q: string, signal?: AbortSignal) =>
      http.get<{ results: CharacterLookup[] }>(withQuery('/lookup/', { type: 'character', q }), undefined, signal),
  },

  names: {
    create: (kind: 'genres' | 'studios', name: string) => http.post<Genre>(`/${kind}/`, { name }),
  },

  images: {
    /** Deletes an image and its file for good: there is no undo for images. */
    remove: (id: number) => http.delete<void>(`/images/${id}/`),
    /** Copies an image from a trusted site (MyAnimeList) into the library. */
    importUrl: (url: string, title: string) =>
      http.post<{ id: number; url: string | null }>('/images/import-url/', { url, title }),
    /** A bare image (in no gallery yet), for attaching to a moment by id. */
    upload: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      form.append('title', file.name.replace(/\.[^.]+$/, '').slice(0, 255));
      return http.upload<{ id: number; url: string | null }>('/images/', form);
    },
  },

  releases: {
    create: (type: 'season' | 'movie', input: ReleaseBody & { series: number }) =>
      http.post<Season | Movie>(`/${type === 'season' ? 'seasons' : 'movies'}/`, input),
    update: (type: 'season' | 'movie', id: number, input: Partial<ReleaseBody>) =>
      http.patch<Season | Movie>(`/${type === 'season' ? 'seasons' : 'movies'}/${id}/`, input),
    remove: (type: 'season' | 'movie', id: number) =>
      http.delete<Undoable>(`/${type === 'season' ? 'seasons' : 'movies'}/${id}/`),
    /** Finishes the fully watched seasons among these, all or none. Answers with the ones that changed. */
    finishWatched: (seasons: number[]) => http.post<{ seasons: number[] }>('/seasons/finish-watched/', { seasons }),
    /** Undo for `finishWatched`: back to Watching. */
    reopen: (seasons: number[]) => http.post<{ seasons: number[] }>('/seasons/reopen/', { seasons }),
  },

  series: {
    create: (input: SeriesBody & { initial_season?: ReleaseBody }) => http.post<Series>('/series/', input),
    update: (id: number, input: Partial<SeriesBody>) => http.patch<Series>(`/series/${id}/`, input),
    remove: (id: number) => http.delete<Undoable>(`/series/${id}/`),
    setCover: (id: number, imageId: number | null) => http.patch<Series>(`/series/${id}/`, { cover_image: imageId }),
  },

  /** Puts back what a delete removed. 404 once it's too late, 409 if it can't come back. */
  undo: (token: string) => http.post<{ restored: string }>(`/undo/${token}/`),

  characters: {
    create: (input: { series: number; name: string; why?: string }) => http.post<Character>('/characters/', input),
    update: (id: number, input: { name?: string; why?: string | null }) =>
      http.patch<Character>(`/characters/${id}/`, input),
    remove: (id: number) => http.delete<Undoable>(`/characters/${id}/`),
    setPortrait: (id: number, imageId: number | null) =>
      http.patch<Character>(`/characters/${id}/`, { cover_image: imageId }),
  },

  journal: {
    list: (
      params: { kind?: JournalEntryKind | string; q?: string; series?: number; limit?: number; offset?: number } = {},
      signal?: AbortSignal
    ) => http.get<JournalPageResponse>(paths.journal(params), undefined, signal),
  },

  /** Episode thoughts written after the fact (logging writes them through sessions). */
  episodeNotes: {
    create: (input: { season: number; episode_number: number; note: string; rating?: number | null }) =>
      http.post<EpisodeNote>('/episode-notes/', input),
    update: (id: number, input: { note: string }) => http.patch<EpisodeNote>(`/episode-notes/${id}/`, input),
    remove: (id: number) => http.delete<Undoable>(`/episode-notes/${id}/`),
  },
  rewatches: {
    create: (input: RewatchInput) => http.post<Rewatch>('/rewatches/', input),
    update: (id: number, input: RewatchInput) => http.patch<Rewatch>(`/rewatches/${id}/`, input),
    remove: (id: number) => http.delete<Undoable>(`/rewatches/${id}/`),
  },

  lessons: {
    answer: (input: { target_type: LessonTargetType; target_id: number; verdict: LessonVerdict; text: string }) =>
      http.post<LessonRevision>('/lessons/', input),
    remove: (id: number) => http.delete<Undoable>(`/lessons/${id}/`),
  },

  recap: {
    get: (year: number | string, signal?: AbortSignal) => http.get<Recap>(paths.recap(year), undefined, signal),
  },

  clientTokens: {
    list: () => http.get<ClientToken[]>(paths.clientTokens()),
    create: (input: { name: string; scopes: string[] }) => http.post<CreatedClientToken>('/client-tokens/', input),
    revoke: (id: number) => http.post<ClientToken>(`/client-tokens/${id}/revoke/`),
  },

  externalIds: {
    list: (series?: number) => http.get<ExternalId[]>(paths.externalIds(series)),
    remove: (id: number) => http.delete<Undoable>(`/external-ids/${id}/`),
  },
};

export type {
  AmendedSession,
  Character,
  CharacterOverview,
  ClientToken,
  CreatedClientToken,
  ExternalId,
  Gallery,
  Genre,
  JournalEntry,
  JournalEntryKind,
  JournalPageResponse,
  JournalStats,
  LoggedSession,
  Moment,
  NamedCount,
  RankingSummary,
  RankList,
  Ranking,
  Rewatch,
  Recap,
  RecapCharacter,
  RecapMoment,
  RecapSeries,
  RecapShow,
  SearchResults,
  Series,
  UnloggedRelease,
  WatchSession,
};
