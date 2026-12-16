# Watch Capture: design

Read `README.md` first. The constraints there explain most choices here.

## 1. Architecture

```
Extension/ (Chromium MV3, loaded unpacked in Dia)
├── service worker          hotkey, context snapshot, window/overlay control,
│                           API client (token), offline queue, recorder control
├── content: detector       all sites, all frames: finds the playing <video>,
│                           reports play/pause, reads currentTime, runs site adapters
├── content: overlay        top frame, injected on demand: popover + iframe host
├── panel.html (React)      mode picker + forms + clip trim; hosted in the overlay
│                           iframe or in the second-monitor popup window
├── offscreen.html          tab capture, audio loopback, WebCodecs encoders,
│                           lookback buffer, clip recording to OPFS, muxer, upload
└── options.html            API URL + token, display mode, pause, lookback,
                            clip size ceiling, onboarding (permissions, macOS check)
```

```mermaid
sequenceDiagram
    participant You
    participant SW as Service worker
    participant Tab as anikoto tab (detector, all frames)
    participant Panel as Panel (overlay or popup)
    participant API as Hosted Django /api/moments/

    You->>SW: Command+Shift+1
    SW->>Tab: snapshot? (all frames)
    Tab-->>SW: url, title, show, episode (top frame), currentTime (player iframe)
    SW->>SW: captureVisibleTab (pre-capture screenshot)
    SW->>SW: store snapshot under captureId
    SW->>Panel: open with captureId (overlay or second monitor)
    You->>Panel: 2 (Quote), type, Command+Enter
    Panel->>SW: save(captureId, kind, text, speaker, …)
    SW->>SW: enqueue in IndexedDB
    SW->>API: POST with Authorization: Token …
    API-->>SW: 201 (or 200 if client_id already exists)
    SW->>Panel: close
    SW->>Tab: restore focus (fullscreen untouched)
```

## 2. Hotkey and the watch tab

- `manifest.json` declares one command, `open-capture`, suggested `Ctrl+Shift+1` (Chromium maps `Ctrl` to `Command` on macOS), `"global": true`. Rebind it on Dia's extension shortcuts page (`chrome://extensions/shortcuts` in Chromium; spike 0.0 finds Dia's equivalent). Do not pick `Command+Shift+3`–`6` (macOS screenshots).
- What the hotkey does depends on state:

  | State | Hotkey does |
  |---|---|
  | Nothing open | Opens the panel on the mode picker |
  | Panel open (picker or form) | Closes it. Unsaved text is kept as a draft and comes back the next time you open the panel on that tab. |
  | Clip recording | Stops the recording and opens the trim view |

- **Which tab?** The active tab of the last-focused window if it has a `<video>`. Otherwise the tab that most recently reported `play`. With a global press while you are clicked into the other monitor, the second rule finds the video.
- If no video is found, the panel still opens with a plain note form and no timestamp. Capture never fails silently.

## 3. Context snapshot (taken at press time)

```ts
type CaptureSnapshot = {
  captureId: string;            // UUID, becomes Moment.client_id
  capturedAt: string;           // ISO time of the key press
  tabId: number; windowId: number;
  url: string; site: string;    // hostname of the top frame
  pageTitle: string;
  detected: { seriesTitle?: string; seasonNumber?: number; episode?: number; adapter: string };
  video?: { currentTime: number; duration: number; paused: boolean; frameId: number };
  screenshotKey?: string;       // IndexedDB key of the pre-captured JPEG
  screenshotLooksBlack?: boolean;
  match?: MatchCandidate;       // from remembered mapping or /api/moments/match/
};
```

- **Finding the video:** the detector runs in all frames (`all_frames: true`, `match_about_blank: true`). On anikoto the `<video>` is expected inside the embed iframe (another domain), while the show title and episode list are in the top frame. Each frame reports its largest `<video>` with `readyState > 0`. A playing video wins over a paused one, a larger one over a smaller one. The snapshot merges the top frame's page info with the player frame's video info.
- **Read at press time, never cached.** anikoto-style sites switch episodes without a full page load (the player iframe is swapped). The detector re-reads title and episode on every snapshot.
- **Site adapters** (`Extension/src/sites/`):

  ```ts
  interface SiteAdapter {
    id: string;
    matches(url: URL): boolean;
    read(doc: Document): { seriesTitle?: string; seasonNumber?: number; episode?: number };
  }
  ```

  - `anikoto.ts`: written from real saved watch pages (spike 0.4 collects two or three). Reads the show title element and the active item of the episode list. Selectors live in one object so a site redesign is a one-line fix. Matched by hostname pattern, because these sites change domains.
  - `generic.ts`: JSON-LD `TVEpisode` / `Episode` (`partOfSeries.name`, `partOfSeason.seasonNumber`, `episodeNumber`), then `og:title`, then `document.title` against patterns like `Title - Episode 5`, `Title Ep. 5`, `Title S2E5`.
