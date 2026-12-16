import { GeneratedPortrait } from "../ui/GeneratedPortrait";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, paths } from "../api/endpoints";
import { describeError } from "../api/http";
import type { JournalEntry, JournalPageResponse } from "../api/types";
import {
  JOURNAL_FILTERS,
  buildJournalParams,
  groupEntriesByMonth,
  journalRowMeta,
  parseJournalParams,
  type JournalFilterKind,
} from "../data/journal";
import { useApi } from "../data/useApi";
import { journalKindLabel } from "../data/watching";
import { GeneratedCover } from "../ui/GeneratedCover";
import { SLOT, bg, sized } from "../ui/images";
import { ErrorState, Loading } from "../ui/states";
import { JournalReadDialog } from "./JournalReadDialog";
import "./journal.css";
import { tidyMeta } from "../ui/metaText";

const PAGE_SIZE = 50;

function EntryThumb({ entry }: { entry: JournalEntry }) {
  if (entry.kind === "character") {
    const portrait = entry.character?.image_url ?? null;
    return portrait ? (
      <span
        className="journal-thumb is-portrait im"
        style={bg(sized(portrait, SLOT.small))}
        aria-hidden="true"
      />
    ) : (
      <GeneratedPortrait
        name={entry.character?.name ?? entry.series.title}
        showTitle={entry.series.title}
        className="journal-thumb is-portrait"
        decorative
      />
    );
  }

  const cover = entry.series.cover_url;
  if (cover) {
    return (
      <span
        className="journal-thumb im"
        style={bg(sized(cover, SLOT.small))}
        aria-hidden="true"
      />
    );
  }

  return (
    <span className="journal-thumb">
      <GeneratedCover
        title={entry.series.title}
        japaneseTitle={entry.series.japanese_title}
        slot="compact"
        decorative
      />
    </span>
  );
}

