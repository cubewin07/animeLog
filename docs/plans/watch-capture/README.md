# Watch Capture: log a moment without leaving the episode

| Field | Value |
|---|---|
| **Date** | 2026-12-16 |
| **Status** | Planned. Phase 0 spikes come first. |
| **Scope** | New `Extension/` tree (Chromium MV3 extension), new `Moment` model and API in `Backend/`, inbox and moment surfaces in `Frontend/`. |
| **Primary surfaces** | Hotkey capture panel (overlay or second-monitor window), `/inbox` in the SPA, the episode memory modal |

## How to read this folder

| File | What it covers |
|---|---|
| `README.md` | Outcome, hard constraints, key decisions, alternatives, open questions |
| `design.md` | Architecture, hotkey flow, panel UX, data model, API contract, permissions |
| `implementation.md` | Phases with files, tests and done-when checks, risks, out of scope |

## Outcome

While an episode is playing, fullscreen, press **one hotkey**. A small capture panel appears, either over the video on the same screen or on the second monitor. Pick what you are saving:

| Key | Mode | What it saves |
|---|---|---|
| `1` | Note | A thought, tied to this second of this episode |
| `2` | Quote | A line, with an optional speaker |
| `3` | Lesson | Something you just understood |
| `4` | Screenshot | The frame at the moment you pressed the hotkey, plus a caption |
| `5` | Clip | The last 15–60 seconds of video and audio, plus a caption |

Save with `Ctrl+Enter`. The panel disappears and the video never left fullscreen. The moment lands in animeLog already filed to the right season and episode when the show is recognised, or in an **Inbox** when it is not.

The product rule from `AGENTS.md` still holds: animeLog keeps memories and lessons. A moment is the rawest form of a memory, captured at the second it happens. It gets a home (season + episode, or a movie) and can later be folded into the episode's `EpisodeNote`.

## Why now

Logging today means: pause, exit fullscreen, switch to the app, find the season, open the episode, type, go back. By the time that is done the feeling is gone, or you skip logging. Capture has to cost about five seconds and zero navigation.

This is also the first piece of "track what I'm watching". The extension already has to know which tab is playing what, and at which second. A later `WatchSession` feature builds on the same detection (see out of scope).

## Hard constraints

These were checked before planning. They decide the architecture, so read them before changing a decision below.

1. **DRM blocks capture on paid streaming sites.** Crunchyroll, Netflix, Disney+, Prime Video and similar sites protect video with Widevine. Every browser capture path (`tabCapture`, `captureVisibleTab`, screen recording) returns **black frames** for them. Audio sometimes survives and sometimes does not. A desktop app does not avoid this, because the OS enforces protected output. **Text capture (note, quote, lesson, timestamp, episode) works everywhere. Screenshot and clip work only on sites without DRM.** The extension detects black captures and says so instead of saving a black image.
2. **Fullscreen survives only if the panel never takes the screen from the video.** A new window on the same monitor either hides behind the fullscreen window or forces an exit (on macOS fullscreen is its own Space). Two layouts keep fullscreen:
   - an element in the page's **top layer** (a `popover`) shown above the fullscreen player, on the same screen;
   - a popup window placed on **another display**. Focusing another monitor does not exit HTML5 fullscreen.
3. **`Esc` always exits fullscreen.** The browser handles it before the page or any extension. The overlay panel must never ask you to press `Esc`. Dismiss = press the hotkey again, or click ×.
4. **Site shortcuts eat your typing.** Players bind `Space`, `F`, `M`, arrow keys. Typing "f" in an input injected into the page can toggle fullscreen. The panel therefore lives in an **extension-origin iframe**: key events inside a cross-origin iframe never reach the site's listeners.
5. **Global hotkeys are restricted.** `chrome.commands` with `"global": true` fires even when Chrome is not focused (for example, focus is on the second monitor), but global shortcuts are limited to `Ctrl+Shift+0`–`9`. One hotkey that opens a mode picker fits inside that.
6. **A moment that already passed can only be clipped if you were already recording.** You press the hotkey *after* the line. A clip therefore needs a **replay buffer**: record continuously, keep the last N seconds in memory, save on demand. `MediaRecorder` output cannot be trimmed from the front (only its first chunk has a valid header), so the buffer uses **WebCodecs** encoders plus a muxer.
7. **Tab capture needs a user invocation.** `chrome.tabCapture.getMediaStreamId` works only after you invoke the extension on that tab (a keyboard command or a toolbar click). The replay buffer is **armed** at the start of an episode, not silently on page load. While armed, Chrome shows its "this tab is being shared" indicator. A captured tab is muted unless the extension plays the audio back, so the recorder routes it to the speakers.
8. **Chromium only.** `tabCapture`, `chrome.offscreen` and the MV3 APIs used here exist in Chrome and Edge, not Firefox or Safari.