- **Screenshot pre-capture:** `chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 90 })` runs **before** any UI appears, so the panel is never in the frame. It is stored and discarded if you do not pick Screenshot. A few sampled pixels decide `screenshotLooksBlack`. If the recorder is armed, the frame comes from the live video track instead (no rate limit, exact frame). Setting to turn pre-capture off.
- **Show match:** first the remembered mapping (`chrome.storage.local`, key `site + normalized series title` → `{ type: "season" | "movie", id }`), else `GET /api/moments/match/`. If the server is unreachable, the moment goes to the inbox with the detected text kept.

## 4. Display: overlay vs second monitor

| | Overlay (same screen) | Second-monitor popup |
|---|---|---|
| Host | `popover="manual"` element in the top frame's top layer, inside a closed shadow root, containing `<iframe src="chrome-extension://…/panel.html?capture=…&host=overlay">` | `chrome.windows.create({ type: "popup", url: panel.html?…&host=window, left, top, width: 420, height: 560, focused: true })` |
| Placement | Bottom-right card, 420 px wide, no backdrop, the video stays clickable | On a display that does not contain the watch window (`chrome.system.display.getInfo()` vs `chrome.windows.get(windowId)` bounds). The last position you dragged it to is remembered per display layout. |
| Fullscreen | Stays: the popover joins the top layer after the fullscreen element (on anikoto, the player iframe), so it renders above it. | Stays, **if "Displays have separate Spaces" is on**: the popup opens in the other display's current Space. Options page checks the display count and shows a one-time reminder about this macOS setting. |
| `Esc` | Never used (exits fullscreen) | Allowed, closes the window |
| After save | Popover removed, focus returned to the previously focused element so player shortcuts work again | Window closes, or stays as a "moment pad" listing this episode's moments (setting). Watch window refocused with `chrome.windows.update(windowId, { focused: true })`. |
| While a clip records | Panel shrinks to a small REC pill in the corner | The popup shows the REC pill and the live size meter |
| Reuse | One popover per tab | One popup window, refocused if already open |

`auto` mode picks second monitor when `getInfo()` returns more than one display, overlay otherwise.

The panel page is listed in `web_accessible_resources` so the overlay iframe can load it.

## 5. Panel UX

Keyboard-first. `Command+Enter` saves everywhere.

**Step 1: picker.** Five large choices with their digit, the detected context underneath:

```
 Frieren · S1 · Ep 5 · 12:34          [change]
 ┌──────┬───────┬────────┬────────────┬──────┐
 │1 Note│2 Quote│3 Lesson│4 Screenshot│5 Clip│
 └──────┴───────┴────────┴────────────┴──────┘
 Enter = Quote (last used)
```

- Screenshot is disabled with a hint when the pre-capture looked black. Clip is disabled with "Arm the recorder first" until the recorder is armed for this tab (one click or `A` in the picker arms it, which counts as the invocation from constraint 7).
- `[change]` opens a small search over your seasons and movies (`/match/?q=`). The choice is remembered for this site and show.

**Step 2: form.**

- Note, Lesson: one textarea, autofocused.
- Quote: the line, then an optional speaker (suggestions from `FavoriteCharacter` names of the matched series).
- Screenshot: thumbnail + caption.
- Every text mode: the timestamp with `−5s` / `+5s` nudges (you usually press after the line ended), and a "Mark ep 5 watched" checkbox when the episode is ahead of the season's progress (off by default).
- × closes; the hotkey closes. Saving shows "Saved" or "Saved offline, will sync" for a second, then closes.

**Clip flow (no default length).**

