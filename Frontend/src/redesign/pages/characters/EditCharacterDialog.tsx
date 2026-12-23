import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/endpoints';
import { describeError } from '../../api/http';
import type { CharacterOverview } from '../../api/types';
import { refreshAfterWrite } from '../../data/refresh';
import { useDeletedToast } from '../../data/useUndo';
import { Dialog } from '../../ui/Dialog';
import { QuestionButton } from '../../ui/QuestionButton';
import { useToast } from '../../ui/Toast';
import '../../moments/editor.css';
import '../../titles/titles.css';

const refreshCharacters = () =>
  refreshAfterWrite('/characters/', '/series/', '/rankings/', '/moments/', '/gallery/');

/** Edit character: their name and why they matter. Delete asks once, and Undo brings them back. */
export function EditCharacterDialog({ person, onClose }: { person: CharacterOverview; onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const deleted = useDeletedToast();
  const [name, setName] = useState(person.name);
  const [why, setWhy] = useState(person.why ?? '');
  const [errors, setErrors] = useState<{ name?: string; save?: string }>({});
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const save = async () => {
    if (!name.trim()) {
      setErrors({ name: 'Write their name.' });
      return;
    }
    setSaving(true);
    try {
      await api.characters.update(person.id, { name: name.trim(), why: why.trim() || null });
      await refreshCharacters();
      toast(`${name.trim()} saved`);
      onClose();
    } catch (error) {
      setErrors({ save: describeError(error) });
      setSaving(false);
    }
  };

  const remove = async () => {
    setSaving(true);
    try {
      const { undo } = await api.characters.remove(person.id);
      navigate('/characters', { replace: true });
      await refreshCharacters();
      deleted({
        text: `${person.name} deleted`,
        token: undo,
        back: `${person.name} is back`,
        then: () => navigate(`/character/${person.id}`),
      });
    } catch (error) {
      setErrors({ save: describeError(error) });
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={`Edit ${person.name}`}
      onClose={onClose}
      footer={
        <>
          {confirmDelete ? (
            <span className="editor-confirm">
              <span>Delete {person.name}? Their moments stay, without them.</span>
              <button type="button" className="btn editor-delete" disabled={saving} onClick={() => void remove()}>
                Yes, delete it
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setConfirmDelete(false)}>
                Keep them
              </button>
            </span>
          ) : (
            <button type="button" className="btn btn-quiet editor-delete-ask" onClick={() => setConfirmDelete(true)}>
              Delete character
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
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="title-field">
          <label className="label" htmlFor="character-name">
            Name
          </label>
          <input
            id="character-name"
            className="field editor-name"
            value={name}
            aria-invalid={Boolean(errors.name)}
            onChange={(event) => setName(event.target.value)}
          />
          {errors.name && <p className="field-error">{errors.name}</p>}
        </div>
        <div className="title-field">
          <label className="label" htmlFor="character-why">
            Why they matter
          </label>
          <textarea
            id="character-why"
            className="field"
            rows={4}
            value={why}
            placeholder="What they did, or what they made you think about."
            onChange={(event) => setWhy(event.target.value)}
          />
          <QuestionButton kind="character" value={why} series={person.series} character={name} />
        </div>
        {errors.save && (
          <p className="field-error" role="alert">
            {errors.save}
          </p>
        )}
      </form>
    </Dialog>
  );
}
