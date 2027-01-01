import { describe, expect, it } from 'vitest';
import { initials } from './GeneratedPortrait';

describe('initials', () => {
  it('takes the first and last word', () => {
    expect(initials('Himmel the Hero')).toBe('HH');
    expect(initials('Kurisu Makise')).toBe('KM');
  });

  it('keeps a one-word name to one letter', () => {
    expect(initials('eren')).toBe('E');
  });

  it('copes with spaces, Japanese names and nothing at all', () => {
    expect(initials('  Rintaro   Okabe ')).toBe('RO');
    expect(initials('岡部 倫太郎')).toBe('岡倫');
    expect(initials('')).toBe('?');
  });
});
