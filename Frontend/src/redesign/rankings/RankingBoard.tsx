import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Genre, RankKindSlug, RankList, RankSlice, RankTarget, Ranking, Series } from '../api/types';
import { indexIn, placedMessage, undoPlacement, useRanking, type Placement } from '../data/rankings';
import { invalidate, peek } from '../data/store';
import { useDeletedToast } from '../data/useUndo';
import { useApi } from '../data/useApi';
import { Dialog } from '../ui/Dialog';
import { keyOf, RankingList } from '../ui/RankingList';
import { useRankDrag } from '../ui/useRankDrag';
import { LiftedCard, Shelf } from './Shelf';
import { Async, ErrorState } from '../ui/states';
import { useToast } from '../ui/Toast';
import './board.css';

/** The slice in the URL: ?genre=, ?series= or ?list= (one at a time). */
export function sliceFrom(params: URLSearchParams): RankSlice {
  for (const key of ['list', 'genre', 'series'] as const) {
    const value = Number(params.get(key));
    if (Number.isInteger(value) && value > 0) return { [key]: value };
  }
  return {};
}

function sliceSearch(slice: RankSlice, params: URLSearchParams) {
  const next = new URLSearchParams(params);
  for (const key of ['list', 'genre', 'series']) next.delete(key);
  for (const [key, value] of Object.entries(slice)) if (value) next.set(key, String(value));
  const text = next.toString();
  return text ? `?${text}` : '';
}

function NewListDialog({ kind, onClose }: { kind: RankKindSlug; onClose: () => void }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const save = async () => {
    if (!name.trim()) {
      setFailure('Give the list a name.');
      return;
    }
    setSaving(true);
    try {
      const list = await api.rankLists.create(name.trim(), kind);
      await invalidate('/rank-lists/', '/rankings/');
      onClose();
      navigate({ search: sliceSearch({ list: list.id }, params) });
    } catch (error) {
      setFailure(describeError(error));
      setSaving(false);
    }
  };

  return (
    <Dialog
      title="New list"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void save()}>
            Make the list
          </button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label className="label" htmlFor="new-list-name">
          Name
        </label>
        <input
          id="new-list-name"
          className="field"
          value={name}
          placeholder="Comfort shows, Made me cry, Leaders…"
          onChange={(event) => setName(event.target.value)}
        />
        {failure && (
          <p className="field-error" role="alert">
            {failure}
          </p>
        )}
        <p className="dim">You pick what goes in. It's always shown in your all-time order.</p>
      </form>
    </Dialog>
  );
}

function ListActions({ list, onDeleted }: { list: RankList; onDeleted: () => void }) {
  const toast = useToast();
  const deleted = useDeletedToast();
  const [mode, setMode] = useState<'idle' | 'rename' | 'delete'>('idle');
  const [name, setName] = useState(list.name);
  const [busy, setBusy] = useState(false);

  const run = async <T,>(change: () => Promise<T>, after: (result: T) => void) => {
    setBusy(true);
    try {
      const result = await change();
      await invalidate('/rank-lists/', '/rankings/');
      after(result);
    } catch (error) {
      toast(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'rename') {
    return (
      <form
        className="actions board-list-actions"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim())
            void run(
              () => api.rankLists.rename(list.id, name.trim()),
              () => setMode('idle')
            );
        }}
      >
        <label className="visually-hidden" htmlFor="rename-list">
          New name for {list.name}
        </label>
        <input id="rename-list" className="field board-rename" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn" disabled={busy}>
          Save name
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => setMode('idle')}>
          Cancel
        </button>
      </form>
    );
  }
  if (mode === 'delete') {
    return (
      <p className="actions board-list-actions">
        <span>Delete “{list.name}”? What's in it stays ranked.</span>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() =>
            void run(
              () => api.rankLists.remove(list.id),
              ({ undo }) => {
                deleted({ text: `${list.name} deleted`, token: undo, back: `${list.name} is back` });
                onDeleted();
              }
            )
          }
        >
          Yes, delete it
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => setMode('idle')}>
          Keep it
        </button>
      </p>
    );
  }
  return (
    <p className="actions board-list-actions">
      <button type="button" className="btn btn-quiet" onClick={() => setMode('rename')}>
        Rename
      </button>
      <button type="button" className="btn btn-quiet" onClick={() => setMode('delete')}>
        Delete list
      </button>
    </p>
  );
}

interface RankingBoardProps {
  kind: RankKindSlug;
  /** Characters can be ranked inside one show. */
  bySeries?: boolean;
  detail?: (target: RankTarget) => ReactNode;
}

/**
 * One ranking with its views (README §5): All-time, by show, by genre, your lists.
 * Every view is the one all-time order, so moving something here moves it everywhere.
 */
