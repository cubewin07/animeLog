# Watch Capture: implementation

Phases are ordered so each one is usable on its own. Phase 0 runs on your Mac (Dia, your two monitors, anikoto). The cloud agent cannot test fullscreen, displays or the site. Phases 1 and 3 do not depend on Phase 0's results and can start in parallel.

Sizes: S ≈ half a day, M ≈ 1–2 days, L ≈ 3–5 days.

## Phase 0: spikes (on your Mac, in Dia) — S each

Throwaway code under `Extension/spikes/` (not shipped). Each spike has a yes/no answer that confirms or changes a decision. Run 0.0 first: if Dia fails it, the rest run in Chrome.

| # | Spike | Pass when | If it fails |
|---|---|---|---|
| 0.0 | **Dia runs the extension.** Load unpacked from Dia's extensions page (developer mode). Check `chrome.commands` with `global: true`, `chrome.tabCapture.getMediaStreamId`, `chrome.offscreen.createDocument`, `chrome.system.display.getInfo`, and find where Dia lets you rebind extension shortcuts. | All five work. | Note which API is missing. Watch in Chrome for the features that need it (the extension is unchanged), or drop that feature in Dia. |
| 0.1 | **Overlay over fullscreen on anikoto.** Content script adds a `popover="manual"` with an extension iframe while the anikoto player (inside its embed iframe) is fullscreen. Also test a plain `<video>` page as a control. | The panel shows above the video, typing `f` / `Space` / `m` in it does nothing to the player, closing it leaves fullscreen on and the player's own shortcuts work again. | Overlay mode is off for anikoto; second-monitor is the default there. |
| 0.2 | **Second-monitor popup on macOS.** With "Displays have separate Spaces" on, fullscreen anikoto on one display, `chrome.windows.create` a popup on the other, type, then refocus the watch window. Repeat once with the setting off to confirm the failure mode for the onboarding hint. | Fullscreen stays on during and after; the popup appears on the other display without a Space switch. | Second-monitor mode is not offered; overlay only. |
| 0.3 | **Global hotkey.** `Command+Shift+1` pressed with focus in Dia, in another app, and on the other monitor. | The command fires in all three cases and the anikoto tab is found. Check that Dia itself does not use `Command+Shift+1`. | Pick another digit (not 3–6), or document that Dia must be focused. |
| 0.4 | **anikoto capture and page structure.** Arm tab capture, record 10 s, take a `captureVisibleTab`. Save the HTML of two or three watch pages (different shows, episodes) for the adapter fixtures. Note the embed iframe's domain. Switch to the next episode while armed. | Non-black video, audible audio, the loopback keeps sound playing. Fixtures saved. Know whether capture survives the episode switch. | If black: screenshot and clip are marked unavailable on anikoto (text still works). If capture dies on switch: re-arm automatically on the next hotkey press. |
| 0.5 | **Open-ended recording + trim + mux.** Encode with WebCodecs, keep a 2-minute lookback, start a clip, record 3 minutes to OPFS, stop, trim (start 40 s before the key press, end 10 s before stop), mux to WebM with `mediabunny`, upload in chunks to Cloudinary with a signature from a local script. | The file plays in Dia and QuickTime-compatible players (VLC on macOS) with audio in sync, the trim lands within 1 s, memory stays flat during the 3 minutes. | Fall back to `MediaRecorder` start → stop (no lookback). |

Write the results into `spikes.md` next to this file, add the anikoto fixtures under `Extension/src/sites/__fixtures__/`, and adjust the decisions in `README.md` if a spike failed.

## Phase 1: `Moment` backend + token auth — M

Files:

