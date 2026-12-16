# Watch Capture: log a moment without leaving the episode

| Field | Value |
|---|---|
| **Date** | 2026-12-16 (revised the same day with your answers) |
| **Status** | Planned. Phase 0 spikes come first. |
| **Target** | **Dia** (Chromium-based) on **macOS**, two monitors, watching on **anikoto** |
| **Scope** | New `Extension/` tree (Chromium MV3 extension), new `Moment` model and API plus token auth in `Backend/`, inbox and moment surfaces in `Frontend/`. |
| **Primary surfaces** | Hotkey capture panel (overlay or second-monitor window), `/inbox` in the SPA, the episode memory modal |

## How to read this folder

| File | What it covers |
|---|---|
| `README.md` | Outcome, hard constraints, key decisions, alternatives, your answers, remaining questions |
| `design.md` | Architecture, hotkey flow, panel UX, clip recording, data model, API contract, auth, permissions |
| `implementation.md` | Phases with files, tests and done-when checks, risks, out of scope |

## Outcome

While an episode plays fullscreen, press **one hotkey** (`Command+Shift+1`). A small capture panel appears, either over the video on the same screen or on the second monitor. Pick what you are saving:

| Key | Mode | What it saves |
|---|---|---|
| `1` | Note | A thought, tied to this second of this episode |
| `2` | Quote | A line, with an optional speaker |
| `3` | Lesson | Something you just understood |
| `4` | Screenshot | The frame at the moment you pressed the hotkey, plus a caption |
| `5` | Clip | Recording that **you** start and stop (no fixed length), able to reach back to before you pressed, trimmed before saving |

Save with `Command+Enter`. The panel disappears and the video never left fullscreen. The moment lands in animeLog already filed to the right season and episode when the show is recognised, or in an **Inbox** when it is not.

The product rule from `AGENTS.md` still holds: animeLog keeps memories and lessons. A moment is the rawest form of a memory, captured at the second it happens. It gets a home (season + episode, or a movie) and can later be folded into the episode's `EpisodeNote`.

## Why now

Logging today means: pause, exit fullscreen, switch to the app, find the season, open the episode, type, go back. By the time that is done the feeling is gone, or you skip logging. Capture has to cost about five seconds and zero navigation.

This is also the first piece of "track what I'm watching". The extension already has to know which tab is playing what, and at which second. A later `WatchSession` feature builds on the same detection (see out of scope).

## Your answers (2026-12-16)

| Question | Answer | What it changes |
|---|---|---|
| Browser and OS | Dia on macOS | Dia is Chromium-based and runs Chrome extensions, but support for `commands` (global), `tabCapture` and `offscreen` is **unverified**: spike 0.0 checks it first. macOS fullscreen uses Spaces (constraint 2). The hotkey uses `Command`. |
| Sites | anikoto only | One site adapter to write. Its player is expected to be a third-party embed in a cross-origin iframe, and such sites normally stream without DRM, so screenshot and clip should work. Spike 0.4 confirms. |
| Is Django always running? | Yes, it will be hosted | The API becomes reachable from the internet, so **token auth is now in scope** (D9). Large clips upload **directly to Cloudinary** (D10). The offline queue stays, for lost Wi-Fi and a sleeping host, but is less central. |
| Default clip length | None: you decide when it ends | Clip = start, record until you stop, then trim (D13). A buffer still keeps the recent past so the clip can start before your key press. |

## Hard constraints

These decide the architecture. Read them before changing a decision below.

1. **DRM blocks capture on paid streaming sites.** Sites using Widevine (Crunchyroll, Netflix and others) return black frames to every browser capture path. anikoto is expected not to use DRM, but this is checked, not assumed (spike 0.4). The extension detects black captures and says so instead of saving a black image. Text capture works regardless.
2. **Fullscreen survives only if the panel never takes the screen from the video.** On macOS, HTML5 fullscreen moves the window into its own Space. Two layouts keep it:
   - an element in the page's **top layer** (a `popover`) shown above the fullscreen player, on the same screen;
   - a popup window placed on **the other display**. This needs **System Settings → Desktop & Dock → "Displays have separate Spaces"** turned on (the macOS default). With it off, a fullscreen window on one display blanks the other display, and a new window can pull you out of fullscreen.
