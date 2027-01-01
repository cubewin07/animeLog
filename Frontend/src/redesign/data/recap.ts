import type { MomentKind, Recap, RecapCharacter, RecapMoment, RecapSeries, RecapShow } from '../api/types';

export type SlideKind = 'numbers' | 'line' | 'scene' | 'character_moment' | 'character' | 'show';

export interface NumbersSlide {
  kind: 'numbers';
  eyebrow: string;
  title: string;
  episodes: number;
  minutes: number;
  hours: number;
  momentCounts: Record<MomentKind, number>;
  series: null;
}

export interface MomentSlide {
  kind: 'line' | 'scene' | 'character_moment';
  eyebrow: string;
  title: string;
  moment: RecapMoment;
  series: RecapSeries;
}

export interface CharacterSlide {
  kind: 'character';
  eyebrow: string;
  title: string;
  character: RecapCharacter;
  series: RecapSeries;
}

export interface ShowSlide {
  kind: 'show';
  eyebrow: string;
  title: string;
  show: RecapShow;
  series: RecapSeries;
}

export type Slide = NumbersSlide | MomentSlide | CharacterSlide | ShowSlide;

function showSeries(show: RecapShow): RecapSeries {
  return {
    id: show.id,
    title: show.title,
    japanese_title: show.japanese_title,
    cover_url: show.cover_url,
  };
}

export interface NumberRow {
  key: 'time' | MomentKind;
  value: string;
  label: string;
}

/**
 * The rows under the year's episode count: the time it took, then the moments you kept.
 * The title already says how many episodes, and a zero says nothing, so neither is a row.
 */
export function numberRows(slide: NumbersSlide): NumberRow[] {
  const rows: NumberRow[] = [];
  const add = (key: NumberRow['key'], n: number, one: string, many: string) => {
    if (n > 0) rows.push({ key, value: n.toLocaleString(), label: n === 1 ? one : many });
  };
  if (slide.minutes >= 60) add('time', slide.hours, 'hour watched', 'hours watched');
  else add('time', slide.minutes, 'minute watched', 'minutes watched');
  add('SCENE', slide.momentCounts.SCENE, 'scene saved', 'scenes saved');
  add('LINE', slide.momentCounts.LINE, 'line saved', 'lines saved');
  add('CHARACTER', slide.momentCounts.CHARACTER, 'character moment saved', 'character moments saved');
  return rows;
}

/**
 * Picks the story slides for a year's recap (DESIGN §5.8).
 * Empty slides are omitted; thin years (< 10 episodes) collapse to 2–3 real slides;
 * an empty year yields [].
 */
export function recapSlides(recap: Recap): Slide[] {
  const totalMoments =
    recap.moment_counts.SCENE + recap.moment_counts.LINE + recap.moment_counts.CHARACTER;
  const hasAny =
    recap.episodes > 0 ||
    recap.minutes > 0 ||
    totalMoments > 0 ||
    recap.line !== null ||
    recap.scene !== null ||
    recap.character_moment !== null ||
    recap.character !== null ||
    recap.show !== null;

  if (!hasAny) return [];

  const slides: Slide[] = [];
  if (recap.episodes > 0 || recap.minutes > 0 || totalMoments > 0) {
    slides.push({
      kind: 'numbers',
      eyebrow: 'Year in numbers',
      title:
        recap.episodes > 0
          ? `${recap.episodes.toLocaleString()} ${recap.episodes === 1 ? 'episode' : 'episodes'}, remembered`
          : 'Moments saved this year',
      episodes: recap.episodes,
      minutes: recap.minutes,
      hours: Math.round(recap.minutes / 60),
      momentCounts: recap.moment_counts,
      series: null,
    });
  }

  if (recap.line) {
    slides.push({
      kind: 'line',
      eyebrow: 'Line of the year',
      title: 'The words you kept coming back to',
      moment: recap.line,
      series: recap.line.series,
    });
  }

  if (recap.scene) {
    slides.push({
      kind: 'scene',
      eyebrow: 'Scene of the year',
      title: 'The frame that stayed with you',
      moment: recap.scene,
      series: recap.scene.series,
    });
  }

  if (recap.character_moment) {
    slides.push({
      kind: 'character_moment',
      eyebrow: 'Character moment of the year',
      title: 'A turn worth remembering',
      moment: recap.character_moment,
      series: recap.character_moment.series,
    });
  }

  if (recap.character) {
    slides.push({
      kind: 'character',
      eyebrow: 'Character of the year',
      title: 'Who stayed on your mind',
      character: recap.character,
      series: recap.character.series,
    });
  }

  if (recap.show) {
    slides.push({
      kind: 'show',
      eyebrow: 'Show of the year',
      title: `The one that defined ${recap.year}`,
      show: recap.show,
      series: showSeries(recap.show),
    });
  }

  if (!recap.thin || slides.length <= 3) {
    return slides;
  }

  // Thin year with > 3 populated slides: keep numbers, one highlight moment, and show (else character).
  const compact: Slide[] = [];
  const numbersSlide = slides.find((s) => s.kind === 'numbers');
  const momentSlide =
    slides.find((s) => s.kind === 'line') ??
    slides.find((s) => s.kind === 'scene') ??
    slides.find((s) => s.kind === 'character_moment');
  const showSlide = slides.find((s) => s.kind === 'show');
  const characterSlide = slides.find((s) => s.kind === 'character');

  if (numbersSlide) compact.push(numbersSlide);
  if (momentSlide) compact.push(momentSlide);
  if (showSlide) compact.push(showSlide);
  else if (characterSlide) compact.push(characterSlide);

  // If numbers was absent and we only have 2 so far, include character before show.
  if (compact.length < 3 && characterSlide && !compact.includes(characterSlide)) {
    const insertAt = showSlide ? compact.length - 1 : compact.length;
    compact.splice(insertAt, 0, characterSlide);
  }

  return compact.slice(0, 3);
}

const SHORT_LABEL: Record<SlideKind, string> = {
  numbers: 'your year in numbers',
  line: 'line of the year',
  scene: 'scene of the year',
  character_moment: 'character moment',
  character: 'character of the year',
  show: 'show of the year',
};

/** Short footer hint naming what comes after slide `index`. */
export function nextSlideHint(slides: Slide[], index: number, year: number): string {
  const rest = slides.slice(index + 1);
  if (rest.length === 0) return `That was your ${year} in anime.`;
  if (rest.length === 1) return `Last up: ${SHORT_LABEL[rest[0].kind]}`;
  if (rest.length === 2) return `Next: ${SHORT_LABEL[rest[0].kind]}, then ${SHORT_LABEL[rest[1].kind]}`;
  return `Next: ${SHORT_LABEL[rest[0].kind]}, ${SHORT_LABEL[rest[1].kind]} and ${rest.length - 2} more`;
}
