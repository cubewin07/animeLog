import { useState } from 'react';
import { api } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Series } from '../api/types';
import type { Release } from '../data/library';
import { Dialog } from '../ui/Dialog';
import { useToast } from '../ui/Toast';
import { useDeletedToast } from '../data/useUndo';
import { ReleaseFields } from './fields';
import { MalSearch } from './MalSearch';
import { idsForNames, refreshTitles } from './save';
import {
  checkRelease,
  newRelease,
  releaseFromLookup,
  releaseFromMovie,
  releaseFromSeason,
  releaseInput,
  type ReleaseDraft,
  type ReleaseErrors,
  type ReleaseType,
} from './titles';
import '../moments/editor.css';
import './titles.css';

/** + Add a season / + Add a movie, or Edit on an existing one. Delete asks once. */
export function ReleaseDialog({
  series,
  release,
  type = 'season',
  allowTypeSwitch = false,
  onClose,
}: {
  series: Series;
  release?: Release;
  type?: ReleaseType;
  allowTypeSwitch?: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const deleted = useDeletedToast();
  const editing = release !== undefined;
  const [draft, setDraft] = useState<ReleaseDraft>(() => {
    if (release?.type === 'season') return releaseFromSeason(release.season);
    if (release?.type === 'movie') return releaseFromMovie(release.movie);
    return newRelease(type, series);
  });
  const [studios, setStudios] = useState<string[]>([]);
  const [looking, setLooking] = useState(false);
  const [errors, setErrors] = useState<ReleaseErrors & { save?: string }>({});
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const word = draft.type === 'season' ? 'season' : 'movie';
  const id = release ? (release.type === 'season' ? release.season.id : release.movie.id) : null;

  const save = async () => {
    const found = checkRelease(draft);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      const body = {
        ...releaseInput(draft),
        ...(studios.length ? { studios: await idsForNames('studios', studios) } : {}),
      };
      if (id !== null) await api.releases.update(draft.type, id, body);
      else await api.releases.create(draft.type, { ...body, series: series.id });
      await refreshTitles();
      toast(`${draft.title.trim()} ${editing ? 'saved' : 'added'}`);
      onClose();
    } catch (error) {
      setErrors({ save: describeError(error) });
      setSaving(false);
    }
  };

  const remove = async () => {
    if (id === null) return;
    setSaving(true);
    try {
      const { undo } = await api.releases.remove(draft.type, id);
      await refreshTitles();
      const title = draft.title.trim();
      deleted({ text: `${title} deleted`, token: undo, back: `${title} is back` });
      onClose();
    } catch (error) {
      setErrors({ save: describeError(error) });
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={`${editing ? 'Edit' : 'Add'} ${editing ? draft.title || word : `a ${word}`} · ${series.title}`}
      onClose={onClose}
      footer={
        <>
          {editing &&
            (confirmDelete ? (
              <span className="editor-confirm">
                <span>
                  Delete this {word}?{' '}
                  {draft.type === 'season'
                    ? 'Its episode thoughts go too; moments stay with the show.'
                    : 'Moments stay with the show.'}
                </span>
                <button type="button" className="btn editor-delete" disabled={saving} onClick={() => void remove()}>
                  Yes, delete it
                </button>
                <button type="button" className="btn btn-quiet" onClick={() => setConfirmDelete(false)}>
                  Keep it
                </button>
              </span>
            ) : (
              <button type="button" className="btn btn-quiet editor-delete-ask" onClick={() => setConfirmDelete(true)}>
                Delete
              </button>
            ))}
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      {!editing && allowTypeSwitch && (
        <div className="segments" role="group" aria-label="Release type">
          <button
            type="button"
            aria-pressed={draft.type === 'season'}
            onClick={() => draft.type !== 'season' && setDraft(newRelease('season', series))}
          >
            A season
          </button>
          <button
            type="button"
            aria-pressed={draft.type === 'movie'}
            onClick={() => draft.type !== 'movie' && setDraft(newRelease('movie', series))}
          >
            A movie
          </button>
        </div>
      )}
      {!editing &&
        (looking ? (
          <MalSearch
            initialQuery={series.title}
            label={`Find this ${word} on MyAnimeList`}
            onPick={(found) => {
              const filled = releaseFromLookup({ ...found, media_type: draft.type }, series);
              setDraft({ ...draft, title: filled.title || draft.title, total: filled.total || draft.total });
              setStudios(found.studios);
              setLooking(false);
            }}
          />
        ) : (
          <button type="button" className="btn btn-quiet title-lookup" onClick={() => setLooking(true)}>
            Fill in from MyAnimeList
          </button>
        ))}
      <ReleaseFields draft={draft} errors={errors} onChange={setDraft} full seriesId={series.id} />
      {errors.save && (
        <p className="field-error" role="alert">
          {errors.save}
        </p>
      )}
    </Dialog>
  );
}
