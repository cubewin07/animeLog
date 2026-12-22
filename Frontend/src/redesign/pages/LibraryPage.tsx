import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { paths } from "../api/endpoints";
import type { Moment, Ranking, Series, WatchSession } from "../api/types";
import {
  coverOf,
  episodeCounts,
  filterAndSortShows,
  LIBRARY_FILTERS,
  LIBRARY_SORTS,
  parseLibraryFilter,
  parseLibrarySort,
  progressOf,
  releasesOf,
  seasonLine,
  showScore,
  showStatus,
  statusCounts,
  statusOf,
  WATCHING,
  type LibraryFilter,
  type LibrarySort,
} from "../data/library";
import { matches } from "../data/find";
import { useApi } from "../data/useApi";
import { AddShowDialog } from "../titles/AddShowDialog";
import { FindBox } from "../ui/FindBox";
import { GeneratedCover } from "../ui/GeneratedCover";
import { Select } from "../ui/Select";
import { Async } from "../ui/states";
import { StatusDot } from "../ui/StatusDot";
import "./library.css";
import { SLOT, sized, useLazyBackground } from "../ui/images";
import { tidyMeta } from "../ui/metaText";

function countBySeries(moments: Moment[] | undefined) {
  const counts = new Map<number, number>();
  for (const moment of moments ?? [])
    counts.set(moment.series, (counts.get(moment.series) ?? 0) + 1);
  return counts;
}

function ShowCard({
  series,
  rank,
  moments,
}: {
  series: Series;
  rank: number | null;
  moments: number;
}) {
  const cover = coverOf(series);
  const score = showScore(series);
  const status = showStatus(series);
  const watching = releasesOf(series).find(
    (release) => statusOf(release) === WATCHING,
  );
  const { watched, total } = episodeCounts(series);
  const [ref, style] = useLazyBackground<HTMLSpanElement>(
    sized(cover, SLOT.wall),
  );

  const details = (
    /* Hover and keyboard focus reveal the details; on touch the card stays clean. */
    <span className="show-card-more" aria-hidden="true">
      <span className="show-card-stats">
        {score !== null && (
          <span>
            <b>{score}</b>score
          </span>
        )}
        {rank !== null && (
          <span>
            <b>#{rank}</b>all-time
          </span>
        )}
      </span>
      {series.genres.length > 0 && (
        <span>{series.genres.map((g) => g.name).join(" · ")}</span>
      )}
      <span>
        {moments
          ? `${moments} moment${moments === 1 ? "" : "s"} saved`
          : "No moments yet"}{" "}
        · <StatusDot status={status} />
      </span>
      {watching && (
        <span className="show-card-progress">
          <i style={{ width: `${progressOf(watching) * 100}%` }} />
        </span>
      )}
    </span>
  );

  return (
    <Link className="show-card" to={`/show/${series.id}`}>
      {cover ? (
        <span
          ref={ref}
          className="show-card-cover im"
          style={style}
          role="img"
          aria-label={`${series.title} cover`}
        >
          {details}
        </span>
      ) : (
        <GeneratedCover
          title={series.title}
          japaneseTitle={series.japanese_title}
          slot="wall"
          className="show-card-cover"
        >
          {details}
        </GeneratedCover>
      )}
      <b className="show-card-name">{series.title}</b>
      <span className="show-card-line num">
        <StatusDot status={status} />
        {"\u00a0· "}
        {tidyMeta(seasonLine(series))}
      </span>
      <span className="visually-hidden">
        {[
          score !== null && `Score ${score}`,
          rank !== null && `number ${rank} all-time`,
          total ? `${watched} of ${total} episodes` : null,
        ]
          .filter(Boolean)
          .join(", ")}
      </span>
    </Link>
  );
}

