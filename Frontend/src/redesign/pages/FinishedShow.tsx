import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Gallery, Moment, Ranking, RankList, RankTarget, Series } from '../api/types';
import { releaseName, releaseOf, type Release } from '../data/library';
import { useRanking } from '../data/rankings';
import { invalidate } from '../data/store';
import { useApi } from '../data/useApi';
import { useMomentOpener } from '../moments/useMomentOpener';
import { Dropzone } from '../ui/Dropzone';
import { countImages } from '../ui/files';
import { MomentCard, MomentGrid } from '../ui/MomentCard';
import { RankingList } from '../ui/RankingList';
import { Async, ErrorState } from '../ui/states';
import { useToast } from '../ui/Toast';
import './finished.css';

/** Pick the cover from the show's gallery, or add images to pick from. */
function CoverPicker({ series }: { series: Series }) {
  const toast = useToast();
  const gallery = useApi<Gallery>(paths.seriesGallery(series.id));
  const [busy, setBusy] = useState(false);

  const run = async (change: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await change();
      await invalidate('/series/', '/gallery/', '/search/', '/rankings/');
      toast(done);
    } catch (error) {
      toast(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Async resource={gallery}>
      {(data) => (
        <>
          {data.results.length === 0 && (
            <p className="dim">No images yet. Add a few, then pick the one that stands for it.</p>
          )}
          <div className="pick-grid" role="group" aria-label="Cover">
            {data.results.map((item) => {
              const chosen = series.cover_image === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="pick-tile im"
                  style={item.thumb_url ? { backgroundImage: `url(${item.thumb_url})` } : undefined}
                  aria-pressed={chosen}
                  aria-label={chosen ? 'The cover' : `Use image ${item.title || item.id} as the cover`}
                  disabled={busy}
                  onClick={() => !chosen && void run(() => api.series.setCover(series.id, item.id), 'Cover changed')}
                >
                  {chosen && <span className="pick-badge">Cover</span>}
                </button>
              );
            })}
          </div>
          <Dropzone
            disabled={busy}
            onFiles={(files) =>
              void run(
                () => api.gallery.upload(files, { series: series.id }),
                `${countImages(files.length)} saved to ${series.title}`
              )
            }
          >
            Drop or paste screenshots here, or click to choose. They're saved to {series.title}.
          </Dropzone>
        </>
      )}
    </Async>
  );
}

/** "Where does it sit all-time?": a Place-here slot between every show, or ↑/↓ once it's placed. */
function AllTimePlace({ series }: { series: Series }) {
  const ranking = useRanking('anime');
  const [placingOpen, setPlacingOpen] = useState(true);
  return (
    <>
      {ranking.error !== undefined && <ErrorState error={ranking.error} />}
      <Async resource={ranking.view}>
        {(view) => {
          const placed = view.entries.find((entry) => entry.target.type === 'series' && entry.target.id === series.id);
          const waiting: RankTarget | undefined = view.unranked.find((t) => t.type === 'series' && t.id === series.id);
          const placing = !placed && placingOpen ? (waiting ?? null) : null;
          return (
            <>
              <p className="dim">
                {placed
                  ? `It's ${placed.rank === 1 ? 'your all-time favourite' : `number ${placed.rank} of ${view.entries.length}`}. Move it with ↑ and ↓.`
                  : view.entries.length
                    ? 'Choose a slot.'
                    : 'Nothing is ranked yet.'}
              </p>
              {!placed && waiting && view.entries.length === 0 && (
                <button
                  type="button"
                  className="btn"
                  disabled={ranking.busy}
                  onClick={() => void ranking.place(waiting, {})}
                >
                  Put {series.title} first
                </button>
              )}
              <RankingList
                entries={view.entries}
                placing={placing}
                busy={ranking.busy}
                onPlaceAt={(index) => {
                  if (waiting) void ranking.place(waiting, { index });
                  setPlacingOpen(false);
                }}
                onMove={(target, step) => void ranking.move(target, step)}
                onDrop={(target, place) => void ranking.place(target, place)}
              />
            </>
          );
        }}
      </Async>
    </>
  );
}

