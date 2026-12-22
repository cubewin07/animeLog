import type { VideoEventName } from "../shared/messages";
import type {
  DetectedShow,
  ExtensionSettings,
  FinishPromptState,
  ResolvedShow,
  SessionConflict,
  VideoState,
  WatchSessionRecord,
} from "../shared/types";
import { isUrlAllowed } from "./allowlist";
import { ApiClient, ApiError } from "./api";
import { type ExternalIdCacheStore, resolveDetectedShow } from "./resolve";

/**
 * What the server knows about a tab's session:
 * - none: not started there yet (or gone); started as soon as it answers
 * - blocked: another session is open, waiting for the person to decide
 * - finished: already logged, so replaying the episode changes nothing
 */
export type ServerState = "none" | "running" | "paused" | "blocked" | "finished";

export interface TabSessionState {
  tabId: number;
  sessionId: number | null;
  resolved: ResolvedShow;
  /** The episode on the page; null when the site doesn't say. */
  episodeNumber: number | null;
  /** The episode the server started, which it picks itself when the page has none. */
  startedEpisode?: number | null;
  /** What the video is doing. `server` is brought in line with it. */
  status: "running" | "paused";
  server: ServerState;
  clientId: string;
}

/** Chrome stops the service worker after about 30 idle seconds, so the tabs are kept outside it. */
export interface TabSessionStore {
  load(): Promise<TabSessionState[]>;
  save(sessions: TabSessionState[]): Promise<void>;
}

const STORAGE_KEY = "tabSessions";

export class ChromeTabSessionStore implements TabSessionStore {
  async load(): Promise<TabSessionState[]> {
    const data = await chrome.storage.session.get(STORAGE_KEY);
    return (data[STORAGE_KEY] as TabSessionState[] | undefined) ?? [];
  }
  async save(sessions: TabSessionState[]): Promise<void> {
    await chrome.storage.session.set({ [STORAGE_KEY]: sessions });
  }
}

export type SessionApi = Pick<
  ApiClient,
  "lookupExternalId" | "startSession" | "pauseSession" | "resumeSession" | "finishSession" | "logSession"
> &
  Partial<Pick<ApiClient, "createExternalId" | "updateExternalId">>;

export interface SessionDriverDeps {
  getSettings: () => Promise<ExtensionSettings>;
  getApi: (settings: ExtensionSettings) => SessionApi;
  cache: ExternalIdCacheStore;
  store?: TabSessionStore;
  onConflict?: (conflict: SessionConflict) => Promise<void> | void;
  onFinishPrompt?: (prompt: FinishPromptState) => Promise<void> | void;
  /** This session is about to run: whatever was queued for it is out of date. */
  onSessionRunning?: (sessionId: number) => Promise<void> | void;
  onQueueFallback?: (
    kind: "session-pause" | "session-finish" | "session-log",
    payload: Record<string, unknown>,
  ) => Promise<void> | void;
  now?: () => Date;
  pauseDebounceMs?: number;
}

export interface VideoEventInput {
  tabId: number;
  tabUrl: string;
  event: VideoEventName;
  video: VideoState;
  detected: DetectedShow | null;
}

/** Anything shorter is an ad or a trailer: its end is not the end of the episode. */
const SHORTEST_EPISODE_SEC = 60;

/** Worth trying again later: no connection, a sleeping server, or a token that needs fixing. */
function canRetry(err: unknown): boolean {
  return !(err instanceof ApiError) || err.status === 401 || err.status >= 500;
}

export class WatchSessionDriver {
  private readonly deps: SessionDriverDeps;
  private readonly pauseDebounceMs: number;
  private readonly tabSessions = new Map<number, TabSessionState>();
  private readonly pauseTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private loaded = false;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(deps: SessionDriverDeps) {
    this.deps = deps;
    this.pauseDebounceMs = deps.pauseDebounceMs ?? 3000;
  }

  getTabSession(tabId: number): TabSessionState | null {
    return this.tabSessions.get(tabId) ?? null;
  }

