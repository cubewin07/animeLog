# Watch Capture: implementation

Sizes: S ≈ half a day, M ≈ 1–2 days, L ≈ 3–5 days.

## When to start what

| Work | Can start | Waits for |
|---|---|---|
| Phase 0 spikes | **Now**, on your Mac | Nothing: no backend involved |
| Phase 1 backend | After the redesign stack (#5 → #31 → #33) is merged into `main` | Its `Moment`, `WatchSession`, search and migrations (up to `0016`) |
| Phase 2 extension | After Phase 1 | `ClientToken`, `ExternalId`, `image_files` |
| Phases 3–6 | In order after Phase 2 (Phase 3 can run beside Phase 2) | |

Each code phase branches from the latest `main`. New migrations number after the redesign's last one. When the redesign merges, update `docs/plans/moments-redesign/README.md` §8 and D4 to point to this folder (see "What this changes" in `README.md`).

## Phase 0: spikes (on your Mac, in Dia) — S each

Throwaway code in `Extension/spikes/` (not shipped; how to run it: `Extension/spikes/README.md`). A pre-check in headless Chromium already ran; see `spikes.md`. Run 0.0 first: if Dia fails it, the rest run in Chrome.

| # | Spike | Pass when | If it fails |
|---|---|---|---|
| 0.0 | **Dia runs the extension.** Load unpacked from Dia's extensions page (developer mode). Check `chrome.commands` with `global: true`, `chrome.tabCapture.getMediaStreamId`, `chrome.offscreen.createDocument`, `chrome.system.display.getInfo`; find where Dia rebinds extension shortcuts. | All work. | Note what's missing; watch in Chrome for those features, or drop them in Dia. |
| 0.1 | **Overlay over fullscreen on anikoto.** A modal `<dialog>` with an extension iframe while the anikoto player (inside its embed iframe) is fullscreen. A plain `<video>` page as a control. | The panel shows above the video, typing `f` / `Space` / `m` in it does nothing to the player, closing it leaves fullscreen on and player shortcuts work again. | Overlay off for anikoto; second monitor is the default there. |
| 0.2 | **Second-monitor popup on macOS.** "Displays have separate Spaces" on: fullscreen anikoto on one display, popup on the other, type, refocus the watch window. Once with the setting off, to confirm the failure for the onboarding hint. | Fullscreen stays on; the popup appears on the other display without a Space switch. | Overlay only. |
| 0.3 | **Global hotkey.** `Command+Shift+1` with focus in Dia, in another app, and on the other monitor. | Fires in all three; the anikoto tab is found; Dia doesn't already use the combination. | Another digit (not 3–6), or document that Dia must be focused. |
| 0.4 | **anikoto capture and page structure.** Arm tab capture, record 10 s, `captureVisibleTab`. Save the **rendered** HTML of two or three watch pages (different shows and episodes) after the episode list has loaded; the initial HTML lacks the MyAnimeList id. Show ids and the embed domains are already known (`spikes.md`). Note what marks the credits or next episode. Switch episodes while armed. | Non-black video, audible audio with loopback, fixtures saved with `data-mal` in them, known whether capture survives the switch. | Black: pictures and clips unavailable on anikoto (text still works). Capture dies on switch: re-arm on the next hotkey. |
| 0.5 | **Open-ended recording + trim + mux.** WebCodecs, 2-minute lookback, a 3-minute clip to OPFS, stop, trim (start 40 s before the key press), mux to WebM with `mediabunny`, chunked upload to Cloudinary with a signature from a local script. | Plays in Dia and VLC with audio in sync, trim within 1 s, memory flat during recording. | `MediaRecorder` start → stop (no lookback). |

Results go into `spikes.md` next to this file; anikoto fixtures into `Extension/src/sites/__fixtures__/`. Adjust decisions in `README.md` if a spike failed.

## Phase 1: backend additions — M

On top of the redesign. Files follow its layout (`models.py`, `serializers_moments.py`, `views_moments.py`, `services/`).

- `Backend/animeLog/models.py`: `ClientToken`, `ExternalId` (`design.md` §9); on `Moment`: `clip_public_id`, `clip_bytes`, `clip_duration_seconds`, `clean()` prefix check, `delete()` destroying the Cloudinary video.
- `Backend/animeLog/migrations/00XX_…`: via `makemigrations`, numbered after the redesign's. Do not delete `db.sqlite3`.
- `Backend/animeLog/auth.py`: `ClientTokenAuthentication`, `HasScope`.
- `Backend/config/settings.py`: authentication classes (`ClientTokenAuthentication` + `SessionAuthentication`, replacing `BasicAuthentication`); default permission from `API_REQUIRE_AUTH`.
- `Backend/animeLog/management/commands/create_client_token.py`.
- `Backend/animeLog/services/external_ids.py`, `services/clips.py` (`sign_clip_upload`).
- `Backend/animeLog/serializers_moments.py`: `image_files` on `MomentSerializer`, `clip_url`; `ExternalIdSerializer`; `ClientTokenSerializer` (key only in the create response).
- `Backend/animeLog/views_moments.py`: `ExternalIdViewSet` (with `provider` + `value` lookup filter), `clip-upload` action on `MomentViewSet`, `ClientTokenViewSet` (session users only).
- `Backend/animeLog/urls.py`: register `external-ids`, `client-tokens`.
- `Backend/animeLog/admin.py`: both new models.
- MCP: the hosted MCP endpoint behind the same auth.
- `Backend/AGENTS.md` and root `AGENTS.md`: new models, auth rules, the extension as a client.

Tests (`test_client_tokens.py`, `test_external_ids.py`, additions to the moment tests):

- Token: valid → `200`; revoked → `401`; wrong scope → `403`; `last_used_at` updates; the key is never stored in plain text or returned after creation.
- `API_REQUIRE_AUTH=True`: no token → `401` on moments **and** an older endpoint (e.g. `/api/series/`); session login works. Off: the existing suite passes unchanged.
- `ExternalId`: unique (`provider`, `value`); season or movie must belong to the series; lookup by `provider` + `value`; 404 when unknown.
- Moment `image_files`: creates `Image`s in folder `Moments`, ordered after `image_ids` (storage patched); a repeated `client_id` with files uploads nothing and returns `200`.
- Clips: prefix check; `clip-upload` returns a signature for the right folder without the secret (signing patched); delete calls Cloudinary destroy (patched).
- Query counts for the moment list stay at the redesign's pinned number.

Done when: the test suite passes, and with a token you can create a moment with a picture, link an `ExternalId`, and look it up, through the browsable API.

## Phase 2: extension with text capture — L

```
Extension/
  AGENTS.md                 stack, commands, rules
  package.json              vite, typescript, react, react-dom, vitest, @types/chrome, mediabunny (Phase 6)
  tsconfig.json
  vite.config.ts            multi-entry: panel, options, popup, offscreen (ES modules)
  vite.content.config.ts    content scripts built separately as IIFE (executeScript needs classic scripts)
  public/manifest.json
  src/
    background/service-worker.ts   hotkey state machine (closed / open / recording)
    background/watch-tab.ts        play/pause reports, choosing the watch tab
    background/snapshot.ts         merge top-frame page info and player-frame video info
    background/resolve.ts          ExternalId cache + lookup, "Which show is this?" data
    background/display.ts          overlay vs second monitor, display selection, window reuse
    background/api.ts              fetch with Authorization: Token, multipart moments
    background/queue.ts            IndexedDB pending store, needs_show, alarm retry, badge, 401
    content/detector.ts            video discovery, play/pause/progress reports, currentTime, adapters
    content/overlay.ts             modal <dialog> + shadow root + iframe, focus restore
    sites/anikoto.ts               adapter from the Phase 0 fixtures
    sites/generic.ts               JSON-LD, og:title, title regex
    panel/                         Picker, SceneForm, LineForm, CharacterForm, WhichShow, TimestampNudge
    options/                       API URL + token ("Test connection"), display mode, pause, onboarding
    popup/                         unsynced list, resolve needs_show items, retry
    shared/messages.ts, shared/types.ts   message contracts; Moment/Session types mirroring the redesign API
```

Steps:

1. Manifest, build, load unpacked in Dia; the command logs in the service worker.
2. Options onboarding: API URL + token + "Test connection" (`GET /api/sessions/current/`); the one-time all-sites grant registers the detector with `all_frames`; the macOS Spaces hint with two displays.
3. Detector + snapshot: the hotkey on anikoto logs a correct snapshot (MyAnimeList and anikoto ids, names, episode, the player iframe's `currentTime`).
4. Resolution: `ExternalId` lookup by MyAnimeList id, then anikoto id; the "Which show is this?" flow; `POST /api/external-ids/` for each id.
5. Panel: picker and Scene/Line/Character forms (text, characters, why, timestamp nudges).
6. Overlay host with focus restore; second-monitor host; `auto` mode.
7. Queue-first saving, retries, badge, `needs_show` resolution in the popup.

Tests: `vitest` for both adapters against fixtures (including a page whose episode list hasn't loaded, a slug without a random id, and a name containing ` - `), id order and saving a missing MyAnimeList id, video selection across frames, snapshot merging, the hotkey state machine, search fallbacks for "Which show is this?", queue retry, idempotency, `needs_show` and `401` handling (fake IndexedDB).

Also: root `AGENTS.md` gets `Extension/` in the layout, an `extension` row in agent routing, and the stack decision (Chromium MV3 for Dia/Chrome, Vite + TypeScript, React for extension pages only). `.github/workflows/` gets an `extension-build` job (`npm ci`, `tsc --noEmit`, `vitest run`, `vite build`).

Done when: on a real anikoto episode, fullscreen, `Command+Shift+1` → `2` → type a line → `Command+Enter` puts a Line moment on that show and episode in the hosted AnimeLog in under 5 seconds, without leaving fullscreen, in both overlay and second-monitor modes. The first episode of a new season asks once; the next one doesn't, even with anikoto's names switched between EN and JP. With Wi-Fi off, the moment waits and syncs later.

## Phase 3: SPA additions — S

In the redesign's new app (`Frontend/src/redesign/` or wherever it lives after its Stage 6 switch-over), using its data layer and components.

- Moment cards: clip player when `clip_url` is set; "from anikoto · 12:34" from `source_meta`.
- Settings → Connected apps: list, create (token shown once), revoke.
- Show page → Linked sites: `ExternalId`s with unlink.
- Login screen if the hosted API requires auth (remaining question 2).

Verify per `Frontend/AGENTS.md`: loading, empty and error states, light and dark, keyboard only, mobile. `npm run build` and `npm run lint` pass; extend the redesign's e2e tests for the new settings page.

## Phase 4: pictures — S

- Frame grab in the hotkey handler (or from the recorder's video track when armed), black-frame check, IndexedDB storage, discard when unused.
- Kept by default, with "Keep the picture" to turn it off; sent as `image_files`.

Done when: a Line moment from anikoto shows the right frame on its card, without the panel in it.

## Phase 5: driving the watch session — M

- `background/session-driver.ts`: start on first `play` of a resolved episode, debounced pause/resume, finish prompt at 85% or the credits marker from the adapter, `409` handling with finish / discard / leave.
- Panel: "Finish episode N?" pill, score + thought form.
- Options: off / start only / start + finish prompt.

Tests: the driver as a state machine with fake video events and fake API responses (start, seek, pause/resume flapping, 409, tab closed, next episode without finishing).

Done when: playing an episode shows the red dot in AnimeLog, pausing the video pauses its clock, and finishing from the panel moves progress and saves the thought as the episode note.

## Phase 6: clips — L

Depends on spikes 0.4 and 0.5.

- `Extension/src/offscreen/recorder.ts` (capture, loopback, encoders, lookback), `clip-writer.ts` (OPFS + index, size meter, ceiling), `mux.ts` (trim + `mediabunny` WebM), `upload.ts` (signature + chunked resumable Cloudinary upload).
- Panel: arm control, REC pill, trim view (timeline, two handles, `←`/`→` nudges, preview), then the moment form.
- Hotkey state machine: recording → hotkey stops.
- Options: lookback length, size ceiling, resolution and bitrate.

Done when: with the recorder armed, starting a clip during a scene, letting it run as long as you like and stopping with the hotkey saves a trimmed clip with sound on a moment, playable on its card. CPU while armed under about 15% of one core at 720p30 on your Mac (Activity Monitor).

## Manual test checklist (Phases 2–6)

- [ ] Overlay on anikoto: fullscreen kept, typing doesn't trigger player shortcuts, focus returns to the player.
- [ ] Second monitor: opens on the other display without a Space switch, fullscreen kept, watch window refocused.
- [ ] Hotkey closes the panel; draft text comes back on reopen.
- [ ] Hotkey from another app or the other monitor finds the anikoto tab.
- [ ] Switching episodes without reload → the next capture shows the new episode.
- [ ] New show → "Which show is this?" once; the next episode resolves by itself.
- [ ] Skip the question → item waits in the popup, resolves and sends later.
- [ ] Wi-Fi off → "Saved offline", badge, syncs later, no duplicates.
- [ ] Wrong token → badge says so, nothing lost, resumes after fixing.
- [ ] Line with a new speaker name creates the character in AnimeLog.
- [ ] Session: play starts it, pause pauses it, finish writes progress and the note; another open session → the 409 prompt.
- [ ] Clip: REC pill, hotkey stops it, trim reaches into the lookback, audio in sync, tab audio audible while armed, ceiling stops it with a message, a 10-minute clip uploads and survives a Wi-Fi drop.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| The redesign changes its moment or session API before merging | Phase 1–2 contracts shift | Code waits for the merge; this plan names fields, so re-check them against `main` before Phase 1. |
| Dia lacks an extension API | That feature doesn't work in Dia | Spike 0.0 first; the same extension runs in Chrome. |
| anikoto uses DRM, or its embed blocks capture | No pictures or clips there | Known after spike 0.4; text still works. |
| anikoto changes domain, embed domain or layout | Detection breaks | All-sites grant, hostname patterns, selectors in one object, fixtures in tests. Saved MyAnimeList ids stay valid. |
| anikoto drops the MyAnimeList id, or has it wrong for a show | Show not recognised, or filed under the wrong one | Falls back to anikoto's own id, then to asking; the panel always shows the matched show, and `[change]` re-points it. |
| macOS "Displays have separate Spaces" off | Second monitor goes blank in fullscreen | Onboarding hint. |
| Hosted API exposed before auth ships | Anyone can read or delete the journal | `API_REQUIRE_AUTH` on for the hosted environment from day one (Phase 1). |
| Session driving fights manual use in AnimeLog | Duplicate or stray sessions | One open session is enforced by the redesign; `client_id` per episode; the 409 prompt; a setting to turn driving off. |
| Very long clips | Cloudinary size limit, long uploads | Size meter, ceiling, chunked resumable upload, lower bitrate option. |
| Recorder CPU or memory on your Mac | Fans, dropped frames | OPFS for clips; 480p / 24 fps options; arm only when you want clips. |

## Out of scope

- **Deployment itself** (host, `ALLOWED_HOSTS`, `DEBUG=False`, secret key, HTTPS). Auth is in scope; the rest is separate.
- Replacing the `mal_id` columns with `ExternalId` (the redesign's issue #6).
- The redesign's Pulse outbox and events.
- Subtitles read from page text to pre-fill a Line (the redesign mentions it; add it to the anikoto adapter later if the subtitles are page text).
- Speech-to-text from clip audio.
- Other streaming sites beyond the generic adapter; Firefox, Safari, mobile; a desktop app.
- Sharing clips publicly. Clips stay in your own journal and storage.
