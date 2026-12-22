import { useCallback, useState } from 'react';
import { api, paths } from '../api/endpoints';
import type { RankKindSlug, RankSlice, Ranking, TargetKey } from '../api/types';
import { invalidate, setData } from './store';
import { useApi } from './useApi';

const key = (target: TargetKey): TargetKey => ({ type: target.type, id: target.id });

/**
 * One ranking view plus the changes you can make to it. Each change returns the
 * updated view, which is stored straight away; other views and moment ranks refresh.
 */
export function useRanking(kind: RankKindSlug, slice: RankSlice = {}) {
  const path = paths.ranking(kind, slice);
  const view = useApi<Ranking>(path);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const { genre, series, list } = slice;

  const run = useCallback(
    async (change: () => Promise<Ranking>) => {
      setBusy(true);
      setError(undefined);
      try {
        const updated = await change();
        setData(path, updated);
        void invalidate('/rankings/', '/moments/', '/characters/');
      } catch (err) {
        setError(err);
      } finally {
        setBusy(false);
      }
    },
    [path]
  );

  const current: RankSlice = { genre, series, list };
  return {
    view,
    busy,
    error,
    place: (target: TargetKey, where: { before?: TargetKey; after?: TargetKey; index?: number }) =>
      run(() =>
        api.rankings.place(
          kind,
          key(target),
          {
            before: where.before && key(where.before),
            after: where.after && key(where.after),
            index: where.index,
          },
          current
        )
      ),
    move: (target: TargetKey, step: -1 | 1) => run(() => api.rankings.move(kind, key(target), step, current)),
    remove: (target: TargetKey) => run(() => api.rankings.remove(kind, key(target), current)),
  };
}
