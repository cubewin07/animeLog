import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Character, Series } from '../api/types';
import {
  LOOKUP_GAP_MS,
  artProgress,
  missingArt,
  nextToLookUp,
  type ArtMatch,
  type ArtResult,
  type ArtTarget,
} from '../data/findArt';
import { invalidate } from '../data/store';
import { refreshAfterWrite } from '../data/refresh';
import { useApi } from '../data/useApi';
import { ErrorState, Loading } from '../ui/states';
import { GeneratedCover } from '../ui/GeneratedCover';
import { GeneratedPortrait } from '../ui/GeneratedPortrait';
import './findArt.css';
import { usePageTitle } from '../ui/usePageTitle';

async function lookUp(target: ArtTarget, signal: AbortSignal): Promise<ArtMatch | null> {
  if (target.kind === 'show') {
    const { results } = await api.lookup.anime(target.name, signal);
    const found = results.find((item) => item.cover_url);
    if (!found) return null;
    const subtitle = [found.japanese_title, found.format, found.total_episodes ? `${found.total_episodes} episodes` : null]
      .filter(Boolean)
      .join(' · ');
    return { title: found.title, subtitle: subtitle || null, imageUrl: found.cover_url };
  }
  const { results } = await api.lookup.character(target.name, signal);
  const found = results.find((item) => item.portrait_url);
  if (!found) return null;
  return { title: found.name, subtitle: found.name_kanji, imageUrl: found.portrait_url };
}

/** Settings → Find art: looks up pictures for shows and characters that have none, about one a second. Nothing is set without a click. */
export function FindArtPage() {
  usePageTitle('Find art');
  const shows = useApi<Series[]>(paths.series());
  const characters = useApi<Character[]>(paths.characters());
  const [results, setResults] = useState<Record<string, ArtResult | undefined>>({});
  const [running, setRunning] = useState(false);
  // The list is fixed once the data arrives, so a picture you use doesn't reorder it.
  const [targets, setTargets] = useState<ArtTarget[] | null>(null);
  const lastLookup = useRef(0);
  // The request in flight lives outside the effect: re-rendering for "Looking…" must not cancel it.
  const inflight = useRef<AbortController | null>(null);

  const ready = shows.data && characters.data;
  useEffect(() => {
    if (ready && targets === null) setTargets(missingArt(shows.data!, characters.data!));
  }, [ready, targets, shows.data, characters.data]);

  const next = useMemo(() => (targets ? nextToLookUp(targets, results) : null), [targets, results]);
  const busy = Object.values(results).some((result) => result?.state === 'looking');

  useEffect(() => () => inflight.current?.abort(), []);

  useEffect(() => {
    if (!running || !next || busy) return;
    const wait = Math.max(0, lastLookup.current + LOOKUP_GAP_MS - Date.now());
    const timer = window.setTimeout(() => {
      const controller = new AbortController();
      inflight.current = controller;
      lastLookup.current = Date.now();
      setResults((current) => ({ ...current, [next.key]: { state: 'looking' } }));
      lookUp(next, controller.signal)
        .then((match) =>
          setResults((current) => ({ ...current, [next.key]: match ? { state: 'found', match } : { state: 'none' } }))
        )
        .catch((error: unknown) => {
          setResults((current) => {
            const copy = { ...current };
            // Paused mid-lookup: the target goes back in the queue.
            if (controller.signal.aborted) delete copy[next.key];
            else copy[next.key] = { state: 'error', message: describeError(error) };
            return copy;
          });
        })
        .finally(() => {
          if (inflight.current === controller) inflight.current = null;
        });
    }, wait);
    return () => window.clearTimeout(timer);
  }, [running, next, busy]);

  useEffect(() => {
    if (running && targets && !next) setRunning(false);
  }, [running, targets, next]);

  const pause = () => {
    setRunning(false);
    inflight.current?.abort();
  };

  const use = async (target: ArtTarget, match: ArtMatch) => {
    setResults((current) => ({ ...current, [target.key]: { state: 'saving', match } }));
    try {
      const image = await api.images.importUrl(match.imageUrl, target.name);
      if (target.kind === 'show') await api.series.setCover(target.id, image.id);
      else await api.characters.setPortrait(target.id, image.id);
      setResults((current) => ({ ...current, [target.key]: { state: 'used' } }));
      void refreshAfterWrite('/series/', '/characters/', '/gallery/', '/sessions/', '/rankings/');
    } catch (error) {
      setResults((current) => ({ ...current, [target.key]: { state: 'error', message: describeError(error) } }));
    }
  };

  const skip = (target: ArtTarget) => setResults((current) => ({ ...current, [target.key]: { state: 'skipped' } }));
  const retry = (target: ArtTarget) =>
    setResults((current) => {
      const copy = { ...current };
      delete copy[target.key];
      return copy;
    });

  if (shows.error || characters.error) {
    return (
      <main className="page find-art">
        <h1>Find art</h1>
        <ErrorState
          error={shows.error ?? characters.error}
          onRetry={() => void invalidate('/series/', '/characters/')}
        />
      </main>
    );
  }
  if (!targets) {
    return (
      <main className="page find-art">
        <h1>Find art</h1>
        <Loading label="Loading your library" />
      </main>
    );
  }

  const { waiting, used } = artProgress(targets, results);
  const startLabel =
    waiting === targets.length ? `Look up ${waiting}` : waiting > 0 ? `Resume (${waiting} left)` : 'All looked up';

  return (
    <main className="page find-art">
      <p className="find-art-back">
        <Link to="/settings">‹ Settings</Link>
      </p>
      <h1>Find art</h1>
      {targets.length === 0 ? (
        <p className="dim">Every show has a cover and every character has a portrait.</p>
      ) : (
        <>
          <p className="dim find-art-lead">
            {targets.length} without a picture. Each one is looked up on MyAnimeList, about one a second. Nothing is
            set until you choose <b>Use this</b>.
          </p>
          <div className="actions find-art-controls">
            {running ? (
              <button type="button" className="btn" onClick={pause}>
                Pause
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={waiting === 0}
                onClick={() => setRunning(true)}
              >
                {startLabel}
              </button>
            )}
            <p className="dim num" role="status">
              {used > 0 ? `${used} picture${used === 1 ? '' : 's'} added` : ''}
            </p>
          </div>
          <ol className="find-art-list">
            {targets.map((target) => (
              <ArtRow
                key={target.key}
                target={target}
                result={results[target.key]}
                running={running}
                onUse={use}
                onSkip={skip}
                onRetry={retry}
              />
            ))}
          </ol>
        </>
      )}
    </main>
  );
}