function ListCheck({ list, series }: { list: RankList; series: Series }) {
  const toast = useToast();
  const slice = useApi<Ranking>(paths.ranking('anime', { list: list.id }));
  const [busy, setBusy] = useState(false);
  const target = { type: 'series' as const, id: series.id };
  const isIn = (view: Ranking) =>
    [...view.entries.map((e) => e.target), ...view.unranked].some((t) => t.type === 'series' && t.id === series.id);
  const checked = slice.data ? isIn(slice.data) : false;

  const toggle = async () => {
    setBusy(true);
    try {
      if (checked) await api.rankLists.removeItem(list.id, target);
      else await api.rankLists.addItem(list.id, target);
      await invalidate('/rankings/', '/rank-lists/');
    } catch (error) {
      toast(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={busy || !slice.data} onChange={() => void toggle()} />
      {list.name}
    </label>
  );
}

/** "You finished …": cover, lesson, score, all-time place, your lists, every moment (README §4). */
export function FinishedShow({ series, release }: { series: Series; release: Release }) {
  const navigate = useNavigate();
  const toast = useToast();
  const own = releaseOf(release);
  const [lesson, setLesson] = useState(own.notes ?? '');
  const [score, setScore] = useState<number | null>(own.rating);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const lists = useApi<RankList[]>(paths.rankLists('anime'));
  const moments = useApi<Moment[]>(paths.moments({ series: series.id }));
  const opener = useMomentOpener();

  const done = async () => {
    setSaving(true);
    setFailure(null);
    try {
      const notes = lesson.trim() || null;
      if (notes !== (own.notes ?? null) || score !== own.rating) {
        await api.releases.update(release.type, own.id, { notes, rating: score });
        await invalidate('/series/', '/search/');
        toast('Saved');
      }
      navigate(`/show/${series.id}`);
    } catch (error) {
      setFailure(describeError(error));
      setSaving(false);
    }
  };

  return (
    <main className="page finished">
      {series.japanese_title && (
        <p className="eyebrow" lang="ja">
          {series.japanese_title}
        </p>
      )}
      <h1>You finished {releaseName(release)}</h1>

      <h2>Pick the image that stands for it</h2>
      <CoverPicker series={series} />

      <h2>
        <label htmlFor="finished-lesson">What will you keep from it?</label>
      </h2>
      <textarea
        id="finished-lesson"
        className="field finished-lesson"
        rows={3}
        placeholder="The lesson, in your own words"
        value={lesson}
        onChange={(event) => setLesson(event.target.value)}
      />

      <h2 id="finished-score">Score</h2>
      <div className="rate" role="group" aria-labelledby="finished-score">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" aria-pressed={score === n} onClick={() => setScore(score === n ? null : n)}>
            {n}
          </button>
        ))}
      </div>

      <h2>Where does it sit all-time?</h2>
      <AllTimePlace series={series} />

      <Async resource={lists} isEmpty={(data) => data.length === 0} empty={null}>
        {(data) => (
          <>
            <h2>
              Your lists <Link to="/favorites/anime">Make a list</Link>
            </h2>
            <div className="checks">
              {data.map((list) => (
                <ListCheck key={list.id} list={list} series={series} />
              ))}
            </div>
          </>
        )}
      </Async>

      <Async resource={moments} isEmpty={(data) => data.length === 0} empty={null}>
        {(data) => (
          <>
            <h2>Moments from this show</h2>
            <MomentGrid>
              {data.map((moment) => (
                <MomentCard key={moment.id} moment={moment} onOpen={opener.open} />
              ))}
            </MomentGrid>
          </>
        )}
      </Async>

      {failure && (
        <p role="alert" className="field-error">
          {failure}
        </p>
      )}
      <div className="actions finished-done">
        <button type="button" className="btn btn-watch" disabled={saving} onClick={() => void done()}>
          {saving ? 'Saving…' : 'Done'}
        </button>
      </div>
      {opener.element}
    </main>
  );
}
