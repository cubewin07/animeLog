import { useCallback } from 'react';
import { api } from '../api/endpoints';
import { describeError } from '../api/http';
import { useToast } from '../ui/Toast';
import { invalidate } from './store';

interface Deleted {
  /** What the toast says now, e.g. "Scene deleted". */
  text: string;
  /** The token the delete answered with. Without one the toast has no Undo. */
  token?: string;
  /** What it says once it's back, e.g. "Scene is back". */
  back: string;
  /** Runs after it's back, e.g. to return to the show's page. */
  then?: () => void;
}

/** Says something was deleted, with *Undo* (and ⌘Z) for the next 8 seconds (DESIGN §7). */
export function useDeletedToast() {
  const toast = useToast();
  return useCallback(
    ({ text, token, back, then }: Deleted) => {
      if (!token) {
        toast(text);
        return;
      }
      toast(text, {
        label: 'Undo',
        undo: true,
        run: () => {
          void (async () => {
            try {
              await api.undo(token);
              await invalidate('/');
              toast(back);
              then?.();
            } catch (error) {
              toast(describeError(error));
            }
          })();
        },
      });
    },
    [toast]
  );
}
