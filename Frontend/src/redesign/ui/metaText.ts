const NB = " ";
const SHORT = 24;

/**
 * A "A · B · C" meta line set for wrapping: short parts never break inside ("24 August 2026",
 * "Ep 9 of 28"), and each dot stays at the end of a line instead of starting the next one.
 * Long parts (a long show title) can still wrap. Display only: data stays plain text.
 */
export function tidyMeta(line: string): string {
  return line
    .split(" · ")
    .map((part) => (part.length <= SHORT ? part.replace(/ /g, NB) : part))
    .join(`${NB}· `);
}
