# Watch Capture: implementation

Phases are ordered so each one is usable on its own. Phase 0 runs on your machine (your monitors, your browser, your sites). The cloud agent cannot test fullscreen, displays or DRM. Phases 1 and 3 do not depend on Phase 0's results and can start in parallel.

Sizes: S ≈ half a day, M ≈ 1–2 days, L ≈ 3–5 days.

## Phase 0: spikes (on your machine) — S each

Throwaway code under `Extension/spikes/` (not shipped). Each spike has a yes/no answer that confirms or changes a decision.

| # | Spike | Pass when | If it fails |
|---|---|---|---|
| 0.1 | **Overlay over fullscreen.** Content script adds a `popover="manual"` with an extension iframe while a player is fullscreen. Test a plain `<video>` page and each site you watch, including one whose player is in a cross-origin iframe. | The panel shows above the video, typing `f`/`Space` in it does nothing to the player, closing it leaves fullscreen on. | Overlay mode is dropped for that site. Second-monitor or "exit fullscreen, then panel" becomes the fallback. |
| 0.2 | **Second-monitor popup.** `chrome.windows.create` on the other display while the video is fullscreen, then refocus the watch window. | Fullscreen stays on during and after (check Windows and macOS if you use both). | Second-monitor mode is not offered on that OS. |
| 0.3 | **Global hotkey.** `Ctrl+Shift+1` with `global: true`, pressed with focus in Chrome, in another app, and on the other monitor. | The command fires in all three cases and the watch tab is found. | Document that Chrome must be focused. Consider a tiny native helper later. |
| 0.4 | **Tab capture and DRM.** Arm capture on each site you watch and save 5 s. | Non-black video and audible audio on the non-DRM sites. The audio loopback keeps sound playing. Also check: does capture survive a same-tab navigation to the next episode? Does a global hotkey press count as an invocation? | Screenshot/clip are marked "not available on this site". If capture dies on navigation, re-arm automatically on the next hotkey press. |
| 0.5 | **WebCodecs ring buffer + mux.** Encode 90 s, cut the last 30 s from a keyframe, mux to WebM with `mediabunny`. | The file plays in Chrome and VLC with audio in sync, and uploads to Cloudinary. | Switch to the `MediaRecorder` overlapping-segment fallback (`design.md` §6). |

Write the results into a `spikes.md` next to this file and adjust the decisions table in `README.md` if a spike failed.

## Phase 1: `Moment` backend — M

Files:

- `Backend/animeLog/models.py`: `MomentKind`, `Moment` (fields, constraints and `clean()` as in `design.md` §8), `video_storage` callable.
- `Backend/animeLog/migrations/00XX_moment.py`: via `makemigrations`. Do not delete `db.sqlite3`.
- `Backend/animeLog/services/title_match.py`: normalisation and ranking for `/match/`.
- `Backend/animeLog/services/moments.py`: `create_moment` (idempotent on `client_id`, screenshot → `Image` in folder `Moments`), `file_moment`, `fold_moment`.
- `Backend/animeLog/serializers.py`: `MomentSerializer` (read and write, mirrors model validation, clip size cap of 100 MB), `MomentFileSerializer`.
- `Backend/animeLog/views.py`: `MomentViewSet` with `file`, `fold` and `match` actions. Thin: it calls the services.
- `Backend/animeLog/urls.py`: `router.register(r"moments", MomentViewSet, basename="moment")`.
- `StatsView`: add `moments_inbox`.
- `Backend/animeLog/admin.py`: `MomentAdmin`.
- `Backend/AGENTS.md`: add `Moment` to "Shipped" and the resource list.
- Root `AGENTS.md`: add `Moment` to the models table.

Tests (`Backend/animeLog/tests.py` or a new `tests/test_moments.py`):

