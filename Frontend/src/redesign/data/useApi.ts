import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { api } from '../api/endpoints';
import { load, peek, subscribe, type Snapshot } from './store';

export interface ApiResource<T> extends Snapshot<T> {
  /** True until the first response (or error) arrives. */
  pending: boolean;
  reload: () => Promise<void>;
}

const IDLE: Snapshot<never> = { data: undefined, error: undefined, loading: false };

/**
 * Read a GET path from the API, shared and cached by path.
 * Pass null to wait (for example until an id is known).
 */
export function useApi<T>(path: string | null): ApiResource<T> {
  const subscribeToPath = useCallback(
    (listener: () => void) => (path ? subscribe(path, listener) : () => {}),
    [path]
  );
  const read = () => (path ? peek<T>(path) : (IDLE as Snapshot<T>));
  // The same on both sides: unit tests render to a string, where React asks for the second one.
  const snapshot = useSyncExternalStore(subscribeToPath, read, read);

  useEffect(() => {
    if (path) void load<T>(path, () => api.get<T>(path));
  }, [path]);

  const reload = useCallback(() => (path ? load<T>(path, () => api.get<T>(path), true) : Promise.resolve()), [path]);

  return {
    ...snapshot,
    pending: path !== null && snapshot.data === undefined && snapshot.error === undefined,
    reload,
  };
}
