import { describe, expect, it } from 'vitest';
import { parseErrorBody, withQuery } from './http';

describe('parseErrorBody', () => {
  it('uses detail when DRF sends one', () => {
    const error = parseErrorBody(409, { detail: 'Another episode is already running. Finish it first.' });
    expect(error.message).toBe('Another episode is already running. Finish it first.');
    expect(error.status).toBe(409);
  });

  it('keeps field errors and leads with the first one', () => {
    const error = parseErrorBody(400, { episode_number: ['Which episode?'], text: ['Required.'] });
    expect(error.message).toBe('Which episode?');
    expect(error.fields).toEqual({ episode_number: 'Which episode?', text: 'Required.' });
  });

  it('falls back to a plain sentence', () => {
    expect(parseErrorBody(500, null).message).toBe('The server had a problem. Try again in a moment.');
    expect(parseErrorBody(404, '').message).toBe('That item no longer exists.');
  });
});

describe('withQuery', () => {
  it('drops empty values', () => {
    expect(withQuery('/gallery/', { series: 3, source: undefined, q: '' })).toBe('/gallery/?series=3');
    expect(withQuery('/moments/')).toBe('/moments/');
  });
});
