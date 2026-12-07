/** The new shell lives under /new until Stage 6 makes it the whole app. */
export const BASE_PATH = '/new';

export function isRedesignPath(pathname: string): boolean {
  return pathname === BASE_PATH || pathname.startsWith(`${BASE_PATH}/`);
}
