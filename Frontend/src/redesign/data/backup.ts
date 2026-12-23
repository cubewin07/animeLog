/** Backup file names and the sentence shown after an import (Settings). */

export interface ImportCounts {
  series?: number;
  characters?: number;
  rewatches?: number;
  episode_notes?: number;
  moments?: number;
  /** Items put into a ranking that weren't ranked here yet. */
  ranked?: number;
  lists?: number;
  sessions?: number;
  /** What you thought of old lessons when they came back. */
  lesson_revisions?: number;
  /** Links from streaming sites to shows, used by the browser extension. */
  external_ids?: number;
  /** Image links whose image isn't in this library (images aren't in the backup). */
  skipped_images?: number;
  /** Moments whose show isn't here. */
  skipped_moments?: number;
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
    imported.episode_notes ? count(imported.episode_notes, 'episode note', 'episode notes') : null,
    imported.moments ? count(imported.moments, 'moment', 'moments') : null,
    imported.lists ? count(imported.lists, 'list', 'lists') : null,
    imported.sessions ? count(imported.sessions, 'watched episode', 'watched episodes') : null,
    imported.rewatches ? count(imported.rewatches, 'rewatch', 'rewatches') : null,
    imported.lesson_revisions
      ? count(imported.lesson_revisions, 'answer to an old lesson', 'answers to old lessons')
      : null,
    imported.external_ids ? count(imported.external_ids, 'linked site', 'linked sites') : null,
  ].filter(Boolean);
  const sentences = [parts.length ? `Added ${parts.join(', ')}.` : null];
  if (imported.ranked) {
    const were = imported.ranked === 1 ? "wasn't" : "weren't";
    sentences.push(`Ranked ${count(imported.ranked, 'item', 'items')} that ${were} ranked here yet.`);
  }
  if (!parts.length && !imported.ranked) sentences.push('Nothing new: everything in the file is already here.');
  if (imported.skipped_images)
    sentences.push(
      `${count(imported.skipped_images, 'picture was', 'pictures were')} left off moments, since the image isn't in this library.`
    );
  if (imported.skipped_moments)
    sentences.push(`${count(imported.skipped_moments, 'moment was', 'moments were')} skipped: its show isn't here.`);
  if (imported.skipped_books)
    sentences.push(
      `${count(imported.skipped_books, 'book was', 'books were')} skipped, since AnimeLog keeps anime only.`
    );
  return sentences.filter(Boolean).join(' ');
}
