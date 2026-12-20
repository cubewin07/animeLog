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

export interface TabSessionState {
  tabId: number;
  sessionId: number;
  resolved: ResolvedShow;
  episodeNumber: number | null;
  status: "running" | "paused";
  clientId: string;
}

export interface SessionDriverDeps {
  getSettings: () => Promise<ExtensionSettings>;
  getApi: (settings: ExtensionSettings) => Pick<
    ApiClient,
    "lookupExternalId" | "startSession" | "pauseSession" | "resumeSession" | "finishSession"
  > &
    Partial<Pick<ApiClient, "createExternalId">>;
  cache: ExternalIdCacheStore;
  onConflict?: (conflict: SessionConflict) => Promise<void> | void;
  onFinishPrompt?: (prompt: FinishPromptState) => Promise<void> | void;
  onQueueFallback?: (
    kind: "session-start" | "session-pause" | "session-resume" | "session-finish",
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

export class WatchSessionDriver {
  private readonly deps: SessionDriverDeps;
  private readonly pauseDebounceMs: number;
  private readonly tabSessions = new Map<number, TabSessionState>();
  private readonly pauseTimers = new Map<number, ReturnType<typeof setTimeout>>();

  constructor(deps: SessionDriverDeps) {
    this.deps = deps;
    this.pauseDebounceMs = deps.pauseDebounceMs ?? 3000;
  }

  getTabSession(tabId: number): TabSessionState | null {
    return this.tabSessions.get(tabId) ?? null;
  }

  private clearPauseTimer(tabId: number): void {
    const timer = this.pauseTimers.get(tabId);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.pauseTimers.delete(tabId);
    }
  }

  private makeClientId(tabId: number, resolved: ResolvedShow, episode: number | null): string {
    const today = (this.deps.now ? this.deps.now() : new Date()).toISOString().slice(0, 10);
    const target = resolved.season ? `s${resolved.season}` : resolved.movie ? `m${resolved.movie}` : `sh${resolved.series}`;
    return `ext:${tabId}:${target}:e${episode ?? 0}:${today}`.slice(0, 64);
  }

  private isSameEpisode(current: TabSessionState, resolved: ResolvedShow, episode: number | null): boolean {
    return (
      current.resolved.season === resolved.season &&
      current.resolved.movie === resolved.movie &&
      current.episodeNumber === episode
    );
  }

  async handleVideoEvent(input: VideoEventInput): Promise<void> {
    const settings = await this.deps.getSettings();
    if (settings.sessionTracking === "off") return;
    if (!isUrlAllowed(input.tabUrl, settings.allowlist)) return;

    const api = this.deps.getApi(settings);
    const existing = this.tabSessions.get(input.tabId);

    if (input.event === "pause") {
      if (!existing || existing.status !== "running") return;
      this.clearPauseTimer(input.tabId);
      const timer = setTimeout(() => {
        this.pauseTimers.delete(input.tabId);
        void this.commitPause(input.tabId);
      }, this.pauseDebounceMs);
      this.pauseTimers.set(input.tabId, timer);
      return;
    }

    if (input.event === "ended") {
      this.clearPauseTimer(input.tabId);
      if (!existing) return;
      if (settings.sessionTracking === "auto") {
        await this.commitFinish(input.tabId, existing, api);
      } else {
        await this.deps.onFinishPrompt?.({
          tabId: input.tabId,
          sessionId: existing.sessionId,
          seriesTitle: existing.resolved.seriesTitle,
          seasonTitle: existing.resolved.seasonTitle,
          episodeNumber: existing.episodeNumber,
          triggeredAt: (this.deps.now ? this.deps.now() : new Date()).toISOString(),
        });
      }
      return;
    }

    // event === "play"
    this.clearPauseTimer(input.tabId);

    let resolved: ResolvedShow | null = null;
    try {
      resolved = await resolveDetectedShow(input.detected, api, this.deps.cache);
    } catch {
      return;
    }
    if (!resolved || (!resolved.season && !resolved.movie)) {
      return;
    }

    const episode = resolved.season ? (input.detected?.episode ?? null) : null;

    if (existing) {
      if (this.isSameEpisode(existing, resolved, episode)) {
        if (existing.status === "paused") {
          try {
            await api.resumeSession(existing.sessionId);
            existing.status = "running";
          } catch (err) {
            if (!(err instanceof ApiError)) {
              await this.deps.onQueueFallback?.("session-resume", { sessionId: existing.sessionId });
            }
          }
        }
        return;
      }
      // Switched episodes on the same tab without finishing the previous one: pause old session.
      await this.commitPause(input.tabId);
      this.tabSessions.delete(input.tabId);
    }

    const clientId = this.makeClientId(input.tabId, resolved, episode);
    const startBody = {
      ...(resolved.season ? { season: resolved.season, episode_number: episode } : { movie: resolved.movie }),
      source: "EXTENSION" as const,
      client_id: clientId,
    };

    try {
      const session = await api.startSession(startBody);
      this.tabSessions.set(input.tabId, {
        tabId: input.tabId,
        sessionId: session.id,
        resolved,
        episodeNumber: session.episode_number ?? episode,
        status: "running",
        clientId,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const data = err.data as { detail?: string; open_session?: WatchSessionRecord } | null;
        if (data?.open_session) {
          await this.deps.onConflict?.({
            tabId: input.tabId,
            detectedAt: (this.deps.now ? this.deps.now() : new Date()).toISOString(),
            detail: data.detail || "Another watch session is already open.",
            openSession: data.open_session,
            wanted: { resolved, episodeNumber: episode },
          });
        }
        return;
      }
      if (!(err instanceof ApiError)) {
        await this.deps.onQueueFallback?.("session-start", startBody);
      }
    }
  }

  async commitPause(tabId: number): Promise<void> {
    this.clearPauseTimer(tabId);
    const current = this.tabSessions.get(tabId);
    if (!current || current.status !== "running") return;
    const settings = await this.deps.getSettings();
    const api = this.deps.getApi(settings);
    try {
      await api.pauseSession(current.sessionId);
      current.status = "paused";
    } catch (err) {
      if (!(err instanceof ApiError)) {
        await this.deps.onQueueFallback?.("session-pause", { sessionId: current.sessionId });
      }
    }
  }

  private async commitFinish(
    tabId: number,
    current: TabSessionState,
    api: Pick<ApiClient, "finishSession">,
  ): Promise<void> {
    this.tabSessions.delete(tabId);
    try {
      await api.finishSession(current.sessionId, { advance_progress: true });
    } catch (err) {
      if (!(err instanceof ApiError)) {
        await this.deps.onQueueFallback?.("session-finish", {
          sessionId: current.sessionId,
          body: { advance_progress: true },
        });
      }
    }
  }

  async handleTabClosed(tabId: number): Promise<void> {
    this.clearPauseTimer(tabId);
    if (!this.tabSessions.has(tabId)) return;
    await this.commitPause(tabId);
    this.tabSessions.delete(tabId);
  }

  async handleTabUrlChanged(tabId: number, newUrl: string): Promise<void> {
    const current = this.tabSessions.get(tabId);
    if (!current) return;
    const settings = await this.deps.getSettings();
    if (!isUrlAllowed(newUrl, settings.allowlist)) {
      await this.handleTabClosed(tabId);
    }
  }

  markFinished(tabId: number): void {
    this.clearPauseTimer(tabId);
    this.tabSessions.delete(tabId);
  }
}
