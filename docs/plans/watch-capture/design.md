# Watch Capture: design

Read `README.md` first. The constraints there explain most choices here.

## 1. Architecture

```
Extension/ (Chromium MV3)
├── service worker          hotkey, context snapshot, window/overlay control,
│                           API client, offline queue, replay-buffer control
├── content: detector       per enabled site, all frames: finds the playing <video>,
│                           reports play/pause, reads currentTime, runs site adapters
├── content: overlay        top frame, injected on demand: popover + iframe host
├── panel.html (React)      mode picker + forms; hosted in the overlay iframe
│                           or in the second-monitor popup window
├── offscreen.html          tab capture, audio loopback, WebCodecs ring buffer, muxer
└── options.html            API URL, display mode, pause, buffer length, sites
```

```mermaid
sequenceDiagram
    participant You
    participant SW as Service worker
    participant Tab as Watch tab (detector)
    participant Panel as Panel (overlay or popup)
    participant API as Django /api/moments/

    You->>SW: Ctrl+Shift+1
    SW->>Tab: snapshot? (all frames)
    Tab-->>SW: url, title, show, episode, currentTime
    SW->>SW: captureVisibleTab (pre-capture screenshot)
    SW->>SW: store snapshot under captureId (storage.session / IndexedDB)
    SW->>Panel: open with captureId (overlay or second monitor)
    You->>Panel: 2 (Quote), type, Ctrl+Enter
    Panel->>SW: save(captureId, kind, text, speaker, …)
    SW->>SW: enqueue in IndexedDB
    SW->>API: POST (multipart if media)
    API-->>SW: 201 (or 200 if client_id already exists)
    SW->>Panel: close
    SW->>Tab: restore focus (fullscreen untouched)
```

## 2. Hotkey and the watch tab

- `manifest.json` declares one command, `open-capture`, suggested `Ctrl+Shift+1` (`Command+Shift+1` on macOS), `"global": true`. You can rebind it at `chrome://extensions/shortcuts`.
- Pressing it while the panel is open **closes** the panel (toggle). That is the keyboard way to dismiss without `Esc`.
- **Which tab?** The active tab of the last-focused window if it has a `<video>`. Otherwise the tab that most recently reported `play` (the detector reports play and pause to the service worker). With a global press while focus is on the other monitor, the second rule finds the video.
- If no video is found, the panel still opens with a plain note form and no timestamp. Capture never fails silently.

## 3. Context snapshot (taken at press time)

```ts
type CaptureSnapshot = {
  captureId: string;            // UUID, becomes Moment.client_id
  capturedAt: string;           // ISO time of the key press
  tabId: number; windowId: number;
  url: string; site: string;    // hostname
  pageTitle: string;
  detected: { seriesTitle?: string; seasonNumber?: number; episode?: number; adapter: string };
  video?: { currentTime: number; duration: number; paused: boolean; frameId: number };
  screenshotKey?: string;       // IndexedDB key of the pre-captured JPEG
  screenshotLooksBlack?: boolean;
  match?: MatchCandidate;       // from remembered mapping or /api/moments/match/
};
```

- **Finding the video:** the detector runs in all frames (`all_frames: true`, `match_about_blank`) because many players live in a cross-origin iframe. Each frame reports its largest `<video>` with `readyState > 0`. A playing video wins over a paused one, a larger one over a smaller one.
- **Site adapters** (`Extension/src/sites/`):

  ```ts
  interface SiteAdapter {
    id: string;
    matches(url: URL): boolean;
    read(doc: Document): { seriesTitle?: string; seasonNumber?: number; episode?: number };
  }
  ```

  The generic adapter tries, in order: JSON-LD `TVEpisode` / `Episode` (`partOfSeries.name`, `partOfSeason.seasonNumber`, `episodeNumber`), `og:title`, then `document.title` against patterns like `Title - Episode 5`, `Title Ep. 5`, `Title S2E5`. Per-site adapters are written for the sites named in the open questions.
- **Screenshot pre-capture:** `chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 90 })` runs **before** any UI appears, so the panel is never in the frame. It is stored and discarded if you do not pick Screenshot. A few sampled pixels decide `screenshotLooksBlack` (DRM hint). The API is rate-limited to about 2 calls per second, which is fine for a hotkey. Setting to turn pre-capture off.
- **Show match:** first the remembered mapping (`chrome.storage.local`, key `site + normalized series title` → `{ type: "season" | "movie", id }`), else `GET /api/moments/match/`. If the server is unreachable, the moment goes to the inbox with the detected text kept.

