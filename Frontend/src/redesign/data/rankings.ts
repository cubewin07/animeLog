import { useCallback, useState } from 'react';
import { api, paths, type Undoable } from '../api/endpoints';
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

/** The view with `target` taken off the ranking and back on the shelf, shown before the server answers. */
export function optimisticRemoved(view: Ranking, target: RankTarget): Ranking {
  if (!view.entries.some((entry) => same(entry.target, target))) return view;
  const isSlice = Boolean(view.slice.genre || view.slice.series || view.slice.list);
  const entries = view.entries.filter((entry) => !same(entry.target, target));
  return {
    ...view,
    // All-time renumbers 1..n. A slice's all-time numbers aren't known until the server answers.
    entries: isSlice ? entries : entries.map((entry, i) => ({ ...entry, rank: i + 1 })),
    unranked: view.slice.list ? view.unranked : [target, ...view.unranked.filter((t) => !same(t, target))],
  };
}

/** Where `target` sits in a view, counting from 0, or null when it isn't ranked there. */
export function indexIn(view: Ranking | undefined, target: TargetKey): number | null {
  const index = view ? view.entries.findIndex((entry) => same(entry.target, target)) : -1;
  return index === -1 ? null : index;
}

/** "Pluto is now #3 all-time", "Pluto is now #2 in Drama": what the toast says after a drop. */
export function placedMessage(title: string, place: number, viewName?: string): string {
  return `${title} is now #${place} ${viewName ? `in ${viewName}` : 'all-time'}`;
}

/** What a placement changed, so Undo can put it back. */
export interface Placement {
  kind: RankKindSlug;
  target: RankTarget;
  /** Its all-time index before the drop, or null when it wasn't ranked. */
  allTimeIndex: number | null;
  /** The list it joined by being dropped there, if any. */
  joined: number | null;
}

/**
 * Undo one drop. Every view is a slice of the all-time order, so putting the item back at
 * its old all-time index (or taking it off again) restores every view at once.
 */
export async function undoPlacement({ kind, target, allTimeIndex, joined }: Placement): Promise<void> {
  if (joined !== null) await api.rankLists.removeItem(joined, key(target));
  if (allTimeIndex === null) await api.rankings.remove(kind, key(target));
  else await api.rankings.place(kind, key(target), { index: allTimeIndex });
  await invalidate('/rankings/', '/rank-lists/', '/moments/', '/characters/');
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

  /**
   * A drop: the row lands at once; if the server says no, it goes back and a toast says why.
   * Answers with the updated view, or null when it didn't go through.
   */
  const placeAt = useCallback(
    async (target: RankTarget, index: number, prepare?: () => Promise<void>): Promise<Ranking | null> => {
      const previous = peek<Ranking>(path).data;
      if (previous) setData(path, optimisticView(previous, target, index));
      setBusy(true);
      setError(undefined);
      try {
        await prepare?.();
        const updated = await api.rankings.place(kind, key(target), { index }, { genre, series, list });
        setData(path, updated);
        void invalidate('/rankings/', '/moments/', '/characters/');
        return updated;
      } catch (err) {
        if (previous) setData(path, previous);
        toast(describeError(err));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [path, kind, genre, series, list, toast]
  );

  /**
   * Takes `target` off the ranking: it goes back to the shelf at once. Answers with the
   * token Undo needs (null when there was nothing to undo), or undefined when it failed.
   */
  const takeOff = useCallback(
    async (target: RankTarget): Promise<string | null | undefined> => {
      const previous = peek<Ranking>(path).data;
      if (previous) setData(path, optimisticRemoved(previous, target));
      setBusy(true);
      setError(undefined);
      try {
        const updated: Ranking & Partial<Undoable> = await api.rankings.remove(kind, key(target), {
          genre,
          series,
          list,
        });
        setData(path, updated);
        void invalidate('/rankings/', '/moments/', '/characters/');
        return updated.undo ?? null;
      } catch (err) {
        if (previous) setData(path, previous);
        toast(describeError(err));
        return undefined;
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
    takeOff,
    move: (target: TargetKey, step: -1 | 1) => run(() => api.rankings.move(kind, key(target), step, current)),
  };
}
