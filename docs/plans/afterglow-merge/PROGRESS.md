# Afterglow merge progress

Last updated: 2026-12-11. Plan: [README.md](./README.md).

## Start here

- Combined branch `design/afterglow-merge`, cut from `design/moments-redesign` (PR #31). The PR targets `design/moments-redesign` and opens when every stage is done.
- **How the work runs:**
  - Agy agents in Herdr panes each work in a worktree under `.worktrees/` on an `afterglow/<task>` branch.
  - The orchestrator reviews each commit and merges it into `design/afterglow-merge`.
  - Briefs are in [tasks/](./tasks/), starting with [tasks/RULES.md](./tasks/RULES.md).
- Design draft: https://claude.ai/artifact/KuTpxDkhgHtkrzzwxS2rrj

## Status

| # | Stage | Status | You check |
|---|-------|--------|-----------|
| 0 | Lock the design | Done ([DESIGN.md](./DESIGN.md), [design/tokens.css](./design/tokens.css)) | Updated canvas and DESIGN.md |
| 1 | The look | Components and heroes merged; Watching card and snapshots left (A2 8–9) | Watching and a show page, both themes |
| 2 | One logging flow | Done (B1, C2, C3; 18 e2e flows pass) | Three episodes in under ten seconds; Undo |
| 3 | Library and show depth | Merged (A3, B3); release switcher tablist fix open | Plan → start → finish a season; a rewatch |
| 4 | Journal and Me | Merged (C4 1–5); e2e update (C4 6) uncommitted in `.worktrees/logic` | Numbers match your data |
| 5 | Recap, share cards, Find art | Recap merged (B4 1–3); share cards in progress, Find art not started | Your 2026 recap |
| 6 | Polish and release | | Ready to merge |

## Paused

2026-12-11 ~20:50: all three agy agents hit their usage quota (resets in about 4 h 13 min). Open work:

- **agy-a:** release switcher tablist fix, then A2 commits 8–9 (tinted Watching card, visual snapshots).
- **agy-b:** B4 commit 4 (share cards, partly written in `.worktrees/backend`) and 5 (Find art); wiring *Save and make a share card* in the finale.
- **agy-c:** C4 commit 6 (e2e for Journal and Me, written but not committed in `.worktrees/logic`).
- **Then Stage 6:** polish and release.

## Tasks

| Task | Agent | Branch | Status |
|------|-------|--------|--------|
| [A1 Lock the design](./tasks/A1-design-spec.md) | agy-a (`wE:p1`) | `afterglow/a1-design-spec` | Merged |
| [B1 Quick log, amend, unlog](./tasks/B1-quick-log-api.md) | agy-b (`wE:p5`) | `afterglow/b1-quick-log` | Merged (237 backend tests) |
| [C1 Tint and resurfacing logic](./tasks/C1-tint-and-resurface.md) | agy-c (`wE:p8`) | `afterglow/c1-tint-logic` | Merged |
| [C2 Logging flow UI](./tasks/C2-logging-ui.md) | agy-c | `afterglow/c2-logging-ui` | Merged |
| [B2 Journal API, stats, unlog fix](./tasks/B2-journal-api.md) | agy-b | `afterglow/b2-journal-api` | Merged (251 backend tests) |
| [A2 The look](./tasks/A2-the-look.md) | agy-a | `afterglow/a2-the-look` | Commits 1–7 merged; 8–9 wait for A3 |
| [C3 Watching bands and logging e2e](./tasks/C3-watching-bands-and-e2e.md) | agy-c | `afterglow/c3-watching` | Merged |
| [B3 Recap API, add-show statuses](./tasks/B3-recap-api.md) | agy-b | `afterglow/b3-recap-api` | Merged (258 backend tests) |
| [A3 Library and show depth](./tasks/A3-library-and-show.md) | agy-a | `afterglow/a3-library-show` | Merged; tablist fix open |
| [C4 Journal and Me](./tasks/C4-journal-and-me.md) | agy-c | `afterglow/c4-journal-me` | 1–5 merged; 6 (e2e) uncommitted |
| [B4 Recap page, share cards, Find art](./tasks/B4-recap-share-findart.md) | agy-b | `afterglow/b4-recap-ui` | 1–3 merged; 4 (share cards) uncommitted, 5 (Find art) not started |