- Constraints: season and movie together rejected; `episode_number` without a season rejected; empty moment (no text, screenshot or clip) rejected; episode beyond `total_episodes` rejected.
- Create JSON → `201`; same `client_id` again → `200`, still one row.
- Multipart create with a screenshot → `Image` created in folder `Moments` (storage patched, as the existing image tests do).
- Filters: `status=inbox`, `status=filed`, `season` + `episode`.
- `file`: to season + episode, to movie, back to inbox; `mark_progress` bumps progress and respects `total_episodes`.
- `fold`: creates the `EpisodeNote` when missing, appends when present, formats timestamp and speaker, rejects unfiled and movie moments.
- `match`: exact title, romaji title, "Season 2" suffix, `WATCHING` ranked first, empty result.
- Delete removes the screenshot `Image` file and the clip file.

Done when: `python manage.py test animeLog` passes, and a moment can be created, filed and folded through the browsable API.

Optional, same phase or later: MCP tools in `Backend/animeLog/mcp/tools.py` (`list_moments`, `file_moment`, `fold_moment`) so an agent can help sort the inbox.

## Phase 2: extension with text capture — L

Create `Extension/` with:

```
Extension/
  AGENTS.md                 stack, commands, rules (below)
  package.json              vite, typescript, react, react-dom, vitest, @types/chrome
  tsconfig.json
  vite.config.ts            multi-entry: panel, options, popup, offscreen (ES modules);
  vite.content.config.ts    content scripts built separately as IIFE (executeScript needs classic scripts)
  public/manifest.json
  src/
    background/service-worker.ts   command handler, watch-tab tracking, snapshot, open panel
    background/display.ts          overlay vs second monitor, display selection, window reuse
    background/api.ts              fetch to Django, client_id, multipart
    background/queue.ts            IndexedDB pending store, alarm retry, badge
    content/detector.ts            video discovery, play/pause reports, currentTime, adapters
    content/overlay.ts             popover + shadow root + iframe, focus restore
    sites/generic.ts               JSON-LD, og:title, title regex
    sites/index.ts                 adapter registry
    panel/                         React: Picker, NoteForm, QuoteForm, LessonForm, TimestampNudge, MatchChip
    options/                       API URL, display mode, pause, pre-capture screenshot, enabled sites
    popup/                         toolbar: enable on this site, unsynced list, (later) arm buffer
    shared/messages.ts             typed message contracts between SW, content, panel
    shared/types.ts                Moment payload types mirroring the API
```

Steps:

1. Manifest, build, load unpacked; the `open-capture` command logs to the service worker.
2. "Enable on this site" in the toolbar popup → `chrome.permissions.request` → `chrome.scripting.registerContentScripts` for the detector.
3. Detector + snapshot (no UI): press the hotkey, the service worker logs a correct `CaptureSnapshot`.
4. Panel page with picker and Note/Quote/Lesson forms, hosted in a normal tab for development.
5. Overlay host (popover + iframe) with focus restore.
6. Second-monitor host and `auto` mode.
7. API client + offline queue + badge. Save goes queue-first.
8. Options page.

Tests: `vitest` for `sites/generic.ts` (real-world title samples), video selection, snapshot assembly, queue retry and idempotency (fake IndexedDB). Manual checklist below.

Also in this phase:

- Root `AGENTS.md`: add `Extension/` to the layout, an `extension` row to agent routing, and the stack decision (Chromium MV3, Vite + TypeScript, React for extension pages only).
- `.github/workflows/`: an `extension-build` job (`npm ci`, `tsc --noEmit`, `vitest run`, `vite build`).

Done when: on a real episode, fullscreen, `Ctrl+Shift+1` → `2` → type a quote → `Ctrl+Enter` lands a moment in Django in under 5 seconds, without leaving fullscreen, on both overlay and second-monitor modes. With Django stopped, the moment waits in the queue and syncs once it starts.

## Phase 3: SPA inbox and moments — M

Can start right after Phase 1.

- `Frontend/src/types/index.ts`: `MomentKind`, `Moment`.
- `Frontend/src/api/client.ts`: list, update, delete, file, fold, match.
- `Frontend/src/views/InboxView.tsx` + route + navigation entry with count.
- Moments list in the episode memory modal, with "Fold into note".
- Moment counts per episode on season detail.
- `Frontend/design.md`: moment row styles (note, quote, lesson marks).

