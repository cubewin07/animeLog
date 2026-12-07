type FileSource = FileList | File[] | DataTransfer | null | undefined;

const isDataTransfer = (source: NonNullable<FileSource>): source is DataTransfer =>
  typeof (source as DataTransfer).getData === 'function';

/** The image files in a drop, a paste or a file input, in order. Anything else is ignored. */
export function imageFiles(source: FileSource): File[] {
  if (!source) return [];
  const list = isDataTransfer(source) ? source.files : source;
  return Array.from(list).filter((file) => file.type.startsWith('image/'));
}

/** "2 images", "1 image". */
export function countImages(n: number): string {
  return `${n} ${n === 1 ? 'image' : 'images'}`;
}
