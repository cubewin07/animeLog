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
| 3 | Backend: the API | Next | Save a moment or start a session from the API |
| 4 | Front-end foundation | | New shell on real data |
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

## Notes for Stage 3

- `Moment` kind changes must drop the moment's old `RankEntry` (a scene can't stay in the Lines ranking). Do it in the serializer or a small service.
- Finishing a `WatchSession` should write progress the same way as `/seasons/{id}/progress/`, save the thought as an `EpisodeNote` and record an `ActivityEvent`.
- Typing a new character name on a moment creates the `FavoriteCharacter`.
- Gallery endpoints combine `gallery_images`, moment images, character images and existing season/movie/episode-note covers.
- There are 4 books in the current data. They stay until Stage 6 (D5).
