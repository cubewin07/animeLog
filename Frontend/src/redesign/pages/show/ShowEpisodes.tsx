import { useState } from 'react';
import { paths } from '../../api/endpoints';
import type { Moment, MomentKind, Season, Series } from '../../api/types';
import { useApi } from '../../data/useApi';
import { useMomentOpener } from '../../moments/useMomentOpener';
import { Dialog } from '../../ui/Dialog';
import { MomentCard, MomentGrid } from '../../ui/MomentCard';
import { Async } from '../../ui/states';
import { AddButtons } from '../../moments/AddButtons';
import { EpisodeThought } from './EpisodeThought';
import { SLOT, bg, sized } from '../../ui/images';

/** A moment saved without a season belongs to the show's only season, if it has just one. */
export function inSeason(moment: Moment, season: Season, series: Series) {
  if (moment.season !== null) return moment.season === season.id;
  return moment.movie === null && series.seasons.length === 1;
}

/** How many tiles a season gets: its total, or as far as you've watched or saved. */
export function episodeCount(season: Season, series: Series, moments: Moment[]) {
  if (season.total_episodes) return season.total_episodes;
  const saved = moments.filter((m) => inSeason(m, season, series)).map((m) => m.episode_number ?? 0);
  return Math.max(season.progress, ...saved, 1);
}

export function EpisodeDialog({
  series,
  season,
  episode,
  moments,
  onClose,
}: {
  series: Series;
  season: Season;
  episode: number;
  moments: Moment[];
  onClose: () => void;
}) {
  const opener = useMomentOpener();
  const note = season.episode_notes.find((n) => n.episode_number === episode);
  const add = (kind: MomentKind) =>
    opener.create({ kind, series: series.id, seriesTitle: series.title, season: season.id, episode });
  const many = series.seasons.length > 1;

  return (
    <Dialog
      size="wide"
      title={`${series.title}${many ? ` · ${season.title}` : ''} · Episode ${episode}`}
      onClose={onClose}
    >
      <EpisodeThought seriesId={series.id} seasonId={season.id} episode={episode} note={note} />
      <AddButtons onAdd={add} />
      {moments.length ? (
        <MomentGrid>
          {moments.map((moment) => (
            <MomentCard key={moment.id} moment={moment} onOpen={opener.open} showSeries={false} />
          ))}
        </MomentGrid>
      ) : (
        <p className="empty">Nothing saved from this episode yet.</p>
      )}
      {opener.element}
    </Dialog>
  );
}

function SeasonTiles({
  series,
  season,
  moments,
  onOpen,
}: {
  series: Series;
  season: Season;
  moments: Moment[];
  onOpen: (episode: number) => void;
}) {
  const count = episodeCount(season, series, moments);
  return (
    <div className="episodes">
      {Array.from({ length: count }, (_, i) => i + 1).map((episode) => {
        const saved = moments.filter((m) => inSeason(m, season, series) && m.episode_number === episode);
        const picture = saved.flatMap((m) => m.images)[0]?.thumb_url;
        const watched = episode <= season.progress;
        const next = episode === season.progress + 1;
        const note = season.episode_notes.find((n) => n.episode_number === episode);
        const state = watched ? 'is-watched' : next ? 'is-next' : 'is-unwatched';
        return (
          <button
            key={episode}
            type="button"
            className={`episode-tile ${state}${picture ? ' im' : ''}${note?.note || saved.length ? ' has-gist' : ''}`}
            style={bg(sized(picture, SLOT.frame))}
            onClick={() => onOpen(episode)}
          >
            {/* Named by its own text, with the words a screen reader needs hidden from sight (WCAG 2.5.3). */}
            <span className="episode-top">
              <span className="episode-number num">
                <span className="visually-hidden">Episode </span>
                {episode}
              </span>
              {next && <span className="episode-next">Up next</span>}
              {!watched && !next && <span className="visually-hidden">, not watched yet</span>}
              {note?.rating ? (
                <span className="episode-score num">
                  <span className="visually-hidden">, scored </span>
                  {note.rating}
                  <span aria-hidden="true" className="episode-score-of">/10</span>
                  <span className="visually-hidden"> out of 10</span>
                </span>
              ) : null}
            </span>
            {note?.note && (
              <span className="episode-gist">
                <span className="visually-hidden">: </span>
                {note.note}
              </span>
            )}
            {saved.length > 0 && (
              <span className="episode-count num">
                <span className="visually-hidden">, </span>
                {saved.length} {saved.length === 1 ? 'moment' : 'moments'}
              </span>
            )}
          </button>
        );
      })}
      {series.seasons.length === 0 && <p className="empty">No seasons yet.</p>}
    </div>
  );
}

/** Episodes: numbered tiles per season; one opens that episode's thought and moments. */
export function ShowEpisodes({ series }: { series: Series }) {
  const moments = useApi<Moment[]>(paths.moments({ series: series.id }));
  const [open, setOpen] = useState<{ season: number; episode: number } | null>(null);
  const seasons = [...series.seasons].sort((a, b) => (a.season_number ?? 0) - (b.season_number ?? 0));
  const many = seasons.length > 1;
  const openSeason = open && seasons.find((s) => s.id === open.season);

  if (!seasons.length) return <p className="empty">This show has no seasons yet, so there are no episodes to show.</p>;

  return (
    <Async resource={moments}>
      {(list) => (
        <>
          {seasons.map((season) => (
            <section key={season.id}>
              {many && <h2>{season.title}</h2>}
              <SeasonTiles
                series={series}
                season={season}
                moments={list}
                onOpen={(episode) => setOpen({ season: season.id, episode })}
              />
            </section>
          ))}
          {open && openSeason && (
            <EpisodeDialog
              series={series}
              season={openSeason}
              episode={open.episode}
              moments={list.filter((m) => inSeason(m, openSeason, series) && m.episode_number === open.episode)}
              onClose={() => setOpen(null)}
            />
          )}
        </>
      )}
    </Async>
  );
}
