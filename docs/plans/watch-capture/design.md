# Watch Capture: design

Read `README.md` first. The constraints there explain most choices here. Model and endpoint names refer to the redesign (#5 → #31 → #33) as it will be in `main`.

## 1. Architecture

```
Extension/ (Chromium MV3, loaded unpacked in Dia)
├── service worker          hotkey state machine, context snapshot, overlay/window control,
│                           API client (ClientToken), queue, show resolution, session driver,
│                           recorder control
├── content: detector       all sites, all frames: finds the playing <video>, reports
│                           play / pause / progress, reads currentTime, runs site adapters
├── content: overlay        top frame, injected on demand: modal <dialog> + iframe host
├── panel.html (React)      picker, moment forms, "Which show is this?", finish episode,
│                           clip trim; hosted in the overlay iframe or the second-monitor popup
├── offscreen.html          tab capture, audio loopback, frame grabs, WebCodecs encoders,
│                           lookback buffer, clip recording to OPFS, muxer, Cloudinary upload
└── options.html            API URL + token, display mode, pause, session driving,
                            lookback, clip size ceiling, onboarding
```

```mermaid
sequenceDiagram
    participant You
    participant SW as Service worker
    participant Tab as anikoto tab (detector, all frames)
    participant Panel as Panel (overlay or popup)
    participant API as Hosted Django

    You->>SW: Command+Shift+1
    SW->>Tab: snapshot? (all frames)
    Tab-->>SW: show ids, names, episode (top frame), currentTime (player iframe)
    SW->>SW: grab current frame, resolve show (ExternalId cache)
    SW->>Panel: open with captureId
    You->>Panel: 2 (Line), type, Command+Enter
    Panel->>SW: save(captureId, kind, text, why, characters, keepPicture)
    SW->>SW: enqueue in IndexedDB
    SW->>API: POST /api/moments/ (multipart, Authorization: Token …)
    API-->>SW: 201, or 200 if client_id already saved
    SW->>Panel: close
    SW->>Tab: restore focus (fullscreen untouched)
```

## 2. Hotkey and the watch tab

- `manifest.json` declares one command, `open-capture`, suggested `Ctrl+Shift+1` (Chromium maps `Ctrl` to `Command` on macOS), `"global": true`. Rebind it on Dia's extension shortcuts page (spike 0.0 finds it). Not `Command+Shift+3`–`6`.
- What the hotkey does depends on state:

  | State | Hotkey does |
  |---|---|
  | Nothing open | Opens the panel on the mode picker |
  | Panel open | Closes it. Unsaved text is kept as a draft and comes back the next time you open the panel on that tab. |
  | Clip recording | Stops the recording and opens the trim view |

- **Which tab?** The active tab of the last-focused window if it has a `<video>`. Otherwise the tab that most recently reported `play`. A global press while you're clicked into the other monitor still finds the video.
- No video found: the panel opens anyway, without a timestamp. Capture never fails silently.

## 3. Context snapshot (taken at press time)

```ts
type CaptureSnapshot = {
  captureId: string;            // UUID → Moment.client_id
  capturedAt: string;           // ISO time of the key press
  tabId: number; windowId: number;
  url: string; site: string;
  pageTitle: string;
  detected: {
    provider?: "anikoto";       // adapter that matched
    ids: ShowId[];              // strongest first: MyAnimeList, then the site's own id
    names: string[];            // every name the page gives; only used to search, never to match
    episode?: number;
  };
  video?: { currentTime: number; duration: number; paused: boolean; frameId: number };
  frameKey?: string;            // IndexedDB key of the grabbed frame (JPEG)
  frameLooksBlack?: boolean;
  resolved?: { series: number; season?: number; movie?: number; label: string }; // from ExternalId
};
```

- **Finding the video:** the detector runs in all frames (`all_frames: true`, `match_about_blank: true`). On anikoto the `<video>` is expected inside the embed iframe (another domain), and the show title and episode list in the top frame. Each frame reports its largest `<video>` with `readyState > 0`; playing beats paused, larger beats smaller. The snapshot merges the top frame's page info with the player frame's video info.
- **Read at press time, never cached:** anikoto-style sites switch episodes without a full page load, and anikoto's episode list (which carries the MyAnimeList id) arrives in a separate request after the page. If the list isn't there yet, the snapshot goes ahead with what it has and the detector sends the MyAnimeList id when it appears.
- **Site adapters** (`Extension/src/sites/`):

  ```ts
  type ShowId = { provider: "myanimelist" | "anikoto"; value: string };

  interface SiteAdapter {
    provider: string;                          // "anikoto": the site, kept in source_meta
    matches(url: URL): boolean;                // hostname pattern: these sites change domains
    read(doc: Document, url: URL): {
      ids: ShowId[];                           // strongest first; empty if the page has none
      names: string[];                         // best search term first
      episode?: number;
    };
  }
  ```

  - `anikoto.ts`: selectors live in one object, so a site redesign is a one-line fix. What it reads (checked 2026-12-20, `spikes.md`):

    | Value | Where |
    |---|---|
    | MyAnimeList id | `data-mal` on `#w-episodes a.active`. Not in the initial HTML; it comes with the episode list. |
    | anikoto's show id | `data-id` on `#watch-main` |
    | Episode | `data-num` on `#w-episodes a.active`, else `/ep-<n>` in the URL |
    | Names | `h1.d-title` text, its `data-jp` (romaji), then the alternates in `#w-info .names` (split on `;` and `,`) |

    It does **not** use the URL slug (only some end in a random id) or parse the page title (its wording changes from show to show).
  - `generic.ts`: JSON-LD `TVEpisode` / `Episode`, then `og:title`, then `document.title` patterns (`Title - Episode 5`, `Title Ep. 5`, `Title S2E5`). The patterns only match an episode marker at the end; they never split on a bare ` - `, which can be part of a name (*Bleach: Thousand-Year Blood War - The Calamity*). No `ids`, so moments from other sites always ask for the show.
- **Frame grab:** `chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 90 })` **before** any UI appears, so the panel is never in it. While the recorder is armed, the frame comes from the live video track instead (exact frame, no rate limit). A few sampled pixels set `frameLooksBlack`. Attached unless you turn it off (§6). Not used when no video was found.

## 4. Recognising the show (`ExternalId`)

**Shows are matched by id, never by name.** One anikoto page carries several names for the same show (English, romaji, alternates), and they change with the site's EN/JP switch.

1. The adapter gives `ids`, strongest first: `myanimelist` (e.g. `55749`), then `anikoto` (e.g. `6273`). The MyAnimeList id leads because it survives anikoto changing domain or layout, and works for any other site that exposes it.
2. The service worker looks them up in that order: first a local cache, then `GET /api/external-ids/?provider=<provider>&value=<value>`. The first match wins. If only the `anikoto` id matched, the MyAnimeList id is saved to the same target, so it matches next time.
3. **Known:** the snapshot gets `resolved` (series + season or movie). The panel shows `Frieren · S1 · Ep 5 · 12:34` with a `[change]` link.
4. **Unknown (first episode of a new show or season):** the panel shows **"Which show is this?"** above the form. The names are only used here, to suggest matches: it searches `GET /api/search/?q=<name>` for each of `names` until something matches. Search is `icontains` on the series' titles, so a name that is longer than the stored title finds nothing; each name is therefore tried as is, then without its season ending (`Season 2`, `2nd Season`, `III`), then only the part before `:`. The search box stays editable. You pick the series, then one of its seasons or movies (`GET /api/series/{id}/`). The pick is saved with `POST /api/external-ids/`, one row per id in `ids`, and every later episode resolves by itself.
   - **Each season asks once.** On the season pages checked, MyAnimeList gives every season its own id, so a new season is a new id. The name search still finds the series, so it is usually two picks.
   - **One MyAnimeList entry, several AnimeLog seasons** (long runners such as *Naruto Shippuden*): choose "Whole series". The id is saved with `series` only, and the panel asks for the season and episode on each capture, starting from the last ones used.
5. **Unknown and offline,** or you skip the question: the moment is saved to the queue with `needs_show`. The toolbar badge shows it; answering "Which show is this?" in the toolbar popup later resolves every queued moment that shares one of its ids and sends them.
6. `[change]` re-points the `ExternalId`s of every id in the snapshot (for example after a wrong pick).

## 5. Display: overlay vs second monitor

| | Overlay (same screen) | Second-monitor popup |
|---|---|---|
| Host | A `<dialog>` opened with `showModal()` in the top frame, inside a closed shadow root (`::backdrop` transparent, `cancel` prevented), containing `<iframe src="chrome-extension://…/panel.html?capture=…&host=overlay">` | `chrome.windows.create({ type: "popup", url: panel.html?…&host=window, left, top, width: 440, height: 290, focused: true })` |
| Placement | Bottom-right card, 440 px wide, no backdrop | On a display that doesn't contain the watch window (`chrome.system.display.getInfo()` vs `chrome.windows.get(windowId)`). The position you drag it to is remembered per display layout. |
| Fullscreen | Stays: the modal dialog joins the top layer after the fullscreen element (on anikoto, the player iframe) and is the only thing there that takes input. The player can't be clicked while the panel is open. Verified in Chromium for a player in the page and in a cross-origin iframe (`spikes.md`). | Stays, **if "Displays have separate Spaces" is on**. Onboarding shows this setting once when two displays are attached. |
| `Esc` | Never used (exits fullscreen) | Allowed, closes the window |
| After save | Dialog closed and removed, focus returned to the previously focused element so player shortcuts work again | Window closes (planned: or stays as a "moment pad" listing this episode's moments as a setting). Watch window refocused. |
| While a clip records | Shrinks to one REC strip: time, size, Stop | Same strip; the window shrinks with it |

`auto` = second monitor when more than one display is attached, overlay otherwise. `panel.html` is in `web_accessible_resources` so the overlay can load it.

## 6. Panel UX

Keyboard-first. `Command+Enter` saves everywhere.

**The panel is the moment card you are making.** It opens small, so it covers little of the video, and grows only when you write. The frozen frame is cropped to the video. The show, episode and × stay in the same place in both steps. Code: `Extension/src/panel/`.

```
 Step 1                                     Step 2
 ┌────────────────────────────────────────┐ ┌────────────────────────────────────────┐
 │ Frieren                              × │ │ Frieren                              × │
 │ Episode 5 · 12:34            [change]  │ │ Episode 5                    [change]  │
 │ ┌──────────┐ ┌──────────┐ ┌──────────┐ │ ├────────────────────────────────────────┤
 │ │ (frame)  │ │  ──────  │ │ ▬▬▬▬     │ │ │            (frozen frame)              │
 │ └──────────┘ └──────────┘ └──────────┘ │ │      It's the small things that        │
 │  Scene 1      Line 2       Character 3 │ ├────────────────────────────────────────┤
 ├────────────────────────────────────────┤ │ Scene  Line  Character   −5s 12:34 +5s │
 │ ◉ Record a clip  4                     │ ├────────────────────────────────────────┤
 └────────────────────────────────────────┘ │ Who said it      Optional              │
                                            │ Why it matters   Optional              │
                                            │ ☑ Keep the picture      [Save line ⌘↵] │
                                            └────────────────────────────────────────┘
```

**Step 1: pick.** The frame is shown three times, drawn as each kind of card, so you see what you are making. `1`–`4` pick; the kind you used last has focus, ringed in its colour, so `Enter` picks it. The card you pick grows into the one you write on (no animation with reduced motion). A clip is a different action, so it has its own row.

- `4` opens the clip screen. If the recorder is off there, `A` or the button turns it on for this tab (it counts as the invocation from constraint 7).
- An AnimeLog session left open, and "Finish episode 5?", appear here as plain sections under the header, never while you write.
- If the show is unknown, "Which show is this?" (§4) opens under the header without taking focus, so `1`–`4` still work. You can skip it; the moment waits in the queue and you link it later from the toolbar.

**Step 2: write.** Focus goes to the main field. The save button takes the kind's colour.

| | Scene | Line | Character |
|---|---|---|---|
| On the frame | Blue top edge | `text`, as a subtitle | `characters`, on the nameplate, ochre outline |
| Below it | `text`: What happens | `characters`: Who said it (optional) | `text`: What they did |
| | `why`: Why it matters (optional) | same | same |

- **Picture:** kept by default, since it is already on the card. "Keep the picture" turns it off: a line or name stands alone on a plain card, and a scene is only its words. No video, a black frame or a refused grab is said in step 1, and the picture is left out.
- **Time:** `−5s` / `+5s` beside the kinds (you usually press after the moment).
- Changing the kind keeps what you typed.
- The picture is blurred behind a typed line or name, so the player's own subtitle can't be read through it.
- Over the video the panel is always dark, so it doesn't light up a dark room. On the second monitor it follows the system.
- Characters (type-ahead is planned, not built): type-ahead over the series' `FavoriteCharacter` names; a new name is sent in `character_names` and the redesign creates the character.
- × or the hotkey closes and keeps what you typed; it is saved as you type, per tab. Saving shows "Saved" for a moment, then closes.

**Clip flow (no default length).**

1. Pick `4`, then *Start recording*. The panel collapses to one strip: `● 0:42  18 MB  [Stop ⌘⇧1]`. The video keeps playing.
2. Press the hotkey (or Stop) whenever you want. At the size ceiling from options it stops by itself. All three lead to trimming.
3. **Trim:** one timeline, split where you pressed. The left handle starts there and moves back into the lookback; the right handle trims the tail. `←` / `→` move the focused handle by 1 s. There is no video preview yet.
4. Say what happens and why it matters. `Command+Enter` uploads and saves; the panel stays open until it is done, so a failure keeps the clip.

**Finish episode** (when session driving is on, §7): at 85% of the duration or when the adapter sees the credits/next-episode marker, step 1 of the panel asks "Finish episode 5?" with a score from 1 to 10 and one thought.

Visual direction: the redesign's tokens (`design/tokens.css` from #31/#33) at panel scale; dark over the video, following the system on the second monitor. Respect `prefers-reduced-motion`. Every control has a label and visible focus.

## 7. Driving the watch session (`/api/sessions/`)

| Video event (resolved season or movie) | Call |
|---|---|
| First `play` of an episode with no open session | `POST /api/sessions/` `{season, episode_number}` or `{movie}`, `source: "EXTENSION"`, `client_id` = tab + show + episode + date |
| `pause` (held for 3 s, so seeking doesn't flap) | `POST /api/sessions/{id}/pause/` |
| `play` again | `POST /api/sessions/{id}/resume/` |
| You confirm *Finish episode* | `POST /api/sessions/{id}/finish/` `{episode_score?, thought?, advance_progress: true}` |
| Tab closed or another episode loaded without finishing | Pause; the session stays open in AnimeLog for you to finish or discard there |
| `409` with `open_session` (another show is open) | Panel pill: "Another episode is running in AnimeLog: *Show · Ep N*. Finish it / Discard it / Leave it" |

- The episode clock in AnimeLog counts wall time while running; the moment timestamps come from `video.currentTime`, which is exact.
- Unknown show: no session until you answer "Which show is this?". Same for an id saved as "Whole series" (§4), until you pick the season.
- Setting: off / start only / start + finish prompt (default).

## 8. Recorder (clips)

Runs in the offscreen document (`chrome.offscreen.createDocument`, reason `USER_MEDIA`).

1. **Arm:** `A` in the picker, the toolbar popup, or automatically on the first hotkey press on a tab (setting). The service worker calls `chrome.tabCapture.getMediaStreamId({ targetTabId })` and passes the id to the offscreen document. Badge `REC` while armed.
2. **Capture:** `getUserMedia({ audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId } }, video: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId, maxWidth: 1280, maxHeight: 720, maxFrameRate: 30 } } })`.
3. **Audio loopback:** `AudioContext` → `createMediaStreamSource(stream)` → `destination`, otherwise the tab goes silent.
4. **Encode:** `MediaStreamTrackProcessor` → `VideoEncoder` (VP9, about 2 Mbps, keyframe every 1 s so trims snap within a second) and `AudioEncoder` (Opus, 128 kbps); `isConfigSupported` checks, VP8 fallback.
   **Same clock for both tracks.** Video and audio timestamps don't share a starting point (in Chromium a captured video track starts at 0 while audio follows the page clock), which put audio 0.3 s off in the pre-check. Each track is moved onto the page clock by arrival time (`performance.now()` minus the timestamp, the smallest over the first samples) before buffering.
5. **Lookback (armed, not clipping):** encoded chunks for the configured lookback (2 minutes suggested, about 15 MB per minute) in memory, older ones evicted.
6. **Clip recording:** stop evicting; append the lookback and every new chunk to an **OPFS** file with a timestamp index, so long clips don't live in memory. A byte count drives the size meter and the ceiling.
7. **Trim and mux:** video from the keyframe at or before the trim start to the trim end, matching audio, timestamps rebased to 0, muxed to **WebM** with `mediabunny` into another OPFS file.
8. **Disarm:** toggle off, tab closed, or no `play` for 10 minutes. If capture stops when the player iframe is swapped for the next episode (spike 0.4), the next hotkey press re-arms.

Runtime messaging can't carry Blobs: the panel, service worker and offscreen document pass OPFS file names and IndexedDB keys. Fallback if steps 4–7 fail spike 0.5: `MediaRecorder` from key press to stop, without lookback.

## 9. Backend additions (on top of the redesign)

Everything else the extension needs already exists in the redesign: `/api/moments/` (idempotent on `client_id`, `character_names`, `image_ids`, `source`, `source_meta`), `/api/sessions/` (start, current, pause, resume, finish), `/api/search/`, `/api/series/{id}/`.

### `ClientToken` (auth)

| Field | Notes |
|---|---|
| `name` | "Dia extension", "MCP", … |
| `key_hash` | SHA-256 of the token; the token itself is shown once at creation |
| `prefix` | First 8 characters, to recognise it in a list |
| `scopes` | JSON list, e.g. `["moments:write", "sessions:write", "external-ids:write", "read"]` |
| `created_at`, `last_used_at`, `revoked_at` | |

- `ClientTokenAuthentication` (DRF) reads `Authorization: Token <key>`, hashes it, rejects revoked tokens, updates `last_used_at` (at most once a minute).
- A `HasScope` permission checks the scope per view; session users (the SPA, the admin) pass all scopes.
- Settings: `DEFAULT_AUTHENTICATION_CLASSES` = `ClientTokenAuthentication` + `SessionAuthentication` (replaces `BasicAuthentication`); default permission from `API_REQUIRE_AUTH` (true when hosted; false locally until the SPA can log in).
- `python manage.py create_client_token "Dia extension" --scopes …` prints the token once. The SPA's Settings can list, create and revoke tokens later (Phase 3).
- The MCP endpoint is behind the same check once hosted.

### `ExternalId`

| Field | Notes |
|---|---|
| `provider` | `myanimelist`, `anikoto`, … |
| `value` | The provider's id, as text (MyAnimeList: `data-mal`; anikoto: `data-id` on the watch page, not the URL) |
| `series` | Required |
| `season` / `movie` | Optional, must belong to `series` |
| `created_at` | |

Unique on (`provider`, `value`). Several rows can point at the same show: usually one `myanimelist` and one `anikoto` row per season. The redesign planned it to also replace the `mal_id` columns (its issue #6); that migration is separate and not needed here.

`GET /api/external-ids/?provider=&value=` (lookup), `POST /api/external-ids/`, `PATCH`/`DELETE /api/external-ids/{id}/`.

### `Moment` additions

- **`image_files`** (write-only, multipart): uploaded files become `Image`s (Cloudinary, folder `Moments`) and are appended after `image_ids`, in the same request. Idempotency is unchanged: a repeated `client_id` returns the existing moment without uploading again.
- **Clip fields:** `clip_public_id` (Cloudinary video under `anime_log/clips/`), `clip_bytes`, `clip_duration_seconds`; read-only `clip_url` in the serializer. `Moment.delete()` destroys the Cloudinary video. `clean()` checks the folder prefix.
- **`POST /api/moments/clip-upload/`**: a signed, short-lived Cloudinary upload for `anime_log/clips/` (`cloudinary.utils.api_sign_request`). The API secret never leaves Django.

### Example capture

```http
POST /api/moments/
Authorization: Token ••••••
Content-Type: multipart/form-data

kind=LINE
series=12
season=31
episode_number=5
timestamp_seconds=754
text=It's the small things that make a journey.
character_names=Himmel
why=Why I keep going back to slow shows.
source=EXTENSION
client_id=6f1c…
source_meta={"provider":"anikoto","url":"https://…","page_title":"…","detected_title":"Frieren","detected_episode":5,"external_ids":{"myanimelist":"…","anikoto":"…"},"adapter":"anikoto"}
image_files=<frame.jpg>
```

## 10. Saving, uploading, syncing

- Every save goes to an IndexedDB store `pending` first: `{ captureId, payload, frameKey?, clipFile?, clipPublicId?, needsShow, attempts, lastError }`.
- **Clip upload:** `POST /api/moments/clip-upload/` → upload the WebM to `https://api.cloudinary.com/v1_1/<cloud>/video/upload` in 20 MB chunks (`X-Unique-Upload-Id` + `Content-Range`, so a dropped connection resumes) → create the moment with `clip_public_id`.
- Sent at once, then retried every minute (`chrome.alarms`) and on browser startup. A sleeping host just means the first try fails.
- `401` (missing or revoked token) stops retries and shows "Check your token in options". `needs_show` items wait for "Which show is this?".
- The toolbar badge counts unsynced items; the popup lists them with "Retry now" and the last error.
- Local files (IndexedDB blobs, OPFS clips) are deleted once the server confirms.

## 11. SPA additions (in the redesign's new app)

- **Moment cards:** a clip player when `clip_url` is set; a small "from anikoto · 12:34" line from `source_meta`.
- **Settings → Connected apps:** list, create (token shown once) and revoke `ClientToken`s.
- **Show page → Linked sites:** the `ExternalId`s pointing at this show, with unlink.
- **Login** if the hosted API requires auth (remaining question 2 in `README.md`).

Nothing else: watching, sessions, moments, characters and gallery already show extension captures because they're ordinary moments and sessions.

## 12. Extension permissions

| Permission | Why |
|---|---|
| `commands` | The hotkey |
| `storage`, `unlimitedStorage` | Settings, token, `ExternalId` cache, IndexedDB queue, OPFS clips |
| `scripting` | Register the detector, inject the overlay |
| `activeTab` | Frame grab and capture on the tab you invoke the extension on |
| `tabCapture`, `offscreen` | Recorder |
| `system.display` | Find the other monitor |
| `alarms` | Sync retries |
| `host_permissions`: `https://api.cloudinary.com/*` | Direct clip upload |
| `optional_host_permissions`: `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*` | Granted once during onboarding: the detector must run in anikoto's changing player iframe (D14). Also covers your hosted API and local development. |

Nothing leaves your machine except calls to your own Django server and uploads to your own Cloudinary account.
