import { GeneratedPortrait } from "../../ui/GeneratedPortrait";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api, paths } from "../../api/endpoints";
import { describeError } from "../../api/http";
import type { EpisodeCurve as Curve, ExternalId, Gallery, Moment, Rewatch, Series } from "../../api/types";
import { COMPLETED, WATCHING, releaseOf, statusOf, type Release } from "../../data/library";
import { formatWatchDate, originalForRewatch, rewatchedRelease } from "../../data/rewatches";
import { withReleaseParam } from "../../data/showReleases";
import { refreshAfterWrite } from "../../data/refresh";
import { invalidate } from "../../data/store";
import { useApi } from "../../data/useApi";
import { useDeletedToast } from "../../data/useUndo";
import { AddImagesTile } from "../../gallery/AddImagesTile";
import { useGalleryViewer } from "../../gallery/useGalleryViewer";
import { useUpload } from "../../gallery/useUpload";
import { useMomentOpener } from "../../moments/useMomentOpener";
import { EpisodeCurve } from "../../ui/EpisodeCurve";
import { EpisodeMap } from "../../ui/EpisodeMap";
import { LetterFromStart, LetterPrompt } from "../../ui/Letter";
import { QuestionButton } from "../../ui/QuestionButton";
import { ImageTile } from "../../ui/ImageTile";
import { MomentCard, MomentGrid } from "../../ui/MomentCard";
import { useToast } from "../../ui/Toast";
import { Async } from "../../ui/states";
import { EpisodeDialog, inSeason } from "./ShowEpisodes";
import { AroundThen } from "./AroundThen";
import { LessonHistory } from "./LessonHistory";
import { ShowReleases } from "./ShowReleases";
import { SimilarShows } from "./SimilarShows";
import { ThenAndNowButton } from "./ThenAndNow";
import { NewCharacterDialog } from "../characters/NewCharacterDialog";
import { SLOT, bg, sized } from "../../ui/images";
import { MetaLine } from "../../ui/MetaLine";

