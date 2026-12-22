import { describe, expect, it } from 'vitest';
import { toastDuration } from './Toast';

describe('toastDuration', () => {
  it('gives Undo the longest', () => {
    const run = () => {};
    expect(toastDuration()).toBe(2500);
    expect(toastDuration({ label: 'Next episode', run })).toBe(5000);
    expect(toastDuration({ label: 'Undo', run, undo: true })).toBe(8000);
  });
});
