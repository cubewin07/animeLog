import { describe, expect, it } from 'vitest';
import { formatTimestamp, ordinal, whereFrom, whoOf } from './format';

describe('format', () => {
  it('formats timestamps like a video player', () => {
    expect(formatTimestamp(725)).toBe('12:05');
    expect(formatTimestamp(5)).toBe('0:05');
    expect(formatTimestamp(3723)).toBe('1:02:03');
    expect(formatTimestamp(null)).toBe('');
  });

  it('says where a moment is from', () => {
    expect(whereFrom('Frieren', 14)).toBe('Frieren · Ep 14');
    expect(whereFrom('Frieren', null)).toBe('Frieren');
  });

  it('names who is in a moment', () => {
    expect(whoOf([])).toBe('');
    expect(whoOf([{ name: 'Okabe' }])).toBe('Okabe');
    expect(whoOf([{ name: 'Okabe' }, { name: 'Kurisu' }])).toBe('Okabe & Kurisu');
    expect(whoOf([{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }])).toBe('A, B and 2 more');
  });

  it('writes ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 103].map(ordinal)).toEqual([
      '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd',
    ]);
  });
});
