import { describe, expect, it } from 'vitest';
import { rovingTabIndex } from './tabs';

describe('rovingTabIndex', () => {
  it('moves right and left, wrapping at the ends', () => {
    expect(rovingTabIndex('ArrowRight', 0, 3)).toBe(1);
    expect(rovingTabIndex('ArrowRight', 2, 3)).toBe(0);
    expect(rovingTabIndex('ArrowLeft', 0, 3)).toBe(2);
    expect(rovingTabIndex('ArrowLeft', 2, 3)).toBe(1);
  });

  it('jumps to the first and last tab with Home and End', () => {
    expect(rovingTabIndex('Home', 2, 4)).toBe(0);
    expect(rovingTabIndex('End', 0, 4)).toBe(3);
  });

  it('ignores other keys and empty lists', () => {
    expect(rovingTabIndex('Enter', 1, 3)).toBeNull();
    expect(rovingTabIndex('ArrowDown', 1, 3)).toBeNull();
    expect(rovingTabIndex('ArrowRight', 0, 0)).toBeNull();
  });
});
