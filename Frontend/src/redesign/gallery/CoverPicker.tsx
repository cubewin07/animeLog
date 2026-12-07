import { useState } from 'react';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { Gallery, Series } from '../api/types';
import { useApi } from '../data/useApi';
import { Dropzone } from '../ui/Dropzone';
import { countImages } from '../ui/files';
import { Async } from '../ui/states';
import { useToast } from '../ui/Toast';
import { refreshPictures } from './useGalleryViewer';
import './gallery.css';
import { SLOT, bg, sized } from '../ui/images';

/** Pick the cover from the show's gallery, or add images to pick from. */
export function CoverPicker({ series }: { series: Series }) {
  const toast = useToast();
  const gallery = useApi<Gallery>(paths.seriesGallery(series.id));
  const [busy, setBusy] = useState(false);

  const run = async (change: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await change();
      await refreshPictures();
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
                  style={bg(sized(item.thumb_url, SLOT.pick))}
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
