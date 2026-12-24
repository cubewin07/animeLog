import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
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
import { GeneratedCover } from '../ui/GeneratedCover';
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

/**
 * Search and actions (DESIGN §5.9): a field-shaped button in the top bar opens a centred dialog.
 * `/` or ⌘K opens it from anywhere; Esc clears what you typed, then closes.
 */
export function Search() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const { log } = useLogEpisode();
  const { start } = useStartWatching();
  const opener = useMomentOpener();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const keyboardMove = useRef(false);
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
  // Actions are worked out here, so they follow every key; only what the server finds waits for a pause.
  const typed = query.trim();
  const actions = useMemo(() => toActions(typed, { watching, activeTarget }), [typed, watching, activeTarget]);
  const options = useMemo(
    () => [...actions, ...(term && results.data ? toOptions(results.data) : [])],
    [actions, term, results.data]
  );
  const showing = open && options.length > 0;
  const activeIndex = Math.min(active, Math.max(options.length - 1, 0));

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
    setActive(0);
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const commandK = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
      if (commandK || (event.key === '/' && !isTyping(event.target))) {
        event.preventDefault();
        setOpen(true);
        // Already open: select what's typed, so the next keys replace it.
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Open as a modal: focus goes to the field, and back to where it was on close.
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    inputRef.current?.focus();
    const onCancel = (event: Event) => {
      event.preventDefault();
      close();
    };
    dialog.addEventListener('cancel', onCancel);
    return () => {
      dialog.removeEventListener('cancel', onCancel);
      if (dialog.open) dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [open, close]);

  // Arrow keys keep the active row in view.
  useEffect(() => {
    if (!keyboardMove.current) return;
    keyboardMove.current = false;
    document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, listId]);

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
    close();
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

  // Found shows and notes lag the typing by a moment: until they catch up, Enter would open an answer to something else.
  const settled = term === typed;

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!options.length) return;
      event.preventDefault();
      keyboardMove.current = true;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((activeIndex + step + options.length) % options.length);
    } else if (event.key === 'Enter' && showing && options[activeIndex]) {
      event.preventDefault();
      if (settled || activeIndex < actions.length) go(options[activeIndex]);
    } else if (event.key === 'Escape') {
      // The first Esc clears the field; with nothing typed it closes.
      event.preventDefault();
      if (query) {
        setQuery('');
        setActive(0);
      } else {
        close();
      }
    }
  };

  const optionId = (index: number) => `${listId}-${index}`;
  let lastGroup = '';

  return (
    <div className="topbar-search">
      <button
        type="button"
        className="search-trigger"
        aria-haspopup="dialog"
        aria-keyshortcuts="/ Meta+K Control+K"
        onClick={() => setOpen(true)}
      >
        <SearchIcon className="search-icon" />
        <span className="search-trigger-text">Search shows, characters, lines…</span>
        <kbd aria-hidden="true">/</kbd>
      </button>
      {open && (
        <dialog
          ref={dialogRef}
          className="palette"
          aria-label="Search and actions"
          onMouseDown={(event) => {
            // A press on the backdrop lands on the <dialog> itself.
            if (event.target === event.currentTarget) close();
          }}
        >
          <div className="palette-head">
            <SearchIcon className="search-icon" />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-label="Search or run an action"
              aria-expanded={showing}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={showing ? optionId(activeIndex) : undefined}
              placeholder="Search or run an action"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
            />
            <button type="button" className="palette-close" onClick={close}>
              <span className="palette-esc">
                <span className="visually-hidden">Close </span>
                <kbd>Esc</kbd>
              </span>
              <span className="palette-cancel">Cancel</span>
            </button>
          </div>
          <div className="palette-results" id={listId} role="listbox" aria-label="Search results">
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
                    ) : option.group === 'Shows' ? (
                      <GeneratedCover title={option.title} slot="compact" className="search-thumb is-cover" decorative />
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
            {term.length > 0 && results.pending && (
              <p className="search-note" aria-live="polite">
                Searching…
              </p>
            )}
          </div>
          <p className="palette-keys" aria-hidden="true">
            <span>
              <kbd>↑</kbd> <kbd>↓</kbd> move
            </span>
            <span>
              <kbd>↵</kbd> run or open
            </span>
            <span>
              On any page: <kbd>S</kbd> scene · <kbd>L</kbd> line · <kbd>C</kbd> character moment
            </span>
          </p>
        </dialog>
      )}
      {opener.element}
    </div>
  );
}
