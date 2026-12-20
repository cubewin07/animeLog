import type { MomentCreatePayload, PendingQueueItem } from "../shared/types";
import { ApiClient, ApiError } from "./api";

const DB_NAME = "animelog-capture";
const DB_VERSION = 1;
const STORE_PENDING = "pending";
const STORE_FRAMES = "frames";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PENDING)) {
        db.createObjectStore(STORE_PENDING, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_FRAMES)) {
        db.createObjectStore(STORE_FRAMES);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putFrameBlob(key: string, blob: Blob): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_FRAMES, "readwrite");
    await txPromise(tx.objectStore(STORE_FRAMES).put(blob, key));
  } finally {
    db.close();
  }
}

export async function getFrameBlob(key: string): Promise<Blob | null> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_FRAMES, "readonly");
    const result = await txPromise(tx.objectStore(STORE_FRAMES).get(key));
    return result instanceof Blob ? result : null;
  } finally {
    db.close();
  }
}

export async function deleteFrameBlob(key: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_FRAMES, "readwrite");
    await txPromise(tx.objectStore(STORE_FRAMES).delete(key));
  } finally {
    db.close();
  }
}

export async function enqueuePending(item: PendingQueueItem): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_PENDING, "readwrite");
    await txPromise(tx.objectStore(STORE_PENDING).put(item));
  } finally {
    db.close();
  }
}

export async function listPending(): Promise<PendingQueueItem[]> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_PENDING, "readonly");
    const all = (await txPromise(tx.objectStore(STORE_PENDING).getAll())) as PendingQueueItem[];
    return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } finally {
    db.close();
  }
}

export async function removePending(id: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE_PENDING, "readwrite");
    await txPromise(tx.objectStore(STORE_PENDING).delete(id));
  } finally {
    db.close();
  }
}

export interface DrainResult {
  sent: number;
  remaining: number;
  authError: boolean;
}

export async function drainQueue(api: ApiClient): Promise<DrainResult> {
  const items = await listPending();
  let sent = 0;
  let authError = false;

  for (const item of items) {
    if (item.needsShow) continue;
    try {
      if (item.kind === "moment") {
        const frame = item.frameKey ? await getFrameBlob(item.frameKey) : null;
        await api.createMoment(item.payload as unknown as MomentCreatePayload, frame);
        if (item.frameKey) await deleteFrameBlob(item.frameKey);
      } else if (item.kind === "session-start") {
        await api.startSession(item.payload as Parameters<ApiClient["startSession"]>[0]);
      } else if (item.kind === "session-pause") {
        await api.pauseSession(Number(item.payload.sessionId));
      } else if (item.kind === "session-resume") {
        await api.resumeSession(Number(item.payload.sessionId));
      } else if (item.kind === "session-finish") {
        await api.finishSession(
          Number(item.payload.sessionId),
          item.payload.body as Parameters<ApiClient["finishSession"]>[1],
        );
      }
      await removePending(item.id);
      sent++;
    } catch (err) {
      const isAuth = err instanceof ApiError && err.status === 401;
      await enqueuePending({
        ...item,
        attempts: item.attempts + 1,
        lastError: err instanceof Error ? err.message : String(err),
      });
      if (isAuth) {
        authError = true;
        break;
      }
    }
  }

  const remaining = (await listPending()).length;
  return { sent, remaining, authError };
}
