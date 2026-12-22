import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { AnimeLookup, Series } from '../api/types';
import { useApi } from '../data/useApi';
import { Dialog } from '../ui/Dialog';
import { Dropzone } from '../ui/Dropzone';
import { GeneratedCover } from '../ui/GeneratedCover';
import { StatusDot } from '../ui/StatusDot';
import { useToast } from '../ui/Toast';
import { GenrePicker } from './fields';
import { MalSearch } from './MalSearch';
import { coverId, idsForNames, refreshTitles, type CoverChoice } from './save';
import {
  checkRelease,
  newRelease,
  releaseFromLookup,
  releaseInput,
  withStatus,
  type AnimeStatus,
  type ReleaseDraft,
  type ReleaseErrors,
  type ReleaseType,
} from './titles';
import '../moments/editor.css';
import '../pages/library.css';
import './titles.css';

interface ShowDraft {
  title: string;
  japaneseTitle: string;
  romajiTitle: string;
  genres: string[];
  studios: string[];
}

const EMPTY: ShowDraft = { title: '', japaneseTitle: '', romajiTitle: '', genres: [], studios: [] };

const ADD_STATUSES: { value: AnimeStatus; label: string }[] = [
  { value: 'WATCHING', label: 'Watching' },
  { value: 'PLAN_TO_WATCH', label: 'Plan to watch' },
  { value: 'COMPLETED', label: 'Finished' },
  { value: 'ON_HOLD', label: 'On hold' },
  { value: 'DROPPED', label: 'Dropped' },
];

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/**
 * + Add show: find it on MyAnimeList (or fill it in yourself), check the details,
 * then save the show with its first season or movie.
 */
