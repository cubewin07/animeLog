/**
 * Arrow-key movement inside a role="tablist" (WAI-ARIA tabs, automatic activation).
 * Returns the index to move to, or null when the key isn't a tab key.
 * ← / → wrap around; Home and End jump to the ends.
 */
export function rovingTabIndex(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowRight':
      return (index + 1) % count;
    case 'ArrowLeft':
      return (index - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
