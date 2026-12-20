# Extension

Chromium Manifest V3 extension (Dia / Chrome) for automatic watch-session tracking on user-allowlisted sites and one-hotkey moment capture into AnimeLog.

## Commands

Run from `Extension/`:

| Command | What |
|---|---|
| `npm ci` | Install dependencies |
| `npm run typecheck` | TypeScript check (`tsc --noEmit`) |
| `npm test` | Run Vitest unit tests |
| `npm run build` | Build ES modules + IIFE content scripts into `Extension/dist/` |

Load `Extension/dist/` unpacked in Dia or Chrome (`chrome://extensions` → Developer mode → Load unpacked).

## Rules

- **Allowlist-only injection:** Never register `content/detector.js` globally on `<all_urls>`. The service worker inspects `tab.url` against the user's Site Allowlist in Settings and injects `detector.js` (`allFrames: true`) only into matching tabs. Every incoming `video-event` is re-checked against `sender.tab.url`.
- **ID-first matching:** Match shows via `ExternalId` (`myanimelist` first, then provider id such as `anikoto`), never by scraped name or URL slug.
- **Always-on tracking vs hotkey:** Watch sessions (`POST /api/sessions/`, debounced `pause/`, `resume/`, `finish/`) run automatically on allowlisted tabs without pressing the hotkey. Moments require `Command+Shift+1`.
- **Queue-first persistence:** Never lose a save when offline or when the backend sleeps.
