# C2: The logging flow in the app (Stage 2 front end)

**Worktree:** `.worktrees/logic` · **Branch:** `afterglow/c2-logging-ui`, already created for you from `design/afterglow-merge`, which holds your C1 work. **Front end.**

The backend endpoints come from task B1, which is being merged. Code against this contract; if the real responses differ once B1 lands, the orchestrator will tell you.

| Call | Body | Answer |
|------|------|--------|
| `POST /api/sessions/log/` | `{season?: id, movie?: id, episode_number?: n, client_id?: s}` | 201 (or 200): the `WatchSession` plus `release_progress`, `release_status`, `completed_release` and `episode_note`. 409 `{detail, open_session}` when a clock session is open on the same release |
| `PATCH /api/sessions/{id}/` | `{episode_score?: 1–10 \| null, thought?: string}` | The session plus `episode_note` |
| `POST /api/sessions/{id}/unlog/` | none | `{release_progress, release_status}` |

**Read first:**
- `Frontend/AGENTS.md`
- the draft `docs/plans/afterglow-merge/design/Watching.dc.html` (the Episode logged bar), `Session.dc.html` and `Command.dc.html`
- `pages/WatchingPage.tsx`, `pages/WatchPage.tsx` (`FinishPanel`, `wasLast`)
- `moments/useMomentOpener.tsx` (`create(context)`), `moments/draft.ts`
- `shell/Layout.tsx`, `shell/Search.tsx`, `shell/searchModel.ts`
- `api/endpoints.ts`, `api/types.ts`, `data/sessions.ts`, `data/useUndo.ts`, `ui/keys.ts`

**Styling:** use the existing tokens only. Stage 1 (another agent) restyles everything afterwards, so don't add new colours, the tint or the glow. Keep new CSS in its own file beside each component.

## 1. API client

- Add `sessions.log(body)`, `sessions.amend(id, body)` and `sessions.unlog(id)` to `api/endpoints.ts`.
- Add a `LoggedSession` type in `api/types.ts`: `WatchSession & { release_progress; release_status; completed_release; episode_note }`.
- Writes go through the existing helpers and invalidate the same paths `finish` invalidates today.

## 2. `ui/EpisodeLoggedBar.tsx` (+ `episodeLoggedBar.css`)

**Props:**
- `session: LoggedSession`
- `onUndone(): void`
- `onAddMoment(kind: MomentKind): void`
- `onDismiss(): void`

**What it shows:**
- *Episode N logged* (*Movie logged* for a movie).
- Score buttons 1–10 with `aria-pressed`. Choosing one calls `amend` at once; choosing it again clears it (`null`).
- *One thought (optional)*: an `<input>` with a label. It saves on Enter or blur through `amend`, and only when the text changed.
- *+ Scene*, *+ Line*, *+ Character* (`AddButtons` if it fits, else the same look).
- *Undo*: calls `unlog`, then `onUndone()`, and the existing toast says "Episode N unlogged".

**Behaviour:**
- `role="status"`, and it doesn't take focus when it appears.
- Esc while focus is inside dismisses it.
- A failed `amend` keeps your text and shows the error inline.

Put pure logic (when to amend, building labels) in `data/episodeLog.ts` with tests.

## 3. The watch session ends in the bar

- In `WatchPage`, *Finish episode* now calls `finish` with no score or thought, then shows `EpisodeLoggedBar` for that session. Remove `FinishPanel`.
- When the session finished the release, keep today's route to `FinishedShow` (the `wasLast` logic) instead of the bar.

## 4. *Log episode N* on Watching

- Each Watching card gets *Log episode N* (the primary button) next to *Watch episode N* (renamed *Watch episode N with clock*).
- *Log* calls `sessions.log({season, episode_number: N})` and shows `EpisodeLoggedBar` attached under that card. Logging the next one replaces the bar.
- If `completed_release` is true, navigate to `/watch/<session.id>`, which already renders `FinishedShow` for a finished, completed session (check `wasLast` handles a session with no clock time).
- A 409 shows "Episode N of X is running" with a link to `/watch/<id>`.

## 5. S / L / C on every page

- `shell/captureContext.ts`, pure and tested: `captureTarget(pathname, data) => { seriesId, seasonId?, movieId?, episodeNumber? } | null`.
  - `/show/:id` → that show, using its watching (else latest) season and the episode it's at.
  - `/character/:id` → that character's show.
  - Otherwise → the most recently active Watching season.
  - `null` when nothing fits.
  - `data` is whatever cached reads it needs (pass them in; the function itself doesn't fetch).
- `shell/useCaptureKeys.ts`, mounted once in `Layout`:
  - S / L / C open the moment editor through `useMomentOpener().create(...)` with that target and kind.
  - Ignored on `/watch/` routes (the session has its own keys), while `isTyping`, while any `dialog[open]` exists, and with modifier keys held.
  - When the target is `null`, a toast: "Open a show first to add a moment".

## 6. ⌘K actions

- `shell/searchModel.ts` gains an `'Actions'` group, first in the list, built by a pure, tested `toActions(query, context)`:
  - For each matching show you're watching: *Log {title} episode {N}*, *Watch {title} episode {N} with clock*, and *Add a scene / a line / a character moment to {title}*.
  - For a matching place name: *Go to {place}*.
  - It matches on a case-insensitive substring of the title or place.
- `SearchOption` gets `run?: () => void`, or a discriminated `action` field, whichever reads cleaner in `Search.tsx`. Enter runs the action instead of navigating.
- Actions reuse the same functions as the buttons; nothing is duplicated.

## Commits

1. `feat(api): sessions log, amend and unlog client`
2. `feat(sessions): EpisodeLoggedBar with amend and undo`
3. `feat(watch): finishing a session ends in the Episode logged bar`
4. `feat(watching): Log episode N with the bar under the card`
5. `feat(shell): S / L / C add a moment on any page`
6. `feat(search): actions in ⌘K`

**Checks:** `npm run typecheck && npm run lint && npm test` on every commit, `npm run build` before the last. Don't run e2e (other agents share the ports). Say in your report which e2e flows your change will affect (`e2e/*.e2e.ts` that click *Finish episode* or the old score panel), so the orchestrator can update them.