## 4. Display: overlay vs second monitor

| | Overlay (same screen) | Second-monitor popup |
|---|---|---|
| Host | `popover="manual"` element in the top frame's top layer, inside a closed shadow root, containing `<iframe src="chrome-extension://…/panel.html?capture=…&host=overlay">` | `chrome.windows.create({ type: "popup", url: panel.html?…&host=window, left, top, width: 420, height: 520, focused: true })` |
| Placement | Bottom-right card, 420×(auto) px, no backdrop, the video stays clickable | On a display that does not contain the watch window (`chrome.system.display.getInfo()` vs `chrome.windows.get(windowId)` bounds). Last position you dragged it to is remembered per display layout. |
| Fullscreen | Stays: the popover is added to the top layer after the fullscreen element, so it renders above it. | Stays: focusing another display does not exit HTML5 fullscreen. |
| `Esc` | Never used (exits fullscreen) | Allowed, closes the window |
| After save | Popover removed, focus returned to the previously focused element so player shortcuts work again | Window closes, or stays as a "moment pad" (setting). Watch window refocused with `chrome.windows.update(windowId, { focused: true })`. |
| Reuse | One popover per tab | One popup window, refocused if already open |

`auto` mode picks second monitor when `getInfo()` returns more than one display, overlay otherwise.

The panel page needs `web_accessible_resources` for the overlay iframe, restricted to the enabled site origins.

## 5. Panel UX

Two steps, both keyboard-first.

**Step 1: picker.** Five large choices with their digit, the detected context underneath:

```
 Frieren · S1 · Ep 5 · 12:34          [change]
 ┌──────┬──────┬───────┬────────────┬──────┐
 │1 Note│2 Quote│3 Lesson│4 Screenshot│5 Clip│
 └──────┴──────┴───────┴────────────┴──────┘
 Enter = Quote (last used)
```

- Screenshot is disabled with a hint when the pre-capture looked black (DRM). Clip is disabled with "Arm replay buffer first" until the buffer is armed for this tab, and with a DRM hint when the buffer's frames are black.
- `[change]` opens a small search over your seasons and movies (same match endpoint with a typed query). The choice is remembered for this site and show.

**Step 2: form.**

- Note, Lesson: one textarea, autofocused.
- Quote: the line, then an optional speaker (suggestions from `FavoriteCharacter` names of the matched series).
- Screenshot: thumbnail + caption.
- Clip: length selector (15 / 30 / 60 s, default from options), "+5 s after" toggle (post-roll), live preview once muxed, caption.
- Every mode: the timestamp with `−5s` / `+5s` nudges (you press after the line ended), and a "Mark ep 5 watched" checkbox when the episode is ahead of the season's progress (off by default).
- `Ctrl+Enter` saves. × closes. The hotkey again closes.
- Saving shows a 1-second "Saved" or "Saved offline, will sync" state, then closes.

Visual direction follows `Frontend/design.md` (paper, notes, stills) at panel scale. Respect `prefers-reduced-motion`. Every control has a label and visible focus.

## 6. Replay buffer (clips)

Runs in the offscreen document (`chrome.offscreen.createDocument`, reason `USER_MEDIA`).

1. **Arm:** from the panel's "Arm replay buffer" toggle or the toolbar popup. The service worker calls `chrome.tabCapture.getMediaStreamId({ targetTabId })` (needs the invocation from constraint 7) and passes the id to the offscreen document.
2. **Capture:** `getUserMedia({ audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId } }, video: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId, maxWidth: 1280, maxHeight: 720, maxFrameRate: 30 } } })`.
3. **Audio loopback:** `new AudioContext()` → `createMediaStreamSource(stream)` → `destination`, otherwise the tab goes silent.
4. **Encode:** `MediaStreamTrackProcessor` on each track → `VideoEncoder` (VP9, about 2.5 Mbps, forced keyframe every 2 s) and `AudioEncoder` (Opus, 128 kbps). Configs are checked with `isConfigSupported` and fall back to VP8.
5. **Ring buffer:** keep encoded chunks with timestamps, evict anything older than `bufferSeconds + 2` s. 60 s at these settings is about 20 MB of memory.
6. **Save:** pick the last keyframe at or before `now − length`, take video and audio chunks from there (plus post-roll if asked), rebase timestamps to 0, mux to **WebM** with `mediabunny`, write the Blob to IndexedDB under the `captureId`. Runtime messaging cannot carry Blobs, so the panel and the service worker read it from IndexedDB.
7. **Disarm:** toggle off, tab closed, or no `play` for 10 minutes. The badge shows `REC` while armed.