Verify (per `Frontend/AGENTS.md`): create, file, fold, delete, empty, error, desktop and mobile, `prefers-reduced-motion`, keyboard only. `npm run build` and `npm run lint` pass.

## Phase 4: recognising the show — M

- Per-site adapters for the sites you named (open question 2), with fixtures from real page titles and JSON-LD.
- Panel `MatchChip`: shows the match, `[change]` search via `/match/?q=`, remembers `site + show → release`.
- Save sends `season` + `episode_number` (or `movie`) when the match is confident. Otherwise the moment goes to the inbox with `detected_*` filled.
- "Mark ep N watched" checkbox → `file` with `mark_progress`.

Done when: the second episode you capture from a show files itself with no input.

## Phase 5: screenshot — S

- Pre-capture in the hotkey handler, black-frame check, IndexedDB storage, discard when unused.
- Screenshot form; multipart upload of `screenshot_file`.
- Inbox and modal show thumbnails (already designed in Phase 3).

Done when: a screenshot moment from a non-DRM site shows the right frame without the panel in it. On a DRM site, the Screenshot option is disabled with the hint.

## Phase 6: replay-buffer clips — L

Depends on spikes 0.4 and 0.5.

- `Extension/src/offscreen/recorder.ts`: capture, loopback, encoders, ring buffer, save (or the `MediaRecorder` fallback).
- Arm/disarm from panel and toolbar, `REC` badge, idle disarm.
- Clip form: length, post-roll, preview, caption. Multipart `clip_file` upload, Cloudinary video storage.
- SPA: clip player in inbox and modal.

Done when: with the buffer armed, pressing the hotkey right after a line and picking Clip saves the previous 30 seconds with sound, playable in the SPA. CPU use while armed stays reasonable (check Task Manager; target under 15% of one core at 720p30).

## Manual test checklist (Phases 2–6)

- [ ] Overlay: fullscreen kept, typing does not trigger player shortcuts, focus returns to the player.
- [ ] Second monitor: opens on the other display, fullscreen kept, watch window refocused after save.
- [ ] Hotkey toggles the panel closed.
- [ ] Hotkey while focus is on another app or monitor finds the playing tab.
- [ ] No video on the page → plain note still works.
- [ ] Django stopped → "Saved offline", badge count, syncs later, no duplicates.
- [ ] Timestamp nudges change the saved second.
- [ ] Remembered mapping files the next episode automatically.
- [ ] DRM site: text works; screenshot and clip disabled with a hint.
- [ ] Clip: correct length, audio in sync, tab audio still audible while armed.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Your main sites use DRM | No screenshots or clips for them | Known before building (spike 0.4). Text capture is the core and still works. |
| A site's player breaks the overlay (odd fullscreen element, shadow DOM, aggressive focus stealing) | Overlay unusable there | Per-site setting to force second-monitor mode. |
| Chrome changes `tabCapture`/`offscreen` rules | Clips break | Isolated in `offscreen/` behind one message contract. |
| Replay buffer CPU or memory too heavy on your machine | Laptop fans, dropped frames | Lower to 480p or 24 fps from options; arm only when you want clips. |
| Title detection guesses wrong | Moment filed to the wrong episode | Panel always shows the target before save; inbox and `file` let you move it. |
| Cloudinary free-tier video limits | Uploads rejected | 100 MB cap per clip, 720p and short lengths keep clips around 5–20 MB. |

## Out of scope

- **Authentication and deployment.** The API is local and `AllowAny`. If the backend is ever deployed, add DRF token auth and send the token from the extension's service worker first.
- **`WatchSession` / automatic progress tracking.** Detection built here (play/pause, show, episode) is what a later "track what I'm watching" plan will build on, for example a model that logs sessions and moves `progress` automatically.
- Speech-to-text for quotes from clip audio.
- Firefox, Safari, mobile.
- A desktop app (see alternatives in `README.md`).
- Sharing clips publicly. Clips stay in your own journal and storage.
- CLI (`skills/animelog-journal`) parity for moments.
