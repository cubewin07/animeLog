/**
 * A small cache for GET requests, keyed by API path.
 *
 * - One request per key at a time; every component showing that key shares it.
 * - invalidate(prefix) refetches what's on screen and marks the rest stale.
 * - setData(key, value) stores a fresh response (rankings return the updated view).
 *
 * Kept tiny on purpose: the app is one person's journal, not a feed.
 */

export interface Snapshot<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
}

type Fetcher<T> = () => Promise<T>;

interface Entry<T> {
  snapshot: Snapshot<T>;
  listeners: Set<() => void>;
  fetcher?: Fetcher<T>;
  /** The request under way, including the refetch that follows it when one was asked for. */
  inflight?: Promise<void>;
  stale: boolean;
  /** Goes up whenever the entry is invalidated or set, so an answer to an older request can be told apart. */
  version: number;
  requestedVersion: number;
  refetchAfter: boolean;
}

const cache = new Map<string, Entry<unknown>>();

function entryFor<T>(key: string): Entry<T> {
  let entry = cache.get(key) as Entry<T> | undefined;
  if (!entry) {
    entry = {
      snapshot: { data: undefined, error: undefined, loading: false },
      listeners: new Set(),
      stale: true,
      version: 0,
      requestedVersion: 0,
      refetchAfter: false,
    };
    cache.set(key, entry as Entry<unknown>);
  }
  return entry;
}

function update<T>(entry: Entry<T>, patch: Partial<Snapshot<T>>) {
  entry.snapshot = { ...entry.snapshot, ...patch };
  for (const listener of entry.listeners) listener();
}

export function peek<T>(key: string): Snapshot<T> {
  return entryFor<T>(key).snapshot;
}

export function subscribe(key: string, listener: () => void): () => void {
  const entry = entryFor(key);
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
  };
}

/** Fetch `key` unless it's fresh or already loading. `force` refetches anyway. */
export function load<T>(key: string, fetcher?: Fetcher<T>, force = false): Promise<void> {
  const entry = entryFor<T>(key);
  if (fetcher) entry.fetcher = fetcher;
  if (entry.inflight) {
    // Invalidated since that request left: its answer is already out of date.
    if (force || (entry.stale && entry.version !== entry.requestedVersion)) entry.refetchAfter = true;
    return entry.inflight;
  }
  if (!force && !entry.stale) return Promise.resolve();
  const run = entry.fetcher;
  if (!run) return Promise.resolve();

  const version = entry.version;
  entry.requestedVersion = version;
  update(entry, { loading: true });
  entry.inflight = run()
    .then(
      (data) => {
        // Set by hand while this was on its way: what was set is newer.
        if (entry.version !== version && !entry.stale) return update(entry, { loading: false });
        // Invalidated while this was on its way: show it, but it still counts as stale.
        if (entry.version === version) entry.stale = false;
        update(entry, { data, error: undefined, loading: false });
      },
      (error: unknown) => {
        // Keep whatever was shown before; the error sits next to it.
        update(entry, { error, loading: false });
      }
    )
    .then(() => {
      entry.inflight = undefined;
      if (entry.refetchAfter) {
        entry.refetchAfter = false;
        return load(key, undefined, true);
      }
    });
  return entry.inflight;
}

/** Mark every key starting with one of `prefixes` stale; refetch the ones on screen. */
export function invalidate(...prefixes: string[]): Promise<void> {
  const pending: Promise<void>[] = [];
  for (const [key, entry] of cache) {
    if (!prefixes.some((prefix) => key.startsWith(prefix))) continue;
    entry.stale = true;
    entry.version += 1;
    if (entry.listeners.size > 0) pending.push(load(key, undefined, true));
  }
  return Promise.all(pending).then(() => undefined);
}

/** Store a value the server just returned, without another request. */
export function setData<T>(key: string, data: T): void {
  const entry = entryFor<T>(key);
  entry.stale = false;
  entry.version += 1;
  update(entry, { data, error: undefined, loading: false });
}

/** Tests only. */
export function resetCache(): void {
  cache.clear();
}