Fallback if step 4–6 fail the Phase 0 spike: two `MediaRecorder` instances restarted every N seconds, offset by N/2. Save takes the older complete segment. Clip length becomes variable.

## 7. Offline queue and sync

- Every save goes to an IndexedDB store `pending` first: `{ captureId, payload, screenshotKey?, clipKey?, attempts, lastError }`.
- The service worker tries to send immediately, then on a `chrome.alarms` timer (1 minute) and on browser startup.
- `client_id` makes retries safe (`200` with the existing moment if the id is already stored).
- The toolbar badge shows the number of unsynced moments. The toolbar popup lists them with "Retry now" and the last error.
- Blobs are deleted from IndexedDB once the server confirms.

## 8. Data model (`Backend/animeLog/models.py`)

```python
class MomentKind(models.TextChoices):
    NOTE = "NOTE", "Note"
    QUOTE = "QUOTE", "Quote"
    LESSON = "LESSON", "Lesson"


class Moment(models.Model):
    # what you saved
    kind = models.CharField(max_length=10, choices=MomentKind.choices, default=MomentKind.NOTE)
    text = models.TextField(blank=True)
    speaker = models.CharField(max_length=100, blank=True)  # quotes
    screenshot = models.ForeignKey(Image, on_delete=models.SET_NULL, null=True, blank=True, related_name="moments")
    clip = models.FileField(upload_to="anime_log/clips/", storage=video_storage, null=True, blank=True)
    clip_duration_seconds = models.PositiveIntegerField(null=True, blank=True)

    # where and when it was captured
    client_id = models.UUIDField(unique=True, null=True, blank=True)  # idempotency key
    captured_at = models.DateTimeField(default=timezone.now)          # key press time, from the client
    video_time_seconds = models.PositiveIntegerField(null=True, blank=True)
    source_url = models.URLField(max_length=2000, blank=True)
    source_site = models.CharField(max_length=255, blank=True)
    page_title = models.CharField(max_length=500, blank=True)
    detected_title = models.CharField(max_length=255, blank=True)
    detected_episode = models.PositiveIntegerField(null=True, blank=True)

    # where it belongs (no season and no movie = inbox)
    season = models.ForeignKey(AnimeSeason, on_delete=models.CASCADE, null=True, blank=True, related_name="moments")
    episode_number = models.PositiveIntegerField(null=True, blank=True, validators=[MinValueValidator(1)])
    movie = models.ForeignKey(AnimeMovie, on_delete=models.CASCADE, null=True, blank=True, related_name="moments")
    episode_note = models.ForeignKey(EpisodeNote, on_delete=models.SET_NULL, null=True, blank=True, related_name="moments")  # set by fold

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-captured_at", "-id"]
        indexes = [models.Index(fields=["season", "episode_number"])]
        constraints = [
            # not filed to both a season and a movie
            # episode_number only with a season
            # episode_number >= 1
        ]

    @property
    def is_filed(self) -> bool: ...
```

Rules:

- `clean()`: at least one of `text`, `screenshot`, `clip`. `episode_number` ≤ `season.total_episodes` when the total is known (same rule as `EpisodeNote`). The serializer mirrors both.
- `CASCADE` on season and movie matches `EpisodeNote`: deleting a release deletes its memories.
- `video_storage` is `cloudinary_storage.storage.VideoMediaCloudinaryStorage`, chosen through a small callable so tests can swap in an in-memory storage.
- Kept on the API, never hidden: `text` is the journal, like `notes` and `why`.
- Admin: list with kind, text excerpt, target, captured time; filters for kind, filed/inbox, site.

## 9. API contract (`/api/`)

DRF default JSON, no envelope, as `AGENTS.md` requires.

