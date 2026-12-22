import { describe, expect, it } from 'vitest';
import { highlight, toOptions } from './searchModel';

describe('highlight', () => {
  it('marks every match, ignoring case', () => {
    expect(highlight("Himmel's statue for himmel", 'HIMMEL')).toEqual([
      { text: 'Himmel', match: true },
      { text: "'s statue for ", match: false },
      { text: 'himmel', match: true },
    ]);
  });

  it('leaves text alone without a query or a match', () => {
    expect(highlight('Frieren', '  ')).toEqual([{ text: 'Frieren', match: false }]);
    expect(highlight('Frieren', 'okabe')).toEqual([{ text: 'Frieren', match: false }]);
  });
});

describe('toOptions', () => {
  it('lists groups in order with where each result opens', () => {
    const options = toOptions({
      q: 'f',
      shows: [{ id: 1, title: 'Frieren', subtitle: '葬送のフリーレン', image_url: null }],
      characters: [{ id: 2, name: 'Fern', series: { id: 1, title: 'Frieren' }, image_url: null }],
      moments: [
        { id: 3, kind: 'LINE', text: 'Hi', series: { id: 1, title: 'Frieren' }, episode_number: 4, image_url: null },
      ],
      notes: [
        { type: 'episode', id: 4, series: { id: 1, title: 'Frieren' }, title: 'Season 1 · Ep 1', snippet: 'f', image_url: null },
      ],
    });
    expect(options.map((o) => [o.group, o.href])).toEqual([
      ['Shows', '/show/1'],
      ['Characters', '/character/2'],
      ['Moments', '/show/1/moments?moment=3'],
      ['Notes', '/show/1'],
    ]);
    expect(options[2].detail).toBe('Frieren · Ep 4');
  });
});
