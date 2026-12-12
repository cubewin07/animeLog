# AnimeLog redesign: watch, keep, rank

Status: **Stage 5 (screens) done** (2026-12-07). Every screen runs at `/new` beside the old app. Design spec: [DESIGN.md](./DESIGN.md). v1 (capture bar + inbox + compare questions) was rejected as confusing and generic. v2 introduced watch sessions and rankings. v3 makes everything image-first: covers you choose, a gallery per series, several images per moment, three distinct moment cards, and a show page that starts with an overview. v3.2 adds search, a Gallery page and character pages. v3.3 gives Characters (with their own ranking) and Gallery their own tabs.

Clickable prototype: [prototype.html](./prototype.html), also published at https://claude.ai/artifact/WFpJ9JBbfLdjRZmtw1b4Pb. Uses sample data; nothing is saved.

---

## 1. The idea in one paragraph

You **watch an episode in AnimeLog**. Pressing *Watch episode 15* starts a clock. Whenever something matters, you add a **Scene**, a **Line** or a **Character moment** (keys `S`, `L`, `C`) and the clock stamps the time. *Finish episode* asks for a score and one thought, then logs the progress. When you finish a show, AnimeLog asks for the lesson, the score and where the show sits in your all-time list. **Pictures lead everywhere.** Every show has a cover you choose and a gallery of images. Every moment can hold as many images as you like. Each kind of moment has its own card shape:

| Kind | Card |
|------|------|
| **Scene** | Wide 16:9 frame with a blue top edge. The timestamp sits on the image and the description is below it |
| **Line** | The line is burned onto the image like an anime subtitle (white text with a black outline). Without an image, it sits on a black frame. A red label shows who said it |
| **Character moment** | Tall 3:4 portrait with an ochre frame and a name card over the bottom of the image. What they did is written below |

A moment with more than one image shows "+2" on its card. Opening it shows the images large, with previous and next. **Favorites** holds your rankings: one all-time order for each kind of thing, which you can view by genre or through your own lists.

## 2. Why v1 failed

| v1 | Problem | v2 |
|----|---------|----|
| One capture box that guessed the kind from quotes, `@names` and timestamps | Clever, but you had to learn a syntax and check what it guessed | Three explicit buttons. Each opens only the fields that kind needs |
| Inbox mixing auto-logs, title matching, captures and unfinished items | Four different jobs in one list | No inbox. Things happen where they belong: the episode session, the show page, the finish screen |
| Ranking by "which stayed with you more?" questions | Indirect; you never saw the list while ranking | You see the list and tap the spot ("Place here"), or drag and use ↑/↓ |
| Now / Collection / Rankings / Journal | Abstract names; unclear where to go | Watching / Library / Characters / Gallery / Favorites / Notes: named after what you do |
| Dark dashboard of rounded cards, pills and grey labels | Looked like every generated app | Paper and ink, hairline rules, huge ranking numerals, mincho for dialogue (as in manga), red pencil as the only accent |

## 3. Places

| Tab | What's there |
|-----|--------------|
| **Watching** | Large cover cards for each show in progress, with progress and a **Watch episode N** button. Below that, the last few moments you saved, as image cards |
| **Library** | A wall of covers, so you see everything at a glance. Each card shows only the cover, the name (always two lines tall, so the cards line up) and season and episode ("Season 1 · Ep 14 of 28", "4 seasons · 87 episodes"). Hovering over a card, or reaching it with Tab, reveals score, all-time rank, genres, moments saved, status and progress over the image. On touch screens the card stays clean and a tap opens the show. Filter: All / Watching / Finished. Sort: my rank / score / A–Z |
| **Characters** | Your character ranking, plus a wall of every character. See *Characters* below |
| **Gallery** | Every image you've saved, and the place to add new ones without opening a show. See *Gallery* below |
| **Favorites** | Tabs for *Anime · Scenes · Lines · Character moments*. On the left: *All-time*, then each genre, then your own lists (+ New list). The main area is the ranked chart |
| **Notes** | Everything you wrote, newest first: episode thoughts and lessons. Your level, XP, streak and achievements live quietly here and nowhere else (D1) |

### The show page: overview first, details when you ask

A show page opens on an **overview** that fits in one or two screens:

- **Header:** the cover, the title, the Japanese title, genres, and four numbers: score, all-time rank, best genre rank, episodes. Below them are *Watch episode N* and *Change cover*.
- **What it left me with:** the lesson, if you wrote one.
- **Moments:** your three best-ranked moments, with "All N" to see the rest.
- **Gallery:** the first five images, then *+ Add images*.

Everything else sits behind tabs and only appears when you open one:

| Tab | What's there |
|-----|--------------|
| **Episodes** | A grid of numbered tiles. A tile shows a picture once a moment from that episode has one, plus a count. Episodes you haven't watched are faded. Clicking a tile opens that episode in a dialog: your thought about it, its moments, and *Add scene / line / character moment* |
| **Moments** | Every moment from the show, filterable by Scenes / Lines / Characters |
| **Gallery** | Every image saved to the show and to its moments. Drop, paste or pick images to add them. Opening an image lets you make it the cover |

### Covers and galleries

- A series has a **gallery**: images you add straight to the show, plus every image attached to its moments.
- **Any gallery image can be the cover.** You choose it from *Change cover* on the show page, from the image viewer, or on the "You finished…" screen.
- Images arrive by file picker, drag and drop, or paste (⌘V) in the moment editor and on the show page.

### Search

A search box sits in the top bar on every page (`/` or ⌘K to jump to it, Esc to clear). Results appear as you type, grouped into **Shows**, **Characters**, **Moments** and **Notes**. Each result has its picture and the matching words highlighted. Picking a show or character opens its page, picking a moment opens it in the image viewer, and picking a note opens its show. Arrow keys and Enter work too. On a phone the box fills the top bar.

### Characters

The **Characters** tab has two views and *+ Add character*:

- **My ranking** (the default) works like Favorites: one all-time order of characters, shown as rows with large numerals and portraits. The top three get bigger portraits. Each row shows the name, the show, a moment count and *why they matter*. You can view it **by show**, **by genre** or through **your own lists** ("Leaders"). Like every ranking here, these are views of the one all-time order, so moving Frieren up inside *Frieren: Beyond Journey's End* moves her up all-time as well. New characters wait under *Not ranked yet* with a *Place* button. You can reorder by dragging or with ↑/↓.
- **All characters** is a wall of portraits (3:4) with the name and show underneath. Hovering shows why they matter and how many moments, lines and images they have. You can filter by series and sort by my ranking, most moments or A–Z.

Character pages:

- A **character page** works like a show page. It opens on an overview: the portrait, the show, your ranking (#2), counts of moments, lines and images, *why they matter*, their best moments, *Add a line by …* / *Add a moment for …*, and the first gallery images. The **Moments** and **Gallery** tabs hold the rest.
- A character's moments are their character moments, the lines they said, and scenes whose text names them.
- **Portrait:** any image saved to the character or to one of their moments. Set it with *Change portrait* or from the image viewer (*Use as …'s portrait*).
- Saving a line or character moment with a new name creates that character automatically. A show's overview also lists its characters, and *All characters* there opens the ranking for that show.

### Gallery

The **Gallery** tab holds every image you've saved. A strip of covers along the top picks the series, or *All*. Filters narrow it to *Series art · Scenes · Lines · Characters*, with a count on each. Images sit in a masonry grid: scenes and lines are wide, portraits are tall. Hovering an image shows where it came from. Opening one gives the viewer, where you can set it as the cover or a portrait, or jump to its moment or character. The show page's *All images* link opens the Gallery on that show.

**Adding images without opening a show:** press *+ Add images*, or drop or paste screenshots anywhere on the Gallery tab. A small dialog then asks two things:

1. **Which show are they from?** Pick from a strip of covers. If you were already looking at one show's images, it's selected for you.
2. **Of one character?** This is optional: pick *Just the show*, or one of that show's characters, each shown with their portrait.

*Save to Kurisu Makise* (or the show's name) puts them there, and the Gallery jumps to that show. You can add more or remove some in the dialog before saving. Uploaded screenshots keep their own shape in the grid.

While an episode is running, a small red dot in the top bar ("Frieren · ep 15") takes you back to it from anywhere.

## 4. The four moments you record in

| When | What you do |
|------|-------------|
| **While watching** | *Watch episode N* → clock runs → `S` / `L` / `C` adds a row stamped with the current time. Paste or drop a screenshot into the picture box. Pause the clock with the video, or type a different time |
| **Right after an episode** | *Finish episode* → score 1–10 → one thought (optional) → saved. Progress goes up by one |
| **After a season or show** | Finishing the last episode opens **You finished …**: the lesson, the score, a spot in your all-time list (tap *Put it here*), your own lists as checkboxes, and every moment you saved from the show |
| **Whenever you remember** | Library → the show → *Add to episode [n]* → + Scene / + Line / + Character moment |

## 5. Rankings: one order, many views

- Each kind (anime, scenes, lines, character moments) has **one all-time order**. That's your "peak regardless of genre".
- A **genre list** is the all-time order filtered to that genre. For scenes, lines and moments, the genre comes from their show. You never rank the same thing twice, and the lists can't contradict each other: if Steins;Gate is above Frieren all-time, it's above Frieren in Drama too.
- **Your own lists** ("Comfort shows", "Made me cry", "Leaders") are picked by hand and also shown in all-time order.
- Reordering works in any view. Moving something in a genre list or one of your lists moves it in the all-time order, right next to the neighbour you moved it past.
- Items you haven't ranked sit under **Not ranked yet**, each with a *Place* button that shows a *Place here* slot between every row.
- The 1–10 score stays as it is. A score is how good something is on its own; the rank is where it sits among the rest.

If you would rather rank each genre independently, the model below supports it by giving a list its own entries instead of following the all-time order. That's decision D2.

## 6. Data model

### `Moment`

| Field | Notes |
|-------|-------|
| `uuid` | Stable id for the extension and other apps |
| `kind` | `SCENE` / `LINE` / `CHARACTER`, chosen with the button. Never guessed |
| `series` | Required. Optional `season` / `movie` that must belong to `series` (books are dropped, D5) |
| `episode_number` | |
| `timestamp_seconds` | From the watch clock, editable |
| `text` | What happens, the line, or what the character did |
| `characters` | M2M `FavoriteCharacter`. For a line: who said it. For a character moment: who. Typing a new name creates the character |
| `why` | Optional: why it matters |
| `images` | Ordered M2M to `Image` through `MomentImage` (`position`). As many as you want; the first is shown on the card |
| `source`, `source_meta`, `client_id` | `MANUAL` / `EXTENSION` / `MCP` / `IMPORT`; provider and URL; idempotency key |
| `created_at`, `updated_at` | |

### Series images

| Change | Notes |
|--------|-------|
| `AnimeSeries.gallery_images` | Plain M2M to `Image`: the series gallery, newest first (by `Image.created_at`), so no position is stored. The existing `cover_image` FK stays and can point at any image in the gallery or on one of the series' moments |
| `GET /api/series/{id}/gallery/` | Series images plus moment images, newest first, each with its source (series, or moment kind and episode) |
| `POST /api/series/{id}/images/` | Multipart upload (several files). `PATCH /api/series/{id}/` with `cover_image` sets the cover |
| `GET /api/gallery/` | `?series=&source=` (series, scene, line or character): every image with its owner, for the Gallery page |
| `POST /api/gallery/` | Multipart: files plus `series` and an optional `character`. Backs *+ Add images* on the Gallery tab |

`Image` keeps its Cloudinary/local storage as today.

### Characters

`FavoriteCharacter` needed no schema change: its existing `cover_image` is the portrait and its existing `images` M2M is the character's gallery. Character ranking is `RankEntry` kind `CHARACTER`, pointing at `FavoriteCharacter`; character moments rank under `CHARACTER_MOMENT`. "By show" is a query like "by genre", and custom lists are `RankList` with that kind. A character's moments are `Moment.characters` plus scenes that name them, so no new link table is needed. `GET /api/characters/{id}/` returns counts and the first moments. `GET /api/characters/{id}/moments/` and `/gallery/` back the tabs.

### Search

`GET /api/search/?q=` returns up to 5 shows, 5 characters, 6 moments and 4 notes, each with a thumbnail URL. It starts as `icontains` queries over titles, names, moment text and notes, which is plenty at this size. SQLite FTS5 can come later if it gets slow.

### `WatchSession`

| Field | Notes |
|-------|-------|
| `season` / `movie`, `episode_number` | |
| `started_at`, `running_since`, `elapsed_seconds`, `finished_at` | `elapsed_seconds` is banked time; `running_since` marks the current run and is empty while paused. `finished_at` is empty while open. At most one open session: a partial unique index on a constant, `WHERE finished_at IS NULL` |
| `episode_score`, `thought` | Saved on finish. The thought becomes the `EpisodeNote`; the score is `EpisodeNote.rating` |
| `source`, `client_id` | Same `CaptureSource` choices as moments (`MANUAL` = in the app). `client_id` is unique for retries |

Finishing a session writes the progress through the same rule as `_update_release_progress` and records an `ActivityEvent`, so Notes, streaks and stats keep working.

### Rankings

| Model | Fields |
|-------|--------|
| `RankEntry` | `kind` (`ANIME` / `SCENE` / `LINE` / `CHARACTER_MOMENT` / `CHARACTER`), generic target (`content_type`, `object_id`), `position`. Unique on (`kind`, target). This **is** the all-time order. Anime entries point at an `AnimeSeries` by default; a season or movie can also be added (D3) |
| `RankList` | `name`, `kind`, `uuid`. A list you make yourself. Genre lists aren't stored: they're a query over `RankEntry` joined to the show's genres |
| `RankListItem` | `rank_list`, generic target. Membership only, so the order always comes from `RankEntry` |

Reordering rewrites `position` inside one transaction (`select_for_update` + `bulk_update`). One endpoint handles every view: "move X just before / after Y". Built in Stage 2 as `animeLog/services/rankings.py`: `place`, `ranked` (with `genre` / `series` / `rank_list` slices), `move_in_slice`, `place_in_slice`, `remove`, `unranked`, `position_of`, `add_to_list`, `remove_from_list`. Deleting a ranked item removes its entries through `GenericRelation`.

### Integration (later phase)

`ExternalId` (provider + value, covering MyAnimeList and streaming sites; replaces the `mal_id` columns in #6), `ClientToken` (personal tokens with scopes for the extension and other apps) and `OutboxEvent` (events queued for Pulse), as in v1.

## 7. API

As shipped in Stage 3. Items in rankings and lists are `{"type": "series|season|movie|moment|character", "id": n}`; ranking kinds in URLs are `anime`, `scene`, `line`, `character-moment` and `character`.

```
GET/POST        /api/moments/                  ?kind=&series=&season=&movie=&episode=&character=&q=   POST is idempotent on client_id
GET/PATCH/DEL   /api/moments/{id}/
POST            /api/sessions/                 {season|movie, episode_number?, client_id?}   start; 409 + open_session if one is open
GET             /api/sessions/current/         the open session or null
POST            /api/sessions/{id}/pause/ | resume/
POST            /api/sessions/{id}/finish/     {episode_score?, thought?, advance_progress?}  progress + episode note + activity
GET/DEL         /api/sessions/ | /api/sessions/{id}/   ?season=&movie=&open=           DELETE discards a session
GET             /api/rankings/                 every kind with ranked/unranked counts
GET             /api/rankings/{kind}/          ?genre=&series=&list=                  entries (all-time rank) + unranked + lists
POST            /api/rankings/{kind}/place/    {target, before?|after?|index?, genre?|series?|list?}   insert or move
POST            /api/rankings/{kind}/move/     {target, step: -1|1, slice}            the up/down buttons
POST            /api/rankings/{kind}/remove/   {target}
GET/POST        /api/rank-lists/               ?kind=      PATCH/DELETE /api/rank-lists/{id}/
POST/DELETE     /api/rank-lists/{id}/items/    {target}
GET/POST        /api/gallery/                  ?series=&source=&limit=   POST: multipart files + series + character?
GET             /api/series/{id}/gallery/      POST /api/series/{id}/images/ (multipart)
GET             /api/characters/{id}/          adds rank, counts, best_moments, gallery_preview
GET             /api/characters/{id}/moments/ | gallery/
GET             /api/search/?q=
```

The extension and other apps will use the same endpoints with a `ClientToken`: `sessions` to start and finish, `moments` to capture. MCP has `add_moment`, `update_moment`, `list_moments`, `start_watch_session`, `get_current_watch_session`, `finish_watch_session`, `log_episode`, `get_ranking`, `place_in_ranking`, `remove_from_ranking`, `list_rank_lists`, `create_rank_list`, `rename_rank_list`, `add_to_rank_list`, `remove_from_rank_list`, `get_recap`, `undo_delete` and `export_journal_backup`.

## 8. The browser extension

The extension **drives the same watch session**; it doesn't create a second workflow.

- Pressing play on an episode starts the session, so the red dot appears in AnimeLog and the clock follows the video's real position instead of a stopwatch.
- `Alt+S` / `Alt+L` / `Alt+C` in the player add a moment with the exact timestamp. Where the site shows subtitles as page text, the line is pre-filled; the frame is attached when the site allows it.
- Reaching the credits, or watching ≥ 85%, offers *Finish episode*. You can score it in the extension popup or later in AnimeLog.
- **The first time a show is seen**, AnimeLog asks once, inside the session: "Which show is this?" The answer is stored as an `ExternalId`, and that show is recognised automatically after that.
- **Limits:** DRM sites (Crunchyroll, Netflix) often return black frames, so the picture is left empty and you can add one later. Events are queued in the extension and retried with the same `client_id`, so nothing is lost while the Mac sleeps or Django is off.

## 9. Your other projects

Unchanged from v1. Separate repos that talk through the REST API and Pulse:

- `animelog/session/started` and `animelog/session/finished`: anime-stage can react to these, and the wallpaper can show what's playing
- `animelog/moment/saved`: lines become anime-stage speech
- `state/animelog/now-watching`
- `state/animelog/lesson`

All events are `sens: private`. They're queued in an outbox until Pulse runs.

## 10. Stages

Each stage builds on the one before. Progress is tracked in [PROGRESS.md](./PROGRESS.md).

| # | Stage | Delivers | You check |
|---|-------|----------|-----------|
| 1 | **Lock the design** | Decisions D1–D6, [DESIGN.md](./DESIGN.md) spec, [design/tokens.css](./design/tokens.css), contrast fixes | "Build exactly this" |
| 2 | **Backend: the data** | `Moment` + `MomentImage`, series and character images + portrait, `WatchSession`, `RankEntry` / `RankList` / `RankListItem` (incl. characters), migrations, moving existing data across (tested on a database copy), ranking service with tests | In the admin, your old data is all there in the new shape |
| 3 | **Backend: the API** | Endpoints in §7 plus gallery, search and characters; Cloudinary uploads with thumbnails; updated MCP tools; API tests | You can save a moment or start a session from the API |
| 4 | **Front-end foundation** | Tokens and fonts, theme switch, routing, top bar, search, dialog, image viewer, dropzone, the three moment cards, ranking rows, data layer with loading and error handling | The new shell runs on your real data |
| 5 | **Screens** | Watching + watch session + finish, Library + show page, Characters + character pages, Gallery, Favorites, Notes (with quiet XP) | You use each screen with your collection |
| 6 | **Migration and cleanup** | Retire Home, Journal, Me and Keyframe styles; redirects; books exported to JSON then removed (D5); AGENTS.md updated to anime-only | Nothing you had is lost |
| 7 | **Polish and release** | Empty, loading and error states; undo; keyboard and screen-reader pass; touch ranking; image performance; end-to-end and visual tests; PR | Ready to merge |
| 8 | **After launch** | `ExternalId` (#6), `ClientToken`, Pulse outbox; browser extension; backlog issues (#18, #12, #10, #13 first) | Watching logs itself |

## 11. Decisions

Settled 2026-12-07 unless marked *proposed*.

| # | Question | Decision |
|---|----------|----------|
| D1 | XP, levels and achievements | **Keep, but quiet.** They appear only on the Notes tab: one line under the title (level, XP, streak) and a *Progress* section at the bottom with the XP bar and achievements. No XP toasts, celebrations or badges anywhere else. `ActivityEvent` keeps feeding them |
| D2 | Genre lists | **Follow the all-time order** (§5), not ranked separately. The same goes for "by show" views and your own lists |
| D3 | Anime rankings | Whole series by default; seasons and movies can be added. *Proposed* |
| D4 | First site for the extension | Crunchyroll. *Proposed*, revisited at Stage 8 |
| D5 | Books | **Removed.** AnimeLog becomes anime-only. Your 4 existing books are exported to a JSON backup before the `Book` model is dropped in Stage 6, and nothing is deleted until you confirm the backup |
| D6 | Theme | **Light and dark.** Follows the system by default, with a System / Light / Dark choice in Settings, saved on the device |
