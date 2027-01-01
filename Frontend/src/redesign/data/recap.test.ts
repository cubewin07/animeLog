import { describe, expect, it } from 'vitest';
import type { Recap, RecapMoment, RecapSeries } from '../api/types';
import { nextSlideHint, numberRows, type NumbersSlide, recapSlides } from './recap';

const FRIEREN: RecapSeries = {
  id: 1,
  title: 'Frieren',
  japanese_title: '葬送のフリーレン',
  cover_url: 'https://example.com/frieren.jpg',
};

const makeMoment = (id: number, kind: RecapMoment['kind'], text: string): RecapMoment => ({
  id,
  kind,
  text,
  why: 'Worth remembering.',
  episode_number: 1,
  image_url: null,
  character: { id: 10, name: 'Himmel', image_url: null },
  series: FRIEREN,
});

function fullRecap(overrides: Partial<Recap> = {}): Recap {
  return {
    year: 2026,
    episodes: 212,
    minutes: 5088,
    moment_counts: { SCENE: 30, LINE: 41, CHARACTER: 12 },
    thin: false,
    line: makeMoment(1, 'LINE', 'You have no enemies.'),
    scene: makeMoment(2, 'SCENE', 'Sunrise over the ridge.'),
    character_moment: makeMoment(3, 'CHARACTER', 'Himmel knelt beside the flower.'),
    character: {
      id: 10,
      name: 'Himmel',
      why: 'Kindness remembered outlives the hero.',
      image_url: 'https://example.com/himmel.jpg',
      moment_count: 8,
      series: FRIEREN,
    },
    show: {
      id: 1,
      title: 'Frieren',
      japanese_title: '葬送のフリーレン',
      cover_url: 'https://example.com/frieren.jpg',
      score: 10,
      finished_release: {
        type: 'season',
        id: 5,
        title: 'Season 1',
        finish_date: '2026-03-10',
      },
    },
    ...overrides,
  };
}

describe('recapSlides', () => {
  it('returns all six slides in canonical order when populated and not thin', () => {
    const slides = recapSlides(fullRecap());
    expect(slides.map((s) => s.kind)).toEqual([
      'numbers',
      'line',
      'scene',
      'character_moment',
      'character',
      'show',
    ]);
    expect(slides[0]).toMatchObject({ kind: 'numbers', episodes: 212, hours: 85, series: null });
    expect(slides[5]).toMatchObject({ kind: 'show', title: 'The one that defined 2026' });
  });

  it('drops slides with no data', () => {
    const slides = recapSlides(
      fullRecap({
        line: null,
        character_moment: null,
        character: null,
      })
    );
    expect(slides.map((s) => s.kind)).toEqual(['numbers', 'scene', 'show']);
  });

  it('collapses a thin year to at most 3 populated slides without blanks', () => {
    const thinAll = recapSlides(fullRecap({ episodes: 6, minutes: 144, thin: true }));
    expect(thinAll.map((s) => s.kind)).toEqual(['numbers', 'line', 'show']);

    const thinPartial = recapSlides(
      fullRecap({
        episodes: 4,
        minutes: 96,
        thin: true,
        line: null,
        show: null,
      })
    );
    expect(thinPartial.map((s) => s.kind)).toEqual(['numbers', 'scene', 'character']);

    const thinMinimal = recapSlides(
      fullRecap({
        episodes: 3,
        minutes: 72,
        moment_counts: { SCENE: 0, LINE: 0, CHARACTER: 0 },
        thin: true,
        line: null,
        scene: null,
        character_moment: null,
        character: null,
      })
    );
    expect(thinMinimal.map((s) => s.kind)).toEqual(['numbers', 'show']);
  });

  it('returns zero slides for an empty year', () => {
    const empty = recapSlides({
      year: 2020,
      episodes: 0,
      minutes: 0,
      moment_counts: { SCENE: 0, LINE: 0, CHARACTER: 0 },
      thin: true,
      line: null,
      scene: null,
      character_moment: null,
      character: null,
      show: null,
    });
    expect(empty).toEqual([]);
  });

  it('lists the time and the moments of the year, without zeros and without the count in the title', () => {
    const slides = recapSlides(
      fullRecap({ episodes: 2229, minutes: 53496, moment_counts: { SCENE: 1, LINE: 0, CHARACTER: 12 } })
    );
    const numbers = slides[0] as NumbersSlide;
    expect(numbers.title).toBe(`${(2229).toLocaleString()} episodes, remembered`);
    expect(numberRows(numbers)).toEqual([
      { key: 'time', value: '892', label: 'hours watched' },
      { key: 'SCENE', value: '1', label: 'scene saved' },
      { key: 'CHARACTER', value: '12', label: 'character moments saved' },
    ]);
    expect(recapSlides(fullRecap({ episodes: 1 }))[0].title).toBe('1 episode, remembered');
  });

  it('builds footer hints for each slide position', () => {
    const slides = recapSlides(fullRecap());
    expect(nextSlideHint(slides, 0, 2026)).toBe('Next: line of the year, scene of the year and 3 more');
    expect(nextSlideHint(slides, 3, 2026)).toBe('Next: character of the year, then show of the year');
    expect(nextSlideHint(slides, 4, 2026)).toBe('Last up: show of the year');
    expect(nextSlideHint(slides, 5, 2026)).toBe('That was your 2026 in anime.');
  });
});