export function RankingBoard({ kind, bySeries = false, detail }: RankingBoardProps) {
  const [params, setParams] = useSearchParams();
  const slice = sliceFrom(params);
  const ranking = useRanking(kind, slice);
  const genres = useApi<Genre[]>(paths.genres());
  const shows = useApi<Series[]>(paths.series());
  const lists = useApi<RankList[]>(paths.rankLists(kind));
  const [newList, setNewList] = useState(false);
  const toast = useToast();
  const deleted = useDeletedToast();

  const usedGenres = new Set((shows.data ?? []).flatMap((s) => s.genres.map((g) => g.id)));
  const genreList = (genres.data ?? []).filter((g) => usedGenres.has(g.id));
  const showList = (shows.data ?? []).filter((s) => !bySeries || s.favorite_characters.length > 0);
  const list = slice.list ? lists.data?.find((l) => l.id === slice.list) : undefined;
  const title = slice.list
    ? (list?.name ?? 'Your list')
    : slice.genre
      ? (genres.data?.find((g) => g.id === slice.genre)?.name ?? 'Genre')
      : slice.series
        ? (shows.data?.find((s) => s.id === slice.series)?.title ?? 'Show')
        : 'All-time';
  const note = slice.list
    ? 'Your list, in all-time order'
    : slice.genre || slice.series
      ? 'Follows your all-time order'
      : '';

  const link = (target: RankSlice, label: ReactNode, key: string) => {
    const current = JSON.stringify(target) === JSON.stringify(slice);
    return (
      <Link
        key={key}
        to={{ search: sliceSearch(target, params) }}
        aria-current={current ? 'page' : undefined}
      >
        {label}
      </Link>
    );
  };

  // A list view's shelf also offers everything of this kind that isn't in the list yet.
  const all = useApi<Ranking>(paths.ranking(kind));
  const view = ranking.view.data;
  const members = new Set(view ? [...view.entries.map((e) => keyOf(e.target)), ...view.unranked.map(keyOf)] : []);
  const shelf: RankTarget[] = view
    ? slice.list
      ? [
          ...view.unranked,
          ...(all.data ? [...all.data.entries.map((e) => e.target), ...all.data.unranked] : []).filter(
            (t) => !members.has(keyOf(t))
          ),
        ]
      : view.unranked
    : [];

  // The row that just landed flashes once and scrolls into view, so you see where it went.
  const [landed, setLanded] = useState<string | null>(null);
  const landedTimer = useRef(0);
  const showLanded = useCallback((key: string) => {
    setLanded(key);
    window.clearTimeout(landedTimer.current);
    landedTimer.current = window.setTimeout(() => setLanded(null), 1700);
    requestAnimationFrame(() => {
      const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      document
        .querySelector<HTMLElement>(`.ranking [data-drag-key="${key}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
    });
  }, []);
  useEffect(() => () => window.clearTimeout(landedTimer.current), []);

  // Arriving from a show's or character's "Place it" link (?place=series-3): that card is brought
  // into view and focused, so Space picks it up or a drag starts right there.
  const wanted = params.get('place');
  const [pointedAt, setPointedAt] = useState<string | null>(null);
  const viewReady = Boolean(view);
  useEffect(() => {
    if (!wanted || !viewReady) return;
    const card = document.querySelector<HTMLElement>(`[data-rank-shelf] [data-drag-key="${CSS.escape(wanted)}"]`);
    if (card) {
      card.scrollIntoView({ block: 'center', inline: 'center' });
      card.focus({ preventScroll: true });
      setPointedAt(wanted);
    }
    const next = new URLSearchParams(params);
    next.delete('place');
    setParams(next, { replace: true });
  }, [wanted, viewReady, params, setParams]);

  /** Says where it landed, with Undo: back to its old place, or back to the shelf. */
  const confirmPlaced = (updated: Ranking | undefined, before: Placement | null) => {
    const target = before?.target;
    const at = target ? indexIn(updated, target) : null;
    if (!before || !target || at === null) return;
    showLanded(keyOf(target));
    const wasRanked = before.allTimeIndex !== null;
    toast(placedMessage(target.title, at + 1, note ? title : undefined), {
      label: 'Undo',
      undo: true,
      run: () => {
        void undoPlacement(before)
          .then(() => toast(wasRanked ? `${target.title} is back where it was` : `${target.title} is back on the shelf`))
          .catch((error: unknown) => toast(describeError(error)));
      },
    });
  };

  /** Puts `target` at `gap`. In a list view, something new joins the list first. */
  const drop = (target: RankTarget, gap: number) => {
    const join = slice.list && !members.has(keyOf(target)) ? slice.list : null;
    const rankedAllTime = all.data?.entries.some((e) => keyOf(e.target) === keyOf(target)) ?? false;
    // What Undo needs. Without the all-time order loaded we can't know where it was: no Undo then.
    const before: Placement | null = all.data
      ? { kind, target, allTimeIndex: indexIn(all.data, target), joined: join }
      : null;
    // The first thing in a list has no neighbours to sit between: it joins and keeps its all-time place.
    if (join && rankedAllTime && (view?.entries.length ?? 0) === 0) {
      void api.rankLists
        .addItem(join, { type: target.type, id: target.id })
        .then(async () => {
          await invalidate('/rank-lists/', '/rankings/');
          confirmPlaced(peek<Ranking>(paths.ranking(kind, slice)).data, before);
        })
        .catch((error: unknown) => toast(describeError(error)));
      return;
    }
    void ranking
      .placeAt(
        target,
        gap,
        join
          ? async () => {
              await api.rankLists.addItem(join, { type: target.type, id: target.id });
              void invalidate('/rank-lists/');
            }
          : undefined
      )
      .then((updated) => {
        if (updated) confirmPlaced(updated, before);
      });
  };

  const removeFromList = async (target: RankTarget) => {
    if (!slice.list) return;
    try {
      const { undo } = await api.rankLists.removeItem(slice.list, { type: target.type, id: target.id });
      await invalidate('/rank-lists/', '/rankings/');
      const from = list ? ` ${list.name}` : ' the list';
      deleted({ text: `${target.title} taken off${from}`, token: undo, back: `${target.title} is back on${from}` });
    } catch (error) {
      toast(describeError(error));
    }
  };

  /** Off the ranking and back to the shelf (it keeps its moments, score and lists). */
  const takeOffRanking = async (target: RankTarget) => {
    const token = await ranking.takeOff(target);
    if (token === undefined) return;
    deleted({
      text: `${target.title} taken off the ranking`,
      token: token ?? undefined,
      back: `${target.title} is back where it was`,
    });
  };

  // In your own list the × and the shelf take it off the list; everywhere else, off the ranking.
  const takeOff = (target: RankTarget) => void (slice.list ? removeFromList(target) : takeOffRanking(target));
  const takesOff = slice.list ? (list?.name ?? 'this list') : 'the ranking';

  const drag = useRankDrag({
    total: view?.entries.length ?? 0,
    onDrop: drop,
    onShelfDrop: takeOff,
    renderLifted: (target) => <LiftedCard target={target} />,
    disabled: ranking.busy,
  });

  return (
    <div className="board">
      <nav className="board-side" aria-label="Views of this ranking">
        {link({}, 'All-time', 'all')}
        {bySeries && showList.length > 0 && (
          <>
            <h3>By show</h3>
            {showList.map((s) => link({ series: s.id }, s.title, `s${s.id}`))}
          </>
        )}
        {genreList.length > 0 && (
          <>
            <h3>By genre</h3>
            {genreList.map((g) => link({ genre: g.id }, g.name, `g${g.id}`))}
          </>
        )}
        <h3>Your lists</h3>
        {(lists.data ?? []).map((l) =>
          link(
            { list: l.id },
            <>
              {l.name} <span className="dim num">{l.item_count}</span>
            </>,
            `l${l.id}`
          )
        )}
        <button type="button" className="board-new" onClick={() => setNewList(true)}>
          + New list
        </button>
      </nav>

      <section className="board-main" aria-labelledby="board-title">
        <h2 id="board-title" className="board-title">
          {title}
          {note && <span className="dim">{note}</span>}
        </h2>
        {list && (
          <ListActions
            key={list.id}
            list={list}
            onDeleted={() => setParams(new URLSearchParams(sliceSearch({}, params)), { replace: true })}
          />
        )}
        {ranking.error !== undefined && <ErrorState error={ranking.error} />}
        <Async resource={ranking.view}>
          {(current) => (
            <RankingList
              entries={current.entries}
              variant={kind === 'character' ? 'characters' : 'default'}
              drag={drag}
              busy={ranking.busy}
              isSlice={Boolean(slice.genre || slice.series || slice.list)}
              detail={detail}
              empty={
                shelf.length
                  ? 'Drag something here, or use Add to the end.'
                  : 'Nothing to rank here yet.'
              }
              landed={landed}
              onMove={(target, step) => void ranking.move(target, step)}
              onRemove={takeOff}
              removeFrom={slice.list ? 'this list' : 'the ranking'}
            />
          )}
        </Async>
      </section>
      {view && (
        <aside className="board-shelf" aria-label="Not ranked yet">
          <Shelf
            key={JSON.stringify(slice)}
            items={shelf}
            drag={drag}
            busy={ranking.busy}
            title={list ? `Add to ${list.name}` : undefined}
            detail={detail}
            takesOff={takesOff}
            pointedAt={pointedAt}
            onAddToEnd={(target) => drop(target, view.entries.length)}
          />
        </aside>
      )}
      {drag.overlay}
      {newList && <NewListDialog kind={kind} onClose={() => setNewList(false)} />}
    </div>
  );
}
