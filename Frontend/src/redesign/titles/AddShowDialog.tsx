import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { AnimeLookup, Series } from '../api/types';
import { useApi } from '../data/useApi';
import { Dialog } from '../ui/Dialog';
import { Dropzone } from '../ui/Dropzone';
import { useToast } from '../ui/Toast';
import { GenrePicker, ReleaseFields } from './fields';
import { MalSearch } from './MalSearch';
import { coverId, idsForNames, refreshTitles, type CoverChoice } from './save';
import {
  checkRelease,
  newRelease,
  releaseFromLookup,
  releaseInput,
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
              {saving ? 'Saving…' : 'Add show'}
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
            <ReleaseFields draft={release} errors={errors} onChange={setRelease} />

            {errors.save && (
              <p className="field-error" role="alert">
                {errors.save}
              </p>
            )}
          </div>

          <div>
            <span className="label">Cover</span>
            <div className="show-card">
              <span
                className={`show-card-cover ${coverUrl ? 'im' : 'hold'}`}
                style={coverUrl ? { backgroundImage: `url(${coverUrl})` } : undefined}
              >
                {!coverUrl && 'No cover yet'}
              </span>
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
