/** Lessons that come back, then and now, and the episode curve: the rules, kept apart from React. */
import type { CurvePoint, EpisodeCurve, Lesson, LessonRevision, LessonVerdict } from '../api/types';

export const VERDICTS: Record<LessonVerdict, string> = {
  STILL_TRUE: 'Still true',
  DIFFERENT: 'I see it differently now',
  REVISED: 'Reworded',
};

/** Where a lesson came from: "Frieren · Season 1 · episode 3 · 9/10". */
export function lessonSource(lesson: Lesson): string {
  const { series, release, episode_number: episode, rating } = lesson;
  return [
    series.title,
    release.title === series.title ? null : release.title,
    episode ? `episode ${episode}` : null,
    rating ? `${rating}/10` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function revisionsOf(
  revisions: readonly LessonRevision[] | undefined,
  type: LessonRevision['target_type'],
  id: number
): LessonRevision[] {
  return (revisions ?? []).filter((r) => r.target_type === type && r.target_id === id);
}

/** "7 → 9 after the rewatch", or null when there aren't two scores to compare. */
export function driftLine(drift: [number, number] | null, rewatches: number): string | null {
  if (!drift) return null;
  const after = rewatches === 1 ? 'after the rewatch' : `after ${rewatches} rewatches`;
  return drift[0] === drift[1] ? `Still ${drift[1]} ${after}` : `${drift[0]} → ${drift[1]} ${after}`;
}

/** "+2", "−1" or "same" next to a score that followed another one. */
export function changeLabel(change: number | null): string | null {
  if (change === null) return null;
  if (change === 0) return 'same';
  return change > 0 ? `+${change}` : `−${-change}`;
}

/** Scored episodes in unbroken runs, so the line stops where an episode has no score. */
export function runs(points: readonly CurvePoint[]): CurvePoint[][] {
  const out: CurvePoint[][] = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (last && last[last.length - 1].episode === point.episode - 1) last.push(point);
    else out.push([point]);
  }
  return out;
}

/** Episode numbers to write under the curve: the first, the last and even steps between. */
export function episodeTicks(count: number, room: number): number[] {
  if (count <= 1) return [1];
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((s) => count / s <= room) ?? count;
  const ticks = [1];
  for (let n = step === 1 ? 2 : step; n < count; n += step) if (n - 1 > (step === 1 ? 0 : step / 2) && count - n >= step / 2) ticks.push(n);
  return [...ticks, count];
}

/** The scored episode closest to `episode`, on any line. */
export function nearestEpisode(curve: EpisodeCurve, episode: number): number | null {
  const scored = [curve.first, ...curve.rewatches].flat().map((p) => p.episode);
  if (!scored.length) return null;
  return scored.reduce((best, n) => (Math.abs(n - episode) < Math.abs(best - episode) ? n : best));
}

export const scoredCount = (curve: EpisodeCurve) => new Set([curve.first, ...curve.rewatches].flat().map((p) => p.episode)).size;

export const passName = (index: number, passes: number) =>
  index === 0 ? 'First watch' : passes === 2 ? 'Rewatch' : `Rewatch ${index}`;
