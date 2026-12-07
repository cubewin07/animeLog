import { describe, expect, it } from 'vitest';
import { isRedesignPath } from './basePath';

describe('isRedesignPath', () => {
  it('matches /new and anything under it', () => {
    expect(isRedesignPath('/new')).toBe(true);
    expect(isRedesignPath('/new/')).toBe(true);
    expect(isRedesignPath('/new/library')).toBe(true);
  });

  it('leaves the old app alone', () => {
    expect(isRedesignPath('/')).toBe(false);
    expect(isRedesignPath('/newsletter')).toBe(false);
    expect(isRedesignPath('/anime/new')).toBe(false);
  });
});
