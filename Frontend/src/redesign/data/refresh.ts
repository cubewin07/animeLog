import { invalidate } from './store';

/**
 * Views worked out from the rest of the journal: the timeline, the numbers on Me, the heatmap,
 * the recap, search, the lesson that comes back, then and now, the episode curve, and what you watched around the same time. Any write can change them, and the cache never expires on its own.
 */
const DERIVED = ['/journal/', '/stats/', '/activity/', '/recap/', '/search/', '/lessons/', '/seasons/', '/movies/', '/rewatches/'];

/** After a write: `prefixes` are what it changed directly; the views worked out from it follow. */
export function refreshAfterWrite(...prefixes: string[]): Promise<void> {
  return invalidate(...prefixes, ...DERIVED);
}
