/** Room a picture is given before it loads, as height over width (gallery.css holds the same 3:4). */
const GUESS = 4 / 3;

/** 2 columns on a phone, otherwise as many 210px ones as fit, up to 4 (DESIGN §4). */
export function columnCount(width: number, phone: boolean, gap = 12): number {
  if (phone) return 2;
  return Math.max(1, Math.min(4, Math.floor((width + gap) / (210 + gap))));
}

/**
 * Adds items `from`..`to` to the columns, each to the one that is shortest so far.
 * What's already placed stays put. `heights` are the columns as drawn, in column widths.
 */
export function fillColumns(
  columns: readonly (readonly number[])[],
  heights: readonly number[],
  from: number,
  to: number
): number[][] {
  const next = columns.map((column) => [...column]);
  const tall = next.map((_, c) => heights[c] ?? 0);
  for (let i = from; i < to; i += 1) {
    const shortest = tall.indexOf(Math.min(...tall));
    next[shortest].push(i);
    tall[shortest] += GUESS;
  }
  return next;
}