1. Pick `5`. Recording starts at once, anchored at your key press. The panel collapses to a pill: `● REC 0:42 · 18 MB · ⌘⇧1 to stop`. The video keeps playing.
2. Press the hotkey (or click Stop) whenever you want it to end. If the size reaches the ceiling from options, it stops by itself and says why.
3. **Trim view:** a preview with a timeline from the oldest lookback second to the stop. The start handle sits at your key press; drag it left to include the lead-up (up to the lookback you configured), or right to cut. The end handle trims the tail. `←` / `→` nudge the focused handle by 1 s.
4. Caption, timestamp and target as in other modes, then `Command+Enter`. The trimmed clip is muxed, queued and uploaded in the background; the panel closes immediately.

Visual direction follows `Frontend/design.md` (paper, notes, stills) at panel scale. Respect `prefers-reduced-motion`. Every control has a label and visible focus.

## 6. Recorder (clips)

Runs in the offscreen document (`chrome.offscreen.createDocument`, reason `USER_MEDIA`).

1. **Arm:** from the picker (`A`), the toolbar popup, or automatically on the first hotkey press on a tab (setting). The service worker calls `chrome.tabCapture.getMediaStreamId({ targetTabId })` and passes the id to the offscreen document. Badge shows `REC` while armed.
2. **Capture:** `getUserMedia({ audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId } }, video: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId, maxWidth: 1280, maxHeight: 720, maxFrameRate: 30 } } })`.
3. **Audio loopback:** `new AudioContext()` → `createMediaStreamSource(stream)` → `destination`, otherwise the tab goes silent.
4. **Encode:** `MediaStreamTrackProcessor` on each track → `VideoEncoder` (VP9, about 2 Mbps, forced keyframe every 1 s so trims snap within a second) and `AudioEncoder` (Opus, 128 kbps). Configs are checked with `isConfigSupported` and fall back to VP8.
5. **Lookback (armed, not clipping):** keep encoded chunks for the configured lookback (options, 2 minutes suggested; about 15 MB per minute) in memory and evict older ones.
6. **Clip recording:** when a clip starts, stop evicting. The lookback chunks plus every new chunk are appended to a file in the **origin private file system (OPFS)**, so a long clip does not live in memory. A running byte count drives the size meter and the ceiling.
7. **Stop and trim:** the trim view reads chunk timestamps (an index kept next to the OPFS file). On save, take video chunks from the keyframe at or before the trim start to the trim end, the matching audio chunks, rebase timestamps to 0, and mux to **WebM** with `mediabunny` straight into another OPFS file.
8. **Upload:** see §7. Runtime messaging cannot carry Blobs, so the panel, service worker and offscreen document pass OPFS file names and IndexedDB keys, never the bytes.
9. **Disarm:** toggle off, tab closed, or no `play` for 10 minutes. If capture stops when the player iframe is swapped for the next episode (spike 0.4 checks), the next hotkey press re-arms silently.

Fallback if steps 4–7 fail spike 0.5: `MediaRecorder` from key press to stop. No lookback, but no fixed length either.

## 7. Saving, uploading, syncing

- Every save goes to an IndexedDB store `pending` first: `{ captureId, payload, screenshotKey?, clipFile?, clipPublicId?, attempts, lastError }`.
- **Screenshot:** sent with the moment as multipart (`screenshot_file`), small enough for any host.
- **Clip, direct to Cloudinary:**
  1. `POST /api/moments/clip-upload/` → Django returns `{ cloud_name, api_key, timestamp, signature, folder, public_id }`, signed for one upload into `anime_log/clips/`, valid for a few minutes.
  2. The offscreen document uploads the WebM to `https://api.cloudinary.com/v1_1/<cloud>/video/upload` in 20 MB chunks (`X-Unique-Upload-Id` + `Content-Range`), so a dropped connection resumes from the last chunk.
  3. The moment is created with `clip_public_id`, `clip_bytes` and `clip_duration_seconds`.
- The service worker sends immediately, then retries on a `chrome.alarms` timer (1 minute) and on browser startup. A sleeping host just means the first try fails and the retry succeeds.
- `client_id` makes retries safe (`200` with the existing moment if the id is already stored).
- A `401` (token missing or revoked) stops retries and shows "Check your token in options" on the badge popup.
- The toolbar badge shows the number of unsynced moments. The toolbar popup lists them with "Retry now" and the last error.
- Local files (IndexedDB blobs, OPFS clips) are deleted once the server confirms.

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
    clip_public_id = models.CharField(max_length=255, blank=True)  # Cloudinary video, under anime_log/clips/
    clip_bytes = models.PositiveBigIntegerField(null=True, blank=True)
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

    @property
    def clip_url(self) -> str: ...  # cloudinary.CloudinaryVideo(public_id).build_url(format="webm")
