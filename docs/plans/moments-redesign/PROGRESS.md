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
| 2 | Backend: the data | Next | Old data in the new shape in the admin |
| 3 | Backend: the API | | Save a moment or start a session from the API |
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

## Notes for Stage 2

- `FavoriteCharacter.images` already exists as an M2M, so character images may only need ordering (`CharacterImage.position`) and a `portrait` FK.
- There are 4 books in the current data. They stay until Stage 6 (D5).
- `AGENTS.md` says not to add quote or highlight models unless asked. `Moment` was asked for in this redesign; record that in `AGENTS.md` when the model lands.
