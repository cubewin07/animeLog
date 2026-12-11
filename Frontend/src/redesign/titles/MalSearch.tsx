import { useRef, useState } from 'react';
import { api } from '../api/endpoints';
import { ApiError, describeError } from '../api/http';
import type { AnimeLookup } from '../api/types';
import { GeneratedCover } from '../ui/GeneratedCover';

type State =
  | { phase: 'idle' }
  | { phase: 'searching' }
  | { phase: 'done'; query: string; results: AnimeLookup[] }
  | { phase: 'failed'; message: string };

/** MyAnimeList is reached through Jikan, which is often slow or busy; say so in plain words. */
export function lookupError(error: unknown): string {
  if (error instanceof ApiError && error.status === 429)
    return 'MyAnimeList is busy right now. Wait a moment and search again.';
  if (error instanceof ApiError && (error.status === 502 || error.status === 504))
    return 'MyAnimeList didn’t answer. Search again in a moment, or fill it in yourself.';
  return describeError(error);
}

function lengthOf(found: AnimeLookup) {
  if (found.media_type === 'movie') return found.total_minutes ? `Movie · ${found.total_minutes} min` : 'Movie';
  const format = found.format === 'TV' || !found.format ? 'TV' : found.format;
  return found.total_episodes ? `${format} · ${found.total_episodes} episodes` : format;
}

/**
 * Search MyAnimeList and pick the right entry. Nothing is guessed: you type,
 * press Search, and choose from the list (or skip it and fill the form yourself).
 */
export function MalSearch({
  initialQuery = '',
  onPick,
  label = 'Find it on MyAnimeList',
}: {
  initialQuery?: string;
  onPick: (found: AnimeLookup) => void;
  label?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [state, setState] = useState<State>({ phase: 'idle' });
  const pending = useRef<AbortController | null>(null);

  const search = async () => {
    const q = query.trim();
    if (!q) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setState({ phase: 'searching' });
    try {
      const { results } = await api.lookup.anime(q, controller.signal);
      if (!controller.signal.aborted) setState({ phase: 'done', query: q, results });
    } catch (error) {
      if (!controller.signal.aborted) setState({ phase: 'failed', message: lookupError(error) });
    }
  };

  return (
    <div className="mal">
      <form
        className="mal-form"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          void search();
        }}
      >
        <label className="label" htmlFor="mal-query">
          {label}
        </label>
        <div className="mal-row">
          <input
            id="mal-query"
            className="field"
            value={query}
            placeholder="Title in English or Japanese"
            autoComplete="off"
            onChange={(event) => setQuery(event.target.value)}
          />
          <button type="submit" className="btn" disabled={!query.trim() || state.phase === 'searching'}>
            {state.phase === 'searching' ? 'Searching…' : 'Search'}
          </button>
        </div>
      </form>

      {state.phase === 'failed' && (
        <p className="field-error" role="alert">
          {state.message}
        </p>
      )}
      {state.phase === 'done' && state.results.length === 0 && (
        <p className="dim">Nothing on MyAnimeList for “{state.query}”.</p>
      )}
      {state.phase === 'done' && state.results.length > 0 && (
        <ul className="mal-results" aria-label="MyAnimeList results">
          {state.results.map((found, i) => (
            <li key={`${found.source_id ?? i}`}>
              <button type="button" className="mal-result" onClick={() => onPick(found)}>
                {found.cover_url ? (
                  <span className="mal-cover im" style={{ backgroundImage: `url(${found.cover_url})` }} />
                ) : (
                  <GeneratedCover
                    title={found.title}
                    japaneseTitle={found.japanese_title}
                    slot="compact"
                    className="mal-cover"
                    decorative
                  />
                )}
                <span className="mal-text">
                  <b>{found.title}</b>
                  {found.japanese_title && (
                    <span className="dim" lang="ja">
                      {found.japanese_title}
                    </span>
                  )}
                  <span className="dim num">
                    {lengthOf(found)}
                    {found.status ? ` · ${found.status}` : ''}
                  </span>
                </span>
                <span className="mal-use">Use this</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
