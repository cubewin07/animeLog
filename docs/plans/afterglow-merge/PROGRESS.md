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
| 1 | The look | In progress (A2) | Watching and a show page, both themes |
| 2 | One logging flow | In progress (backend done in B1; C2 front end) | Three episodes in under ten seconds; Undo |
| 3 | Library and show depth | | Plan → start → finish a season; a rewatch |
| 4 | Journal and Me | | Numbers match your data |
| 5 | Recap, share cards, Find art | | Your 2026 recap |
| 6 | Polish and release | | Ready to merge |

## Tasks

| Task | Agent | Branch | Status |
|------|-------|--------|--------|
| [A1 Lock the design](./tasks/A1-design-spec.md) | agy-a (`wE:p1`) | `afterglow/a1-design-spec` | Merged |
| [B1 Quick log, amend, unlog](./tasks/B1-quick-log-api.md) | agy-b (`wE:p5`) | `afterglow/b1-quick-log` | Merged (237 backend tests) |
| [C1 Tint and resurfacing logic](./tasks/C1-tint-and-resurface.md) | agy-c (`wE:p8`) | `afterglow/c1-tint-logic` | Merged |
| [C2 Logging flow UI](./tasks/C2-logging-ui.md) | agy-c | `afterglow/c2-logging-ui` | In progress |
| [B2 Journal API, stats, unlog fix](./tasks/B2-journal-api.md) | agy-b | `afterglow/b2-journal-api` | In progress |
| [A2 The look](./tasks/A2-the-look.md) | agy-a | `afterglow/a2-the-look` | In progress |
