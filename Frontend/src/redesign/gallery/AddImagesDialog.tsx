import { useEffect, useRef, useState } from 'react';
import { paths } from '../api/endpoints';
import type { Series } from '../api/types';
import { coverOf } from '../data/library';
import { useApi } from '../data/useApi';
import { Dialog } from '../ui/Dialog';
import { GeneratedCover } from '../ui/GeneratedCover';
import { countImages, imageFiles } from '../ui/files';
import { CloseIcon } from '../ui/icons';
import { useUpload } from './useUpload';
import '../moments/editor.css';
import { SLOT, bg, sized } from '../ui/images';

interface Picked {
  key: string;
  file: File;
  preview: string;
}

interface AddImagesDialogProps {
  files: File[];
  /** The show you were looking at, chosen for you. */
  series?: number | null;
  onClose: () => void;
  onSaved: (series: number) => void;
}

/**
 * Adding images without opening a show (README §3 Gallery): which show they're from,
 * and, if you like, which character. You can add or remove some before saving.
 */
export function AddImagesDialog({ files, series: initial, onClose, onSaved }: AddImagesDialogProps) {
  const shows = useApi<Series[]>(paths.series());
  const { upload, uploading } = useUpload();
  const [series, setSeries] = useState<number | null>(initial ?? null);
  const [character, setCharacter] = useState<number | null>(null);
  const urls = useRef<string[]>([]);
  const more = useRef<HTMLInputElement>(null);
  const toPicked = (list: File[]) =>
    list.map((file, i) => {
      const preview = URL.createObjectURL(file);
      urls.current.push(preview);
      return { key: `${Date.now()}-${i}-${file.name}`, file, preview };
    });
  const [images, setImages] = useState<Picked[]>(() => toPicked(files));

  useEffect(() => {
    const created = urls.current;
    return () => created.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const show = shows.data?.find((s) => s.id === series);
  const person = show?.favorite_characters.find((c) => c.id === character);
  const target = person?.name ?? show?.title;

  const save = async () => {
    if (!show || !images.length) return;
    const ok = await upload(
      images.map((i) => i.file),
      { series: show.id, character: person?.id ?? null },
      target ?? show.title
    );
    if (ok) {
      onSaved(show.id);
      onClose();
    }
  };

  return (
    <Dialog
      size="wide"
      title={`Save ${countImages(images.length)}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!show || !images.length || uploading}
            onClick={() => void save()}
          >
            {uploading ? 'Saving…' : show ? `Save to ${target}` : 'Pick a show first'}
          </button>
        </>
      }
    >
      <ol className="editor-thumbs add-thumbs">
        {images.map((image, i) => (
          <li key={image.key}>
            <span className="im" style={{ backgroundImage: `url(${image.preview})` }} aria-hidden="true" />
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
        <li>
          <button type="button" className="hold add-more" onClick={() => more.current?.click()}>
            + More
          </button>
          <input
            ref={more}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(event) => {
              const added = imageFiles(event.target.files);
              event.target.value = '';
              if (added.length) setImages((current) => [...current, ...toPicked(added)]);
            }}
          />
        </li>
      </ol>

      <p className="label" id="add-images-show">
        Which show are they from?
      </p>
      <div className="picker" role="group" aria-labelledby="add-images-show">
        {(shows.data ?? []).map((s) => {
          const cover = coverOf(s);
          return (
            <button
              key={s.id}
              type="button"
              className="picker-item"
              aria-pressed={series === s.id}
              onClick={() => {
                setSeries(s.id);
                setCharacter(null);
              }}
            >
              {cover ? (
                <span className="picker-cover im" style={bg(sized(cover, SLOT.thumb))} aria-hidden="true" />
              ) : (
                <GeneratedCover
                  title={s.title}
                  japaneseTitle={s.japanese_title}
                  slot="compact"
                  className="picker-cover"
                  decorative
                />
              )}
              <span className="picker-name">{s.title}</span>
            </button>
          );
        })}
      </div>

      {show && (
        <>
          <p className="label" id="add-images-character">
            Of one character? <span className="dim">Optional</span>
          </p>
          <div className="chips" role="group" aria-labelledby="add-images-character">
            <button type="button" className="chip" aria-pressed={character === null} onClick={() => setCharacter(null)}>
              Just the show
            </button>
            {show.favorite_characters.map((c) => (
              <button
                key={c.id}
                type="button"
                className="chip"
                aria-pressed={character === c.id}
                onClick={() => setCharacter(c.id)}
              >
                {c.image_url ? (
                  <span className="chip-face im" style={bg(sized(c.image_url, SLOT.small))} aria-hidden="true" />
                ) : (
                  <span className="chip-face hold" aria-hidden="true" />
                )}
                {c.name}
              </button>
            ))}
          </div>
        </>
      )}
    </Dialog>
  );
}
