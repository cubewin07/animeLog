import { describe, expect, it } from 'vitest';
import { backupFileName, importSummary } from './backup';

describe('backupFileName', () => {
  it('dates the file in local time', () => {
    expect(backupFileName('json', new Date(2026, 11, 8))).toBe('animelog-backup-2026-12-08.json');
    expect(backupFileName('markdown', new Date(2026, 0, 5))).toBe('animelog-journal-2026-01-05.md');
  });
});

describe('importSummary', () => {
  it('says what was added', () => {
    expect(importSummary({ series: 2, characters: 1, rewatches: 0 })).toBe('Added 2 new shows, 1 new character.');
  });

  it('says when nothing was new', () => {
    expect(importSummary({ series: 0, characters: 0, rewatches: 0 })).toBe(
      'Nothing new: everything in the file is already here.'
    );
  });

  it('mentions skipped books', () => {
    expect(importSummary({ series: 1, skipped_books: 4 })).toBe(
      'Added 1 new show. 4 books were skipped, since AnimeLog keeps anime only.'
    );
  });
});
