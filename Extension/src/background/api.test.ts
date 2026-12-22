import { describe, expect, it, vi } from "vitest";
import { ApiClient } from "./api";

describe("ApiClient.createMoment", () => {
  it("sends multipart FormData with image_files and Authorization header when a frame is attached", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 42 }), { status: 201 }));
    const api = new ApiClient("https://animelog.example.com/", "al_secret", fetchMock as unknown as typeof fetch);

    const frame = new Blob(["jpgbytes"], { type: "image/jpeg" });
    const res = await api.createMoment(
      {
        kind: "LINE",
        series: 12,
        season: 31,
        movie: null,
        episode_number: 5,
        timestamp_seconds: 754,
        text: "It's the small things.",
        why: "Why I come back to slow shows.",
        character_names: ["Himmel"],
        source: "EXTENSION",
        client_id: "uuid-123",
        source_meta: { provider: "anikoto" },
      },
      frame,
    );

    expect(res).toEqual({ id: 42 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://animelog.example.com/api/moments/");
    expect((init.headers as Record<string, string>).Authorization).toBe("Token al_secret");
    expect(init.body).toBeInstanceOf(FormData);
    const fd = init.body as FormData;
    expect(fd.get("kind")).toBe("LINE");
    expect(fd.get("client_id")).toBe("uuid-123");
    expect(fd.get("source_meta")).toBe(JSON.stringify({ provider: "anikoto" }));
    expect(fd.getAll("character_names")).toEqual(["Himmel"]);
    expect(fd.get("image_files")).toBeInstanceOf(File);
  });
});

describe("ApiClient default fetch", () => {
  it("calls the browser's fetch unbound, as it requires", async () => {
    const strictFetch = vi.fn(function (this: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
      return Promise.resolve(new Response("{}", { status: 200 }));
    });
    vi.stubGlobal("fetch", strictFetch);
    try {
      await new ApiClient("https://animelog.example.com", "t").search("Frieren");
      expect(strictFetch).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
