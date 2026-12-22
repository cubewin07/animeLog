import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PendingQueueItem } from "../shared/types";
import { ApiClient, ApiError } from "./api";
import { drainQueue, dropQueuedPauses, enqueuePending, getFrameBlob, listPending, putFrameBlob, removePending } from "./queue";

describe("offline queue", () => {
  beforeEach(async () => {
    for (const item of await listPending()) {
      await removePending(item.id);
    }
  });

  it("drains queued moments with frames and cleans up blobs on success", async () => {
    await putFrameBlob("frame-1", new Blob(["img"], { type: "image/jpeg" }));
    await enqueuePending({
      id: "m1",
      kind: "moment",
      createdAt: "2026-12-20T00:00:00Z",
      payload: { kind: "LINE", series: 1, text: "Hello", why: "", character_names: [], source: "EXTENSION", client_id: "m1", source_meta: {} },
      frameKey: "frame-1",
      attempts: 0,
      lastError: null,
    });
    await enqueuePending({
      id: "m2-needs-show",
      kind: "moment",
      createdAt: "2026-12-20T00:01:00Z",
      payload: { kind: "SCENE", text: "Waiting" },
      needsShow: true,
      attempts: 0,
      lastError: null,
    });

    const api = {
      createMoment: vi.fn().mockResolvedValue({ id: 99 }),
    } as unknown as ApiClient;

    const result = await drainQueue(api);
    expect(result).toEqual({ sent: 1, remaining: 1, authError: false });
    expect(api.createMoment).toHaveBeenCalledTimes(1);
    expect(await getFrameBlob("frame-1")).toBeNull();
    expect((await listPending()).map((i) => i.id)).toEqual(["m2-needs-show"]);
  });

  it("keeps items and records lastError on retryable network failure", async () => {
    await enqueuePending({
      id: "s1",
      kind: "session-log",
      createdAt: "2026-12-20T00:00:00Z",
      payload: { season: 1, episode_number: 5, source: "EXTENSION", client_id: "c1" },
      attempts: 0,
      lastError: null,
    });
    const api = {
      logSession: vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
    } as unknown as ApiClient;

    const result = await drainQueue(api);
    expect(result).toEqual({ sent: 0, remaining: 1, authError: false });
    const [pending] = await listPending();
    expect(pending.attempts).toBe(1);
    expect(pending.lastError).toBe("Failed to fetch");
  });

  it("stops immediately on 401 and flags authError", async () => {
    await enqueuePending({
      id: "a1",
      kind: "session-pause",
      createdAt: "2026-12-20T00:00:00Z",
      payload: { sessionId: 5 },
      attempts: 0,
      lastError: null,
    });
    await enqueuePending({
      id: "a2",
      kind: "session-finish",
      createdAt: "2026-12-20T00:01:00Z",
      payload: { sessionId: 5 },
      attempts: 0,
      lastError: null,
    });
    const api = {
      pauseSession: vi.fn().mockRejectedValue(new ApiError("Unauthorized", 401)),
      finishSession: vi.fn(),
    } as unknown as ApiClient;

    const result = await drainQueue(api);
    expect(result).toEqual({ sent: 0, remaining: 2, authError: true });
    expect(api.finishSession).not.toHaveBeenCalled();
  });

  const add = (id: string, kind: PendingQueueItem["kind"], payload: Record<string, unknown>) =>
    enqueuePending({ id, kind, createdAt: `2026-12-20T00:00:00Z-${id}`, payload, attempts: 0, lastError: null });

  it("lets go of a session that is over, but keeps a refused moment for someone to look at", async () => {
    await add("1", "session-pause", { sessionId: 5 });
    await add("2", "moment", { kind: "SCENE", series: 1, episode_number: 99, text: "Kept" });
    await add("3", "session-finish", { sessionId: 6, body: {} });
    const api = {
      pauseSession: vi.fn().mockRejectedValue(new ApiError("This session is already finished.", 400)),
      createMoment: vi.fn().mockRejectedValue(new ApiError("Episode too high.", 400)),
      finishSession: vi.fn().mockResolvedValue({}),
    } as unknown as ApiClient;

    expect(await drainQueue(api)).toEqual({ sent: 1, remaining: 1, authError: false });
    expect(await listPending()).toEqual([
      expect.objectContaining({ id: "2", needsShow: true, lastError: "Episode too high." }),
    ]);
  });

  it("forgets the pauses of a session that runs again", async () => {
    await add("1", "session-pause", { sessionId: 5 });
    await add("2", "session-pause", { sessionId: 6 });
    await add("3", "session-finish", { sessionId: 5 });
    await dropQueuedPauses(5);
    expect((await listPending()).map((item) => item.id)).toEqual(["2", "3"]);
  });
});
