# Watch Capture: log a moment without leaving the episode

| Field | Value |
|---|---|
| **Date** | 2026-12-16 (revised twice the same day: your answers, then rebased on the redesign) |
| **Status** | Planned. Phase 0 spikes can start now. Code waits until the redesign is in `main`. |
| **Builds on** | The redesign stack, not yet merged: #5 (Keyframe) → #31 (Moments redesign) → #33 (Afterglow). This plan **is** its Stage 8 "browser extension", worked out in detail. |
| **Target** | **Dia** (Chromium-based) on **macOS**, two monitors, watching on **anikoto**, Django hosted |
| **Scope** | New `Extension/` tree (Chromium MV3). Backend additions on top of the redesign: `ClientToken`, `ExternalId`, screenshot upload on moments, clip fields. Small SPA additions in the redesign's new app. |

## How to read this folder

| File | What it covers |
|---|---|
| `README.md` | Outcome, what changes in the redesign's Stage 8, hard constraints, key decisions, alternatives |
| `design.md` | Architecture, hotkey flow, panel UX, show recognition, watch-session driving, clip recording, API use and additions, auth, permissions |
| `implementation.md` | When to start, phases with files, tests and done-when checks, risks, out of scope |

## Outcome

While an episode plays fullscreen, press **one hotkey** (`Command+Shift+1`). A small capture panel appears, either over the video on the same screen or on the second monitor. Pick what you are saving:

| Key | Mode | What it saves |
|---|---|---|
| `1` | Scene | What happens, and optionally why it matters |
| `2` | Line | The line, who said it, and optionally why it matters |
| `3` | Character | What the character did, who, and optionally why it matters |
| `4` | Clip | Recording that **you** start and stop (no fixed length), able to reach back to before you pressed. After you stop and trim it, you pick Scene, Line or Character and write the text. |