/** Library: a wall of covers with five status filters, counts and sort in the URL (DESIGN §5.5). */
export function LibraryPage() {
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const filter = parseLibraryFilter(params.get("status") ?? params.get("show"));
  const sort = parseLibrarySort(params.get("sort"));
  // The box owns its text and the URL follows: a box driven by the URL drops fast keystrokes.
  const [query, setQuery] = useState(() => params.get("q") ?? "");
  const shows = useApi<Series[]>(paths.series());
  const ranking = useApi<Ranking>(paths.ranking("anime"));
  const moments = useApi<Moment[]>(paths.moments());
  const sessions = useApi<WatchSession[]>(paths.finishedSessions());

  const ranks = useMemo(() => {
    const map = new Map<number, number>();
    for (const entry of ranking.data?.entries ?? []) {
      if (entry.target.type === "series") map.set(entry.target.id, entry.rank);
    }
    return map;
  }, [ranking.data]);
  const counts = useMemo(() => countBySeries(moments.data), [moments.data]);

  const setFilter = (nextFilter: LibraryFilter) => {
    const next = new URLSearchParams(params);
    next.delete("show");
    if (nextFilter === "all") next.delete("status");
    else next.set("status", nextFilter);
    setParams(next, { replace: true });
  };

  const setSort = (nextSort: LibrarySort) => {
    const next = new URLSearchParams(params);
    if (nextSort === "rank") next.delete("sort");
    else next.set("sort", nextSort);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if ((params.get("q") ?? "") === query) return;
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(params);
      if (query) next.set("q", query);
      else next.delete("q");
      setParams(next, { replace: true });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, params, setParams]);

  const dialogOpen = adding || params.get("add") === "1";

  const closeDialog = () => {
    setAdding(false);
    if (params.has("add")) {
      const next = new URLSearchParams(params);
      next.delete("add");
      setParams(next, { replace: true });
    }
  };

  return (
    <main className="page">
      <div className="page-head">
        <h1>Library</h1>
        <button type="button" className="btn" onClick={() => setAdding(true)}>
          + Add a show
        </button>
      </div>
      {dialogOpen && <AddShowDialog onClose={closeDialog} />}
      <Async
        resource={shows}
        empty={
          <>
            No shows in your library yet.{" "}
            <button
              type="button"
              className="link-btn"
              onClick={() => setAdding(true)}
            >
              Add your first show
            </button>
            .
          </>
        }
        isEmpty={(list) => list.length === 0}
      >
        {(list) => {
          const byStatus = statusCounts(list);
          const found = list.filter((s) =>
            matches(query, s.title, s.japanese_title),
          );
          const visible = filterAndSortShows(found, {
            filter,
            sort,
            ranks,
            sessions: sessions.data,
          });
          return (
            <>
              <div className="toolbar library-bar">
                <div className="segments" role="group" aria-label="Status">
                  {LIBRARY_FILTERS.map(({ key, label }) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={filter === key}
                      onClick={() => setFilter(key)}
                    >
                      {key === "all" ? (
                        label
                      ) : (
                        <StatusDot status={key} label={label} />
                      )}{" "}
                      <span className="dim num">{byStatus[key]}</span>
                    </button>
                  ))}
                </div>
                <div className="library-tools">
                  <FindBox label="Find a show" value={query} onChange={setQuery} />
                  <div className="library-sort">
                  <label className="dim" htmlFor="library-sort">
                    Sort
                  </label>
                  <Select
                    id="library-sort"
                    value={sort}
                    onChange={(next) => setSort(parseLibrarySort(next))}
                    searchable={false}
                    menuMinWidth={210}
                    align="end"
                    options={LIBRARY_SORTS.map((option) => ({
                      value: option.key,
                      label: option.label,
                      description:
                        option.key === "rank"
                          ? "Your all-time order"
                          : option.key === "score"
                            ? "Highest rated first"
                            : option.key === "recent"
                              ? "Most recent activity"
                              : "Alphabetical",
                    }))}
                  />
                  </div>
                </div>
              </div>
              {visible.length === 0 ? (
                <p className="empty">
                  {!query
                    ? "No shows with this status."
                    : found.length
                      ? `No shows with this status match “${query}”.`
                      : `No show matches “${query}”.`}{" "}
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() =>
                      query && !found.length ? setQuery("") : setFilter("all")
                    }
                  >
                    {query && !found.length ? "Clear the search" : "Show all statuses"}
                  </button>
                </p>
              ) : (
                <div className="wall">
                  {visible.map((series) => (
                    <ShowCard
                      key={series.id}
                      series={series}
                      rank={ranks.get(series.id) ?? null}
                      moments={counts.get(series.id) ?? 0}
                    />
                  ))}
                </div>
              )}
            </>
          );
        }}
      </Async>
    </main>
  );
}
