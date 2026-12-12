import type { Moment, Season, Series } from '../api/types';
import { coverOf } from '../data/library';
import { episodeCount, inSeason } from '../pages/show/ShowEpisodes';
import { contrastRatio, tintVars, useShowTint, type Theme } from './tint';
import { useResolvedTheme } from './useResolvedTheme';
import './episodeMap.css';

/**
 * Watched tiles use `--tint` as fill. If `--on-accent` fails 4.5:1 on that tint
 * (for example, bright yellow-green hues in light mode), fall back to `--ink`.
 */
export function episodeTileInk(tintHex: string, theme: Theme): 'on-accent' | 'ink' {
  const onAccent = theme === 'dark' ? '#111214' : '#FFFFFF';
  return contrastRatio(onAccent, tintHex) >= 4.5 ? 'on-accent' : 'ink';
}

export interface EpisodeMapProps {
  series: Series;
  season: Season;
  moments: Moment[];
  onSelect: (episode: number) => void;
}

/** Compact 44 px episode grid: lit = watched, red dot = moments, ochre ring = note (DESIGN §4). */
export function EpisodeMap({ series, season, moments, onSelect }: EpisodeMapProps) {
  const theme = useResolvedTheme();
  const tint = useShowTint({ title: series.title, image_url: coverOf(series) }, theme);
  const ink = episodeTileInk(tint.tint, theme);
  const count = episodeCount(season, series, moments);
  const momentEpisodes = new Set(
    moments.filter((m) => inSeason(m, season, series) && m.episode_number != null).map((m) => m.episode_number!)
  );
  const notedEpisodes = new Set(
    season.episode_notes.filter((n) => n.note.trim().length > 0).map((n) => n.episode_number)
  );

  return (
    <section className="episode-map" style={tintVars(tint)}>
      <div className="episode-map-head">
        <h2>Episodes</h2>
        <span className="episode-map-legend dim">Lit: watched · dot: has moments · ring: has a note</span>
      </div>
      <div className="episode-map-grid">
        {Array.from({ length: count }, (_, i) => i + 1).map((episode) => {
          const watched = episode <= season.progress;
          const hasMoments = momentEpisodes.has(episode);
          const hasNote = notedEpisodes.has(episode);
          const classes = [
            'episode-map-tile',
            'num',
            watched ? 'is-watched' : 'is-unwatched',
            watched && ink === 'ink' ? 'is-ink' : '',
            hasNote ? 'has-note' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <button key={episode} type="button" className={classes} onClick={() => onSelect(episode)}>
              <span className="visually-hidden">Episode </span>
              {episode}
              {!watched && <span className="visually-hidden">, not watched yet</span>}
              {hasNote && <span className="visually-hidden">, has a note</span>}
              {hasMoments && <span className="visually-hidden">, has moments</span>}
              {hasMoments && <span className="episode-map-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <p className="dim episode-map-hint">Choosing an episode opens its note and its moments together.</p>
    </section>
  );
}
