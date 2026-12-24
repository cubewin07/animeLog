import { useCallback, useEffect, useSyncExternalStore } from 'react';

export const SHOW_PROGRESS_KEY = 'animelog:show-progress';

const listeners = new Set<() => void>();

/** Reads whether XP and streak indicators are shown (defaults to true). */
export function readShowProgress(
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage
): boolean {
  try {
    const raw = storage?.getItem(SHOW_PROGRESS_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

/** Saves the Show XP and streak preference and notifies active listeners. */
export function writeShowProgress(
  show: boolean,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = globalThis.localStorage
): void {
  try {
    if (show) storage?.setItem(SHOW_PROGRESS_KEY, '1');
    else storage?.setItem(SHOW_PROGRESS_KEY, '0');
  } catch {
    // Private mode or blocked storage: ignore persistence errors.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React hook synced across components and browser tabs for the Show XP and streak setting. */
export function useShowProgress(): [boolean, (show: boolean) => void] {
  const show = useSyncExternalStore(subscribe, () => readShowProgress());

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === SHOW_PROGRESS_KEY) {
        for (const listener of listeners) listener();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setShow = useCallback((next: boolean) => {
    writeShowProgress(next);
  }, []);

  return [show, setShow];
}
