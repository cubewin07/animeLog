/** Backup file names and the sentence shown after an import (Settings). */

export interface ImportCounts {
  series?: number;
  characters?: number;
  rewatches?: number;
  /** Books in an older backup; AnimeLog no longer keeps books (D5). */
  skipped_books?: number;
}

export function backupFileName(kind: 'json' | 'markdown', now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return kind === 'json' ? `animelog-backup-${day}.json` : `animelog-journal-${day}.md`;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function importSummary(imported: ImportCounts): string {
  const parts = [
    imported.series ? count(imported.series, 'new show', 'new shows') : null,
    imported.characters ? count(imported.characters, 'new character', 'new characters') : null,
    imported.rewatches ? count(imported.rewatches, 'rewatch', 'rewatches') : null,
  ].filter(Boolean);
  const added = parts.length ? `Added ${parts.join(', ')}.` : 'Nothing new: everything in the file is already here.';
  const books = imported.skipped_books
    ? ` ${count(imported.skipped_books, 'book was', 'books were')} skipped, since AnimeLog keeps anime only.`
    : '';
  return added + books;
}
