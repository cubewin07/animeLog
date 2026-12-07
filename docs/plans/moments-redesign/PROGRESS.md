# Moments redesign progress

Last updated: 2026-12-07. Full plan: [README.md](./README.md). Design spec: [DESIGN.md](./DESIGN.md).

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
| 4 | Front-end foundation | Next | New shell on real data |
| 5 | Screens | | Use each screen with your collection |
| 6 | Migration and cleanup | | Nothing lost; books backed up before removal |
| 7 | Polish and release | | Ready to merge |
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

## Notes for Stage 4

- The full endpoint list is in README §7. Ranking items are `{type, id}`; ranking kinds in URLs are `anime`, `scene`, `line`, `character-moment`, `character`.
- Every image comes back as `{id, url, thumb_url, title, alt_text}`. `thumb_url` is a resized Cloudinary URL (480px; 240px for portraits and search).
- `GET /api/sessions/current/` drives the red "watching" dot in the top bar.
- Finishing a session returns `completed_release: true` when it finished the season or movie: that's the cue for the "You finished…" screen.
- A score with no thought and no existing note stays on the session only: an episode note needs words.
- There are 4 books in the current data. They stay until Stage 6 (D5).
