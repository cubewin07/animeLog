import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Character, SearchResults, Series } from '../api/types';
import { unloggedMessage } from '../data/episodeLog';
import { inProgress } from '../data/library';
import { unlogSession, useLogEpisode, useStartWatching } from '../data/sessions';
import { peek } from '../data/store';
import { useApi } from '../data/useApi';
import { useMomentOpener } from '../moments/useMomentOpener';
import { SearchIcon } from '../ui/icons';
import { KindLabel } from '../ui/kinds';
import { ErrorState } from '../ui/states';
import { useToast } from '../ui/Toast';
import { captureTarget } from './captureContext';
import { highlight, toActions, toOptions, type SearchOption } from './searchModel';
import { isTyping } from '../ui/keys';
import './search.css';
import { SLOT, bg, sized } from '../ui/images';

const SHOW_ROUTE = /^\/show\/(\d+)(?:\/|$)/;
const CHARACTER_ROUTE = /^\/character\/(\d+)(?:\/|$)/;

function useDebounced(value: string, delay: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function Marked({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlight(text, query).map((part, i) =>
        part.match ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>
      )}
    </>
  );
}

/** Top-bar search (DESIGN §6 Search). `/` or ⌘K focuses it from anywhere. */
export function Search() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const { log } = useLogEpisode();
  const { start } = useStartWatching();
  const opener = useMomentOpener();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const term = useDebounced(query.trim(), 150);
  const shows = useApi<Series[]>(paths.series());
  const showMatch = SHOW_ROUTE.exec(pathname);
  const charMatch = CHARACTER_ROUTE.exec(pathname);
  const currentShow = useApi<Series>(showMatch ? paths.oneSeries(showMatch[1]) : null);
  const currentCharacter = useApi<Character>(charMatch ? paths.character(Number(charMatch[1])) : null);
  const results = useApi<SearchResults>(term ? paths.search(term) : null);
  const watching = useMemo(() => inProgress(shows.data ?? []), [shows.data]);
  const activeTarget = useMemo(
    () =>
      captureTarget(pathname, {
        seriesList: shows.data,
        currentShow: currentShow.data,
        currentCharacter: currentCharacter.data,
        characters: peek<Character[]>(paths.characters()).data,
      }),
    [pathname, shows.data, currentShow.data, currentCharacter.data]
  );
  const actions = useMemo(() => toActions(term, { watching, activeTarget }), [term, watching, activeTarget]);
  const options = useMemo(
    () => [...actions, ...(term && results.data ? toOptions(results.data) : [])],
    [actions, term, results.data]
  );
  const showing = open && (term.length > 0 || options.length > 0);
  const activeIndex = Math.min(active, Math.max(options.length - 1, 0));

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const commandK = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
      if (commandK || (event.key === '/' && !isTyping(event.target))) {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!showing) return;
    const onPointer = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [showing]);

  const runLogAction = async (
    action: Extract<NonNullable<SearchOption['action']>, { type: 'log' }>
  ) => {
    const logged = await log({
      season: action.seasonId,
      movie: action.movieId,
      episode_number: action.episodeNumber,
    });
    if (!logged) return;
    const what = logged.episode_number ? `Episode ${logged.episode_number}` : logged.release_title;
    toast(`${what} of ${logged.series_title} logged`, {
      label: 'Undo',
      undo: true,
      run: () => {
        void (async () => {
          try {
            await unlogSession(logged.id);
            toast(unloggedMessage(logged));
          } catch (error) {
            toast(describeError(error));
          }
        })();
      },
    });
  };

  const go = (option: SearchOption) => {
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
    if (option.action) {
      if (option.action.type === 'log') {
        void runLogAction(option.action);
      } else if (option.action.type === 'watch') {
        void start({
          season: option.action.seasonId,
          movie: option.action.movieId,
          episode_number: option.action.episodeNumber,
        });
      } else {
        opener.create({
          kind: option.action.kind,
          series: option.action.seriesId,
          seriesTitle: option.action.seriesTitle,
          season: option.action.seasonId ?? null,
          movie: option.action.movieId ?? null,
          episode: option.action.episodeNumber ?? null,
          who: option.action.who,
        });
      }
      return;
    }
    if (option.href) navigate(option.href);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!options.length) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((activeIndex + step + options.length) % options.length);
    } else if (event.key === 'Enter' && showing && options[activeIndex]) {
      event.preventDefault();
      go(options[activeIndex]);
    } else if (event.key === 'Escape') {
      if (query) {
        setQuery('');
      } else {
        inputRef.current?.blur();
      }
      setOpen(false);
    }
  };

  const optionId = (index: number) => `${listId}-${index}`;
  let lastGroup = '';

  return (
    <div className="topbar-search" ref={boxRef}>
      <SearchIcon className="search-icon" />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-label="Search or run an action"
        aria-expanded={showing}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showing && options.length ? optionId(activeIndex) : undefined}
        placeholder="Search shows, characters, lines…"
        autoComplete="off"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      <kbd aria-hidden="true">/</kbd>
      {showing && (
        <div className="search-results" id={listId} role="listbox" aria-label="Search results">
          {term.length > 0 && results.pending && options.length === 0 && <p className="search-note">Searching…</p>}
          {term.length > 0 && results.error !== undefined && !results.data && (
            <ErrorState error={results.error} onRetry={() => void results.reload()} />
          )}
          {term.length > 0 && results.data && options.length === 0 && (
            <p className="search-note">Nothing matches “{term}”</p>
          )}
          {options.map((option, index) => {
            const heading = option.group !== lastGroup ? option.group : null;
            lastGroup = option.group;
            return (
              <div key={option.id} role="presentation">
                {heading && (
                  <p className="search-group" role="presentation">
                    {heading}
                  </p>
                )}
                <div
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === activeIndex}
                  className="search-option"
                  onPointerMove={() => setActive(index)}
                  onClick={() => go(option)}
                >
                  {option.badge ? (
                    <span
                      className={`search-badge${
                        option.kind
                          ? ` is-${option.kind.toLowerCase()}`
                          : option.action?.type === 'watch'
                            ? ' is-watch'
                            : ''
                      }`}
                      aria-hidden="true"
                    >
                      {option.badge}
                    </span>
                  ) : option.image ? (
                    <span
                      className={`search-thumb is-${option.shape} im`}
                      style={bg(sized(option.image, SLOT.small))}
                      aria-hidden="true"
                    />
                  ) : (
                    <span className={`search-thumb is-${option.shape} hold`} aria-hidden="true" />
                  )}
                  <span className="search-text">
                    {option.kind && option.group !== 'Actions' && <KindLabel kind={option.kind} />}
                    <b>
                      <Marked text={option.title} query={term} />
                    </b>
                    <small>{option.detail}</small>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {opener.element}
    </div>
  );
}
