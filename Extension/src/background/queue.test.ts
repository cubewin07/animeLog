import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClient, ApiError } from "./api";
import { drainQueue, enqueuePending, getFrameBlob, listPending, putFrameBlob, removePending } from "./queue";

describe("IndexedDB offline queue", () => {
  beforeEach(async () => {
    for (const item of await listPending()) {
      await removePending(item.id);
    }
  });

  it("drains moments with attached frames, skips needsShow, and halts on 401", async () => {
    await putFrameBlob("frame-1", new Blob(["jpeg"], { type: "image/jpeg" }));
    await enqueuePending({
      id: "m1",
      kind: "moment",
      createdAt: "2026-12-20T01:00:00Z",
      payload: { kind: "LINE", series: 1, text: "Hello", source: "EXTENSION", client_id: "m1" },
      frameKey: "frame-1",
      attempts: 0,
      lastError: null,
    });
    await enqueuePending({
      id: "m-unknown",
      kind: "moment",
      createdAt: "2026-12-20T01:01:00Z",
      payload: { kind: "SCENE", series: null, text: "Waiting", source: "EXTENSION", client_id: "m-unknown" },
      needsShow: true,
      attempts: 0,
      lastError: null,
    });

    const api = new ApiClient("http://127.0.0.1:8000", "al_key");
    const createMoment = vi.spyOn(api, "createMoment").mockResolvedValue({ id: 99 });

    const res = await drainQueue(api);
    expect(res).toEqual({ sent: 1, remaining: 1, authError: false });
    expect(createMoment).toHaveBeenCalledTimes(1);
    expect(await getFrameBlob("frame-1")).toBeNull();

    // Queue another item and simulate 401 -> stops retrying and flags authError.
    await enqueuePending({
      id: "s1",
      kind: "session-pause",
      createdAt: "2026-12-20T01:02:00Z",
      payload: { sessionId: 5 },
      attempts: 0,
      lastError: null,
    });
    vi.spyOn(api, "pauseSession").mockRejectedValue(new ApiError(401, "Invalid token"));
    const res2 = await drainQueue(api);
    expect(res2.authError).toBe(true);
    expect(res2.remaining).toBe(2);
  });
});