function ArtRow({
  target,
  result,
  running,
  onUse,
  onSkip,
  onRetry,
}: {
  target: ArtTarget;
  result: ArtResult | undefined;
  /** Looking things up now: a row with no answer yet says it is waiting its turn. */
  running: boolean;
  onUse: (target: ArtTarget, match: ArtMatch) => void;
  onSkip: (target: ArtTarget) => void;
  onRetry: (target: ArtTarget) => void;
}) {
  const match = result?.state === 'found' || result?.state === 'saving' ? result.match : null;
  const saving = result?.state === 'saving';
  const href = target.kind === 'show' ? `/show/${target.id}` : `/character/${target.id}`;
  return (
    <li className="find-art-row">
      <div className="find-art-target">
        <span className="find-art-thumb">
          {target.kind === 'show' ? (
            <GeneratedCover title={target.name} japaneseTitle={target.japaneseTitle} slot="compact" decorative />
          ) : (
            <GeneratedPortrait name={target.name} showTitle={target.seriesTitle} decorative />
          )}
        </span>
        <span className="find-art-name">
          <span className="find-art-kind dim">{target.kind === 'show' ? 'Show' : 'Character'}</span>
          <Link to={href}>{target.name}</Link>
          {target.seriesTitle && <span className="dim">{target.seriesTitle}</span>}
        </span>
      </div>
      <div className="find-art-result">
        {match && (
          <div className="find-art-match">
            <img
              className={`find-art-image ${target.kind === 'show' ? 'is-cover' : 'is-portrait'}`}
              src={match.imageUrl}
              alt={`${match.title} on MyAnimeList`}
              loading="lazy"
            />
            <div>
              <b>{match.title}</b>
              {match.subtitle && <p className="dim">{match.subtitle}</p>}
              <div className="actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saving}
                  onClick={() => onUse(target, match)}
                >
                  {saving ? 'Saving…' : 'Use this'}
                </button>
                <button type="button" className="btn btn-quiet" disabled={saving} onClick={() => onSkip(target)}>
                  Skip
                </button>
              </div>
            </div>
          </div>
        )}
        {!result && running && <span className="dim">Waiting</span>}
        {result?.state === 'looking' && <span className="dim">Looking…</span>}
        {result?.state === 'none' && <span className="dim">Nothing found on MyAnimeList</span>}
        {result?.state === 'skipped' && <span className="dim">Skipped</span>}
        {result?.state === 'used' && <span>Added</span>}
        {result?.state === 'error' && (
          <span className="field-error">
            {result.message}{' '}
            <button type="button" className="btn btn-quiet" onClick={() => onRetry(target)}>
              Try again
            </button>
          </span>
        )}
      </div>
    </li>
  );
}
