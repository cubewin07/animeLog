import { useRef } from 'react';
import { imageFiles } from '../ui/files';

/** "+ Add images" as a tile in an image grid: opens the file picker. */
export function AddImagesTile({
  onFiles,
  label = '+ Add images',
}: {
  onFiles: (files: File[]) => void;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="tile hold" onClick={() => input.current?.click()}>
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => {
          const files = imageFiles(event.target.files);
          event.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}
