import { describe, expect, it } from 'vitest';
import { sourceLine } from './MomentCard';

describe('sourceLine', () => {
  it('formats provider and timestamp', () => {
    expect(sourceLine({ source_meta: { provider: 'anikoto' } }, '12:34')).toBe('from anikoto · 12:34');
  });

  it('formats provider alone when timestamp is empty', () => {
    expect(sourceLine({ source_meta: { provider: ' anikoto ' } }, '')).toBe('from anikoto');
  });

  it('returns null when provider is missing, blank, or non-string', () => {
    expect(sourceLine({}, '12:34')).toBeNull();
    expect(sourceLine({ source_meta: {} }, '12:34')).toBeNull();
    expect(sourceLine({ source_meta: { provider: '   ' } }, '12:34')).toBeNull();
    expect(sourceLine({ source_meta: { provider: 123 } }, '12:34')).toBeNull();
  });
});