- `Backend/config/settings.py`: `rest_framework.authtoken` in `INSTALLED_APPS`; `TokenAuthentication` + `SessionAuthentication`; default permission from an environment setting (`API_REQUIRE_AUTH`, true when hosted, false locally until the SPA login ships). Replaces `BasicAuthentication`.
- `Backend/config/urls.py` or `animeLog/urls.py`: `api/auth/token/` → `obtain_auth_token`.
- `Backend/animeLog/models.py`: `MomentKind`, `Moment` (fields, constraints, `clean()`, `delete()` and `clip_url` as in `design.md` §8).
- `Backend/animeLog/migrations/00XX_moment.py`: via `makemigrations` (plus the `authtoken` migrations from `migrate`). Do not delete `db.sqlite3`.
- `Backend/animeLog/services/title_match.py`: normalisation and ranking for `/match/`.
- `Backend/animeLog/services/moments.py`: `create_moment` (idempotent on `client_id`, screenshot → `Image` in folder `Moments`), `file_moment`, `fold_moment`, `sign_clip_upload`.
- `Backend/animeLog/serializers.py`: `MomentSerializer` (read and write, mirrors model validation), `MomentFileSerializer`.
- `Backend/animeLog/views.py`: `MomentViewSet` with `file`, `fold`, `match` and `clip-upload` actions. Thin: it calls the services.
- `Backend/animeLog/urls.py`: `router.register(r"moments", MomentViewSet, basename="moment")`.
- `StatsView`: add `moments_inbox`.
- `Backend/animeLog/admin.py`: `MomentAdmin`.
- `Backend/AGENTS.md`: add `Moment` and token auth to "Shipped", the resource list and a short auth section.
- Root `AGENTS.md`: add `Moment` to the models table.

Tests (`Backend/animeLog/tests/test_moments.py` or `tests.py`):

- Constraints: season and movie together rejected; `episode_number` without a season rejected; empty moment rejected; episode beyond `total_episodes` rejected; `clip_public_id` outside `anime_log/clips/` rejected.
- Create JSON → `201`; same `client_id` again → `200`, still one row.
- Multipart create with a screenshot → `Image` created in folder `Moments` (storage patched, as the existing image tests do).
- Filters: `status=inbox`, `status=filed`, `season` + `episode`.
- `file`: to season + episode, to movie, back to inbox; `mark_progress` bumps progress and respects `total_episodes`.
- `fold`: creates the `EpisodeNote` when missing, appends when present, formats timestamp and speaker, rejects unfiled and movie moments.
- `match`: exact title, romaji title, "Season 2" suffix, "(Dub)" marker, `WATCHING` ranked first, empty result.
- `clip-upload`: returns a signature for the right folder (Cloudinary signing patched); the API secret is never in the response.
- Delete removes the screenshot `Image` file and calls Cloudinary destroy for the clip (patched).
- Auth: with `API_REQUIRE_AUTH=True`, no token → `401`, valid token → `200`, on moments **and** an existing endpoint (e.g. `/api/series/`). With it off, the existing 58 tests still pass unchanged.

Done when: `python manage.py test animeLog` passes, and a moment can be created, filed and folded through the browsable API with a token.

Optional, same phase or later: MCP tools in `Backend/animeLog/mcp/tools.py` (`list_moments`, `file_moment`, `fold_moment`) so an agent can help sort the inbox. The MCP server must respect the same auth once hosted.

## Phase 2: extension with text capture — L

Create `Extension/` with:

```
Extension/
  AGENTS.md                 stack, commands, rules
  package.json              vite, typescript, react, react-dom, vitest, @types/chrome
  tsconfig.json
  vite.config.ts            multi-entry: panel, options, popup, offscreen (ES modules)
  vite.content.config.ts    content scripts built separately as IIFE (executeScript needs classic scripts)
  public/manifest.json
  src/
    background/service-worker.ts   command handler and state machine (closed / open / recording)
    background/watch-tab.ts        play/pause reports, choosing the watch tab
    background/snapshot.ts         merge top-frame page info and player-frame video info
    background/display.ts          overlay vs second monitor, display selection, window reuse
    background/api.ts              fetch to Django with Authorization: Token, client_id, multipart
    background/queue.ts            IndexedDB pending store, alarm retry, badge, 401 handling
    content/detector.ts            video discovery, play/pause reports, currentTime, adapters
    content/overlay.ts             popover + shadow root + iframe, focus restore
    sites/anikoto.ts               adapter from the Phase 0 fixtures
    sites/generic.ts               JSON-LD, og:title, title regex
    sites/index.ts                 adapter registry
    panel/                         React: Picker, NoteForm, QuoteForm, LessonForm, TimestampNudge, MatchChip
    options/                       API URL + token (with "Test connection"), display mode, pause,
                                   pre-capture screenshot, onboarding (all-sites grant, macOS Spaces hint)
    popup/                         toolbar: unsynced list, retry, (later) arm recorder
    shared/messages.ts             typed message contracts between SW, content, panel, offscreen
    shared/types.ts                Moment payload types mirroring the API
```

