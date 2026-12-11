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

  it('counts moments, lists, sessions and rankings', () => {
    expect(importSummary({ series: 0, episode_notes: 3, moments: 2, lists: 1, sessions: 1, ranked: 4 })).toBe(
      "Added 3 episode notes, 2 moments, 1 list, 1 watched episode. Ranked 4 items that weren't ranked here yet."
    );
    expect(importSummary({ ranked: 1 })).toBe("Ranked 1 item that wasn't ranked here yet.");
  });

  it('says what was left out', () => {
    expect(importSummary({ moments: 1, skipped_images: 2, skipped_moments: 1 })).toBe(
      "Added 1 moment. 2 pictures were left off moments, since the image isn't in this library. 1 moment was skipped: its show isn't here."
    );
  });

  it('mentions skipped books', () => {
    expect(importSummary({ series: 1, skipped_books: 4 })).toBe(
      'Added 1 new show. 4 books were skipped, since AnimeLog keeps anime only.'
    );
  });
});
