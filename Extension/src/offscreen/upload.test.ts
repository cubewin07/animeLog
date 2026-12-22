import { describe, expect, it, vi } from "vitest";
import { uploadClipChunked } from "./upload";

describe("uploadClipChunked", () => {
  it("uploads a clip in signed chunks with X-Unique-Upload-Id and Content-Range headers", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ done: false }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            public_id: "anime_log/clips/frieren-ep5",
            secure_url: "https://res.cloudinary.com/demo/video/upload/anime_log/clips/frieren-ep5.webm",
            bytes: 15,
            duration: 12.4,
          }),
          { status: 200 },
        ),
      );

    const blob = new Blob([new Uint8Array(15)], { type: "video/webm" });
    const result = await uploadClipChunked(
      blob,
      {
        cloud_name: "demo",
        api_key: "key-123",
        timestamp: 1700000000,
        folder: "anime_log/clips",
        signature: "sig-abc",
        upload_url: "https://api.cloudinary.com/v1_1/demo/video/upload",
      },
      { chunkBytes: 10, uploadId: "upload-uuid-1", fetchImpl: fetchMock as unknown as typeof fetch },
    );

    expect(result.public_id).toBe("anime_log/clips/frieren-ep5");
    expect(result.duration).toBe(12.4);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [, firstInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    const [, secondInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect((firstInit.headers as Record<string, string>)["X-Unique-Upload-Id"]).toBe("upload-uuid-1");
    expect((firstInit.headers as Record<string, string>)["Content-Range"]).toBe("bytes 0-9/15");
    expect((secondInit.headers as Record<string, string>)["Content-Range"]).toBe("bytes 10-14/15");

    const fd = firstInit.body as FormData;
    expect(fd.get("signature")).toBe("sig-abc");
    expect(fd.get("folder")).toBe("anime_log/clips");
    expect(fd.get("api_key")).toBe("key-123");
  });

  it("says what went wrong when the answer isn't JSON", async () => {
    const signature = {
      cloud_name: "demo",
      api_key: "k",
      timestamp: 1,
      folder: "anime_log/clips",
      signature: "s",
      upload_url: "https://api.cloudinary.com/v1_1/demo/video/upload",
    };
    const fetchImpl = (async () => new Response("<html>", { status: 502, statusText: "Bad Gateway" })) as typeof fetch;
    await expect(uploadClipChunked(new Blob(["x"]), signature, { fetchImpl })).rejects.toThrow("Bad Gateway");
  });
});