  /** One thing at a time: a pause must not overtake the start it belongs to. */
  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(async () => {
      if (!this.loaded) {
        for (const session of (await this.deps.store?.load()) ?? []) this.tabSessions.set(session.tabId, session);
        this.loaded = true;
      }
      try {
        return await work();
      } finally {
        await this.deps.store?.save([...this.tabSessions.values()]);
      }
    });
    this.queue = result.catch(() => {});
    return result;
  }

  handleVideoEvent(input: VideoEventInput): Promise<void> {
    return this.inTurn(() => this.videoEvent(input));
  }

  handleTabClosed(tabId: number): Promise<void> {
    return this.inTurn(() => this.leaveTab(tabId));
  }

  handleTabUrlChanged(tabId: number, newUrl: string): Promise<void> {
    return this.inTurn(async () => {
      if (!this.tabSessions.has(tabId)) return;
      const settings = await this.deps.getSettings();
      if (!isUrlAllowed(newUrl, settings.allowlist)) await this.leaveTab(tabId);
    });
  }

  /** Try again whatever the server hasn't heard yet. */
  sync(): Promise<void> {
    return this.inTurn(async () => {
      for (const session of [...this.tabSessions.values()]) await this.reconcile(session);
    });
  }

  /** The conflict is settled: start what is still playing. */
  conflictResolved(): Promise<void> {
    return this.inTurn(async () => {
      for (const session of [...this.tabSessions.values()]) {
        if (session.server !== "blocked") continue;
        session.server = "none";
        await this.reconcile(session);
      }
    });
  }

  /** Finished or discarded in the panel. The tab may be on another episode by now; that one stays. */
  markFinished(sessionId: number): Promise<void> {
    return this.inTurn(async () => {
      for (const session of [...this.tabSessions.values()]) {
        if (session.sessionId !== sessionId) continue;
        this.clearPauseTimer(session.tabId);
        this.tabSessions.delete(session.tabId);
      }
    });
  }

  private now(): Date {
    return this.deps.now ? this.deps.now() : new Date();
  }

  private clearPauseTimer(tabId: number): void {
    clearTimeout(this.pauseTimers.get(tabId));
    this.pauseTimers.delete(tabId);
  }

  private makeClientId(tabId: number, resolved: ResolvedShow, episode: number | null): string {
    const today = this.now().toISOString().slice(0, 10);
    const target = resolved.season ? `s${resolved.season}` : resolved.movie ? `m${resolved.movie}` : `sh${resolved.series}`;
    return `ext:${tabId}:${target}:e${episode ?? 0}:${today}`.slice(0, 64);
  }

  private async videoEvent(input: VideoEventInput): Promise<void> {
    const settings = await this.deps.getSettings();
    if (settings.sessionTracking === "off") return;
    if (!isUrlAllowed(input.tabUrl, settings.allowlist)) return;

    const existing = this.tabSessions.get(input.tabId);

    if (input.event === "pause") {
      if (!existing || existing.status !== "running") return;
      this.clearPauseTimer(input.tabId);
      const timer = setTimeout(() => {
        void this.inTurn(async () => {
          // A play that came in meanwhile has cleared this timer.
          if (this.pauseTimers.get(input.tabId) !== timer) return;
          await this.pauseTab(input.tabId);
        });
      }, this.pauseDebounceMs);
      this.pauseTimers.set(input.tabId, timer);
      return;
    }

    if (input.event === "ended") {
      if (input.video.duration !== null && input.video.duration < SHORTEST_EPISODE_SEC) return;
      if (existing) await this.episodeEnded(existing, settings);
      return;
    }

    // event === "play"
    this.clearPauseTimer(input.tabId);

    let resolved: ResolvedShow | null = null;
    try {
      resolved = await resolveDetectedShow(input.detected, this.deps.getApi(settings), this.deps.cache);
    } catch {
      return;
    }
    if (!resolved || (!resolved.season && !resolved.movie)) return;

    const episode = resolved.season ? (input.detected?.episode ?? null) : null;
    let session = existing;
    if (
      session &&
      (session.resolved.season !== resolved.season ||
        session.resolved.movie !== resolved.movie ||
        session.episodeNumber !== episode)
    ) {
      // Switched episodes on the same tab without finishing the previous one.
      await this.leaveTab(input.tabId);
      session = undefined;
    }
    if (!session) {
      session = {
        tabId: input.tabId,
        sessionId: null,
        resolved,
        episodeNumber: episode,
        status: "running",
        server: "none",
        clientId: this.makeClientId(input.tabId, resolved, episode),
      };
      this.tabSessions.set(input.tabId, session);
    }
    session.status = "running";
    if (session.server === "blocked") session.server = "none";
    await this.reconcile(session);
  }

  private async pauseTab(tabId: number): Promise<void> {
    this.clearPauseTimer(tabId);
    const session = this.tabSessions.get(tabId);
    if (!session) return;
    session.status = "paused";
    await this.reconcile(session);
  }

  private async leaveTab(tabId: number): Promise<void> {
    await this.pauseTab(tabId);
    const session = this.tabSessions.get(tabId);
    this.tabSessions.delete(tabId);
    // Nothing is left here to try again from.
    if (session?.server === "running") {
      await this.deps.onQueueFallback?.("session-pause", { sessionId: session.sessionId });
    }
  }

  /** Bring the server in line with the video. What can't be reached now is tried again by `sync`. */
  private async reconcile(session: TabSessionState): Promise<void> {
    const api = this.deps.getApi(await this.deps.getSettings());
    try {
      if (session.server === "running" && session.status === "paused") {
        await api.pauseSession(session.sessionId!);
        session.server = "paused";
      } else if (session.server === "paused" && session.status === "running") {
        await this.resume(session, api);
      }
    } catch (err) {
      if (canRetry(err)) return;
      // Finished or discarded somewhere else.
      session.sessionId = null;
      session.server = "none";
    }
    if (session.server === "none" && session.status === "running") await this.start(session, api);
  }

  private async resume(session: TabSessionState, api: SessionApi): Promise<void> {
    await this.deps.onSessionRunning?.(session.sessionId!);
    await api.resumeSession(session.sessionId!);
    session.server = "running";
  }

  private async start(session: TabSessionState, api: SessionApi): Promise<void> {
    const { resolved, episodeNumber } = session;
    try {
      const started = await api.startSession({ ...this.target(session), client_id: session.clientId });
      await this.adopt(session, started, api);
    } catch (err) {
      if (canRetry(err)) return;
      const data = (err as ApiError).data as { detail?: string; open_session?: WatchSessionRecord | null } | null;
      const open = (err as ApiError).status === 409 ? data?.open_session : null;
      if (!open) {
        this.tabSessions.delete(session.tabId);
        return;
      }
      const isThisOne = resolved.season
        ? open.season === resolved.season && (episodeNumber === null || open.episode_number === episodeNumber)
        : open.movie === resolved.movie;
      if (isThisOne) {
        // Started on the site, or in a tab that is gone: carry on with it.
        await this.adopt(session, open, api).catch(() => {});
        return;
      }
      session.server = "blocked";
      await this.deps.onConflict?.({
        tabId: session.tabId,
        detectedAt: this.now().toISOString(),
        detail: data?.detail || "Another watch session is already open.",
        openSession: open,
        wanted: { resolved, episodeNumber },
      });
    }
  }

  private async adopt(session: TabSessionState, record: WatchSessionRecord, api: SessionApi): Promise<void> {
    session.sessionId = record.id;
    session.startedEpisode = record.episode_number;
    if (record.finished_at) {
      session.server = "finished";
      return;
    }
    session.server = record.is_running ? "running" : "paused";
    if (record.is_running) await this.deps.onSessionRunning?.(record.id);
    else await this.resume(session, api);
  }

  private target(session: TabSessionState) {
    const { resolved, episodeNumber } = session;
    return {
      ...(resolved.season ? { season: resolved.season, episode_number: episodeNumber } : { movie: resolved.movie }),
      source: "EXTENSION" as const,
    };
  }

  private async episodeEnded(session: TabSessionState, settings: ExtensionSettings): Promise<void> {
    this.clearPauseTimer(session.tabId);
    if (session.server === "none") await this.reconcile(session);
    if (session.server === "finished" || session.server === "blocked" || !this.tabSessions.has(session.tabId)) return;

    if (settings.sessionTracking === "auto") {
      await this.finish(session, this.deps.getApi(settings));
      return;
    }
    await this.pauseTab(session.tabId);
    if (session.sessionId === null) return;
    await this.deps.onFinishPrompt?.({
      tabId: session.tabId,
      sessionId: session.sessionId,
      seriesTitle: session.resolved.seriesTitle,
      seasonTitle: session.resolved.seasonTitle,
      episodeNumber: session.startedEpisode ?? session.episodeNumber,
      triggeredAt: this.now().toISOString(),
    });
  }

  private async finish(session: TabSessionState, api: SessionApi): Promise<void> {
    this.tabSessions.delete(session.tabId);
    if (session.sessionId === null) {
      // The server never answered while it played: log the episode when it does.
      await this.deps.onQueueFallback?.("session-log", { ...this.target(session), client_id: session.clientId });
      return;
    }
    const body = { advance_progress: true };
    try {
      await api.finishSession(session.sessionId, body);
    } catch (err) {
      if (canRetry(err)) await this.deps.onQueueFallback?.("session-finish", { sessionId: session.sessionId, body });
    }
  }
}
