import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DetectedShow, ExtensionSettings, WatchSessionRecord } from "../shared/types";
import { ApiError } from "./api";
import { MemoryExternalIdCache } from "./resolve";
import { type TabSessionState, type TabSessionStore, WatchSessionDriver } from "./session-driver";

function makeSettings(overrides: Partial<ExtensionSettings> = {}): ExtensionSettings {
  return {
    apiBaseUrl: "http://127.0.0.1:8000",
    token: "al_test",
    allowlist: ["https://anikoto.*/*"],
    sessionTracking: "prompt",
    displayMode: "auto",
    pauseOnPanel: false,
    lookbackSec: 120,
    clipMaxMb: 85,
    videoBitrate: 2_000_000,
    ...overrides,
  };
}

function makeDetected(episode = 5): DetectedShow {
  return {
    adapter: "anikoto",
    provider: "anikoto",
    externalIds: [{ provider: "myanimelist", value: "52991" }],
    title: "Frieren",
    altTitles: [],
    episode,
    seasonNumber: 1,
    pageTitle: `Frieren Ep ${episode}`,
    url: `https://anikoto.to/watch/frieren?ep=${episode}`,
  };
}

const VIDEO = { currentTime: 120, duration: 1440, paused: false, width: 1280, height: 720 };

function makeSession(id = 77, ep = 5): WatchSessionRecord {
  return {
    id,
    uuid: "uuid-1",
    series: 1,
    series_title: "Frieren",
    season: 2,
    movie: null,
    episode_number: ep,
    elapsed_seconds: 0,
    is_running: true,
    finished_at: null,
    episode_score: null,
    thought: "",
    source: "EXTENSION",
    client_id: "ext:1:s2:e5:2026-12-20",
  };
}

