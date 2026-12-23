import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Character, Moment, MomentKind } from '../api/types';
import { refreshAfterWrite } from '../data/refresh';
import { useDeletedToast } from '../data/useUndo';
import { useApi } from '../data/useApi';
import { Dialog } from '../ui/Dialog';
import { Dropzone } from '../ui/Dropzone';
import { CloseIcon } from '../ui/icons';
import { KIND_INFO } from '../ui/kinds';
import { MomentCard } from '../ui/MomentCard';
import { QuestionButton } from '../ui/QuestionButton';
import { useToast } from '../ui/Toast';
import { checkDraft, draftToInput, previewOf, showFirst, type Draft, type DraftErrors, type DraftImage } from './draft';
import './editor.css';

const KINDS: MomentKind[] = ['SCENE', 'LINE', 'CHARACTER'];
const KIND_CLASS: Record<MomentKind, string> = { SCENE: 'is-scene', LINE: 'is-line', CHARACTER: 'is-character' };

function kindWord(kind: MomentKind) {
  return kind === 'CHARACTER' ? 'character moment' : KIND_INFO[kind].word.toLowerCase();
}

/** Everything a save changes: moments, rankings, galleries, characters, search, show pages. */
export function refreshAfterMoment() {
  return refreshAfterWrite('/moments/', '/rankings/', '/gallery/', '/characters/', '/series/');
}

interface MomentEditorProps {
  initial: Draft;
  onClose: () => void;
  onSaved?: (moment: Moment) => void;
}