3. **`Esc` always exits fullscreen.** The browser handles it before the page or any extension. The overlay panel must never ask you to press `Esc`. Dismiss = press the hotkey again, or click ×.
4. **Site shortcuts eat your typing.** Players bind `Space`, `F`, `M`, arrow keys. Typing "f" in an input injected into the page can toggle fullscreen. The panel therefore lives in an **extension-origin iframe**: key events inside it never reach the site's listeners.
5. **Global hotkeys are restricted.** `chrome.commands` with `"global": true` fires even when the browser is not focused (for example, you clicked the other monitor), but global shortcuts are limited to `Ctrl+Shift+0`–`9`, which is `Command+Shift+0`–`9` on macOS. **Avoid 3, 4, 5 and 6**: macOS uses them for screenshots. `Command+Shift+1` is the suggestion. Whether Dia honours `global` at all is part of spike 0.0.
6. **The past can only be in a clip if it was already being recorded.** You press the hotkey *after* the line started. So while the recorder is armed it keeps a rolling **lookback** of the last couple of minutes. When you start a clip, it keeps everything from that lookback onward until you stop, and you trim the start. `MediaRecorder` output cannot be trimmed from the front (only its first chunk has a valid header), so recording uses **WebCodecs** encoders plus a muxer.
7. **Tab capture needs a user invocation.** `chrome.tabCapture.getMediaStreamId` works only after you invoke the extension on that tab (a keyboard command or a toolbar click). The recorder is **armed** when you start watching, not silently on page load. While armed, the browser shows its "this tab is being shared" indicator. A captured tab is muted unless the extension plays the audio back, so the recorder routes it to the speakers. Tab capture does **not** need macOS Screen Recording permission.
8. **Chromium only.** `tabCapture`, `chrome.offscreen` and the MV3 APIs used here exist in Chromium browsers (Dia, Chrome, Edge), not Firefox or Safari. If Dia lacks one of them, the same extension runs unchanged in Chrome.
9. **A hosted API is public.** Today every endpoint is `AllowAny`. Hosted as-is, anyone who finds the URL can read, edit and delete your journal. Auth must land before the backend is deployed, not after.
10. **Cloudinary caps file size.** The free plan rejects videos over 100 MB. An open-ended clip at 720p and about 2 Mbps reaches that after roughly 6–7 minutes. The panel shows the size while recording and stops at the ceiling you configure (your plan's limit), which is a limit, not a default length.

## Key decisions

| # | Decision | Why |
|---|---|---|
| D1 | Build a **Chromium MV3 extension** in a new top-level `Extension/` tree, loaded unpacked in Dia. | It is the only piece that can see the tab, the `<video>` element, its current time, and capture the tab. No store listing needed for personal use. |
| D2 | **One hotkey**, `Command+Shift+1` (rebindable). It opens a **mode picker** first; digits `1`–`5` or `Enter` (last-used mode) select. While a clip is recording, the same hotkey **stops** it. | You asked not to memorise several shortcuts. Digits are safe in the picker because no text field is focused yet. |
| D3 | **One panel page** (`panel.html`, React) used in two hosts: a top-layer `popover` + iframe **overlay**, or a **popup window** on the other display. Setting: `overlay`, `second-monitor`, or `auto` (second monitor when more than one display is attached). | One UI to build and test. The iframe solves CSS isolation and the shortcut problem (constraint 4) at once. |
| D4 | The **context snapshot** (URL, page title, detected show and episode, `video.currentTime`, pre-captured screenshot) is taken **at hotkey press**, not at save. | The timestamp you care about is when it happened. A screenshot taken after the panel opens would contain the panel. |
| D5 | **Do not pause by default.** Setting: pause while the panel is open. | You said you want to log while the anime keeps running. |
| D6 | New **`Moment`** model. It is either in the inbox (no target) or **filed** to a season + episode or a movie. A **fold** action appends it to that episode's `EpisodeNote`. | `EpisodeNote` is one per episode (unique constraint), but you will capture several moments per episode. Filing must never block capture. |
| D7 | **Idempotent create** via a client-generated `client_id` (UUID). | The offline queue retries. Retries must not duplicate moments. |
| D8 | **Queue-first saving** in the extension (IndexedDB), synced immediately and retried on a `chrome.alarms` timer. | Even with Django hosted, Wi-Fi drops and free hosts sleep. Pressing save must never lose a moment. |
| D9 | The extension talks to Django **from the service worker** only, with **`Authorization: Token …`** (DRF `TokenAuthentication`). The API URL and token are set in the extension's options. The whole API moves to `IsAuthenticated` before it is hosted. | Extension service workers with host permissions are not subject to CORS, so no extension origin goes into the CORS list. Token auth is the idiomatic DRF choice for a non-browser-session client. |
| D10 | Screenshots reuse **`Image`** (Cloudinary, folder `Moments`) and go through Django. **Clips upload directly from the extension to Cloudinary** with a short-lived signature from Django, then the moment stores the Cloudinary `public_id`. Format: WebM (VP9 + Opus). | Screenshots are small. Clips can be large; pushing them through a hosted Django risks request-size limits and timeouts. WebM codecs are encodable everywhere in Chromium via WebCodecs. |
| D11 | Show detection: an **anikoto adapter** (read from the page's own title and episode list, written from real page samples in spike 0.4), backed by a **generic adapter** (JSON-LD `TVEpisode`, `og:title`, title regex). Once you confirm a match, the mapping `site + show → season` is remembered. | One site to support well. A remembered mapping makes the second episode of a show file itself. |
| D12 | Text capture ships **before** screenshot and clip. | Text works everywhere and removes most of the friction. Recording is the highest-risk piece; it must not block the useful part. |
| D13 | **Clips have no default length.** Picking Clip starts recording from your key press, with the lookback available behind it. A small `● REC 0:42 · 18 MB` pill stays on screen. The hotkey (or Stop) ends it. Then a trim view lets you drag the start back into the lookback and pull the end in, before saving. | Matches "it depends on me when to end". Starting at the key press, with the earlier seconds one drag away, avoids guessing a length up front. |
| D14 | Ask for **access to all sites once** (optional host permission), not per site. | anikoto's player lives in an iframe served from a separate, frequently changing embed domain. The detector must run in that frame to read the video's time. Per-site grants would break every time the embed domain changes. |

## Alternatives considered

| Option | Verdict |
|---|---|
| **Desktop app (Tauri/Electron)** with OS-level hotkey, always-on-top window and screen capture | Rejected for now. Any hotkey and a true always-on-top window are nicer, but it cannot see `video.currentTime` or the page, it needs macOS Screen Recording permission, and it adds a second runtime. Revisit only if Dia's extension support or the overlay proves unusable. |
| **Use Chrome instead of Dia for watching** | Fallback only. The extension is plain Chromium MV3; if spike 0.0 finds a missing API in Dia, you can watch in Chrome with the same extension. |
| **OBS replay buffer** + manual filing | Works for clips today with zero code, but no link to the episode or timestamp, and you would still switch apps to write. Fine as a stopgap. |
| **Fixed "last N seconds" clips** | Replaced by D13 after your answer. |
| **`MediaRecorder`** for clips | Kept as the fallback if WebCodecs muxing fails spike 0.5. It can record start → stop, but cannot reach back before the key press. |
| **Clips through Django** as multipart uploads | Rejected once Django is hosted (D10). |
| **Inject the panel as plain DOM in the page** | Rejected: site CSS bleeds in, and player shortcuts fire while typing (constraint 4). |
| **`<dialog>.showModal()`** for the overlay | Rejected in favour of `popover="manual"`: a modal dialog makes the page inert, so you could not click the player while the panel is open. Both live in the top layer. |
| **Firefox support** | Not possible with the same design (no `tabCapture`, no offscreen documents). |

## Remaining questions

These don't block Phase 0 or the `Moment` backend.

1. **Where will Django (and the SPA) be hosted?** It decides request-size limits, whether the host sleeps when idle, and whether the SPA is served from the same domain as the API.
2. **How should the SPA log in** once the API requires auth? Recommendation: a small login screen that exchanges your username and password for the same DRF token the extension uses, stored in the browser. If the SPA and API end up on one domain, Django session login is the alternative.
