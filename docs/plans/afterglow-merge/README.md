# AnimeLog: the Afterglow merge

| Field | Value |
|-------|-------|
| **Branch** | `design/afterglow-merge`, cut from `design/moments-redesign` (PR #31). Its PR targets that branch, so the diff shows only this work |
| **Design draft** | Canvas: https://claude.ai/artifact/KuTpxDkhgHtkrzzwxS2rrj (rough draft; Stage 0 turns it into the spec) |
| **Builds on** | [Moments redesign](../moments-redesign/README.md) Stages 1–7. Its Stage 8 (extension, `ExternalId`, Pulse) stays separate |
| **Progress** | [PROGRESS.md](./PROGRESS.md) |

## Goal

Keep how Moments captures (watch sessions, three moment kinds, rankings, galleries). Bring back how Afterglow remembers: a dark screen lit by each show's colour, one journal of everything you wrote, rewatches as *Then → Now*, Me and a yearly Recap. Anime only.

## Decisions already made

| # | Decision |
|---|----------|
| M1 | **One layout, two themes.** Afterglow graphite is the dark theme; Moments paper is the light theme. Same components and tokens; a show's tint looks the same in both |
| M2 | **Fonts stay** Shippori Mincho B1 (display) and Zen Kaku Gothic New (UI) |
| M3 | **Kind colours stay** (blue scene, red line, ochre character) as labels and card edges only. Large colour comes from the show's tint |
| M4 | **One way an episode gets logged.** *Log episode N* and *Watch with clock* both end in the same **Episode logged** bar (score, one thought, add a moment, Undo). Every logged episode is a `WatchSession`; a quick log is a session with no clock time |
| M5 | **S / L / C on every page**, for the show you're looking at (inside a session they keep stamping the clock). ⌘K gains an *Actions* group. No separate Log menu |
| M6 | **Places:** Watching · Library · Characters · Gallery · Favorites · Journal. Notes becomes Journal; Me opens from the level chip |
| M7 | **D1 revised:** XP, level, streak and achievements live on Me and in the level chip, nowhere else. No XP toasts. A Settings switch hides them |
| M8 | **MyAnimeList list import ships with `ExternalId`** (Moments Stage 8, #6), so a second import matches shows instead of copying them. Not in this plan |

**Settled in Stage 0** ([DESIGN.md](./DESIGN.md)): the theme keeps following the system setting (D6) with Dark as a choice; the place stays **Favorites**; the finale shows no XP (M7).

## Stages

Each stage ends with **You check**: you use it in the browser at 1440×900 and 390×844, in light and dark, and say what to polish. Polish found there is done before the next stage starts. Each stage gets its own task-level plan (`stage-N.md` in this folder) written when the stage starts, against the code as it is then.

### Stage 0: Lock the design

The canvas is a draft. This stage turns it into the spec the code follows.

- Add to [DESIGN.md](../moments-redesign/DESIGN.md) an *Afterglow* section, or a v2 of the file: dark tokens, the tint rules, generated covers, status dot + word, the Episode logged bar, the tinted hero, and the finale.
- **Tint rules:**
  - Taken from the cover; the title hash gives one when there's no cover.
  - Lightness clamped so text on the tinted hero stays at 4.5:1 or better in both themes.
  - The glow is used only on the Watching card, the show hero, the finale and the Recap.
- **Design the screens the draft skipped:**
  - Characters and a character page.
  - Gallery and Favorites.
  - The moment editor, the image viewer and the episode dialog.
  - Settings.
  - The phone versions.
  - The light theme of each screen.
- Empty, loading and error states for each new screen.
- Settle the three open decisions.

**You check:** the updated canvas and DESIGN.md: "build exactly this".

### Stage 1: The look (front end only)

- `styles/tokens.css`: dark values become Afterglow graphite. Light stays paper.
- `ui/tint.ts`:
  - `tintFor(series)` reads a 1×1 average from the cover through Cloudinary and falls back to `hashTint(title)`.
  - `clampForText(hex, theme)` keeps text on the tint readable.
  - Results are cached per image.
  - The pure functions get tests.
- `ui/GeneratedCover.tsx`: the show's tint with `japanese_title` set vertically, used wherever a cover is missing.
- `ui/StatusDot.tsx`: dot + word for the five `AnimeStatus` values.
- `ui/TintedHero.tsx`: the glow, used by the Watching card and the show hero.
- Restyle the shell and every existing screen to the new tokens. Update the 19 visual snapshots.

**You check:** Watching and a show page in both themes, with and without cover art.

### Stage 2: One logging flow

**Backend:**
- `POST /api/sessions/log/` `{season | movie, episode_number?}` creates a finished session through `services/sessions.py` (progress, activity, `completed_release`). It answers 409 only when a clock session is open on the same season or movie.
- `PATCH` a finished session to set its score and thought, which keeps that episode's note in step.
- `POST /api/sessions/{id}/unlog/` undoes a log. It puts progress back to what it was before the log and removes only the note that log created.
- Add an MCP `log_episode` tool.
- Tests, with pinned query counts.

**Front end:**
- `EpisodeLoggedBar` replaces `FinishPanel` in `WatchPage` and shows under the Watching card after *Log episode N*. The last episode opens the finale instead.
- **Watching:**
  - The tinted now card(s), with *Log episode N* and *Watch episode N with clock*.
  - **Up next**: Plan to watch, with *Start watching*, which sets Watching and the start date.
  - **From your journal**: `data/resurface.ts` `pickResurfaced(entries, today)` picks an entry from this day in an earlier year first, then one from the show you're on, then a daily pick seeded by the date. It's tested.
  - The one-line weekly summary.
- **S / L / C anywhere:**
  - A shell key handler picks the show from the route (`/show/:id`, `/character/:id`), else the most recent Watching show.
  - It opens `MomentEditor` prefilled.
  - It does nothing while you type or while a dialog is open.
- **⌘K Actions** in `shell/searchModel.ts`: Log X episode N, Watch with clock, Add a scene / line / character moment to X, Open X, Go to a place. This extends the existing search, not a new modal.

**You check:** log three episodes in under ten seconds; Undo puts progress back; S on a show page opens the editor for that show.

### Stage 3: Library and show depth

- **Library:**
  - Five status filters with counts (derived in `data/library.ts`; series have no status of their own).
  - Sort: My rank, Score, Last watched, A–Z. Kept in the URL.
- **Add show:** a quick form with all five statuses. Watching asks for the current episode; Finished asks for a score; Plan to watch lands in Up next.
- **Show hero:**
  - The tint.
  - A season / movie switcher kept in the URL (`?release=season-3`).
  - *Start a rewatch* on finished shows.
- **Overview:**
  - The selected release's note, edited in place without replacing older text.
  - A compact episode map (lit = watched, dot = has moments, ring = has a note) that opens the existing episode dialog.
- **Rewatches tab** (`/show/:id/rewatches`):
  - *Then → Now* pairs: the release's note and score, then the rewatch's.
  - Start, edit and delete.
  - Backend: `RewatchViewSet` gets `UndoableDestroyMixin` (repo rule: every delete is undoable).
- **The merged finale:** `FinishedShow` becomes a full-screen tinted page: cover pick, score, *What stayed with you?*, all-time place, lists. The share card comes in Stage 5.

**You check:** add a show as Plan to watch and start it; finish a season end to end; log a rewatch and read Then → Now.

### Stage 4: Journal and Me

- **Journal backend:** `GET /api/journal/?kind=&q=&before=` (DRF `APIView`, plain JSON, paginated). It returns one entry shape for:
  - episode thoughts
  - season and movie notes (lessons)
  - each moment's `why`
  - each character's `why`
  - rewatch notes

  Pin its query count in a test.
- **Journal page** (`/journal`; `/notes` redirects there):
  - Grouped by month.
  - Kind filters and search, kept in the URL.
  - Read mode as a dialog with ← → and `?read=<id>`.
- **Me** (`/me`, now a real page): level and XP, streak, the 26-week heatmap from `/api/activity/`, and the counts. `/api/stats/` is extended with:
  - episodes and hours
  - scenes, lines and characters
  - the score spread
  - top genres and studios

  Achievements gain moment ones (for example *Quotable*: 25 lines).
- XP moves off Journal into Me and the top-bar level chip. Settings gets *Show XP and streak*.

**You check:** the numbers match your data; read mode reads well on a phone.

### Stage 5: Recap, share cards, Find art

- **Backend:** `GET /api/recap/<year>/` returns:
  - the line, scene and character moment of the year (the highest ranked from that year)
  - the character of the year
  - the show of the year (the highest all-time rank among those finished that year)
  - episodes and hours

  Tests use a fixed dataset.
- **Recap** (`/me/recap/:year`): six story slides with ← →, swipe and Esc. A thin year (under 10 episodes) gets a smaller edition, not an empty one.
- `ui/shareCard.ts` draws a slide or a finale to a PNG on a canvas. The finale gets *Save and make a share card*.
- **Find art** (`/settings/find-art`):
  - Lists shows and characters with no picture.
  - Looks each up through `/api/lookup/`, about one per second.
  - You confirm each match before `/api/images/import-url/` copies it and sets the cover.

**You check:** your 2026 recap; Find art fills the library.

### Stage 6: Polish and release

- An empty, loading and error audit of every screen (still open from Moments Stage 7).
- Phone pass at 390×844, light-theme pass, and axe on every new screen.
- **End-to-end flows:**
  - quick log + Undo
  - a clock session ending in the bar
  - S / L / C from a show page
  - a ⌘K action
  - a rewatch
  - Journal read mode
  - the Recap
- New visual snapshots.
- Docs: DESIGN.md, `AGENTS.md` (M7 replaces D1), `Frontend/AGENTS.md` (places, the tint, the bar).

**You check:** ready to merge into `design/moments-redesign`.

## Order and size

| Stage | Backend | Front end | Depends on |
|-------|---------|-----------|------------|
| 0 Design | none | none | nothing |
| 1 Look | none | large | 0 |
| 2 Logging | small | large | 1 |
| 3 Show depth | tiny | large | 1, and 2 for the bar in the finale |
| 4 Journal and Me | medium | medium | 1 |
| 5 Recap and Find art | medium | medium | 3 (finale), 4 (Me) |
| 6 Polish | none | medium | all |

Stages 3 and 4 don't depend on each other and can run side by side after Stage 2.

## Rules that carry over

- Never run migrations or scripts against `Backend/db.sqlite3`; use a copy through a scratch settings module.
- Every delete is undoable (`services/undo.py`, `useDeletedToast`).
- `AnimeStatus` values match on both sides. Rating is 1–10 or empty.
- Small commits; push at the end of each stage.
- Checks per stage:
  - from `Frontend/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run e2e`
  - from `Backend/`: `.venv/bin/python manage.py test`
