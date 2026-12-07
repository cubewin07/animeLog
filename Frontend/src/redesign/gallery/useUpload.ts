import { useCallback, useState } from 'react';
import { api } from '../api/endpoints';
import { describeError } from '../api/http';
import { countImages } from '../ui/files';
import { useToast } from '../ui/Toast';
import { refreshPictures } from './useGalleryViewer';

/** Save dropped or picked images to a show, or to one of its characters, and say so. */
export function useUpload() {
  const toast = useToast();
  const [uploading, setUploading] = useState(false);

  const upload = useCallback(
    async (files: File[], target: { series: number; character?: number | null }, name: string) => {
      setUploading(true);
      try {
        await api.gallery.upload(files, target);
        await refreshPictures();
        toast(`${countImages(files.length)} saved to ${name}`);
        return true;
      } catch (error) {
        toast(describeError(error));
        return false;
      } finally {
        setUploading(false);
      }
    },
    [toast]
  );

  return { upload, uploading };
}
