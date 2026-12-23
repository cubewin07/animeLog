import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, paths } from "../api/endpoints";
import { describeError } from "../api/http";
import type {
  Moment,
  Ranking,
  RankList,
  RankTarget,
  Series,
} from "../api/types";
import { coverOf, releaseOf, type Release } from "../data/library";
import { useRanking } from "../data/rankings";
import { formatWatchDate } from "../data/rewatches";
import { invalidate } from "../data/store";
import { refreshAfterWrite } from "../data/refresh";
import { useApi } from "../data/useApi";
import { CoverPicker } from "../gallery/CoverPicker";
import { GeneratedCover } from "../ui/GeneratedCover";
import { LiftedCard, Shelf } from "../rankings/Shelf";
import { RankingList } from "../ui/RankingList";
import { useRankDrag } from "../ui/useRankDrag";
import { TintedHero } from "../ui/TintedHero";
import { Checkbox } from "../ui/Toggle";
import { Async, ErrorState } from "../ui/states";
import { LetterFromStart } from "../ui/Letter";
import { QuestionButton } from "../ui/QuestionButton";
import { shareFinaleCard } from "../ui/shareCard";
import { useToast } from "../ui/Toast";
import { SLOT, bg, sized } from "../ui/images";
import "./finished.css";
import { tidyMeta } from "../ui/metaText";

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** "Place it all-time": drag the finished show from a one-card shelf into your ranking. */
function AllTimePlace({ series }: { series: Series }) {
  const ranking = useRanking("anime");
  const view = ranking.view.data;
  const drag = useRankDrag({
    total: view?.entries.length ?? 0,
    onDrop: (target, gap) => void ranking.placeAt(target, gap),
    renderLifted: (target) => <LiftedCard target={target} />,
    disabled: ranking.busy,
  });
  return (
    <>
      {ranking.error !== undefined && <ErrorState error={ranking.error} />}
      <Async resource={ranking.view}>
        {(current) => {
          const placed = current.entries.find(
            (entry) =>
              entry.target.type === "series" && entry.target.id === series.id,
          );
          const waiting: RankTarget | undefined = current.unranked.find(
            (t) => t.type === "series" && t.id === series.id,
          );
          return (
            <div className="finale-rank-board">
              {!placed && waiting && (
                <Shelf
                  items={[waiting]}
                  drag={drag}
                  busy={ranking.busy}
                  title="Where does it go?"
                  onAddToEnd={(target) =>
                    void ranking.placeAt(target, current.entries.length)
                  }
                />
              )}
              <div>
                {placed && (
                  <p className="dim finale-rank-hint">
                    {placed.rank === 1
                      ? "It's your all-time favourite."
                      : `It's number ${placed.rank} of ${current.entries.length}.`}{" "}
                    Drag it, or move it with ↑ and ↓.
                  </p>
                )}
                <RankingList
                  entries={current.entries}
                  drag={drag}
                  busy={ranking.busy}
                  empty="Drag it here to start your ranking."
                  onMove={(target, step) => void ranking.move(target, step)}
                />
              </div>
            </div>
          );
        }}
      </Async>
      {drag.overlay}
    </>
  );
}