/** Ranked moments first (best rank on top), then the newest. */
export function bestMoments(moments: Moment[], count: number) {
  return [...moments]
    .sort(
      (a, b) =>
        (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
        b.created_at.localeCompare(a.created_at),
    )
    .slice(0, count);
}

function ReleaseNote({ selected }: { selected: Release | null }) {
  const toast = useToast();
  const item = selected ? releaseOf(selected) : null;
  const itemKey = selected && item ? `${selected.type}-${item.id}` : "none";
  const [syncedKey, setSyncedKey] = useState(itemKey);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (syncedKey !== itemKey) {
    setSyncedKey(itemKey);
    setEditing(false);
    setDraft(item?.notes ?? "");
    setError(null);
  }

  if (!selected || !item) return null;

  const existing = item.notes?.trim() ?? "";
  const meta = [
    item.title,
    item.finish_date
      ? `finished ${formatWatchDate(item.finish_date)}`
      : item.start_date
        ? `started ${formatWatchDate(item.start_date)}`
        : null,
    item.rating != null ? `${item.rating}/10` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const openEdit = () => {
    setDraft(item.notes ?? "");
    setError(null);
    setEditing(true);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.releases.update(selected.type, item.id, {
        notes: draft.trim() || null,
      });
      await refreshAfterWrite("/series/");
      toast("Note saved");
      setEditing(false);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="release-note">
      <h2>What it left me with</h2>
      <p className="dim release-note-meta num"><MetaLine parts={meta} /></p>
      {editing ? (
        <div className="release-note-edit">
          <label className="visually-hidden" htmlFor="overview-release-note">
            What {item.title} left you with
          </label>
          <textarea
            id="overview-release-note"
            className="field release-note-input"
            rows={3}
            value={draft}
            placeholder="Write what stayed with you…"
            disabled={saving}
            onChange={(event) => setDraft(event.target.value)}
          />
          <QuestionButton
            kind="lesson"
            value={draft}
            series={selected.series.id}
          />
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => void save()}
            >
              {saving ? "Saving…" : "Save note"}
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              disabled={saving}
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          {existing ? (
            <p className="quote">{existing}</p>
          ) : (
            <p className="dim">Nothing written for this release yet.</p>
          )}
          <button
            type="button"
            className="btn btn-quiet release-note-toggle"
            onClick={openEdit}
          >
            {existing
              ? `Edit ${selected.type === "season" ? "season" : "movie"} note`
              : "Write a note"}
          </button>
          <LessonHistory
            series={selected.series.id}
            type={selected.type}
            id={item.id}
          />
        </>
      )}
      <Letter selected={selected} />
    </section>
  );
}

/** The letter to yourself: asked for while nothing is watched yet, sealed until the end. */
function Letter({ selected }: { selected: Release }) {
  const key = `${selected.type}-${releaseOf(selected).id}`;
  const [skipped, setSkipped] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const status = statusOf(selected);
  if (!releaseOf(selected).expectation?.trim()) {
    const watched =
      selected.type === "season"
        ? selected.season.progress
        : selected.movie.progress_minutes;
    const starting = status === WATCHING && !watched;
    if (!starting || skipped === key) return null;
    return (
      <LetterPrompt key={key} release={selected} onDone={() => setSkipped(key)} />
    );
  }
  if (status === COMPLETED || opened === key)
    return <LetterFromStart release={selected} />;
  return (
    <p className="dim letter-waiting">
      Your letter to yourself opens when you finish.{" "}
      <button type="button" className="link-btn" onClick={() => setOpened(key)}>
        Read it now
      </button>
    </p>
  );
}

/** The season's scores, episode by episode, once there are two to join. */
function Feelings({ season }: { season: number }) {
  const curve = useApi<Curve>(paths.curve(season));
  return curve.data ? <EpisodeCurve curve={curve.data} /> : null;
}

function Characters({ series }: { series: Series }) {
  const people = series.favorite_characters;
  const [adding, setAdding] = useState(false);
  return (
    <section>
      <h2>
        Characters{" "}
        {people.length > 0 && (
          <Link to={`/characters?series=${series.id}`}>All characters</Link>
        )}
      </h2>
      <div className="char-row">
        {people.map((person) => (
          <Link
            key={person.id}
            className="char-chip"
            to={`/character/${person.id}`}
          >
            {person.image_url ? (
              <span
                className="im"
                style={bg(sized(person.image_url, SLOT.small))}
                aria-hidden="true"
              />
            ) : (
              <GeneratedPortrait
                name={person.name}
                showTitle={series.title}
                decorative
              />
            )}
            <span>{person.name}</span>
          </Link>
        ))}
        <button
          type="button"
          className="char-chip char-add"
          onClick={() => setAdding(true)}
        >
          <span className="hold" aria-hidden="true">
            +
          </span>
          <span>Add a character</span>
        </button>
      </div>
      {adding && (
        <NewCharacterDialog
          series={series.id}
          onClose={() => setAdding(false)}
        />
      )}
    </section>
  );
}

function GalleryPreview({ series }: { series: Series }) {
  const gallery = useApi<Gallery>(paths.seriesGallery(series.id));
  const viewer = useGalleryViewer();
  const { upload } = useUpload();
  return (
    <section>
      <h2>
        Gallery{" "}
        {gallery.data && gallery.data.counts.all > 5 && (
          <Link to={`/gallery/${series.id}`}>
            All {gallery.data.counts.all} images
          </Link>
        )}
      </h2>
      <Async resource={gallery}>
        {(data) => (
          <div className="tiles">
            {data.results.slice(0, 5).map((item, i) => (
              <ImageTile
                key={`${item.id}-${i}`}
                url={item.thumb_url}
                label={`Open image ${i + 1}`}
                badge={series.cover_image === item.id ? "Cover" : null}
                onOpen={() => viewer.show(data.results, i)}
              />
            ))}
            <AddImagesTile
              onFiles={(files) =>
                void upload(files, { series: series.id }, series.title)
              }
            />
          </div>
        )}
      </Async>
      {viewer.element}
    </section>
  );
}

function RewatchPreview({
  series,
  selected,
}: {
  series: Series;
  selected: Release | null;
}) {
  const rewatches = useApi<Rewatch[]>(paths.rewatches(series.id));
  const latest = rewatches.data?.[0];
  if (!latest) return null;
  const thenWatch = originalForRewatch(latest, series);
  const thenDate = formatWatchDate(thenWatch.date);
  const nowDate = formatWatchDate(latest.finish_date ?? latest.start_date);
  const target = rewatchedRelease(latest);
  return (
    <section>
      <h2>
        Rewatches{" "}
        <Link to={withReleaseParam(`/show/${series.id}/rewatches`, selected)}>
          All rewatches
        </Link>
      </h2>
      <div className="rewatch-card">
        <div className="rewatch-card-head">
          <span className="dim then-now-label">
            {thenWatch.title} · watched again
          </span>
          {target && <ThenAndNowButton target={target} what={thenWatch.title} />}
        </div>
        <div className="then-now">
          <div className="then-now-col">
            <span className="dim then-now-label">
              Then{thenDate ? ` · ${thenDate}` : ""}
            </span>
            <span className="then-now-score num">
              {thenWatch.rating ?? "—"}
            </span>
            <p
              className={
                thenWatch.notes?.trim() ? "then-now-note" : "then-now-note dim"
              }
            >
              {thenWatch.notes?.trim() || "No original note saved."}
            </p>
          </div>
          <div className="then-now-col is-now">
            <span className="dim then-now-label">
              Now{nowDate ? ` · ${nowDate}` : ""}
            </span>
            <span className="then-now-score num">{latest.rating ?? "—"}</span>
            <p
              className={
                latest.notes?.trim() ? "then-now-note" : "then-now-note dim"
              }
            >
              {latest.notes?.trim() || "Nothing written yet."}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ShowOverview({
  series,
  selected = null,
}: {
  series: Series;
  selected?: Release | null;
}) {
  const moments = useApi<Moment[]>(paths.moments({ series: series.id }));
  const opener = useMomentOpener();
  const [openEpisode, setOpenEpisode] = useState<number | null>(null);
  const season = selected?.type === "season" ? selected.season : null;
  const dialogMoments =
    season && openEpisode !== null
      ? (moments.data ?? []).filter(
          (m) =>
            inSeason(m, season, series) && m.episode_number === openEpisode,
        )
      : [];

  return (
    <>
      <ReleaseNote selected={selected} />
      {season && (
        <EpisodeMap
          series={series}
          season={season}
          moments={moments.data ?? []}
          onSelect={(ep) => setOpenEpisode(ep)}
        />
      )}
      {season && <Feelings key={season.id} season={season.id} />}
      <section>
        <h2>
          Moments{" "}
          {moments.data && moments.data.length > 3 && (
            <Link to={`/show/${series.id}/moments`}>
              All {moments.data.length}
            </Link>
          )}
        </h2>
        <Async
          resource={moments}
          empty={
            <>
              Nothing saved yet. Open an{" "}
              <Link to={`/show/${series.id}/episodes`}>episode</Link> to add a
              scene, a line or a character moment.
            </>
          }
          isEmpty={(list) => list.length === 0}
        >
          {(list) => (
            <MomentGrid>
              {bestMoments(list, 3).map((moment) => (
                <MomentCard
                  key={moment.id}
                  moment={moment}
                  onOpen={opener.open}
                  showSeries={false}
                />
              ))}
            </MomentGrid>
          )}
        </Async>
      </section>
      {selected && (
        <AroundThen
          key={`${selected.type}-${releaseOf(selected).id}`}
          release={selected}
        />
      )}
      <Characters series={series} />
      <SimilarShows series={series} />
      <RewatchPreview series={series} selected={selected} />
      <GalleryPreview series={series} />
      <ShowReleases series={series} />
      <LinkedSites series={series} />
      {season && openEpisode !== null && (
        <EpisodeDialog
          series={series}
          season={season}
          episode={openEpisode}
          moments={dialogMoments}
          onClose={() => setOpenEpisode(null)}
        />
      )}
      {opener.element}
    </>
  );
}

function LinkedSites({ series }: { series: Series }) {
  const links = useApi<ExternalId[]>(paths.externalIds(series.id));
  const toast = useToast();
  const notifyDeleted = useDeletedToast();
  const [busyId, setBusyId] = useState<number | null>(null);

  if (links.error) {
    return (
      <section>
        <h2>Linked sites</h2>
        <p className="field-error" role="alert">
          {describeError(links.error)}
        </p>
      </section>
    );
  }

  if (!links.data || links.data.length === 0) return null;

  const unlink = async (item: ExternalId) => {
    setBusyId(item.id);
    try {
      const { undo } = await api.externalIds.remove(item.id);
      await invalidate(paths.externalIds(series.id));
      notifyDeleted({
        text: `Unlinked ${item.provider} (${item.value})`,
        token: undo,
        back: `${item.provider} link is back`,
      });
    } catch (error) {
      toast(describeError(error));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section>
      <h2>Linked sites</h2>
      <ul className="linked-sites">
        {links.data.map((item) => (
          <li key={item.id} className="linked-site-row">
            <div>
              <strong>{item.provider}</strong>
              <span className="dim">
                {" "}
                · {item.value}
                {item.season_title ? ` · ${item.season_title}` : item.movie_title ? ` · ${item.movie_title}` : ""}
              </span>
            </div>
            <button
              type="button"
              className="btn"
              disabled={busyId === item.id}
              onClick={() => void unlink(item)}
            >
              Unlink<span className="visually-hidden"> {item.provider} {item.value}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
