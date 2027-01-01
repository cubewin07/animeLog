import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, paths } from '../../api/endpoints';
import { describeError } from '../../api/http';
import type { Series } from '../../api/types';
import { coverOf } from '../../data/library';
import { refreshAfterWrite } from '../../data/refresh';
import { useApi } from '../../data/useApi';
import { Dialog } from '../../ui/Dialog';
import { Dropzone } from '../../ui/Dropzone';
import { CloseIcon } from '../../ui/icons';
import { SLOT, bg, sized } from '../../ui/images';
import { QuestionButton } from '../../ui/QuestionButton';
import { Select } from '../../ui/Select';
import { useToast } from '../../ui/Toast';
import '../../moments/editor.css';

interface Picked {
  key: string;
  file: File;
  preview: string;
}

/** + Add a character: name, show, why they matter, images (the first is the portrait), with a preview card. */
export function NewCharacterDialog({ series: initialSeries, onClose }: { series?: number; onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const shows = useApi<Series[]>(paths.series());
  const [name, setName] = useState('');
  const [series, setSeries] = useState<number | ''>(initialSeries ?? '');
  const [why, setWhy] = useState('');
  const [images, setImages] = useState<Picked[]>([]);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; series?: string; save?: string }>({});
  const urls = useRef<string[]>([]);
  // Added by an attempt whose images then failed: trying again finishes them, not a second copy.
  const halfSaved = useRef<number | null>(null);

  useEffect(() => {
    const created = urls.current;
    return () => created.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const add = (files: File[]) => {
    const picked = files.map((file, i) => {
      const preview = URL.createObjectURL(file);
      urls.current.push(preview);
      return { key: `${Date.now()}-${i}`, file, preview };
    });
    setImages((current) => [...current, ...picked]);
  };

  const showTitle = shows.data?.find((s) => s.id === series)?.title;

  const save = async () => {
    const found = {
      name: name.trim() ? undefined : 'Write their name.',
      series: series ? undefined : 'Pick the show they are from.',
    };
    setErrors(found);
    if (found.name || found.series || !series) return;
    setSaving(true);
    try {
      const input = { series, name: name.trim(), why: why.trim() };
      const person =
        halfSaved.current === null
          ? await api.characters.create(input)
          : await api.characters.update(halfSaved.current, input);
      halfSaved.current = person.id;
      if (images.length) {
        const saved = await api.gallery.upload(
          images.map((i) => i.file),
          { series, character: person.id }
        );
        const first = saved.results[0];
        if (first) await api.characters.setPortrait(person.id, first.id);
      }
      await refreshAfterWrite('/characters/', '/series/', '/rankings/', '/gallery/', '/moments/');
      toast(`${person.name} added`);
      onClose();
      navigate(`/character/${person.id}`);
    } catch (error) {
      setErrors({ save: describeError(error) });
      setSaving(false);
    }
  };

  return (
    <Dialog
      size="wide"
      title="New character"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <div className="editor">
        <div>
          <label className="label" htmlFor="new-character-name">
            Name
          </label>
          <input
            id="new-character-name"
            className="field editor-name"
            value={name}
            aria-invalid={Boolean(errors.name)}
            onChange={(event) => setName(event.target.value)}
          />
          {errors.name && <p className="field-error">{errors.name}</p>}

          <label className="label" htmlFor="new-character-series">
            Show
          </label>
          <Select
            id="new-character-series"
            className="new-character-select"
            value={series === '' ? '' : String(series)}
            placeholder="Pick a show"
            aria-invalid={Boolean(errors.series)}
            searchable
            searchPlaceholder="Search shows…"
            onChange={(next) => setSeries(next ? Number(next) : '')}
            options={(shows.data ?? []).map((s) => {
              const cover = coverOf(s);
              return {
                value: String(s.id),
                label: s.title,
                keywords: [s.japanese_title, s.romaji_title].filter(Boolean).join(' '),
                leading: (
                  <span
                    className="cselect-swatch"
                    style={cover ? bg(sized(cover, SLOT.small)) : undefined}
                  />
                ),
              };
            })}
          />
          {errors.series && <p className="field-error">{errors.series}</p>}

          <label className="label" htmlFor="new-character-why">
            Why they matter
          </label>
          <textarea
            id="new-character-why"
            className="field"
            rows={3}
            value={why}
            onChange={(event) => setWhy(event.target.value)}
          />
          <QuestionButton kind="character" value={why} series={series || undefined} character={name} />

          <p className="label">
            Images · {images.length}
            {images.length > 0 && ' · the first one is the portrait'}
          </p>
          <Dropzone onFiles={add} catchPaste>
            Drop, paste or click to add images
          </Dropzone>
          {images.length > 0 && (
            <ol className="editor-thumbs is-portraits">
              {images.map((image, i) => (
                <li key={image.key} className={i === 0 ? 'is-first' : undefined}>
                  <button
                    type="button"
                    className="im"
                    style={{ backgroundImage: `url(${image.preview})` }}
                    aria-label={i === 0 ? 'The portrait' : `Image ${i + 1}: use as the portrait`}
                    onClick={() => setImages([image, ...images.filter((other) => other.key !== image.key)])}
                  />
                  {i === 0 && <span className="editor-first">Portrait</span>}
                  <button
                    type="button"
                    className="editor-remove"
                    aria-label={`Remove image ${i + 1}`}
                    onClick={() => setImages(images.filter((other) => other.key !== image.key))}
                  >
                    <CloseIcon />
                  </button>
                </li>
              ))}
            </ol>
          )}
          {errors.save && (
            <p className="field-error" role="alert">
              {errors.save}
            </p>
          )}
        </div>
        <div aria-hidden="true">
          <span className="label">Preview</span>
          <div className="show-card is-portrait">
            <span
              className={`show-card-cover ${images[0] ? 'im' : 'hold'}`}
              style={images[0] ? { backgroundImage: `url(${images[0].preview})` } : undefined}
            >
              {!images[0] && 'No portrait yet'}
            </span>
            <b className="show-card-name">{name.trim() || 'Name'}</b>
            <span className="show-card-line">{showTitle ?? 'Show'}</span>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
