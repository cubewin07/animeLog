import { GeneratedPortrait } from '../ui/GeneratedPortrait';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Genre, RankKindSlug, RankList, RankSlice, RankTarget, Ranking, Series } from '../api/types';
import { useRanking } from '../data/rankings';
import { invalidate } from '../data/store';
import { useDeletedToast } from '../data/useUndo';
import { useApi } from '../data/useApi';
import { Dialog } from '../ui/Dialog';
import { GeneratedCover } from '../ui/GeneratedCover';
import { keyOf, RankingList, UnrankedList } from '../ui/RankingList';
import { Async, ErrorState } from '../ui/states';
import { useToast } from '../ui/Toast';
import './board.css';
import { SLOT, bg, sized } from '../ui/images';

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

/** Everything of this kind that isn't in the list yet, each with Add. */
function AddToList({ kind, list, members }: { kind: RankKindSlug; list: RankList; members: Set<string> }) {
  const toast = useToast();
  const all = useApi<Ranking>(paths.ranking(kind));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const add = async (target: RankTarget) => {
    setBusy(true);
    try {
      await api.rankLists.addItem(list.id, { type: target.type, id: target.id });
      await invalidate('/rank-lists/', '/rankings/');
    } catch (error) {
      toast(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const candidates = all.data
    ? [...all.data.entries.map((e) => e.target), ...all.data.unranked].filter((t) => !members.has(keyOf(t)))
    : [];

  return (
    <section>
      <h2>
        <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Done adding' : `Add to ${list.name}`}
        </button>
      </h2>
      {open &&
        (candidates.length ? (
          <ul className="unranked">
            {candidates.map((target) => (
              <li key={keyOf(target)} className="unranked-row">
                <span className="unranked-item">
                  {target.image_url ? (
                    <span
                      className="board-thumb im"
                      style={bg(sized(target.image_url, SLOT.thumb))}
                      aria-hidden="true"
                    />
                  ) : target.type !== 'character' && target.type !== 'moment' ? (
                    <GeneratedCover title={target.title} slot="compact" className="board-thumb" decorative />
                  ) : target.type === 'character' ? (
                    <GeneratedPortrait
                      name={target.title}
                      showTitle={target.subtitle}
                      className="board-thumb"
                      decorative
                    />
                  ) : (
                    <span className="board-thumb hold" aria-hidden="true" />
                  )}
                  <span className="rank-text">
                    <b>{target.title}</b>
                    {target.subtitle && <small>{target.subtitle}</small>}
                  </span>
                </span>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  aria-label={`Add ${target.title}`}
                  onClick={() => void add(target)}
                >
                  Add
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Everything is already in this list.</p>
        ))}
    </section>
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
  const [placing, setPlacing] = useState<RankTarget | null>(null);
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
        onClick={() => setPlacing(null)}
      >
        {label}
      </Link>
    );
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
          {(view) => {
            const members = new Set([...view.entries.map((e) => keyOf(e.target)), ...view.unranked.map(keyOf)]);
            return (
              <>
                {placing && (
                  <p className="board-placing">
                    Placing {placing.title}. Choose a slot.{' '}
                    <button type="button" className="btn btn-quiet" onClick={() => setPlacing(null)}>
                      Cancel
                    </button>
                  </p>
                )}
                {view.entries.length === 0 && !placing && <p className="empty">Nothing ranked here yet.</p>}
                <RankingList
                  entries={view.entries}
                  variant={kind === 'character' ? 'characters' : 'default'}
                  placing={placing}
                  busy={ranking.busy}
                  isSlice={Boolean(slice.genre || slice.series || slice.list)}
                  detail={detail}
                  onPlaceAt={(index) => {
                    if (placing) void ranking.place(placing, { index });
                    setPlacing(null);
                  }}
                  onMove={(target, step) => void ranking.move(target, step)}
                  onDrop={(target, place) => void ranking.place(target, place)}
                  onRemove={slice.list ? (target) => void removeFromList(target) : undefined}
                />
                {view.unranked.length > 0 && <h2>Not ranked yet</h2>}
                <UnrankedList
                  items={view.unranked}
                  placing={placing}
                  busy={ranking.busy}
                  onPlace={(target) => {
                    if (target && view.entries.length === 0) {
                      void ranking.place(target, {});
                      return;
                    }
                    setPlacing(target);
                  }}
                />
                {list && <AddToList kind={kind} list={list} members={members} />}
              </>
            );
          }}
        </Async>
      </section>
      {newList && <NewListDialog kind={kind} onClose={() => setNewList(false)} />}
    </div>
  );
}