Steps:

1. Manifest, build, load unpacked in Dia; the `open-capture` command logs to the service worker.
2. Options onboarding: API URL + token + "Test connection" (`GET /api/stats/`), and the one-time all-sites permission grant, which registers the detector with `all_frames`.
3. Detector + snapshot (no UI): press the hotkey on anikoto, the service worker logs a correct `CaptureSnapshot` with the show, episode and the player iframe's `currentTime`.
4. Panel page with picker and Note/Quote/Lesson forms, developed in a normal tab first.
5. Overlay host (popover + iframe) with focus restore.
6. Second-monitor host, `auto` mode, macOS Spaces hint.
7. API client + queue + badge. Save goes queue-first.

Tests: `vitest` for `sites/anikoto.ts` and `sites/generic.ts` against fixtures, video selection across frames, snapshot merging, the hotkey state machine, queue retry, idempotency and `401` handling (fake IndexedDB). Manual checklist below.

Also in this phase:

- Root `AGENTS.md`: add `Extension/` to the layout, an `extension` row to agent routing, and the stack decision (Chromium MV3 for Dia/Chrome, Vite + TypeScript, React for extension pages only).
- `.github/workflows/`: an `extension-build` job (`npm ci`, `tsc --noEmit`, `vitest run`, `vite build`).

Done when: on a real anikoto episode, fullscreen, `Command+Shift+1` → `2` → type a quote → `Command+Enter` lands a moment in the hosted Django in under 5 seconds, without leaving fullscreen, in both overlay and second-monitor modes. With Wi-Fi off, the moment waits in the queue and syncs when it returns.

## Phase 3: SPA inbox, moments and login — M

Can start right after Phase 1.

- `Frontend/src/api/client.ts`: token header on every call, `401` → login screen; moment calls (list, update, delete, file, fold, match).
- `Frontend/src/views/LoginView.tsx`: username + password → `/api/auth/token/`, token kept in `localStorage`. Once this ships, `API_REQUIRE_AUTH` can be on everywhere.
- `Frontend/src/types/index.ts`: `MomentKind`, `Moment`.
- `Frontend/src/views/InboxView.tsx` + route + navigation entry with count. Rows: kind mark, text or quote styling, thumbnail or clip player, captured time. Actions: file, fold, delete; bulk "file all from this show". Empty state: "Nothing waiting. Press ⌘⇧1 while watching."
- Moments list in the episode memory modal (`EpisodeMemoryModal` / `EpisodeNoteModal`), ordered by `video_time_seconds`, with "Fold into note".
- Moment counts per episode on season detail.
- `Frontend/design.md`: moment row styles (note, quote, lesson marks, clip player).

Verify (per `Frontend/AGENTS.md`): login, create, file, fold, delete, empty, error, desktop and mobile, `prefers-reduced-motion`, keyboard only. `npm run build` and `npm run lint` pass.

## Phase 4: recognising the show — M

- Harden `sites/anikoto.ts` (episode switches without reload, dub/sub variants, specials).
- Panel `MatchChip`: shows the match, `[change]` search via `/match/?q=`, remembers `site + show → release`.
- Save sends `season` + `episode_number` (or `movie`) when the match is confident. Otherwise the moment goes to the inbox with `detected_*` filled.
- "Mark ep N watched" checkbox → `file` with `mark_progress`.

Done when: the second episode you capture from a show files itself with no input.

## Phase 5: screenshot — S