/** New or edit: kind, text, who, episode, time, why, images; the real card as a live preview (DESIGN §6). */
export function MomentEditor({ initial, onClose, onSaved }: MomentEditorProps) {
  const toast = useToast();
  const deleted = useDeletedToast();
  const ids = useId();
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const characters = useApi<Character[]>(paths.characters(draft.series));
  const objectUrls = useRef<string[]>([]);
  // ⌘Enter can come twice before the button is disabled; one press, one moment.
  const busy = useRef(false);
  // Images already uploaded by a save that then failed, so trying again doesn't add them twice.
  const uploaded = useRef(new Map<string, number>());
  const editing = draft.id !== undefined;

  useEffect(() => {
    const urls = objectUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const set = <K extends keyof Draft>(field: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [field]: value }));
    if (field in errors) setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const addFiles = (files: File[]) => {
    const added: DraftImage[] = files.map((file) => {
      const preview = URL.createObjectURL(file);
      objectUrls.current.push(preview);
      return { key: `new-${objectUrls.current.length}`, preview, file };
    });
    setDraft((current) => ({ ...current, images: [...current.images, ...added] }));
  };

  const save = async () => {
    if (busy.current) return;
    const found = checkDraft(draft);
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    busy.current = true;
    setSaving(true);
    setFailure(null);
    try {
      const imageIds: number[] = [];
      for (const image of draft.images) {
        if (image.id !== undefined) imageIds.push(image.id);
        else if (image.file) {
          const id = uploaded.current.get(image.key) ?? (await api.images.upload(image.file)).id;
          uploaded.current.set(image.key, id);
          imageIds.push(id);
        }
      }
      const input = draftToInput(draft, imageIds);
      const saved = editing ? await api.moments.update(draft.id!, input) : await api.moments.create(input);
      void refreshAfterMoment();
      toast(`${KIND_INFO[saved.kind].word} saved`);
      onSaved?.(saved);
      onClose();
    } catch (error) {
      setFailure(describeError(error));
      busy.current = false;
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!editing || busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      const { undo } = await api.moments.remove(draft.id!);
      void refreshAfterMoment();
      const word = KIND_INFO[draft.kind].word;
      deleted({ text: `${word} deleted`, token: undo, back: `${word} is back` });
      onClose();
    } catch (error) {
      setFailure(describeError(error));
      busy.current = false;
      setSaving(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void save();
    }
  };

  const id = (name: string) => `${ids}-${name}`;
  const names = (characters.data ?? []).map((c) => c.name);
  const whoField = (label: string, big: boolean) => (
    <>
      <label className="label" htmlFor={id('who')}>
        {label}
      </label>
      <input
        id={id('who')}
        className={`field${big ? ' editor-name' : ''}`}
        value={draft.who}
        list={id('names')}
        autoComplete="off"
        aria-invalid={Boolean(errors.who)}
        aria-describedby={errors.who ? id('who-error') : undefined}
        onChange={(event) => set('who', event.target.value)}
      />
      <datalist id={id('names')}>
        {names.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {errors.who && (
        <p id={id('who-error')} className="field-error">
          {errors.who}
        </p>
      )}
    </>
  );
  const textLabel = { SCENE: 'What happens', LINE: 'The line', CHARACTER: 'What they did' }[draft.kind];
  const textField = (
    <>
      <label className="label" htmlFor={id('text')}>
        {textLabel}
      </label>
      <textarea
        id={id('text')}
        className={`field${draft.kind === 'LINE' ? ' editor-line' : ''}`}
        rows={draft.kind === 'SCENE' ? 3 : 2}
        value={draft.text}
        aria-invalid={Boolean(errors.text)}
        aria-describedby={errors.text ? id('text-error') : undefined}
        onChange={(event) => set('text', event.target.value)}
      />
      {errors.text && (
        <p id={id('text-error')} className="field-error">
          {errors.text}
        </p>
      )}
    </>
  );

  return (
    <Dialog
      size="wide"
      title={`${editing ? 'Edit' : 'New'} ${kindWord(draft.kind)} · ${draft.seriesTitle}`}
      onClose={onClose}
      footer={
        <>
          {editing &&
            (confirmDelete ? (
              <span className="editor-confirm">
                <span>Delete this {kindWord(draft.kind)}? Its images stay in the gallery.</span>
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
      <div className="editor" onKeyDown={onKeyDown}>
        <div className="editor-form">
          <div className="editor-kinds" role="group" aria-label="Kind">
            {KINDS.map((kind) => {
              const { Icon, word } = KIND_INFO[kind];
              return (
                <button
                  key={kind}
                  type="button"
                  className={`editor-kind ${KIND_CLASS[kind]}`}
                  aria-pressed={draft.kind === kind}
                  onClick={() => set('kind', kind)}
                >
                  <Icon />
                  {kind === 'CHARACTER' ? 'Character' : word}
                </button>
              );
            })}
          </div>

          {draft.kind === 'LINE' && (
            <>
              {textField}
              {whoField('Who said it', false)}
            </>
          )}
          {draft.kind === 'CHARACTER' && (
            <>
              {whoField('Who', true)}
              {textField}
            </>
          )}
          {draft.kind === 'SCENE' && textField}

          <div className="editor-row">
            {draft.movie === null && (
              <div>
                <label className="label" htmlFor={id('episode')}>
                  Episode
                </label>
                <input
                  id={id('episode')}
                  className="field num"
                  inputMode="numeric"
                  value={draft.episode}
                  aria-invalid={Boolean(errors.episode)}
                  onChange={(event) => set('episode', event.target.value.replace(/[^\d]/g, ''))}
                />
              </div>
            )}
            <div>
              <label className="label" htmlFor={id('time')}>
                Time
              </label>
              <input
                id={id('time')}
                className="field num"
                placeholder="0:00"
                value={draft.time}
                aria-invalid={Boolean(errors.time)}
                onChange={(event) => set('time', event.target.value)}
              />
            </div>
            <div className="editor-why">
              <label className="label" htmlFor={id('why')}>
                Why it matters
              </label>
              <input
                id={id('why')}
                className="field"
                placeholder="Optional"
                value={draft.why}
                onChange={(event) => set('why', event.target.value)}
              />
            </div>
          </div>
          <QuestionButton kind="moment" value={draft.why} series={draft.series} />
          {(errors.episode || errors.time) && <p className="field-error">{errors.episode ?? errors.time}</p>}

          <p className="label">
            Images · {draft.images.length}
            {draft.images.length > 1 && ' · the first one is shown on the card'}
          </p>
          <Dropzone onFiles={addFiles} catchPaste>
            Drop, paste or click to add as many as you like
          </Dropzone>
          {draft.images.length > 0 && (
            <ol className="editor-thumbs">
              {draft.images.map((image, i) => (
                <li key={image.key} className={i === 0 ? 'is-first' : undefined}>
                  <button
                    type="button"
                    className="im"
                    style={image.preview ? { backgroundImage: `url(${image.preview})` } : undefined}
                    aria-label={i === 0 ? 'Shown first on the card' : `Image ${i + 1}: show this one first`}
                    onClick={() => set('images', showFirst(draft.images, i))}
                  />
                  {i === 0 && <span className="editor-first">Shown first</span>}
                  <button
                    type="button"
                    className="editor-remove"
                    aria-label={`Remove image ${i + 1}`}
                    onClick={() =>
                      set(
                        'images',
                        draft.images.filter((other) => other.key !== image.key)
                      )
                    }
                  >
                    <CloseIcon />
                  </button>
                </li>
              ))}
            </ol>
          )}
          {failure && (
            <p role="alert" className="field-error">
              {failure}
            </p>
          )}
        </div>

        <div className="editor-preview" aria-hidden="true">
          <span className="label">Preview</span>
          <div inert>
            <MomentCard moment={previewOf(draft)} onOpen={() => {}} />
          </div>
          <p className="dim editor-hint">
            <kbd>⌘</kbd> <kbd>Enter</kbd> saves
          </p>
        </div>
      </div>
    </Dialog>
  );
}
