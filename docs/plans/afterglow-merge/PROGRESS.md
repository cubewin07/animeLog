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
| 1 | The look | Done (A2; tinted Watching card in A4) | Watching and a show page, both themes |
| 2 | One logging flow | Done (B1, C2, C3) | Three episodes in under ten seconds; Undo |
| 3 | Library and show depth | Done (A3, B3; release switcher is a proper tablist) | Plan → start → finish a season; a rewatch |
| 4 | Journal and Me | Done (C4, e2e included) | Numbers match your data |
| 5 | Recap, share cards, Find art | Done (B4; finale share card and Find art in A4) | Your 2026 recap; Find art on your real library |
| 6 | Polish and release | Done: axe on every new screen, new e2e flows, phone fixes, docs, visual baselines | Ready to merge |

Final checks on `design/afterglow-merge`: 258 backend tests, `makemigrations --check` clean, typecheck, lint, 195 unit tests, build, and 45 Playwright tests (flows, axe in both themes, visual).

## How it finished

2026-12-11 ~20:50: all three agy agents hit their usage quota. The orchestrator committed their written-but-uncommitted work (C4 e2e, B4 share cards) on their branches, merged them, and finished the rest itself on `afterglow/finish` ([A4](./tasks/A4-fixes-and-watching-card.md) and Stage 6), one small commit at a time.

Left for later, on purpose:

- The spec's *All N* link under Moments lately: no page lists every moment yet, so it links to Favorites (noted in DESIGN.md).
- Logging from ⌘K answers with an Undo toast, not the bar (noted in DESIGN.md).

## Tasks

| Task | Agent | Branch | Status |
|------|-------|--------|--------|
| [A1 Lock the design](./tasks/A1-design-spec.md) | agy-a (`wE:p1`) | `afterglow/a1-design-spec` | Merged |
| [B1 Quick log, amend, unlog](./tasks/B1-quick-log-api.md) | agy-b (`wE:p5`) | `afterglow/b1-quick-log` | Merged (237 backend tests) |
| [C1 Tint and resurfacing logic](./tasks/C1-tint-and-resurface.md) | agy-c (`wE:p8`) | `afterglow/c1-tint-logic` | Merged |
| [C2 Logging flow UI](./tasks/C2-logging-ui.md) | agy-c | `afterglow/c2-logging-ui` | Merged |
| [B2 Journal API, stats, unlog fix](./tasks/B2-journal-api.md) | agy-b | `afterglow/b2-journal-api` | Merged (251 backend tests) |
| [A2 The look](./tasks/A2-the-look.md) | agy-a | `afterglow/a2-the-look` | Merged; 8–9 done in A4 |
| [C3 Watching bands and logging e2e](./tasks/C3-watching-bands-and-e2e.md) | agy-c | `afterglow/c3-watching` | Merged |
| [B3 Recap API, add-show statuses](./tasks/B3-recap-api.md) | agy-b | `afterglow/b3-recap-api` | Merged (258 backend tests) |
| [A3 Library and show depth](./tasks/A3-library-and-show.md) | agy-a | `afterglow/a3-library-show` | Merged; tablist fix in A4 |
| [C4 Journal and Me](./tasks/C4-journal-and-me.md) | agy-c | `afterglow/c4-journal-me` | Merged |
| [B4 Recap page, share cards, Find art](./tasks/B4-recap-share-findart.md) | agy-b | `afterglow/b4-recap-ui` | Merged; finale wiring and Find art in A4 |
| [A4 Fixes, Watching card, finish](./tasks/A4-fixes-and-watching-card.md) | orchestrator | `afterglow/finish` | Merged |
