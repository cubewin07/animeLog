export type DisplayMode = "auto" | "overlay" | "window";
export type SessionTrackingMode = "prompt" | "auto" | "off";
export type MomentKind = "SCENE" | "LINE" | "CHARACTER";

export interface ExtensionSettings {
  apiBaseUrl: string;
  token: string;
  allowlist: string[];
  sessionTracking: SessionTrackingMode;
  displayMode: DisplayMode;
  pauseOnPanel: boolean;
  lookbackSec: number;
  clipMaxMb: number;
  videoBitrate: number;
}

export interface VideoState {
  currentTime: number;
  duration: number | null;
  paused: boolean;
  width: number;
  height: number;
}

export interface ExternalIdCandidate {
  provider: string;
  value: string;
}

export interface DetectedShow {
  adapter: "anikoto" | "generic";
  provider: string;
  externalIds: ExternalIdCandidate[];
  title: string | null;
  altTitles: string[];
  episode: number | null;
  seasonNumber: number | null;
  pageTitle: string;
  url: string;
}

export interface ExternalIdRecord {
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

export interface ResolvedShow {
  series: number;
  seriesTitle: string;
  season: number | null;
  seasonTitle: string | null;
  movie: number | null;
  movieTitle: string | null;
  matchedBy: ExternalIdCandidate;
}

/** A match kept on this computer, so a known show is found without asking every time. */
export interface CachedShow extends ResolvedShow {
  cachedAt?: number;
  /** Linked here, but the server hasn't been told yet. */
  pendingLink?: boolean;
}

export interface WatchSessionRecord {
  id: number;
  uuid: string;
  series: number;
  series_title: string;
  season: number | null;
  movie: number | null;
  episode_number: number | null;
  elapsed_seconds: number;
  is_running: boolean;
  finished_at: string | null;
  episode_score: number | null;
  thought: string;
  source: string;
  client_id: string | null;
}

export interface SessionConflict {
  tabId: number;
  detectedAt: string;
  detail: string;
  openSession: WatchSessionRecord;
  wanted: {
    resolved: ResolvedShow;
    episodeNumber: number | null;
  };
}

export interface FinishPromptState {
  tabId: number;
  sessionId: number;
  seriesTitle: string;
  seasonTitle: string | null;
  episodeNumber: number | null;
  triggeredAt: string;
}

export interface MomentCreatePayload {
  kind: MomentKind;
  series: number | null;
  season: number | null;
  movie: number | null;
  episode_number: number | null;
  timestamp_seconds: number | null;
  text: string;
  why: string;
  character_names: string[];
  source: "EXTENSION";
  client_id: string;
  source_meta: Record<string, unknown>;
  clip_public_id?: string;
  clip_bytes?: number;
  clip_duration_seconds?: number;
}

export type PendingItemKind = "moment" | "session-pause" | "session-finish" | "session-log";

export interface PendingQueueItem {
  id: string;
  kind: PendingItemKind;
  createdAt: string;
  payload: Record<string, unknown>;
  frameKey?: string;
  clipOpfsName?: string;
  needsShow?: boolean;
  detected?: DetectedShow;
  attempts: number;
  lastError: string | null;
}

export interface CaptureSnapshot {
  captureId: string;
  capturedAt: string;
  tabId: number;
  windowId: number;
  url: string;
  detected: DetectedShow | null;
  video: VideoState | null;
  fullscreen: boolean;
  frameKey: string | null;
  frameDataUrl: string | null;
  resolved: ResolvedShow | null;
}

export interface PanelDraft {
  mode: "scene" | "line" | "character" | "clip" | null;
  text: string;
  who: string;
  why: string;
  attachFrame: boolean;
  timestampOffsetSec: number;
  updatedAt: string;
}

export interface ClipPacketEntry {
  kind: "video" | "audio";
  key: boolean;
  ts: number;
  dur: number;
  offset: number;
  size: number;
}

export interface RecordedClipMeta {
  name: string;
  index: ClipPacketEntry[];
  pressTs: number;
  stopTs: number;
  firstTs: number;
  bytes: number;
  lookbackSec: number;
  recordedSec: number;
  videoCodec: "vp9" | "vp8";
  audioCodec: "opus" | null;
  decoderConfig: {
    video: VideoDecoderConfig | null;
    audio: AudioDecoderConfig | null;
  };
}

/** A recorded clip waiting to be trimmed and saved, or discarded. */
export interface PendingClipTrim {
  name: string;
  bytes: number;
  lookbackSec: number;
  recordedSec: number;
}

export interface RecorderStatus {
  state: "idle" | "armed" | "clipping";
  tabId: number | null;
  bufferSec: number;
  clipSec: number;
  clipBytes: number;
  maxBytes: number;
  ceilingHit: boolean;
  clip: PendingClipTrim | null;
}

export interface SignedClipUpload {
  cloud_name: string;
  api_key: string;
  timestamp: number;
  folder: string;
  signature: string;
  resource_type?: string;
  upload_url: string;
}