/** Journal: unified timeline of episode thoughts, lessons, moment whys, characters, and rewatches. */
export function JournalPage() {
  const [params, setParams] = useSearchParams();
  const { kind, q, read } = parseJournalParams(params);
  const [draftQ, setDraftQ] = useState(q);
  const [syncedQ, setSyncedQ] = useState(q);

  if (syncedQ !== q) {
    setSyncedQ(q);
    setDraftQ(q);
  }

  const updateQuery = (next: {
    kind?: JournalFilterKind;
    q?: string;
    read?: string | null;
  }) => {
    setParams(buildJournalParams(next, params), { replace: true });
  };

  useEffect(() => {
    if (draftQ.trim() === q.trim()) return;
    const timer = window.setTimeout(() => {
      setParams(buildJournalParams({ q: draftQ }, params), { replace: true });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [draftQ, q, params, setParams]);

  const queryKey = `${kind}|${q.trim()}`;
  const firstPage = useApi<JournalPageResponse>(
    paths.journal({
      kind: kind === "all" ? undefined : kind,
      q: q.trim() || undefined,
      limit: PAGE_SIZE,
      offset: 0,
    }),
  );

  const [extra, setExtra] = useState<{
    key: string;
    items: JournalEntry[];
    loading: boolean;
    error: string | null;
  }>({ key: queryKey, items: [], loading: false, error: null });

  const extraItems = useMemo(
    () => (extra.key === queryKey ? extra.items : []),
    [extra.key, extra.items, queryKey],
  );

  const entries = useMemo(() => {
    const base = firstPage.data?.results ?? [];
    if (extraItems.length === 0) return base;
    const seen = new Set(base.map((entry) => entry.id));
    return [...base, ...extraItems.filter((entry) => !seen.has(entry.id))];
  }, [firstPage.data, extraItems]);

  const totalCount = firstPage.data?.count ?? 0;
  const hasMore = entries.length < totalCount;
  const groups = useMemo(() => groupEntriesByMonth(entries), [entries]);
  const isFiltered = kind !== "all" || q.trim().length > 0;
  const readIndex = read ? entries.findIndex((entry) => entry.id === read) : -1;

  const loadEarlier = async () => {
    const currentExtra = extra.key === queryKey ? extra.items : [];
    const offset = (firstPage.data?.results.length ?? 0) + currentExtra.length;
    setExtra({
      key: queryKey,
      items: currentExtra,
      loading: true,
      error: null,
    });
    try {
      const page = await api.journal.list({
        kind: kind === "all" ? undefined : kind,
        q: q.trim() || undefined,
        limit: PAGE_SIZE,
        offset,
      });
      setExtra((prev) => {
        const base = prev.key === queryKey ? prev.items : [];
        return {
          key: queryKey,
          items: [...base, ...page.results],
          loading: false,
          error: null,
        };
      });
    } catch (error) {
      setExtra((prev) => ({
        key: queryKey,
        items: prev.key === queryKey ? prev.items : [],
        loading: false,
        error: describeError(error),
      }));
    }
  };

  return (
    <main className="page">
      <div className="journal-head">
        <h1>Journal</h1>
        {firstPage.data && (
          <p className="journal-count num">
            Everything you wrote · {totalCount}{" "}
            {totalCount === 1 ? "entry" : "entries"}
          </p>
        )}
      </div>

      <div className="journal-toolbar">
        <div className="journal-kinds" role="group" aria-label="Kind">
          {JOURNAL_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              className="journal-kind-tab"
              aria-pressed={kind === f.key}
              onClick={() => updateQuery({ kind: f.key })}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="journal-tools">
          <label className="journal-search">
            <span className="visually-hidden">Search your journal</span>
            <input
              type="search"
              placeholder="Search your words"
              value={draftQ}
              onChange={(event) => setDraftQ(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn"
            disabled={entries.length === 0}
            onClick={() => {
              if (entries[0]) updateQuery({ read: entries[0].id });
            }}
          >
            Read mode
          </button>
        </div>
      </div>

      {firstPage.pending ? (
        <Loading label="Loading journal" />
      ) : firstPage.data === undefined ? (
        <ErrorState
          error={firstPage.error}
          onRetry={() => void firstPage.reload()}
        />
      ) : (
        <>
          {firstPage.error !== undefined && (
            <ErrorState
              error={firstPage.error}
              onRetry={() => void firstPage.reload()}
            />
          )}
          {entries.length === 0 ? (
            isFiltered ? (
              <div className="journal-empty">
                <p className="empty">No entries match this filter.</p>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setDraftQ("");
                    setParams(new URLSearchParams(), { replace: true });
                  }}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <p className="empty">
                Nothing written yet. Log an episode or save a moment to start
                your journal.
              </p>
            )
          ) : (
            <div className="journal-timeline">
              {groups.map((group) => (
                <section key={group.key} className="journal-group">
                  <h2 className="journal-month">{group.label}</h2>
                  <ol className="journal-list">
                    {group.entries.map((entry) => {
                      const { label, tone } = journalKindLabel(entry);
                      return (
                        <li key={entry.id} className="journal-item">
                          <button
                            type="button"
                            className="journal-row"
                            data-entry-id={entry.id}
                            onClick={() => updateQuery({ read: entry.id })}
                          >
                            <EntryThumb entry={entry} />
                            <div className="journal-body">
                              <span className={`journal-kind is-${tone}`}>
                                {label}
                              </span>
                              <p className="journal-text">{entry.text}</p>
                              <span className="journal-meta num">
                                {tidyMeta(journalRowMeta(entry, { withinMonth: true }))}
                              </span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              ))}
              {extra.key === queryKey && extra.error && (
                <ErrorState
                  error={extra.error}
                  onRetry={() => void loadEarlier()}
                />
              )}
              {hasMore && (
                <div className="journal-more">
                  <button
                    type="button"
                    className="btn"
                    disabled={extra.key === queryKey && extra.loading}
                    onClick={() => void loadEarlier()}
                  >
                    {extra.key === queryKey && extra.loading
                      ? "Loading…"
                      : "Load earlier entries"}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {readIndex >= 0 && (
        <JournalReadDialog
          entries={entries}
          index={readIndex}
          onSelect={(id) => updateQuery({ read: id })}
          onClose={() => updateQuery({ read: null })}
        />
      )}
    </main>
  );
}
