/**
 * Addresses from the old app (and from the /new trial) and where they live now,
 * so bookmarks and links in old notes keep working (Stage 6).
 */
const RULES: [RegExp, (match: RegExpMatchArray) => string][] = [
  [/^\/new(\/.*)?$/, (m) => m[1] || '/'],
  [/^\/anime\/?$/, () => '/library'],
  [/^\/anime\/(\d+)\/?$/, (m) => `/show/${m[1]}`],
  [/^\/books(\/.*)?$/, () => '/library'],
  [/^\/characters\/(\d+)\/?$/, (m) => `/character/${m[1]}`],
  [/^\/(notes|reflections|rewatches)\/?$/, () => '/journal'],
  [/^\/me(\/.*)?$/, () => '/journal'],
  [/^\/settings\/find-art\/?$/, () => '/settings'],
  [/^\/media\/?$/, () => '/settings'],
];

export function redirectFor(pathname: string): string | null {
  for (const [pattern, to] of RULES) {
    const match = pathname.match(pattern);
    if (match) return to(match);
  }
  return null;
}