## Key decisions

| # | Decision | Why |
|---|---|---|
| D1 | Build a **Chromium MV3 extension** in a new top-level `Extension/` tree, loaded unpacked. | It is the only piece that can see the tab, the `<video>` element, its current time, and capture the tab. No store listing needed for personal use. |
| D2 | **One hotkey** (`Ctrl+Shift+1` suggested, rebindable). It opens a **mode picker** first; digits `1`–`5` or `Enter` (last-used mode) select. | You asked not to memorise several shortcuts. Digits are safe in the picker because no text field is focused yet. |
| D3 | **One panel page** (`panel.html`, React) used in two hosts: a top-layer `popover` + iframe **overlay**, or a **popup window** on the other display. Setting: `overlay`, `second-monitor`, or `auto` (second monitor when more than one display is attached). | One UI to build and test. The iframe solves CSS isolation and the shortcut problem (constraint 4) at once. |
| D4 | The **context snapshot** (URL, page title, detected show and episode, `video.currentTime`, pre-captured screenshot) is taken **at hotkey press**, not at save. | The timestamp you care about is when it happened. A screenshot taken after the panel opens would contain the panel. |
| D5 | **Do not pause by default.** Setting: pause while the panel is open. | You said you want to log while the anime keeps running. |
| D6 | New **`Moment`** model. It is either in the inbox (no target) or **filed** to a season + episode or a movie. A **fold** action appends it to that episode's `EpisodeNote`. | `EpisodeNote` is one per episode (unique constraint), but you will capture several moments per episode. Filing must never block capture. |
| D7 | **Idempotent create** via a client-generated `client_id` (UUID). | The offline queue retries. Retries must not duplicate moments. |
| D8 | **Offline-first** queue in the extension (IndexedDB), synced on a `chrome.alarms` timer. | The Django server is local and may not be running while you watch. |
| D9 | The extension talks to Django **from the service worker** only, with `host_permissions` for `127.0.0.1:8000` / `localhost:8000`. | Extension service workers with host permissions are not subject to CORS, so the Django CORS list does not change. The API is local and `AllowAny` today, so no auth work in this plan (see out of scope). |
| D10 | Screenshots reuse **`Image`** (Cloudinary, folder `Moments`). Clips go to a `FileField` on **Cloudinary video storage** as WebM (VP9 + Opus). | No second media pipeline for images. WebM codecs are encodable everywhere in Chromium via WebCodecs. |
| D11 | Show detection: **generic adapter** (JSON-LD `TVEpisode`, `og:title`, title regex) plus **per-site adapters** for the sites you use. Once you confirm a match, the mapping `site + show → season` is remembered. | Generic heuristics cover most sites. A remembered mapping makes the second episode of a show file itself. |
| D12 | Text capture ships **before** screenshot and clip. | Text works on every site, including DRM ones, and removes most of the friction. Recording is the highest-risk piece; it must not block the useful part. |

## Alternatives considered

| Option | Verdict |
|---|---|
| **Desktop app (Tauri/Electron)** with OS-level hotkey, always-on-top window and screen capture | Rejected for now. Any hotkey and a true always-on-top window are nicer, but it cannot see `video.currentTime` or the page, it still gets black frames on DRM sites, and it adds a second runtime to maintain. Revisit only if the `Ctrl+Shift+digit` limit or the overlay proves unusable. |
| **OBS replay buffer** + manual filing | Works for clips today with zero code, but no link to the episode or timestamp, and you would still switch apps to write. Fine as a stopgap. |
| **`MediaRecorder` with overlapping restarted segments** for clips | Kept as the fallback if WebCodecs muxing fails the Phase 0 spike. Clip length becomes variable (between N and 2N seconds). |
| **Inject the panel as plain DOM in the page** | Rejected: site CSS bleeds in, and player shortcuts fire while typing (constraint 4). |
| **`<dialog>.showModal()`** for the overlay | Rejected in favour of `popover="manual"`: a modal dialog makes the page inert, so you could not click the player while the panel is open. Both live in the top layer. |
| **Firefox support** | Not possible with the same design (no `tabCapture`, no offscreen documents). |

## Open questions for you

Answers change Phase 0 and the site adapters, not the overall design.

1. Which **browser and OS** do you watch on? (Chrome or Edge; Windows, macOS or Linux.)
2. Which **sites** do you watch on? This decides whether screenshot and clip work for you at all (DRM), and which site adapters to write first.
3. Is the Django backend **always running locally** while you watch, or only sometimes? (Decides how prominent the "unsynced" badge must be.)
4. Default **clip length**: 30 seconds, adjustable to 15 or 60?
