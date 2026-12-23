import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Moment, Season, Series } from '../api/types';
import { EpisodeMap, episodeTileInk } from './EpisodeMap';

const season = (overrides: Partial<Season> = {}): Season => ({
  id: 1,
  series: 1,
  title: 'Season 1',
  season_number: 1,
  status: 'WATCHING',
  progress: 2,
  total_episodes: 4,
  rating: null,
  notes: null,
  expectation: null,
  context: null,
  start_date: null,
  finish_date: null,
  created_at: '2026-01-01T00:00:00Z',
  episode_notes: [{ id: 1, season: 1, episode_number: 2, episode_title: null, note: 'Memorable.', rating: null, created_at: '' }],
  cover_image: null,
  image_url: null,
  ...overrides,
});

const series = (overrides: Partial<Series> = {}): Series => ({
  id: 1,
  title: 'Frieren',
  japanese_title: null,
  romaji_title: null,
  cover_image: null,
  image_url: null,
  genres: [],
  seasons: [season()],
  movies: [],
  favorite_characters: [],
  ...overrides,
});

const moment = (episode: number): Moment => ({
  id: episode,
  uuid: `u-${episode}`,
  kind: 'SCENE',
  series: 1,
  series_title: 'Frieren',
  season: 1,
  movie: null,
  episode_number: episode,
  timestamp_seconds: null,
  text: 'Scene',
  why: '',
  characters: [],
  images: [],
  rank: null,
  source: 'web',
  client_id: null,
  created_at: '',
  updated_at: '',
});

describe('episodeTileInk', () => {
  it('picks on-accent when contrast is at least 4.5:1 and falls back to ink otherwise', () => {
    expect(episodeTileInk('#9EC1E0', 'dark')).toBe('on-accent');
    expect(episodeTileInk('#2B4E73', 'light')).toBe('on-accent');
    expect(episodeTileInk('#AEAE13', 'light')).toBe('ink');
  });
});

describe('EpisodeMap', () => {
  it('renders watched, unwatched, moment dot, note ring, legend and accessible names', () => {
    const html = renderToStaticMarkup(
      <EpisodeMap series={series()} season={season()} moments={[moment(1), moment(2)]} onSelect={() => {}} />
    );
    expect(html).toContain('Lit: watched · dot: has moments · ring: has a note');
    expect(html).toContain('is-watched');
    expect(html).toContain('is-unwatched');
    expect(html).toContain('has-note');
    expect(html).toContain('episode-map-dot');
    expect(html).toContain(', not watched yet');
    expect(html).toContain(', has a note');
    expect(html).toContain(', has moments');
    expect(html).toContain('--tint:#');
  });
});