In modes 1–3, the cropped frame from the moment you pressed is kept by default when the site allows capture (`P` or *Keep the picture* toggles it off). Lessons go in **why it matters** (the moment's `why` field); the thought about the whole episode is still asked when you finish the episode.

Save with `Command+Enter`. The panel disappears and the video never left fullscreen. The moment is saved through the redesign's `/api/moments/` with `source: EXTENSION`, the exact video time and the episode, so it shows up on the show, character and gallery pages like any other moment.

The extension also **drives the redesign's watch session** (its Stage 8 promise): pressing play on an episode starts the session in AnimeLog, pausing the video pauses it, and near the end it offers *Finish episode*.

## Why now

Logging today means: pause, exit fullscreen, switch to the app, find the show, open the episode, type, go back. By the time that is done the feeling is gone, or you skip logging. Capture has to cost about five seconds and zero navigation.

## What this changes in the redesign's Stage 8

The redesign plan (`docs/plans/moments-redesign/README.md` §8 and D4, in #31) sketched the extension. This plan keeps its intent and changes these points. Update that section to point here once the redesign is merged.

| Redesign Stage 8 said | This plan | Why |
|---|---|---|
| `Alt+S` / `Alt+L` / `Alt+C` in the player | One hotkey, `Command+Shift+1`, then `1` / `2` / `3` / `4` | You asked for one shortcut to remember. `Alt` keys only work while the player has focus, and a global hotkey also works from the other monitor. |
| D4: first site Crunchyroll (proposed) | **anikoto** | It's the site you watch on. It probably has no DRM, so pictures and clips should work. |
| AnimeLog asks "Which show is this?" inside the session | The **extension panel** asks, once per season, and stores the answer as an `ExternalId` | You're in fullscreen; the question has to come to you. |
| Frame attached "when the site allows it" | Same, plus **clips** (start/stop/trim) | You asked for recording. |
| `ClientToken` for the extension | Same, specified in `design.md` §9, plus the whole API locked when hosted | Django will be hosted, so every endpoint is public without auth. |
| Events queued and retried with `client_id` | Same | Nothing to change. |

## Your answers (2026-12-16)

| Question | Answer | What it changes |
|---|---|---|
| Browser and OS | Dia on macOS | Dia runs Chrome extensions, but support for `commands` (global), `tabCapture` and `offscreen` is **unverified**: spike 0.0 checks it first. macOS fullscreen uses Spaces (constraint 2). The hotkey uses `Command`. |
| Sites | anikoto only | One site adapter. Its player is expected to be a third-party embed in a cross-origin iframe. Spike 0.4 confirms the structure and whether capture works. |
| Is Django always running? | Yes, it will be hosted | Auth is in scope (D9). Clips upload **directly to Cloudinary** (D10). The offline queue stays, for lost Wi-Fi and a sleeping host. |
| Default clip length | None: you decide when it ends | Clip = start, record until you stop, then trim (D13). |

## Hard constraints

These decide the architecture. Read them before changing a decision below.

1. **DRM blocks capture on paid streaming sites.** Sites using Widevine return black frames to every browser capture path. anikoto is expected not to use DRM, but this is checked, not assumed (spike 0.4). The extension detects black frames and says so instead of attaching a black picture. Text capture works regardless.
2. **Fullscreen survives only if the panel never takes the screen from the video.** On macOS, HTML5 fullscreen moves the window into its own Space. Two layouts keep it:
   - a **modal `<dialog>`** in the page's top layer, shown above the fullscreen player on the same screen. In Chromium it is the only top-layer element that takes clicks and keys above a fullscreen element: a `popover` or a non-modal dialog is drawn but inert (found in the pre-check, `spikes.md`);
   - a popup window on **the other display**. This needs **System Settings → Desktop & Dock → "Displays have separate Spaces"** on (the macOS default). With it off, a fullscreen window on one display blanks the other.
3. **`Esc` always exits fullscreen.** The browser handles it before the page or any extension. The overlay never asks you to press `Esc`. Dismiss = press the hotkey again, or click ×.
4. **Site shortcuts eat your typing.** Players bind `Space`, `F`, `M`, arrow keys. The panel therefore lives in an **extension-origin iframe**, so key events inside it never reach the site's listeners.
5. **Global hotkeys are restricted** to `Command+Shift+0`–`9` on macOS. **Avoid 3, 4, 5 and 6** (macOS screenshots). Whether Dia honours `global` at all is part of spike 0.0.
6. **The past can only be in a clip if it was already being recorded.** While the recorder is armed it keeps a rolling **lookback** of the last couple of minutes; a clip keeps everything from that lookback until you stop, and you trim the start. `MediaRecorder` output can't be trimmed from the front, so recording uses **WebCodecs** plus a muxer.
7. **Tab capture needs a user invocation** (a keyboard command or a toolbar click on that tab). The recorder is **armed** when you start watching, not silently. While armed, the browser shows its "this tab is being shared" indicator, and the extension plays the captured audio back so the tab isn't muted. No macOS Screen Recording permission is needed.
8. **Chromium only** (Dia, Chrome, Edge). If Dia lacks an API, the same extension runs in Chrome.
9. **A hosted API is public.** Every endpoint is `AllowAny` today, including in the redesign. Auth must land before the backend is deployed.
10. **Cloudinary caps file size.** The free plan rejects videos over 100 MB, roughly 6–7 minutes at 720p and 2 Mbps. The panel shows the size while recording and stops at the ceiling you configure. That is a limit, not a default length.
11. **A moment must belong to a show.** The redesign's `Moment.series` is required. A moment from a show the extension can't recognise **waits in the extension's queue** until you answer "Which show is this?". There is no server-side inbox.
12. **Only one watch session can be open at a time** (the redesign enforces it with a partial unique index). Starting one for anikoto while another is open returns `409`, and the extension has to offer to finish or discard the other.

## Key decisions

| # | Decision | Why |
|---|---|---|
| D1 | Build a **Chromium MV3 extension** in a new top-level `Extension/` tree, loaded unpacked in Dia. | It is the only piece that can see the tab, the `<video>`, its current time, and capture the tab. |
| D2 | **One hotkey**, `Command+Shift+1` (rebindable). It opens a **mode picker** first; `1`–`4` or `Enter` (last-used mode) select. While a clip is recording, the same hotkey **stops** it. | One shortcut to remember. Digits are safe in the picker because no text field is focused yet. |
| D3 | **One panel page** (`panel.html`, React) in two hosts: a modal `<dialog>` + iframe **overlay** (constraint 2), or a **popup window** on the other display. Setting: `overlay`, `second-monitor`, or `auto`. | One UI to build. The iframe solves CSS isolation and the shortcut problem at once. |
| D4 | The **context snapshot** (URL, show, episode, `video.currentTime`, the current frame) is taken **at hotkey press**, not at save. | The timestamp you care about is when it happened. A frame grabbed after the panel opens would contain the panel. |
| D5 | **Do not pause by default.** Setting: pause while the panel is open. | You want to log while the anime keeps running. |
| D6 | **Use the redesign's `Moment`** (`SCENE` / `LINE` / `CHARACTER`, `text`, `why`, `characters`, ordered `images`, `timestamp_seconds`, `source`, `source_meta`, `client_id`). No new moment model. | It already has everything a capture needs, including `source = EXTENSION` and idempotent `client_id`. A second model would split your moments in two. |
| D7 | `client_id` = the capture's UUID; `timestamp_seconds` = the video's `currentTime`; `source_meta` = `{ provider, url, page_title, detected_title, detected_episode, external_ids, adapter }`. | The redesign already answers a repeated `client_id` with the existing moment, so retries are safe. |
| D8 | **Queue-first saving** in the extension (IndexedDB), sent at once and retried on a `chrome.alarms` timer. Moments whose show is unknown stay queued until you name the show. | Wi-Fi drops, hosts sleep, and constraint 11. Pressing save must never lose a moment. |
| D9 | Auth: the redesign's planned **`ClientToken`** (personal, scoped, revocable), sent as `Authorization: Token …` from the extension's service worker. The whole API requires auth when hosted. | It's the redesign's own plan for the extension. Service-worker requests with host permissions skip CORS, so no extension origin goes into the CORS list. |
| D10 | Pictures: uploaded **with the moment** as multipart `image_files` (a small addition to the moment serializer). Clips: uploaded **directly to Cloudinary** with a short-lived signature from Django, then stored on the moment by `public_id`. | One request per moment keeps retries atomic. Clips can be large; a hosted Django risks size limits and timeouts. |
| D11 | Show recognition: an **anikoto adapter** reads the show and episode from the page. Shows are matched **by id, never by name**: first the **MyAnimeList id** anikoto puts in its episode list, then anikoto's own show id from the page (not the URL), each looked up as an **`ExternalId`**. The first time, the panel asks "Which show is this?", using the page's names to suggest matches through the redesign's `/api/search/`, and saves the answer for both ids. | The redesign planned `ExternalId` for exactly this (streaming sites + MyAnimeList). Names and URLs on anikoto follow no fixed pattern; the MyAnimeList id was right on all 8 pages checked (`spikes.md`). After one answer per season, every episode files itself, on any device. |
| D12 | Ship in this order (stacked PRs on `#33`): Phase 1 backend foundations, Phase 2 allowlist + always-on watch-session tracking, Phase 3 refined v3 capture panel + screenshots, Phase 4 SPA additions, Phase 5 clips. | Auto-tracking is the always-on default; clips are the riskiest piece and must not block tracking or moment capture. |
| D13 | **Clips have no default length.** Picking Clip starts recording at your key press with the lookback behind it. A `● REC 0:42 · 18 MB` pill stays on screen. The hotkey or Stop ends it, then a trim view lets you drag the start back into the lookback and pull the end in. | It depends on you when to end. Anchoring at the key press avoids guessing a length up front. |
| D14 | **Allowlist-only injection** with one optional host permission grant. `detector.js` is never registered globally on `<all_urls>`: the service worker only injects it (`allFrames: true`) into tabs whose top-frame URL matches the user's Site Allowlist in Settings, and validates `sender.tab.url` on every event. | Keeps YouTube and random `<video>` sites completely untouched while still reaching anikoto's rotating cross-origin embed iframes inside allowlisted tabs. |
| D15 | **Always-on watch-session driving (default, separate from the hotkey):** on allowlisted sites, first `play` on a recognised episode → `POST /api/sessions/` (`source: EXTENSION`); 3 s debounced `pause`/`play` → `pause` / `resume`; `ended` → configurable `"prompt"` (default) or `"auto"` finish. Setting to turn it off. | The red "watching" dot in AnimeLog follows what you actually watch automatically without pressing the hotkey. |

## Alternatives considered

| Option | Verdict |
|---|---|
| **A separate `Moment` model with an inbox** (this plan's first version) | Dropped. The redesign's `Moment` covers it, and a second model would split your moments. |
| **Redesign's `Alt+S/L/C` keys** | Replaced by one hotkey (D2). |
| **Desktop app (Tauri/Electron)** | Rejected for now: it can't see `video.currentTime` or the page, needs macOS Screen Recording permission, and adds a second runtime. |
| **Watch in Chrome instead of Dia** | Fallback only, if spike 0.0 finds a missing API in Dia. |
| **OBS replay buffer** + manual logging | A zero-code stopgap for clips, with no link to the episode. |
| **`MediaRecorder`** for clips | Fallback if WebCodecs muxing fails spike 0.5: start → stop works, the lookback doesn't. |
| **Clips through Django** | Rejected once Django is hosted (D10). |
| **Plain DOM injected in the page** | Rejected: site CSS and shortcuts leak in. |
| **`popover="manual"`** for the overlay (this plan's earlier choice) | Rejected after the pre-check: over a fullscreen player it is drawn but takes no input, so clicks and keys fall through to the player (typing `f` exited fullscreen). The modal dialog that replaces it makes the player unclickable while the panel is open, which is fine for a few seconds. |
| **DRF `authtoken`** | Replaced by the redesign's `ClientToken`, which adds names, scopes and revocation per app. |

## Remaining questions

These don't block Phase 0.

1. **Where will Django (and the SPA) be hosted?** It decides request-size limits, whether the host sleeps, and whether the SPA shares the API's domain.
2. **How should the SPA log in** once the API requires auth? If the SPA and API share a domain: Django session login. Otherwise: a login screen that gets a `ClientToken`.
