import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Series } from '../api/types';
import { Dialog } from '../ui/Dialog';
import { useToast } from '../ui/Toast';
import { useDeletedToast } from '../data/useUndo';
import { GenrePicker } from './fields';
import { idsForNames, refreshTitles } from './save';
import '../moments/editor.css';
import './titles.css';

/** Edit show: its names and genres. Delete asks once and says what goes with it. */
export function ShowDetailsDialog({ series, onClose }: { series: Series; onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const deleted = useDeletedToast();
  const [title, setTitle] = useState(series.title);
  const [japanese, setJapanese] = useState(series.japanese_title ?? '');
  const [genres, setGenres] = useState(series.genres.map((g) => g.name));
  const [errors, setErrors] = useState<{ title?: string; save?: string }>({});
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const save = async () => {
    if (!title.trim()) {
      setErrors({ title: 'Write the show’s name.' });
      return;
    }
    setSaving(true);
    try {
      await api.series.update(series.id, {
        title: title.trim(),
        japanese_title: japanese.trim() || null,
        genres: await idsForNames('genres', genres),
      });
      await refreshTitles();
      toast('Show saved');
      onClose();
    } catch (error) {
      setErrors({ save: describeError(error) });
      setSaving(false);
    }
  };

  const remove = async () => {
    setSaving(true);
    try {
      const { undo } = await api.series.remove(series.id);
      navigate('/library', { replace: true });
      await refreshTitles();
      deleted({
        text: `${series.title} deleted`,
        token: undo,
        back: `${series.title} is back`,
        then: () => navigate(`/show/${series.id}`),
      });
    } catch (error) {
      setErrors({ save: describeError(error) });
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={`Edit ${series.title}`}
      onClose={onClose}
      footer={
        <>
          {confirmDelete ? (
            <span className="editor-confirm">
              <span>
                Delete {series.title}? Its seasons, movies, episode thoughts, moments and characters go too. Images stay
                in the gallery.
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
              Delete show
            </button>
          )}
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <div className="title-field">
        <label className="label" htmlFor="show-details-title">
          Show name
        </label>
        <input
          id="show-details-title"
          className="field editor-name"
          value={title}
          aria-invalid={Boolean(errors.title)}
          onChange={(event) => setTitle(event.target.value)}
        />
        {errors.title && <p className="field-error">{errors.title}</p>}
      </div>
      <div className="title-field">
        <label className="label" htmlFor="show-details-japanese">
          Japanese name
        </label>
        <input
          id="show-details-japanese"
          className="field"
          lang="ja"
          value={japanese}
          onChange={(event) => setJapanese(event.target.value)}
        />
      </div>
      <GenrePicker value={genres} onChange={setGenres} />
      {errors.save && (
        <p className="field-error" role="alert">
          {errors.save}
        </p>
      )}
    </Dialog>
  );
}
