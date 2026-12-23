import { useId, useRef, useState } from 'react';
import { api } from '../../api/endpoints';
import { describeError } from '../../api/http';
import type { EpisodeNote } from '../../api/types';
import { invalidate } from '../../data/store';
import { refreshAfterWrite } from '../../data/refresh';
import { useDeletedToast } from '../../data/useUndo';
import { QuestionButton } from '../../ui/QuestionButton';
import { useToast } from '../../ui/Toast';
import { LessonHistory } from './LessonHistory';

const refresh = () => refreshAfterWrite('/series/');

/**
 * An episode's thought inside its dialog: read it, or write, edit and delete it after the fact
 * (logging writes the first one; this is for later).
 */
export function EpisodeThought({
  seriesId,
  seasonId,
  episode,
  note,
}: {
  seriesId: number;
  seasonId: number;
  episode: number;
  note: EpisodeNote | undefined;
}) {
  const toast = useToast();
  const deleted = useDeletedToast();
  const fieldId = useId();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note?.note ?? '');
  const [saving, setSaving] = useState(false);
  // ⌘Enter can come twice before the button is disabled.
  const busy = useRef(false);
  const [failure, setFailure] = useState<string | null>(null);
  // The dialog keeps the page behind it out of reach, so Undo is offered here as well as in the toast.
  const [undoToken, setUndoToken] = useState<string | null>(null);

  const open = () => {
    setText(note?.note ?? '');
    setFailure(null);
    setEditing(true);
  };

  const save = async () => {
    if (busy.current) return;
    if (!text.trim()) {
      setFailure('Write something first, or use Delete thought.');
      return;
    }
    busy.current = true;
    setSaving(true);
    try {
      if (note) await api.episodeNotes.update(note.id, { note: text.trim() });
      else await api.episodeNotes.create({ season: seasonId, episode_number: episode, note: text.trim() });
      await refresh();
      toast('Thought saved');
      setEditing(false);
    } catch (error) {
      setFailure(describeError(error));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!note) return;
    setSaving(true);
    try {
      const { undo } = await api.episodeNotes.remove(note.id);
      await refresh();
      setEditing(false);
      setUndoToken(undo ?? null);
      deleted({
        text: `Thought on episode ${episode} deleted`,
        token: undo,
        back: `Thought on episode ${episode} is back`,
      });
    } catch (error) {
      setFailure(describeError(error));
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <form
        className="episode-thought-edit"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label className="label" htmlFor={fieldId}>
          Your thought on episode {episode}
        </label>
        <textarea
          id={fieldId}
          className="field episode-thought-input"
          rows={4}
          value={text}
          autoFocus
          placeholder="What stayed with you from this episode?"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              void save();
            }
          }}
        />
        <QuestionButton kind="episode" value={text} series={seriesId} episode={episode} />
        {failure && (
          <p className="field-error" role="alert">
            {failure}
          </p>
        )}
        <p className="actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>
            Save thought
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => setEditing(false)}>
            Cancel
          </button>
          {note && (
            <button type="button" className="btn btn-quiet editor-delete-ask" disabled={saving} onClick={() => void remove()}>
              Delete thought
            </button>
          )}
        </p>
      </form>
    );
  }

  const undoHere = async () => {
    if (!undoToken) return;
    setSaving(true);
    try {
      await api.undo(undoToken);
      await invalidate('/');
      setUndoToken(null);
      toast(`Thought on episode ${episode} is back`);
    } catch (error) {
      setFailure(describeError(error));
    } finally {
      setSaving(false);
    }
  };

  if (!note && undoToken) {
    return (
      <p className="episode-thought-empty" role="status">
        Thought deleted.{' '}
        <button type="button" className="link-btn" disabled={saving} onClick={() => void undoHere()}>
          Undo
        </button>
      </p>
    );
  }

  return note?.note ? (
    <div className="episode-thought">
      <p className="quote episode-note">{note.note}</p>
      <p className="dim episode-thought-meta">
        {note.rating ? `Scored ${note.rating}/10 · ` : ''}
        <button type="button" className="link-btn" onClick={open}>
          Edit thought
        </button>
      </p>
      <LessonHistory series={seriesId} type="episode" id={note.id} />
    </div>
  ) : (
    <p className="episode-thought-empty">
      <button type="button" className="btn btn-quiet" onClick={open}>
        Write a thought
      </button>
    </p>
  );
}
