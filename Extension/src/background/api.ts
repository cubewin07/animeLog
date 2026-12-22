import type { ExternalIdRecord, MomentCreatePayload, SignedClipUpload, WatchSessionRecord } from "../shared/types";
import { normalizeApiBaseUrl } from "../shared/settings";

export type ClipUploadSignature = SignedClipUpload & { resource_type: string };

export class ApiError extends Error {
  readonly status: number;
  readonly data: unknown;

  constructor(message: string, status: number, data: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export interface SearchResults {
  shows?: Array<{ id: number; title: string; subtitle?: string; image_url?: string | null }>;
  series?: Array<{ id: number; title: string; image_url?: string | null }>;
  characters?: Array<{ id: number; name: string; series_id?: number }>;
}

export interface SeriesDetail {
  id: number;
  title: string;
  seasons: Array<{ id: number; title: string; season_number: number; total_episodes: number | null; progress: number }>;
  movies: Array<{ id: number; title: string }>;
  favorite_characters: Array<{ id: number; name: string }>;
}

export class ApiClient {
  readonly baseUrl: string;
  readonly token: string;
  private readonly fetchImpl: typeof fetch;

  // Wrapped: the browser's fetch throws "Illegal invocation" when called as a method of this object.
  constructor(baseUrl: string, token: string, fetchImpl: typeof fetch = (input, init) => fetch(input, init)) {
    this.baseUrl = normalizeApiBaseUrl(baseUrl);
    this.token = (token || "").trim();
    this.fetchImpl = fetchImpl;
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    const out: Record<string, string> = { ...(extra || {}) };
    if (this.token) {
      out.Authorization = `Token ${this.token}`;
    }
    return out;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const res = await this.fetchImpl(url, {
      ...init,
      headers: this.headers(init.headers as Record<string, string> | undefined),
    });

    const text = await res.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (!res.ok) {
      const detail =
        data && typeof data === "object" && "detail" in data
          ? String((data as { detail: unknown }).detail)
          : `HTTP ${res.status}`;
      throw new ApiError(detail, res.status, data);
    }
    return data as T;
  }

  async testConnection(): Promise<WatchSessionRecord | null> {
    return this.request<WatchSessionRecord | null>("/api/sessions/current/");
  }

  async lookupExternalId(provider: string, value: string): Promise<ExternalIdRecord | null> {
    const params = new URLSearchParams({ provider, value });
    try {
      return await this.request<ExternalIdRecord>(`/api/external-ids/?${params}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  }

  async createExternalId(body: {
    provider: string;
    value: string;
    series: number;
    season?: number | null;
    movie?: number | null;
  }): Promise<ExternalIdRecord> {
    return this.request<ExternalIdRecord>("/api/external-ids/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async updateExternalId(
    id: number,
    body: { series: number; season: number | null; movie: number | null },
  ): Promise<ExternalIdRecord> {
    return this.request<ExternalIdRecord>(`/api/external-ids/${id}/`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async search(q: string): Promise<SearchResults> {
    const params = new URLSearchParams({ q });
    return this.request<SearchResults>(`/api/search/?${params}`);
  }

  async getSeries(id: number): Promise<SeriesDetail> {
    return this.request<SeriesDetail>(`/api/series/${id}/`);
  }

  async startSession(body: {
    season?: number | null;
    movie?: number | null;
    episode_number?: number | null;
    source: "EXTENSION";
    client_id: string;
  }): Promise<WatchSessionRecord> {
    return this.request<WatchSessionRecord>("/api/sessions/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async logSession(body: {
    season?: number | null;
    movie?: number | null;
    episode_number?: number | null;
    source: "EXTENSION";
    client_id: string;
  }): Promise<WatchSessionRecord> {
    return this.request<WatchSessionRecord>("/api/sessions/log/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async pauseSession(id: number): Promise<WatchSessionRecord> {
    return this.request<WatchSessionRecord>(`/api/sessions/${id}/pause/`, { method: "POST" });
  }

  async resumeSession(id: number): Promise<WatchSessionRecord> {
    return this.request<WatchSessionRecord>(`/api/sessions/${id}/resume/`, { method: "POST" });
  }

  async finishSession(
    id: number,
    body: { episode_score?: number | null; thought?: string; advance_progress?: boolean },
  ): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>(`/api/sessions/${id}/finish/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async discardSession(id: number): Promise<void> {
    await this.request<unknown>(`/api/sessions/${id}/`, { method: "DELETE" });
  }

  async signClipUpload(): Promise<ClipUploadSignature> {
    return this.request<ClipUploadSignature>("/api/moments/clip-upload/", { method: "POST" });
  }

  async createMoment(payload: MomentCreatePayload, frameBlob?: Blob | null): Promise<Record<string, unknown>> {
    if (!frameBlob) {
      return this.request<Record<string, unknown>>("/api/moments/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    }

    const form = new FormData();
    form.append("kind", payload.kind);
    if (payload.series != null) form.append("series", String(payload.series));
    if (payload.season != null) form.append("season", String(payload.season));
    if (payload.movie != null) form.append("movie", String(payload.movie));
    if (payload.episode_number != null) form.append("episode_number", String(payload.episode_number));
    if (payload.timestamp_seconds != null) form.append("timestamp_seconds", String(payload.timestamp_seconds));
    form.append("text", payload.text);
    form.append("why", payload.why || "");
    form.append("source", payload.source);
    form.append("client_id", payload.client_id);
    form.append("source_meta", JSON.stringify(payload.source_meta || {}));
    for (const name of payload.character_names) {
      form.append("character_names", name);
    }
    if (payload.clip_public_id) form.append("clip_public_id", payload.clip_public_id);
    if (payload.clip_bytes != null) form.append("clip_bytes", String(payload.clip_bytes));
    if (payload.clip_duration_seconds != null) {
      form.append("clip_duration_seconds", String(payload.clip_duration_seconds));
    }
    const ext = frameBlob.type === "image/png" ? "png" : "jpg";
    form.append("image_files", new File([frameBlob], `capture.${ext}`, { type: frameBlob.type || "image/jpeg" }));

    return this.request<Record<string, unknown>>("/api/moments/", {
      method: "POST",
      body: form,
    });
  }
}
