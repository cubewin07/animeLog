import { useCallback, useState } from 'react';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { RankKindSlug, RankSlice, RankTarget, Ranking, TargetKey } from '../api/types';
import { moveInto } from '../ui/reorder';
import { useToast } from '../ui/Toast';
import { invalidate, peek, setData } from './store';
import { useApi } from './useApi';

const key = (target: TargetKey): TargetKey => ({ type: target.type, id: target.id });
const same = (a: TargetKey, b: TargetKey) => a.type === b.type && a.id === b.id;

/**
 * The view as it will be once `target` sits at `index`, shown before the server answers.
 * All-time ranks renumber 1..n. A genre, show or list view keeps its all-time numbers in
 * order (a new item takes the number of the one it pushes down), so "Nth all-time" holds still.
 */
export function optimisticView(view: Ranking, target: RankTarget, index: number): Ranking {
  const order = moveInto(
    view.entries.map((entry) => entry.target),
    target,
    index,
    same
  );
  const isSlice = Boolean(view.slice.genre || view.slice.series || view.slice.list);
  let ranks = order.map((_, i) => i + 1);
  if (isSlice) {
    const old = view.entries.map((entry) => entry.rank);
    if (old.length < order.length) {
      const at = order.findIndex((t) => same(t, target));
      old.splice(at, 0, old[at] ?? (old[old.length - 1] ?? 0) + 1);
    }
    ranks = old;
    for (let i = 1; i < ranks.length; i++) ranks[i] = Math.max(ranks[i], ranks[i - 1] + 1);
  }
  return {
    ...view,
    entries: order.map((t, i) => ({ rank: ranks[i], target: t })),
    unranked: view.unranked.filter((t) => !same(t, target)),
  };
}

/**
 * One ranking view plus the changes you can make to it. Each change returns the
 * updated view, which is stored straight away; other views and moment ranks refresh.
 */
export function useRanking(kind: RankKindSlug, slice: RankSlice = {}) {
  const path = paths.ranking(kind, slice);
  const view = useApi<Ranking>(path);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const toast = useToast();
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

  /** A drop: the row lands at once; if the server says no, it goes back and a toast says why. */
  const placeAt = useCallback(
    async (target: RankTarget, index: number, prepare?: () => Promise<void>) => {
      const previous = peek<Ranking>(path).data;
      if (previous) setData(path, optimisticView(previous, target, index));
      setBusy(true);
      setError(undefined);
      try {
        await prepare?.();
        const updated = await api.rankings.place(kind, key(target), { index }, { genre, series, list });
        setData(path, updated);
        void invalidate('/rankings/', '/moments/', '/characters/');
      } catch (err) {
        if (previous) setData(path, previous);
        toast(describeError(err));
      } finally {
        setBusy(false);
      }
    },
    [path, kind, genre, series, list, toast]
  );

  const current: RankSlice = { genre, series, list };
  return {
    view,
    busy,
    error,
    placeAt,
    move: (target: TargetKey, step: -1 | 1) => run(() => api.rankings.move(kind, key(target), step, current)),
    remove: (target: TargetKey) => run(() => api.rankings.remove(kind, key(target), current)),
  };
}