export function AddShowDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const shows = useApi<Series[]>(paths.series());
  const [phase, setPhase] = useState<'find' | 'form'>('find');
  const [source, setSource] = useState<AnimeLookup | null>(null);
  const [show, setShow] = useState<ShowDraft>(EMPTY);
  const [release, setRelease] = useState<ReleaseDraft>(newRelease('season'));
  const [cover, setCover] = useState<CoverChoice>(null);
  const [errors, setErrors] = useState<ReleaseErrors & { show?: string; save?: string }>({});
  const [saving, setSaving] = useState(false);
  const previews = useRef<string[]>([]);
  // The show saved by an attempt whose movie then failed: trying again finishes it, not a second copy.
  const halfSaved = useRef<number | null>(null);

  useEffect(() => {
    const made = previews.current;
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const pick = (found: AnimeLookup) => {
    setSource(found);
    setShow({
      title: found.title,
      japaneseTitle: found.japanese_title ?? '',
      romajiTitle: found.romaji_title ?? '',
      genres: found.genres,
      studios: found.studios,
    });
    setRelease(releaseFromLookup(found));
    setCover(found.cover_url ? { kind: 'remote', url: found.cover_url } : null);
    setErrors({});
    setPhase('form');
  };

  const fillYourself = () => {
    setSource(null);
    setShow(EMPTY);
    setRelease(newRelease('season'));
    setCover(null);
    setErrors({});
    setPhase('form');
  };

  const switchType = (type: ReleaseType) => {
    if (type === release.type) return;
    const fresh = newRelease(type);
    setRelease(type === 'movie' ? { ...fresh, title: show.title } : fresh);
  };

  const sameTitle = shows.data?.find(
    (s) => show.title.trim() && s.title.trim().toLowerCase() === show.title.trim().toLowerCase()
  );

  const save = async () => {
    const found: typeof errors = { ...checkRelease(release) };
    if (!show.title.trim()) found.show = 'Write the show’s name.';
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      const title = show.title.trim();
      const [genres, studios] = await Promise.all([
        idsForNames('genres', show.genres),
        idsForNames('studios', show.studios),
      ]);
      // A cover that can't be copied shouldn't stop the show from being saved.
      const cover_image = await coverId(cover, title).catch(() => undefined);
      const body = {
        title,
        japanese_title: show.japaneseTitle.trim() || null,
        romaji_title: show.romajiTitle.trim() || null,
        genres,
        cover_image: cover_image ?? null,
      };
      const first = { ...releaseInput(release), studios };
      let created: Series;
      if (halfSaved.current !== null) {
        created = await api.series.update(halfSaved.current, body);
        await api.releases.create(release.type, { ...first, series: created.id });
      } else if (release.type === 'season') {
        created = await api.series.create({ ...body, initial_season: first });
      } else {
        created = await api.series.create(body);
        halfSaved.current = created.id;
        await api.releases.create('movie', { ...first, series: created.id });
      }
      await refreshTitles();
      toast(
        cover_image === undefined
          ? `${created.title} added without its cover. Choose one from the show page.`
          : `${created.title} added`
      );
      onClose();
      navigate(`/show/${created.id}`);
    } catch (error) {
      setErrors({ save: describeError(error) });
      setSaving(false);
    }
  };

  const coverUrl = cover?.kind === 'remote' ? cover.url : cover?.kind === 'file' ? cover.preview : null;

  return (
    <Dialog
      size="wide"
      title="Add a show"
      onClose={onClose}
      footer={
        phase === 'find' ? (
          <>
            <button type="button" className="btn btn-quiet title-skip" onClick={fillYourself}>
              Fill it in yourself
            </button>
            <button type="button" className="btn btn-quiet" onClick={onClose}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-quiet title-skip" onClick={() => setPhase('find')}>
              ← Back to search
            </button>
            <button type="button" className="btn btn-quiet" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void save()}>
              {saving ? 'Saving…' : show.title.trim() ? `Add ${show.title.trim()}` : 'Add show'}
            </button>
          </>
        )
      }
    >
      {phase === 'find' ? (
        <div className="title-find">
          <MalSearch initialQuery={show.title} onPick={pick} />
          <p className="dim">
            Picking a result fills in the name, episodes, genres and cover. You can change any of it before saving.
          </p>
        </div>
      ) : (
        <div className="editor">
          <div>
            {source && (
              <p className="title-source dim">
                From MyAnimeList: <b>{source.title}</b>
              </p>
            )}
            <div className="title-field">
              <label className="label" htmlFor="add-show-title">
                Show name
              </label>
              <input
                id="add-show-title"
                className="field editor-name"
                value={show.title}
                aria-invalid={Boolean(errors.show)}
                onChange={(event) => setShow({ ...show, title: event.target.value })}
              />
              {errors.show && <p className="field-error">{errors.show}</p>}
              {sameTitle && (
                <p className="dim title-hint">
                  You already have <Link to={`/show/${sameTitle.id}`}>{sameTitle.title}</Link>. To add a season to it,
                  open it and use <i>+ Add a season</i>.
                </p>
              )}
            </div>
            <div className="title-field">
              <label className="label" htmlFor="add-show-japanese">
                Japanese name
              </label>
              <input
                id="add-show-japanese"
                className="field"
                lang="ja"
                value={show.japaneseTitle}
                onChange={(event) => setShow({ ...show, japaneseTitle: event.target.value })}
              />
            </div>
            <GenrePicker value={show.genres} onChange={(genres) => setShow({ ...show, genres })} />

            <p className="label">What are you adding first?</p>
            <div className="segments" role="group" aria-label="What are you adding first?">
              <button type="button" aria-pressed={release.type === 'season'} onClick={() => switchType('season')}>
                A season
              </button>
              <button type="button" aria-pressed={release.type === 'movie'} onClick={() => switchType('movie')}>
                A movie
              </button>
            </div>
            <div className="title-fields">
              <div className={`title-grid ${release.type === 'season' ? 'is-season' : ''}`}>
                <div className="title-field">
                  <label className="label" htmlFor="add-release-title">
                    {release.type === 'season' ? 'Season name' : 'Movie name'}
                  </label>
                  <input
                    id="add-release-title"
                    className="field"
                    value={release.title}
                    aria-invalid={Boolean(errors.title)}
                    onChange={(event) => setRelease({ ...release, title: event.target.value })}
                  />
                  {errors.title && <p className="field-error">{errors.title}</p>}
                </div>
                {release.type === 'season' && (
                  <div className="title-field">
                    <label className="label" htmlFor="add-release-number">
                      Season no.
                    </label>
                    <input
                      id="add-release-number"
                      className="field num"
                      inputMode="numeric"
                      value={release.number}
                      aria-invalid={Boolean(errors.number)}
                      onChange={(event) => setRelease({ ...release, number: event.target.value })}
                    />
                    {errors.number && <p className="field-error">{errors.number}</p>}
                  </div>
                )}
              </div>

              <fieldset className="status-fieldset">
                <legend className="label">Status</legend>
                <div className="status-grid">
                  {ADD_STATUSES.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      className="status-choice"
                      aria-pressed={release.status === item.value}
                      onClick={() => setRelease(withStatus(release, item.value))}
                    >
                      <StatusDot status={item.value} label={item.label} />
                    </button>
                  ))}
                </div>
              </fieldset>

              {release.status === 'PLAN_TO_WATCH' && (
                <p className="dim title-hint">Plan to watch puts it in Up next on Watching.</p>
              )}

              <div className="title-grid is-two">
                {release.status !== 'PLAN_TO_WATCH' && release.status !== 'COMPLETED' && (
                  <div className="title-field">
                    <label className="label" htmlFor="add-release-progress">
                      {release.status === 'WATCHING'
                        ? release.type === 'season'
                          ? 'Current episode'
                          : 'Minutes watched'
                        : release.type === 'season'
                          ? 'Episodes watched'
                          : 'Minutes watched'}
                    </label>
                    <input
                      id="add-release-progress"
                      className="field num"
                      inputMode="numeric"
                      value={release.progress}
                      aria-invalid={Boolean(errors.progress)}
                      onChange={(event) => setRelease({ ...release, progress: event.target.value })}
                    />
                    {errors.progress && <p className="field-error">{errors.progress}</p>}
                  </div>
                )}
                <div className="title-field">
                  <label className="label" htmlFor="add-release-total">
                    {release.type === 'season' ? 'Episodes in all' : 'Minutes in all'}
                  </label>
                  <input
                    id="add-release-total"
                    className="field num"
                    inputMode="numeric"
                    placeholder="Not known yet"
                    value={release.total}
                    aria-invalid={Boolean(errors.total)}
                    onChange={(event) => setRelease({ ...release, total: event.target.value })}
                  />
                  {errors.total && <p className="field-error">{errors.total}</p>}
                </div>
              </div>

              {release.status === 'COMPLETED' && (
                <fieldset className="status-fieldset">
                  <legend className="label">Your score (optional)</legend>
                  <div className="score-grid" role="group" aria-label="Score">
                    {SCORES.map((n) => (
                      <button
                        key={n}
                        type="button"
                        className="score-choice num"
                        aria-pressed={release.rating === String(n)}
                        onClick={() =>
                          setRelease({ ...release, rating: release.rating === String(n) ? '' : String(n) })
                        }
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
            </div>

            {errors.save && (
              <p className="field-error" role="alert">
                {errors.save}
              </p>
            )}
          </div>

          <div>
            <span className="label">Cover</span>
            <div className="show-card">
              {coverUrl ? (
                <span className="show-card-cover im" style={{ backgroundImage: `url(${coverUrl})` }} />
              ) : (
                <GeneratedCover
                  title={show.title.trim() || 'Show name'}
                  japaneseTitle={show.japaneseTitle}
                  slot="wall"
                  className="show-card-cover"
                  decorative
                />
              )}
              <b className="show-card-name">{show.title.trim() || 'Show name'}</b>
              <span className="show-card-line">
                {release.title.trim() || (release.type === 'movie' ? 'Movie' : 'Season')}
              </span>
            </div>
            <Dropzone
              catchPaste
              onFiles={(files) => {
                const file = files[0];
                if (!file) return;
                const preview = URL.createObjectURL(file);
                previews.current.push(preview);
                setCover({ kind: 'file', file, preview });
              }}
            >
              {coverUrl ? 'Drop, paste or click to use your own image' : 'Drop, paste or click to add a cover'}
            </Dropzone>
            {cover && (
              <button type="button" className="btn btn-quiet title-no-cover" onClick={() => setCover(null)}>
                No cover for now
              </button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}
