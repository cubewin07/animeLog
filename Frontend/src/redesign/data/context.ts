/** What was happening when you watched something (issue #14): the rules, kept apart from React. */
import type { AroundWatch, WorkDays } from '../api/types';
import { formatWatchDate } from './rewatches';

/** "1 March 2026 – 20 March 2026", one date for one day, or "since 1 March 2026". */
export function spanText(span: { from: string; to: string; ongoing: boolean }): string {
  const from = formatWatchDate(span.from) ?? '';
  if (span.ongoing) return `since ${from}`;
  return span.from === span.to ? from : `${from} – ${formatWatchDate(span.to)}`;
}

/** What of the show it was: "Season 2 · rewatch · 9/10". A season named like its show says nothing new. */
export function watchDetail(watch: AroundWatch): string {
  const { release, series, rating } = watch;
  return [
    release && release.title !== series.title ? release.title : null,
    watch.is_rewatch ? 'rewatch' : null,
    rating ? `${rating}/10` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

const hours = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 60)} h`);

/** "You were working on pulse and notes: 7 commits and 2 h in focus on 2 days." */
export function workLine(work: WorkDays | null | undefined): string | null {
  if (!work) return null;
  const and = new Intl.ListFormat('en', { type: 'conjunction' });
  const figures = [
    work.commits ? `${work.commits} ${work.commits === 1 ? 'commit' : 'commits'}` : null,
    work.focus_min ? `${hours(work.focus_min)} in focus` : null,
    !work.commits && !work.focus_min && work.active_min ? `${hours(work.active_min)} at your Mac` : null,
  ].filter((text) => text !== null);
  const names = work.projects.map((name) => name.split('/').pop() ?? name);
  if (!figures.length && !names.length) return null;
  const amount = figures.length ? `${and.format(figures)} on ${work.days === 1 ? '1 day' : `${work.days} days`}` : '';
  if (!names.length) return `You had ${amount}.`;
  return `You were working on ${and.format(names)}${amount ? `: ${amount}` : ''}.`;
}
