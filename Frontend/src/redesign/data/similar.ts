/** Shows in your library like this one, to recommend to someone who liked it. */
import type { Genre, Series } from '../api/types';
import { releaseOf, releasesOf, showScore, showStatus, statusOf } from './library';

export interface SimilarShow {
  series: Series;
  /** The genres both have, rarest in your library first. */
  shared: Genre[];
}

const PLANNED = 'PLAN_TO_WATCH';

const started = (series: Series) => releasesOf(series).some((release) => statusOf(release) !== PLANNED);

const studioIds = (series: Series) =>
  new Set(releasesOf(series).flatMap((release) => (releaseOf(release).studios ?? []).map((studio) => studio.id)));

/**
 * The closest shows by genre, where a genre few of your shows have counts for more.
 * Equal matches go to the same studio first, then finished shows, then your score.
 */
export function similarShows(series: Series, library: Series[], limit = 6): SimilarShow[] {
  const counts = new Map<number, number>();
  for (const show of library) for (const { id } of show.genres) counts.set(id, (counts.get(id) ?? 0) + 1);
  const weight = (genre: Genre) => Math.log(1 + library.length / (counts.get(genre.id) ?? 1));
  const total = (genres: Genre[]) => genres.reduce((sum, genre) => sum + weight(genre), 0);

  const mine = new Set(series.genres.map((genre) => genre.id));
  const studios = studioIds(series);

  return library
    .filter((show) => show.id !== series.id && started(show))
    .map((show) => {
      const shared = show.genres.filter((genre) => mine.has(genre.id));
      const either = total(series.genres) + total(show.genres) - total(shared);
      return {
        series: show,
        shared: shared.sort((a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name)),
        // Rounded, so that the same genres added up in another order still tie
        match: shared.length ? Math.round((total(shared) / either) * 1e6) : 0,
        sameStudio: Number([...studioIds(show)].some((id) => studios.has(id))),
        finished: Number(showStatus(show) === 'finished'),
        score: showScore(show) ?? 0,
      };
    })
    .filter((found) => found.match > 0)
    .sort(
      (a, b) =>
        b.match - a.match ||
        b.sameStudio - a.sameStudio ||
        b.finished - a.finished ||
        b.score - a.score ||
        a.series.title.localeCompare(b.series.title)
    )
    .slice(0, limit)
    .map(({ series: show, shared }) => ({ series: show, shared }));
}
