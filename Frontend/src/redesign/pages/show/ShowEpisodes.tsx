import { useState } from 'react';
import { paths } from '../../api/endpoints';
import type { Moment, MomentKind, Season, Series } from '../../api/types';
import { useApi } from '../../data/useApi';
import { useMomentOpener } from '../../moments/useMomentOpener';
import { Dialog } from '../../ui/Dialog';
import { MomentCard, MomentGrid } from '../../ui/MomentCard';
import { Async } from '../../ui/states';
import { AddButtons } from '../../moments/AddButtons';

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

function EpisodeDialog({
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
      {note?.note && <p className="quote episode-note">{note.note}</p>}
      {note?.rating && <p className="dim">Scored {note.rating}</p>}
      <AddButtons onAdd={add} />
      {moments.length ? (
        <MomentGrid>
          {moments.map((moment) => (
            <MomentCard key={moment.id} moment={moment} onOpen={opener.open} />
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
        const label = [
          `Episode ${episode}`,
          saved.length ? `${saved.length} moment${saved.length === 1 ? '' : 's'}` : null,
          watched ? null : 'not watched yet',
        ]
          .filter(Boolean)
          .join(', ');
        return (
          <button
            key={episode}
            type="button"
            className={`episode-tile${watched ? '' : ' is-unwatched'}`}
            aria-label={label}
            onClick={() => onOpen(episode)}
          >
            <span
              className={`episode-frame${picture ? ' im' : ''}`}
              style={picture ? { backgroundImage: `url(${picture})` } : undefined}
            >
              <span className="episode-number num">{episode}</span>
              {saved.length > 0 && <span className="episode-count num">{saved.length}</span>}
            </span>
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
