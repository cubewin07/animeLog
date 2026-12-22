import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { paths } from '../api/endpoints';
import type { SearchResults } from '../api/types';
import { useApi } from '../data/useApi';
import { SearchIcon } from '../ui/icons';
import { KindLabel } from '../ui/kinds';
import { ErrorState } from '../ui/states';
import { highlight, toOptions, type SearchOption } from './searchModel';
import { isTyping } from '../ui/keys';
import './search.css';
import { SLOT, bg, sized } from '../ui/images';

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
  const navigate = useNavigate();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const term = useDebounced(query.trim(), 150);
  const results = useApi<SearchResults>(term ? paths.search(term) : null);
  const options = useMemo(() => (results.data ? toOptions(results.data) : []), [results.data]);
  const showing = open && term.length > 0;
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

  const go = (option: SearchOption) => {
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
    navigate(option.href);
  };

  // The list lags the typing by a moment: until it catches up, Enter would open an answer to something else.
  const settled = term === query.trim();

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!options.length) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((activeIndex + step + options.length) % options.length);
    } else if (event.key === 'Enter' && showing && settled && options[activeIndex]) {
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
        aria-label="Search shows, characters, moments and notes"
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
          {results.pending && <p className="search-note">Searching…</p>}
          {results.error !== undefined && !results.data && (
            <ErrorState error={results.error} onRetry={() => void results.reload()} />
          )}
          {results.data && options.length === 0 && <p className="search-note">Nothing matches “{term}”</p>}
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
                  {option.image ? (
                    <span
                      className={`search-thumb is-${option.shape} im`}
                      style={bg(sized(option.image, SLOT.small))}
                      aria-hidden="true"
                    />
                  ) : (
                    <span className={`search-thumb is-${option.shape} hold`} aria-hidden="true" />
                  )}
                  <span className="search-text">
                    {option.kind && <KindLabel kind={option.kind} />}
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
    </div>
  );
}