- Pre-capture in the hotkey handler (or a frame from the recorder's video track when armed), black-frame check, IndexedDB storage, discard when unused.
- Screenshot form; multipart upload of `screenshot_file`.

Done when: a screenshot moment from anikoto shows the right frame without the panel in it.

## Phase 6: clips — L

Depends on spikes 0.4 and 0.5.

- `Extension/src/offscreen/recorder.ts`: capture, loopback, encoders, lookback buffer.
- `Extension/src/offscreen/clip-writer.ts`: OPFS chunk file + timestamp index, size meter, ceiling.
- `Extension/src/offscreen/mux.ts`: trim and mux to WebM with `mediabunny`.
- `Extension/src/offscreen/upload.ts`: signature from `/api/moments/clip-upload/`, chunked resumable upload to Cloudinary.
- Panel: arm control, REC pill, trim view (timeline, two handles, `←`/`→` nudges, preview), caption.
- Hotkey state machine: recording → hotkey stops.
- Options: lookback length, size ceiling (your Cloudinary plan's limit), resolution and bitrate.
- SPA: clip player in inbox and modal.

Done when: with the recorder armed, pressing the hotkey during a scene, picking Clip, letting it run as long as you like and stopping with the hotkey saves a trimmed clip with sound that starts where you dragged the start handle and plays in the SPA. CPU while armed stays reasonable (Activity Monitor; target under 15% of one core at 720p30 on your Mac).

## Manual test checklist (Phases 2–6)

- [ ] Overlay on anikoto: fullscreen kept, typing does not trigger player shortcuts, focus returns to the player.
- [ ] Second monitor: opens on the other display without a Space switch, fullscreen kept, watch window refocused after save.
- [ ] Hotkey toggles the panel closed; draft text comes back on reopen.
- [ ] Hotkey while clicked into another app or the other monitor finds the anikoto tab.
- [ ] Switching episodes without reload → the next capture shows the new episode.
- [ ] No video on the page → plain note still works.
- [ ] Wi-Fi off → "Saved offline", badge count, syncs later, no duplicates.
- [ ] Wrong token → badge says so, nothing is lost, sync resumes after fixing it.
- [ ] Timestamp nudges change the saved second.
- [ ] Remembered mapping files the next episode automatically.
- [ ] Clip: REC pill visible, hotkey stops it, trim start reaches into the lookback, audio in sync, tab audio still audible while armed, size ceiling stops it with a message.
- [ ] A 10-minute clip uploads (chunked) and survives a Wi-Fi drop mid-upload.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Dia lacks an extension API (global commands, `tabCapture`, `offscreen`) | That feature does not work in Dia | Spike 0.0 first. The same extension runs in Chrome. |
| anikoto turns out to use DRM, or its embed blocks capture | No screenshots or clips there | Known after spike 0.4. Text capture still works. |
| anikoto changes domain, embed domain or page layout | Detection or detector injection breaks | All-sites grant (D14), hostname pattern matching, selectors in one object, fixtures in tests. |
| macOS "Displays have separate Spaces" is off | Second monitor goes blank in fullscreen | Onboarding checks the display count and shows the setting once. |
| Hosted API exposed before auth ships | Anyone can read or delete the journal | Phase 1 adds token auth; `API_REQUIRE_AUTH` on for the hosted environment from day one. |
| Very long clips | Hits Cloudinary's size limit, long uploads | Live size meter, configurable ceiling, chunked resumable upload, lower bitrate option. |
| Recorder CPU or memory heavy on your Mac | Fans, dropped frames | OPFS instead of memory for clips; options for 480p / 24 fps; arm only when you want clips. |
| Title detection guesses wrong | Moment filed to the wrong episode | Panel always shows the target before save; inbox and `file` let you move it. |

## Out of scope

- **Deployment itself** (host choice, `ALLOWED_HOSTS`, `DEBUG=False`, secret key, HTTPS). Auth is in scope; the rest is a separate plan.
- **`WatchSession` / automatic progress tracking.** Detection built here (play/pause, show, episode) is what a later "track what I'm watching" plan will build on.
- Speech-to-text for quotes from clip audio.
- Other streaming sites (the generic adapter covers basics; dedicated adapters on request).
- Firefox, Safari, mobile.
- A desktop app (see alternatives in `README.md`).
- Sharing clips publicly. Clips stay in your own journal and storage.
- CLI (`skills/animelog-journal`) parity for moments.