```

Rules:

- `clean()`: at least one of `text`, `screenshot`, `clip_public_id`. `episode_number` ≤ `season.total_episodes` when the total is known (same rule as `EpisodeNote`). `clip_public_id` must start with `anime_log/clips/`. The serializer mirrors all three.
- `delete()` destroys the Cloudinary video (`cloudinary.uploader.destroy(public_id, resource_type="video")`), the way `Image.delete()` removes its file.
- `CASCADE` on season and movie matches `EpisodeNote`: deleting a release deletes its memories.
- Kept on the API, never hidden: `text` is the journal, like `notes` and `why`.
- Admin: list with kind, text excerpt, target, captured time; filters for kind, filed/inbox, site.

## 9. API contract (`/api/`)

DRF default JSON, no envelope, as `AGENTS.md` requires. Every request carries `Authorization: Token <key>` (§10).

| Method and path | What |
|---|---|
| `GET /api/moments/` | List. Filters: `status=inbox\|filed`, `season`, `episode`, `movie`, `kind`, `site`. Page-number pagination. `select_related` season → series, movie → series, screenshot. |
| `POST /api/moments/` | Create. JSON, or multipart when sending `screenshot_file`. A screenshot file becomes an `Image` in folder `Moments`. Clips arrive as `clip_public_id` (already uploaded). If `client_id` already exists, returns `200` with that moment instead of `201`. |
| `GET/PATCH/DELETE /api/moments/{id}/` | Read, edit text/speaker/kind/timestamp, delete (removes the screenshot image and the Cloudinary clip). |
| `POST /api/moments/clip-upload/` | Returns a signed, single-use Cloudinary upload for `anime_log/clips/` (`cloudinary.utils.api_sign_request`). The API secret never leaves Django. |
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
  "clip_url": "https://res.cloudinary.com/…/anime_log/clips/….webm",
  "clip_duration_seconds": 47,
  "captured_at": "2026-12-16T20:14:03Z",
  "video_time_seconds": 754,
  "source_url": "https://…",
  "source_site": "anikoto…",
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

Matching logic lives in `Backend/animeLog/services/title_match.py` (normalisation: casefold, strip punctuation, "(Dub)" / "(Sub)" markers and "season N" / "Nth season" suffixes, then `difflib` ratio). It is a service, not view code (fat models, thin views).

## 10. Auth for the hosted backend

- Add `rest_framework.authtoken` to `INSTALLED_APPS` and `TokenAuthentication` to `DEFAULT_AUTHENTICATION_CLASSES` (keep `SessionAuthentication` for the admin and the browsable API).
- Default permission becomes `IsAuthenticated` for the **whole** API, not only moments: once hosted, every endpoint is public otherwise.
- One token for your user, created with `python manage.py drf_create_token <username>` and pasted into the extension's options. Rotating it = delete and recreate the token.
- `POST /api/auth/token/` (DRF `obtain_auth_token`) lets the SPA log in with username and password and get the same kind of token.
- The SPA sends the token on every call from `src/api/client.ts` and shows a login screen on `401`. Until that ships, keep `AllowAny` locally through an environment setting, so the local SPA keeps working while the hosted one is locked.
- `ALLOWED_HOSTS`, `DEBUG=False`, a real `SECRET_KEY` and HTTPS belong to the deployment work. They are prerequisites, not part of this feature.

## 11. Extension permissions

| Permission | Why |
|---|---|
| `commands` | The hotkey (declared under `commands`) |
| `storage`, `unlimitedStorage` | Settings, token, remembered mappings, IndexedDB queue, OPFS clips |
| `scripting` | Register the detector, inject the overlay |
| `activeTab` | Screenshot and capture on the tab you invoke the extension on |
| `tabCapture`, `offscreen` | Recorder |
| `system.display` | Find the other monitor |
| `alarms` | Sync retries |
| `host_permissions`: `https://api.cloudinary.com/*` | Direct clip upload |
| `optional_host_permissions`: `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*` | Granted once during onboarding: the detector must run inside anikoto's player iframe, whose domain changes (D14). The same grant covers your hosted API URL and local development. |

Nothing leaves your machine except calls to your own Django server and uploads to your own Cloudinary account.
