import { paths } from '../../api/endpoints';
import type { Gallery, Series } from '../../api/types';
import { useApi } from '../../data/useApi';
import { altOf, useGalleryViewer } from '../../gallery/useGalleryViewer';
import { useUpload } from '../../gallery/useUpload';
import { Dropzone } from '../../ui/Dropzone';
import { Async } from '../../ui/states';
import { ImageTile } from '../../ui/ImageTile';

/** Every image of the show and its moments. Drop, paste or pick to add; open one to make it the cover. */
export function ShowGallery({ series }: { series: Series }) {
  const gallery = useApi<Gallery>(paths.seriesGallery(series.id));
  const viewer = useGalleryViewer();
  const { upload, uploading } = useUpload();

  return (
    <>
      <div className="show-drop">
        <Dropzone
          catchPaste={!viewer.isOpen}
          disabled={uploading}
          onFiles={(files) => void upload(files, { series: series.id }, series.title)}
        >
          {uploading ? 'Saving…' : `Drop images here, paste, or click to choose. They're saved to ${series.title}.`}
        </Dropzone>
      </div>
      <Async resource={gallery} empty="No images here yet." isEmpty={(data) => data.results.length === 0}>
        {(data) => (
          <div className="tiles">
            {data.results.map((item, i) => (
              <ImageTile
                key={`${item.id}-${i}`}
                url={item.thumb_url}
                label={altOf(item)}
                badge={series.cover_image === item.id ? 'Cover' : null}
                onOpen={() => viewer.show(data.results, i)}
              />
            ))}
          </div>
        )}
      </Async>
      {viewer.element}
    </>
  );
}
