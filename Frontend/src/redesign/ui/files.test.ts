import { describe, expect, it } from 'vitest';
import { countImages, imageFiles } from './files';

const file = (name: string, type: string) => new File(['x'], name, { type });

describe('imageFiles', () => {
  it('keeps images in order and drops other files', () => {
    const files = [file('a.png', 'image/png'), file('notes.txt', 'text/plain'), file('b.webp', 'image/webp')];
    expect(imageFiles(files).map((f) => f.name)).toEqual(['a.png', 'b.webp']);
  });

  it('reads the files of a drop or paste', () => {
    const transfer = { getData: () => '', files: [file('c.jpg', 'image/jpeg')] } as unknown as DataTransfer;
    expect(imageFiles(transfer).map((f) => f.name)).toEqual(['c.jpg']);
    expect(imageFiles(null)).toEqual([]);
  });
});

describe('countImages', () => {
  it('says the count in words', () => {
    expect(countImages(1)).toBe('1 image');
    expect(countImages(3)).toBe('3 images');
  });
});