| Method and path | What |
|---|---|
| `GET /api/moments/` | List. Filters: `status=inbox\|filed`, `season`, `episode`, `movie`, `kind`, `site`. Page-number pagination. `select_related` season → series, movie → series, screenshot. |
| `POST /api/moments/` | Create. JSON, or multipart when sending `screenshot_file` and/or `clip_file`. A screenshot file becomes an `Image` in folder `Moments`. If `client_id` already exists, returns `200` with that moment instead of `201`. |
| `GET/PATCH/DELETE /api/moments/{id}/` | Read, edit text/speaker/kind/timestamp, delete (removes stored screenshot and clip files). |
| `POST /api/moments/{id}/file/` | Body `{ "season": 3, "episode_number": 5 }`, `{ "movie": 2 }`, or `{}` to send it back to the inbox. Optional `"mark_progress": true` bumps `season.progress` through the existing progress rule. |
| `POST /api/moments/{id}/fold/` | Appends the moment to the episode's `EpisodeNote` (creates it if missing), formatted like `[12:34] “line” — Speaker`, and sets `episode_note`. Only for moments filed to a season episode. |
| `GET /api/moments/match/?title=&episode=&season_number=&q=` | Candidates `[{ "type": "season" \| "movie", "id", "series_title", "title", "season_number", "status", "score" }]`, best first. Matches title, Japanese and romaji titles of series and seasons. `WATCHING` releases rank first. `q` is free text for the panel's `[change]` search. |
| `GET /api/stats/` | Adds `moments_inbox` (count) for the SPA's navigation badge. |

Serializer output (read):

```json
{
  "id": 41,
  "kind": "QUOTE",
  "text": "It's the small things that make a journey.",
  "speaker": "Himmel",
  "screenshot": { "id": 90, "url": "https://…" },
  "clip_url": null,
  "clip_duration_seconds": null,
  "captured_at": "2026-12-16T20:14:03Z",
  "video_time_seconds": 754,
  "source_url": "https://…",
  "source_site": "example.tv",
  "detected_title": "Frieren",
  "detected_episode": 5,
  "season": 3,
  "episode_number": 5,
  "movie": null,
  "episode_note": null,
  "target_title": "Frieren — Season 1 · Ep 5",
  "is_filed": true
}
```

Matching logic lives in `Backend/animeLog/services/title_match.py` (normalisation: casefold, strip punctuation and "season N" / "Nth season" suffixes, then `difflib` ratio). It is a service, not view code (fat models, thin views).

## 10. SPA surfaces (`Frontend/`)

- **`/inbox`** (new view): unfiled moments, newest first, grouped by detected show. Each row: kind mark, text or quote styling, thumbnail or clip player, captured time, site. Actions: file (season + episode picker reusing `SeasonNumberPicker` patterns, or movie), delete. Bulk "file all from this show". Loading, empty ("Nothing waiting. Press Ctrl+Shift+1 while watching.") and error states.
- **Navigation:** Inbox entry with the `moments_inbox` count.
- **Episode memory modal** (`EpisodeMemoryModal` / `EpisodeNoteModal`): a "Moments" list for that episode, ordered by `video_time_seconds`, with "Fold into note" per moment.
- **Season / franchise detail:** a compact moments count per episode in the ledger, linking to the modal.
- Types in `Frontend/src/types/index.ts`, calls in `Frontend/src/api/client.ts`, `MomentKind` values identical to Django.

## 11. Extension permissions

| Permission | Why |
|---|---|
| `commands` | The hotkey (declared under `commands`) |
| `storage`, `unlimitedStorage` | Settings, remembered mappings, IndexedDB queue holding clips |
| `scripting` | Register the detector per enabled site, inject the overlay |
| `activeTab` | Screenshot and capture on the tab you invoke the extension on |
| `tabCapture`, `offscreen` | Replay buffer |
| `system.display` | Find the other monitor |
| `alarms` | Sync retries |
| `host_permissions`: `http://127.0.0.1:8000/*`, `http://localhost:8000/*` | Talk to Django without CORS (D9) |
| `optional_host_permissions`: `https://*/*` | Requested per site from the toolbar popup ("Enable on this site"), which registers the detector there |

Nothing leaves your machine except calls to your own Django server (and from there to your Cloudinary account).
