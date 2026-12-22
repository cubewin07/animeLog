import { useEffect, useRef, useState } from "react";
import type { SearchResults, SeriesDetail } from "../background/api";
import { buildSearchQueries, withoutSeries } from "../background/snapshot";
import type { DetectedShow, ResolvedShow } from "../shared/types";

interface WhichShowProps {
  captureId?: string;
  detected: DetectedShow | null;
  pendingItemId?: string;
  /** Off when the question comes up by itself, so 1–3 still pick a kind. */
  autoFocus?: boolean;
  onLinked: (resolved: ResolvedShow) => void;
  onCancel?: () => void;
}

/** The season's own name, when it says more than its number. */
function seasonNote(title: string, number: number, series: string): string | null {
  const own = withoutSeries(title, series);
  return own?.toLowerCase() === `season ${number}` ? null : own;
}

export function WhichShow({ captureId, detected, pendingItemId, autoFocus = true, onLinked, onCancel }: WhichShowProps) {
  const initialQueries = buildSearchQueries(detected);
  const [query, setQuery] = useState(initialQueries[0] || "");
  const [seriesMatches, setSeriesMatches] = useState<Array<{ id: number; title: string }>>([]);
  const [pickedSeries, setPickedSeries] = useState<SeriesDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Only the latest search may fill the list, and typing beats the search that starts by itself. */
  const latest = useRef(0);

  useEffect(() => {
    const mine = ++latest.current;
    async function runInitial() {
      if (!initialQueries.length) return;
      setLoading(true);
      for (const candidate of initialQueries) {
        try {
          const res = (await chrome.runtime.sendMessage({ type: "search-shows", query: candidate })) as {
            ok: boolean;
            results?: SearchResults;
            error?: string;
          };
          if (!res?.ok) {
            if (mine === latest.current) setError(res?.error || "Search failed");
            break;
          }
          const found = res?.results?.shows ?? res?.results?.series ?? [];
          if (mine === latest.current && found.length) {
            setQuery(candidate);
            setSeriesMatches(found);
            setLoading(false);
            return;
          }
        } catch {
          break;
        }
        if (mine !== latest.current) return;
      }
      if (mine === latest.current) setLoading(false);
    }
    void runInitial();
    return () => {
      latest.current++;
    };
  }, []);

  async function doSearch(q: string) {
    const mine = ++latest.current;
    setQuery(q);
    setPickedSeries(null);
    setError(null);
    if (q.trim().length < 2) {
      setSeriesMatches([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = (await chrome.runtime.sendMessage({ type: "search-shows", query: q.trim() })) as {
        ok: boolean;
        results?: SearchResults;
        error?: string;
      };
      if (mine !== latest.current) return;
      if (res?.ok) setSeriesMatches(res.results?.shows ?? res.results?.series ?? []);
      else setError(res?.error || "Search failed");
    } catch (err) {
      if (mine === latest.current) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }

  async function pickSeries(seriesId: number) {
    setLoading(true);
    setError(null);
    try {
      const res = (await chrome.runtime.sendMessage({ type: "get-series-detail", seriesId })) as {
        ok: boolean;
        series?: SeriesDetail;
        error?: string;
      };
      if (res?.ok && res.series) {
        setPickedSeries(res.series);
      } else {
        setError(res?.error || "Could not load seasons");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  async function linkTarget(target: {
    series: number;
    seriesTitle: string;
    season: number | null;
    seasonTitle: string | null;
    movie: number | null;
    movieTitle: string | null;
  }) {
    setLoading(true);
    setError(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: "link-show",
        captureId,
        detected,
        pendingItemId,
        ...target,
      })) as { ok: boolean; resolved?: ResolvedShow; error?: string };
      if (res?.ok && res.resolved) {
        onLinked(res.resolved);
      } else {
        setError(res?.error || "That didn’t link. Try again.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="banner" aria-label="Which show is this?">
      <p>
        <b>{pickedSeries ? pickedSeries.title : "Which show is this?"}</b>
      </p>
      {!pickedSeries ? (
        <>
          <input
            className="which-input"
            value={query}
            onChange={(e) => void doSearch(e.target.value)}
            placeholder="Search your library"
            autoFocus={autoFocus}
            aria-label="Search your library"
          />
          {loading && <span>Searching…</span>}
          {!loading && !error && query.trim().length >= 2 && seriesMatches.length === 0 && (
            <span>Nothing in your library matches. Try a shorter name.</span>
          )}
          {seriesMatches.length > 0 && (
            <ul className="which-list">
              {seriesMatches.map((s) => (
                <li key={s.id}>
                  <button type="button" className="which-item" onClick={() => void pickSeries(s.id)}>
                    {s.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <ul className="which-list">
          {pickedSeries.seasons.map((s) => (
            <li key={`s-${s.id}`}>
              <button
                type="button"
                className="which-item"
                onClick={() =>
                  void linkTarget({
                    series: pickedSeries.id,
                    seriesTitle: pickedSeries.title,
                    season: s.id,
                    seasonTitle: s.title || `Season ${s.season_number}`,
                    movie: null,
                    movieTitle: null,
                  })
                }
              >
                Season {s.season_number}
                <small>{seasonNote(s.title, s.season_number, pickedSeries.title)}</small>
              </button>
            </li>
          ))}
          {pickedSeries.movies.map((m) => (
            <li key={`m-${m.id}`}>
              <button
                type="button"
                className="which-item"
                onClick={() =>
                  void linkTarget({
                    series: pickedSeries.id,
                    seriesTitle: pickedSeries.title,
                    season: null,
                    seasonTitle: null,
                    movie: m.id,
                    movieTitle: m.title,
                  })
                }
              >
                {m.title} <small>Movie</small>
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              className="which-item"
              onClick={() =>
                void linkTarget({
                  series: pickedSeries.id,
                  seriesTitle: pickedSeries.title,
                  season: null,
                  seasonTitle: null,
                  movie: null,
                  movieTitle: null,
                })
              }
            >
              The whole series
            </button>
          </li>
        </ul>
      )}
      {error && <p className="is-missing">{error}</p>}
      <div className="banner-actions">
        {pickedSeries && (
          <button type="button" className="mini-btn" onClick={() => setPickedSeries(null)}>
            Back
          </button>
        )}
        {onCancel && (
          <button type="button" className="mini-btn" onClick={onCancel}>
            Not now
          </button>
        )}
      </div>
    </div>
  );
}