describe("WatchSessionDriver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup(settingsOverrides: Partial<ExtensionSettings> = {}, store?: TabSessionStore) {
    const settings = makeSettings(settingsOverrides);
    const api = {
      lookupExternalId: vi.fn().mockResolvedValue({
        id: 1,
        provider: "myanimelist",
        value: "52991",
        series: 1,
        series_title: "Frieren",
        season: 2,
        season_title: "Frieren S1",
        movie: null,
        movie_title: null,
        created_at: "2026-12-20T00:00:00Z",
      }),
      startSession: vi.fn().mockResolvedValue(makeSession(77, 5)),
      pauseSession: vi.fn().mockResolvedValue({ ...makeSession(77, 5), is_running: false }),
      resumeSession: vi.fn().mockResolvedValue(makeSession(77, 5)),
      logSession: vi.fn(),
      finishSession: vi.fn().mockResolvedValue({ ...makeSession(77, 5), finished_at: "2026-12-20T01:00:00Z" }),
    };
    const onConflict = vi.fn();
    const onFinishPrompt = vi.fn();
    const onQueueFallback = vi.fn();
    const driver = new WatchSessionDriver({
      getSettings: async () => settings,
      getApi: () => api,
      cache: new MemoryExternalIdCache(),
      store,
      onConflict,
      onFinishPrompt,
      onQueueFallback,
      now: () => new Date("2026-12-20T12:00:00Z"),
      pauseDebounceMs: 3000,
    });
    return { driver, api, onConflict, onFinishPrompt, onQueueFallback };
  }

  it("ignores non-allowlisted sites and sessionTracking='off'", async () => {
    const { driver, api } = setup();
    await driver.handleVideoEvent({
      tabId: 1,
      tabUrl: "https://www.youtube.com/watch?v=abc",
      event: "play",
      video: VIDEO,
      detected: makeDetected(5),
    });
    expect(api.lookupExternalId).not.toHaveBeenCalled();
    expect(api.startSession).not.toHaveBeenCalled();

    const off = setup({ sessionTracking: "off" });
    await off.driver.handleVideoEvent({
      tabId: 1,
      tabUrl: "https://anikoto.to/watch/frieren?ep=5",
      event: "play",
      video: VIDEO,
      detected: makeDetected(5),
    });
    expect(off.api.startSession).not.toHaveBeenCalled();
  });

  it("starts on play, debounces pause (cancels on quick seek), resumes, and prompts on ended", async () => {
    const { driver, api, onFinishPrompt } = setup({ sessionTracking: "prompt" });
    const detected = makeDetected(5);

    await driver.handleVideoEvent({
      tabId: 1,
      tabUrl: detected.url,
      event: "play",
      video: VIDEO,
      detected,
    });
    expect(api.startSession).toHaveBeenCalledWith({
      season: 2,
      episode_number: 5,
      source: "EXTENSION",
      client_id: "ext:1:s2:e5:2026-12-20",
    });

    // Brief pause + play within 3s (seeking) must NOT call pauseSession.
    await driver.handleVideoEvent({ tabId: 1, tabUrl: detected.url, event: "pause", video: VIDEO, detected });
    await vi.advanceTimersByTimeAsync(1500);
    await driver.handleVideoEvent({ tabId: 1, tabUrl: detected.url, event: "play", video: VIDEO, detected });
    await vi.advanceTimersByTimeAsync(3000);
    expect(api.pauseSession).not.toHaveBeenCalled();

    // Real pause lasting >= 3s calls pauseSession, then play calls resumeSession.
    await driver.handleVideoEvent({ tabId: 1, tabUrl: detected.url, event: "pause", video: VIDEO, detected });
    await vi.advanceTimersByTimeAsync(3000);
    expect(api.pauseSession).toHaveBeenCalledWith(77);

    await driver.handleVideoEvent({ tabId: 1, tabUrl: detected.url, event: "play", video: VIDEO, detected });
    expect(api.resumeSession).toHaveBeenCalledWith(77);

    // Ended triggers finish prompt in "prompt" mode (does not auto-finish).
    await driver.handleVideoEvent({ tabId: 1, tabUrl: detected.url, event: "ended", video: VIDEO, detected });
    expect(api.finishSession).not.toHaveBeenCalled();
    expect(onFinishPrompt).toHaveBeenCalledWith(
      expect.objectContaining({ tabId: 1, sessionId: 77, episodeNumber: 5 }),
    );
  });

  it("auto-finishes on ended when sessionTracking is 'auto'", async () => {
    const { driver, api } = setup({ sessionTracking: "auto" });
    const detected = makeDetected(5);
    await driver.handleVideoEvent({ tabId: 1, tabUrl: detected.url, event: "play", video: VIDEO, detected });
    await driver.handleVideoEvent({ tabId: 1, tabUrl: detected.url, event: "ended", video: VIDEO, detected });
    expect(api.finishSession).toHaveBeenCalledWith(77, { advance_progress: true });
    expect(driver.getTabSession(1)).toBeNull();
  });

  it("pauses previous session on episode switch or tab close, surfaces 409 conflicts, and queues network errors", async () => {
    const { driver, api, onConflict, onQueueFallback } = setup();
    await driver.handleVideoEvent({
      tabId: 1,
      tabUrl: "https://anikoto.to/watch/frieren?ep=5",
      event: "play",
      video: VIDEO,
      detected: makeDetected(5),
    });

    // Switch to episode 6 on same tab -> pauses ep 5, then attempts start for ep 6 (which returns 409).
    api.startSession.mockRejectedValueOnce(
      new ApiError("Another session is open.", 409, { open_session: makeSession(77, 5) }),
    );
    await driver.handleVideoEvent({
      tabId: 1,
      tabUrl: "https://anikoto.to/watch/frieren?ep=6",
      event: "play",
      video: VIDEO,
      detected: makeDetected(6),
    });
    expect(api.pauseSession).toHaveBeenCalledWith(77);
    expect(onConflict).toHaveBeenCalledTimes(1);

    // Tab close pauses an active session.
    api.startSession.mockResolvedValueOnce(makeSession(88, 6));
    await driver.handleVideoEvent({
      tabId: 2,
      tabUrl: "https://anikoto.to/watch/frieren?ep=6",
      event: "play",
      video: VIDEO,
      detected: makeDetected(6),
    });
    await driver.handleTabClosed(2);
    expect(api.pauseSession).toHaveBeenCalledWith(88);

    // A pause that can't be sent when the tab closes is queued: nothing is left to try again from.
    api.startSession.mockResolvedValueOnce(makeSession(99, 7));
    await play(driver, 3, 7);
    api.pauseSession.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await driver.handleTabClosed(3);
    expect(onQueueFallback).toHaveBeenCalledWith("session-pause", { sessionId: 99 });
  });

  const event = (driver: WatchSessionDriver, name: "play" | "pause" | "ended", tabId = 1, episode = 5, video = VIDEO) =>
    driver.handleVideoEvent({ tabId, tabUrl: makeDetected(episode).url, event: name, video, detected: makeDetected(episode) });
  const play = (driver: WatchSessionDriver, tabId = 1, episode = 5) => event(driver, "play", tabId, episode);
  const offline = () => new TypeError("Failed to fetch");

  it("carries on after Chrome has stopped and restarted the service worker", async () => {
    let saved: TabSessionState[] = [];
    const store: TabSessionStore = {
      load: async () => structuredClone(saved),
      save: async (sessions) => void (saved = structuredClone(sessions)),
    };
    await play(setup({}, store).driver);

    const restarted = setup({ sessionTracking: "auto" }, store);
    await event(restarted.driver, "ended");
    expect(restarted.api.startSession).not.toHaveBeenCalled();
    expect(restarted.api.finishSession).toHaveBeenCalledWith(77, { advance_progress: true });
  });

  it("starts as soon as the server answers, and logs an episode it slept through", async () => {
    const { driver, api, onQueueFallback } = setup({ sessionTracking: "auto" });
    api.startSession.mockRejectedValueOnce(offline());
    await play(driver);
    expect(driver.getTabSession(1)?.server).toBe("none");
    await driver.sync();
    expect(driver.getTabSession(1)).toMatchObject({ server: "running", sessionId: 77 });
    await event(driver, "ended");

    api.startSession.mockRejectedValue(offline());
    await play(driver, 1, 6);
    await event(driver, "ended", 1, 6);
    expect(onQueueFallback).toHaveBeenCalledWith(
      "session-log",
      expect.objectContaining({ season: 2, episode_number: 6, source: "EXTENSION", client_id: "ext:1:s2:e6:2026-12-20" }),
    );
  });

  it("does not start a session for a video that was paused again before the server answered", async () => {
    const { driver, api } = setup();
    api.startSession.mockRejectedValueOnce(offline());
    await play(driver);
    await event(driver, "pause");
    await vi.advanceTimersByTimeAsync(3000);
    await driver.sync();
    expect(api.startSession).toHaveBeenCalledTimes(1);
  });

  it("resumes a paused session it gets back, and leaves a finished one alone", async () => {
    const paused = setup();
    paused.api.startSession.mockResolvedValueOnce({ ...makeSession(), is_running: false });
    await play(paused.driver);
    expect(paused.api.resumeSession).toHaveBeenCalledWith(77);

    const finished = setup({ sessionTracking: "auto" });
    finished.api.startSession.mockResolvedValueOnce({ ...makeSession(), finished_at: "2026-12-20T01:00:00Z" });
    await play(finished.driver);
    await event(finished.driver, "ended");
    expect(finished.api.resumeSession).not.toHaveBeenCalled();
    expect(finished.api.finishSession).not.toHaveBeenCalled();
  });

  it("carries on with this very episode when it is the one already open", async () => {
    const { driver, api, onConflict } = setup();
    api.startSession.mockRejectedValueOnce(
      new ApiError("Open.", 409, { open_session: { ...makeSession(41, 5), is_running: false } }),
    );
    await play(driver);
    expect(onConflict).not.toHaveBeenCalled();
    expect(api.resumeSession).toHaveBeenCalledWith(41);
  });

  it("starts what is still playing once a conflict is settled, and doesn't ask again meanwhile", async () => {
    const { driver, api, onConflict } = setup();
    api.startSession.mockRejectedValueOnce(new ApiError("Open.", 409, { open_session: makeSession(41, 2) }));
    await play(driver);
    await driver.sync();
    expect(onConflict).toHaveBeenCalledTimes(1);
    expect(api.startSession).toHaveBeenCalledTimes(1);
    await driver.conflictResolved();
    expect(driver.getTabSession(1)).toMatchObject({ server: "running", sessionId: 77 });
  });

  it("finishing an episode in the panel leaves the next one, already playing in that tab, alone", async () => {
    const { driver, api } = setup();
    await play(driver);
    await event(driver, "ended");
    api.startSession.mockRejectedValueOnce(new ApiError("Open.", 409, { open_session: makeSession(77, 5) }));
    await play(driver, 1, 6);
    api.startSession.mockResolvedValueOnce(makeSession(78, 6));
    await driver.markFinished(77);
    await driver.conflictResolved();
    expect(driver.getTabSession(1)).toMatchObject({ sessionId: 78, episodeNumber: 6, server: "running" });
  });

  it("starts anew when the session was discarded elsewhere", async () => {
    const { driver, api } = setup();
    await play(driver);
    await event(driver, "pause");
    await vi.advanceTimersByTimeAsync(3000);
    api.resumeSession.mockRejectedValueOnce(new ApiError("Not found.", 404));
    api.startSession.mockResolvedValueOnce(makeSession(78, 5));
    await play(driver);
    expect(driver.getTabSession(1)).toMatchObject({ server: "running", sessionId: 78 });
  });

  it("stops the clock when the episode ends, before asking", async () => {
    const { driver, api, onFinishPrompt } = setup();
    await play(driver);
    await event(driver, "pause");
    await event(driver, "ended");
    expect(api.pauseSession).toHaveBeenCalledTimes(1);
    expect(onFinishPrompt).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(api.pauseSession).toHaveBeenCalledTimes(1);
  });

  it("doesn't take the end of an ad for the end of the episode", async () => {
    const { driver, api } = setup({ sessionTracking: "auto" });
    await play(driver);
    await event(driver, "ended", 1, 5, { ...VIDEO, duration: 30 });
    expect(api.finishSession).not.toHaveBeenCalled();
  });
});
