import { describe, expect, it } from 'vitest';
import { isTyping } from './keys';

const el = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable }) as unknown as EventTarget;

describe('isTyping', () => {
  it('is true in fields', () => {
    for (const tag of ['INPUT', 'TEXTAREA', 'SELECT']) expect(isTyping(el(tag))).toBe(true);
    expect(isTyping(el('DIV', true))).toBe(true);
  });

  it('is false elsewhere', () => {
    expect(isTyping(el('BUTTON'))).toBe(false);
    expect(isTyping(null)).toBe(false);
    expect(isTyping({} as EventTarget)).toBe(false);
  });
});