function ListCheck({ list, series }: { list: RankList; series: Series }) {
  const toast = useToast();
  const slice = useApi<Ranking>(paths.ranking("anime", { list: list.id }));
  const [busy, setBusy] = useState(false);
  const target = { type: "series" as const, id: series.id };
  const isIn = (view: Ranking) =>
    [...view.entries.map((e) => e.target), ...view.unranked].some(
      (t) => t.type === "series" && t.id === series.id,
    );
  const checked = slice.data ? isIn(slice.data) : false;

  const toggle = async () => {
    setBusy(true);
    try {
      if (checked) await api.rankLists.removeItem(list.id, target);
      else await api.rankLists.addItem(list.id, target);
      await invalidate("/rankings/", "/rank-lists/");
    } catch (error) {
      toast(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Checkbox
      className="check"
      checked={checked}
      disabled={busy || !slice.data}
      onChange={() => void toggle()}
      label={list.name}
    />
  );
}

/** Full-screen tinted finale: cover picker, 1–10 score, lesson, all-time place, and lists (DESIGN §4, §5.4). */
export function FinishedShow({
  series,
  release,
}: {
  series: Series;
  release: Release;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const own = releaseOf(release);
  const cover = coverOf(series, release);
  const [lesson, setLesson] = useState(own.notes ?? "");
  const [score, setScore] = useState<number | null>(own.rating);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const lists = useApi<RankList[]>(paths.rankLists("anime"));
  const moments = useApi<Moment[]>(paths.moments({ series: series.id }));

  const progressSummary =
    release.type === "season"
      ? release.season.total_episodes
        ? `${release.season.title} · ${release.season.progress} of ${release.season.total_episodes} episodes`
        : `${release.season.title} · ${plural(release.season.progress, "episode")}`
      : `${release.movie.title} · finished`;

  const startedDate = formatWatchDate(own.start_date);
  const momentList = moments.data ?? [];
  const linesCount = momentList.filter((m) => m.kind === "LINE").length;
  const nonLineMoments = momentList.length - linesCount;
  // Only what you have: "0 moments · 0 lines" says nothing on the screen that celebrates finishing.
  const metaParts = [
    startedDate ? `Started ${startedDate}` : null,
    nonLineMoments > 0 ? plural(nonLineMoments, "moment") : null,
    linesCount > 0 ? plural(linesCount, "line") : null,
    series.favorite_characters.length > 0
      ? plural(series.favorite_characters.length, "character")
      : null,
  ].filter(Boolean);

  const save = async (withCard = false) => {
    setSaving(true);
    setFailure(null);
    try {
      const notes = lesson.trim() || null;
      const changed = notes !== (own.notes ?? null) || score !== own.rating;
      if (changed) {
        await api.releases.update(release.type, own.id, {
          notes,
          rating: score,
        });
        await refreshAfterWrite("/series/");
      }
      if (withCard) {
        const outcome = await shareFinaleCard({
          seriesTitle: series.title,
          japaneseTitle: series.japanese_title,
          releaseTitle: own.title,
          coverUrl: cover,
          score,
          lesson: lesson.trim(),
        });
        if (outcome === "shared") toast("Saved and shared");
        else if (outcome === "downloaded")
          toast("Saved. Card downloaded as PNG");
        else if (changed) toast("Saved");
      } else if (changed) {
        toast("Saved");
      }
      navigate(`/show/${series.id}`);
    } catch (error) {
      setFailure(describeError(error));
      setSaving(false);
    }
  };

  return (
    <TintedHero
      variant="full"
      series={{ title: series.title, image_url: cover }}
      as="main"
      className="finale"
    >
      <div className="finale-inner">
        <header className="finale-top">
          <span className="dim num">{progressSummary}</span>
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => navigate(`/show/${series.id}`)}
          >
            Later
          </button>
        </header>

        <div className="finale-grid">
          <div className="finale-cover-col">
            {cover ? (
              <div
                className="finale-cover im"
                style={bg(sized(cover, SLOT.hero))}
                role="img"
                aria-label={`${series.title} cover`}
              />
            ) : (
              <GeneratedCover
                title={series.title}
                japaneseTitle={series.japanese_title}
                slot="finale"
                className="finale-cover"
              />
            )}
            <span className="finale-picker-label">
              Cover: pick one of your images
            </span>
            <CoverPicker series={series} />
          </div>

          <div className="finale-main">
            <div className="finale-title-block">
              <p className="eyebrow">You finished</p>
              <h1>{series.title}</h1>
              <p className="dim finale-meta num">
                {tidyMeta(metaParts.join(" · "))}
              </p>
            </div>

            <fieldset className="finale-fieldset">
              <legend className="finale-legend">Your score</legend>
              <div className="rate finale-rate" role="group" aria-label="Score">
                {SCORES.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={score === n}
                    onClick={() => setScore(score === n ? null : n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </fieldset>

            <LetterFromStart release={release} />

            <div className="finale-lesson-field">
              <label className="finale-legend" htmlFor="finished-lesson">
                What stayed with you?
              </label>
              <textarea
                id="finished-lesson"
                className="field finished-lesson"
                rows={3}
                placeholder="The lesson, in your own words"
                value={lesson}
                onChange={(event) => setLesson(event.target.value)}
              />
              <QuestionButton
                kind="lesson"
                value={lesson}
                series={series.id}
              />
            </div>

            <div className="finale-place">
              <section className="finale-rank">
                <h2 className="finale-legend">Place it all-time</h2>
                <AllTimePlace series={series} />
              </section>

              <fieldset className="finale-fieldset finale-lists">
                <legend className="finale-legend">Add to your lists</legend>
                <Async
                  resource={lists}
                  isEmpty={(data) => data.length === 0}
                  empty={<span className="dim">No custom lists yet.</span>}
                >
                  {(data) => (
                    <div className="checks">
                      {data.map((list) => (
                        <ListCheck key={list.id} list={list} series={series} />
                      ))}
                    </div>
                  )}
                </Async>
                <Link className="finale-new-list" to="/favorites/anime">
                  + New list
                </Link>
              </fieldset>
            </div>

            {failure && (
              <p role="alert" className="field-error">
                {failure}
              </p>
            )}

            <div className="finale-actions">
              <button
                type="button"
                className="btn btn-primary finale-save"
                disabled={saving}
                onClick={() => void save()}
              >
                {saving ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                className="btn finale-save"
                disabled={saving}
                onClick={() => void save(true)}
              >
                Save and make a share card
              </button>
            </div>
          </div>
        </div>
      </div>
    </TintedHero>
  );
}
