# Moments redesign progress

Last updated: 2026-12-08. Full plan: [README.md](./README.md). Design spec: [DESIGN.md](./DESIGN.md).

## Start here

- **Branch:** `design/moments-redesign`, stacked on `design/keyframe-redesign` (PR #5). Its PR targets that branch, so the diff shows only this work.
- **Prototype:** open [prototype.html](./prototype.html) in a browser, or the published copy at https://claude.ai/artifact/WFpJ9JBbfLdjRZmtw1b4Pb.
- **Testing data:** never run migrations or scripts against `Backend/db.sqlite3`. Use a copy through a scratch settings module.
- **Commits:** small and self-contained, so each can be reviewed or reverted on its own. Push at the end of each stage.

## Status

| # | Stage | Status | You check |
|---|-------|--------|-----------|
| 1 | Lock the design | ✅ Done | Read DESIGN.md and click through the prototype: "build exactly this" |
| 2 | Backend: the data | ✅ Done | Old data in the new shape in the admin |
| 3 | Backend: the API | ✅ Done | Save a moment or start a session from the API |
| 4 | Front-end foundation | ✅ Done | New shell on real data |
| 5 | Screens | ✅ Done | Use each screen with your collection |
| 6 | Migration and cleanup | ✅ Done | Nothing lost; books backed up before removal |
| 7 | Polish and release | Next | Ready to merge |
| 8 | After launch | | Watching logs itself |

## Stage 1 checklist

- [x] Proposal and prototype committed
- [x] Decisions D1–D6 settled (README §11). D3 and D4 stay *proposed*
- [x] [design/tokens.css](./design/tokens.css): colour (light + dark), type, space, shape, image ratios, motion
- [x] Contrast checked against WCAG AA; light ochre darkened, `--field` and `--on-accent` added, prototype updated
- [x] [DESIGN.md](./DESIGN.md): principles, colour, themes, type, layout, images, components, interaction, motion, accessibility, copy
- [x] README stages updated (8 stages)

## Stage 2 checklist

- [x] `Moment` + `MomentImage` (ordered images), linked to `FavoriteCharacter`; season XOR movie, episode within season total, unique `client_id` (migration 0010)
- [x] `AnimeSeries.gallery_images` (0011). Characters needed no change: `cover_image` is the portrait, `images` the gallery
- [x] `WatchSession` with pause/resume clock and one-open-session index (0012)
- [x] `RankEntry`, `RankList`, `RankListItem` for anime, scenes, lines, character moments and characters, cascading through `GenericRelation` (0013)
- [x] Ranking service `animeLog/services/rankings.py`: place, slices by genre / show / list, move and place within a slice, remove, unranked
- [x] Admin pages for all of the above
- [x] Tests: 117 passing (72 before, 45 new)
- [x] Migrations applied to a fresh copy of your database, rolled back and re-applied. Row counts of every existing table unchanged (6 series, 10 seasons, 2 movies, 4 episode notes, 5 characters, 4 books, 4 rewatches, 55 activity events)

**Data to move:** none. Your database has no images, and nothing in it maps to moments or rankings yet. All 6 shows and 5 characters start under "Not ranked yet".

## Stage 3 checklist

- [x] `/api/moments/`: characters by id or by name (new names create the character), ordered images, rank shown on each moment; a kind change drops the old rank entry
- [x] Progress rule moved into `services/progress.py` so the progress buttons and finishing a session share it
- [x] `/api/sessions/`: start (409 with the open session), current, pause, resume, finish, discard. Finishing moves progress, keeps the score and thought as that episode's note, records activity and says when the season or movie was just completed
- [x] `/api/rankings/{kind}/` with genre, show and list slices: place, move, remove. `/api/rank-lists/` with items
- [x] `/api/gallery/`, `/api/series/{id}/gallery/` and `/images/`: every image once, with its source and a count per source; uploads to a show or a character
- [x] `/api/characters/{id}/` overview (rank, counts, best moments, first images), `/moments/` and `/gallery/`
- [x] `/api/search/?q=`: shows, characters, moments and notes
- [x] MCP tools for moments, the episode clock and rankings (`animeLog/mcp/moment_tools.py`)
- [x] Query counts pinned in tests for moments, rankings, gallery and search
- [x] Tests: 183 passing (127 after the moments API, 56 new)
- [x] Checked on a fresh copy of your database: every new GET answers, a session started and finished moved Frieren from 14 to 15 episodes, and placing a show in the ranking works

## Stage 4 checklist

- [x] New shell at `/new` beside the old app; each loads only its own styles (`Frontend/src/main.tsx`)
- [x] Tokens and fonts; System / Light / Dark theme applied before first paint
- [x] Routing for every place in DESIGN §7, with the right tab highlighted
- [x] Top bar with the six places, a bottom bar on phones, and the live-session pill
- [x] Search: grouped results, highlighted matches, `/` and ⌘K, arrow keys, Enter, Esc
- [x] Data layer: typed client, readable errors, shared cache with refresh after changes, loading / error / empty states
- [x] Dialog, toast, dropzone (click, drop, paste) and image viewer
- [x] The three moment cards and ranking rows (↑/↓, drag and drop, Place here slots)
- [x] Components page (`/new/kit`, linked in the footer) shows each piece on your real data
- [x] Checked in the browser on a copy of your database at desktop and phone sizes, light and dark: uploaded and viewed images, created moments, placed, moved and dragged rankings
- [x] Tests: 223 frontend tests passing (198 before, 25 new); typecheck, lint and build clean

## Stage 5 checklist

- [x] **Watching:** a cover card per season in progress with *Watch episode N* (or *Back to episode N* while it runs), then the moments saved lately
- [x] **Watch session** (`/watch/:id`): the clock, Pause / Resume, `S` / `L` / `C` add a moment stamped with the clock, *Close without saving* (asked once)
- [x] **Finish episode:** score 1–10 and one thought; progress goes up and the toast offers the next episode
- [x] **You finished …** after the last episode: pick the cover from the gallery, the lesson, the score, a place in the all-time order, your lists as checkboxes, every moment from the show
- [x] **Moment editor:** kind, text, who (with the show's characters suggested), episode, time, why, any number of images (drop, paste, pick; first is shown on the card), live card preview, ⌘Enter saves, Delete asks once
- [x] Opening a moment shows the image viewer (*Use as cover*, *Use as X's portrait*, *Edit*), or the editor when it has no images
- [x] **Library:** the wall with hover details, filter and sort kept in the URL
- [x] **Show page:** hero with four numbers, *Watch episode N*, *Change cover*; Overview, Episodes (tile per episode, dialog with thought, moments and add buttons), Moments (by kind, `?moment=` from search), Gallery (drop or paste; any image can be the cover)
- [x] **Characters:** your ranking (by show, by genre, your lists) or the wall (filter and sort), *+ Add character* with portrait
- [x] **Character page:** portrait, rank and counts, *Add a line by …* / *Add a moment for …*, best moments, gallery, *Change portrait*
- [x] **Gallery:** cover strip, source filters with counts, masonry; drop or paste anywhere, then pick the show and, if you like, a character
- [x] **Favorites:** anime, scenes, lines and character moments; All-time, by genre, your lists (+ New list, Rename, Delete, Add to …, × to take off)
- [x] **Notes:** every episode thought and lesson, newest first; level, XP and streak only here (D1)
- [x] The Components page is gone; every place in the top bar is a real screen
- [x] Checked in the browser on a copy of your database at desktop and phone sizes, light and dark: watched, finished and closed episodes, finished a season, saved and edited moments, changed covers and portraits, uploaded images to a show and a character, ranked shows and characters, made a list
- [x] Tests: 242 frontend tests passing (223 before, 19 new); typecheck, lint and build clean

## Stage 6 checklist

- [x] **Books (D5):** migration `0014_remove_books` writes every book and its activity to `Backend/backups/books-<time>.json` (gitignored), reads the file back, and only then deletes the table. If the backup fails, nothing is deleted. Books left the API, the admin, export, the MCP server (now 31 tools) and the seed command; an old backup's books are skipped on import and counted
- [x] **Book XP kept:** book activity stays in the history, so the XP and level books earned don't drop (`archivedBooks` in `data/progression/xp.ts`)
- [x] **Add show:** search MyAnimeList, or type it in; the cover is copied, genres and studios matched, and the first season or movie added
- [x] **Seasons and movies:** add, edit and delete them from the show page; choosing *Finished* fills the progress and the finish date, *Watching* the start date
- [x] **Edit show:** its names and genres, or delete it (asks once and says what goes with it)
- [x] **Settings:** light / dark theme, download a JSON or Markdown backup, restore from a JSON backup
- [x] **The new shell is the app at `/`.** `/new` is gone; old addresses (`/anime/:id`, `/journal`, `/me`, `/new/...`) go to the new pages
- [x] **Old app removed:** Home, Journal, Me, the Keyframe styles, `lucide-react` and the GSAP chunk (146 files). Dropped on purpose: rewatches, Find art, Recap and the Me stats
- [x] Achievements trimmed to 17 (no books, no Foil cards)
- [x] Checked on a fresh copy of your database: all 4 books backed up, every other table unchanged; added a show from a MyAnimeList result, finished and added seasons, exported and restored a backup, followed the old addresses; desktop and phone, light and dark
- [x] Tests: backend 184 passing; frontend 85 passing (fewer than before because the old app's tests went with it); typecheck, lint and build clean

## Notes for Stage 7

- **Run `python manage.py migrate` on your real database yourself.** It writes `Backend/backups/books-*.json` first; open it and check your 4 books are there.
- The MyAnimeList search couldn't be tried live here (Jikan wasn't reachable), only with a stubbed result. Try one real search.
- The backup (export and import) doesn't include moments, rankings, lists or watch sessions yet. Add them before release.
- Still to do: *Undo* in the toast after deleting, ranking by touch beyond ↑/↓, thumbnails sized to each slot, end-to-end and visual tests.

## Notes from Stage 5

- A show's score is the average of its rated seasons and movies; there is no score on the series itself.
- A moment saved without a season counts toward the show's only season when it has just one (`inSeason` in `pages/show/ShowEpisodes.tsx`).
- Test images live only in the database copy and the scratchpad: the preview backend saves uploads locally instead of to Cloudinary.
