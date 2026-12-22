import type { SignedClipUpload } from "../shared/types";

export interface UploadedClipResult {
  public_id: string;
  secure_url: string;
  bytes: number;
  duration: number;
}

const DEFAULT_CHUNK_BYTES = 20 * 1024 * 1024; // 20 MB chunks

export async function uploadClipChunked(
  blob: Blob,
  signature: SignedClipUpload,
  options: { chunkBytes?: number; uploadId?: string; fetchImpl?: typeof fetch } = {},
): Promise<UploadedClipResult> {
  const chunkBytes = options.chunkBytes ?? DEFAULT_CHUNK_BYTES;
  const uploadId = options.uploadId ?? crypto.randomUUID();
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const total = blob.size;

  if (total === 0) throw new Error("Cannot upload an empty clip.");

  let lastResponse: Record<string, unknown> | null = null;

  for (let start = 0; start < total; start += chunkBytes) {
    const end = Math.min(start + chunkBytes, total);
    const form = new FormData();
    form.append("file", blob.slice(start, end), "clip.webm");
    form.append("api_key", signature.api_key);
    form.append("timestamp", String(signature.timestamp));
    form.append("folder", signature.folder);
    form.append("signature", signature.signature);

    const res = await fetchImpl(signature.upload_url, {
      method: "POST",
      headers: {
        "X-Unique-Upload-Id": uploadId,
        "Content-Range": `bytes ${start}-${end - 1}/${total}`,
      },
      body: form,
    });
    // An error from a proxy on the way is a web page, not JSON.
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) {
      const errObj = data?.error as { message?: string } | undefined;
      throw new Error(errObj?.message || res.statusText || `Cloudinary upload failed (${res.status})`);
    }
    lastResponse = data;
  }

  if (!lastResponse || typeof lastResponse.public_id !== "string") {
    throw new Error("Cloudinary response did not contain a public_id.");
  }

  return {
    public_id: lastResponse.public_id,
    secure_url: String(lastResponse.secure_url || ""),
    bytes: Number(lastResponse.bytes ?? total),
    duration: Number(lastResponse.duration ?? 0),
  };
}
