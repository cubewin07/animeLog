# A4: A3 follow-ups, then the tinted Watching card and snapshots

**Worktree:** `.worktrees/design`. Before you start, switch to the new branch: `git switch -c afterglow/a4-followups design/afterglow-merge`. The combined branch now holds A3, C4 (Journal, Me) and B4 (Recap). **Front end.** You hold the e2e slot for this task, including `e2e:visual`.

Run e2e from `Frontend/` with `ANIMELOG_PYTHON=/Users/letanthang/learning_software/Django_projects/anime_log/Backend/.venv/bin/python`.

On the combined branch the e2e flows have **4 failures**, all from A3. Fix them first.

## Commits

1. **`fix(show): release switcher is a proper tablist`**
   - axe `aria-required-children` fails on `/show/1`, `/episodes`, `/moments` and `/gallery` in both themes.
   - Move *+ Season or movie* out of `role="tablist"` (same visual row).
   - Give the tabs roving tabindex: the selected tab is `tabIndex 0`, the others -1, and ← → Home End move between them and select. The key handling goes in a pure helper with tests.
2. **`test(e2e): flows follow the new Library, Add a show and finale`**
   - `e2e/titles.e2e.ts:3`: the *Add a show* dialog no longer has an "Add show" button. Use the new name (spec: *Add <Title>*), and choose a status in the test.
   - `e2e/watch.e2e.ts:36`: the finale heading is no longer "You finished Ping Pong". Match the new structure (*You finished* lead-in and an `h1` with the title).
   - Check any other flow your A3 changes touch.
   - `npm run e2e` must be fully green. Note that agy-c's uncommitted C4 e2e changes live in its own worktree, not yours; if a Journal or `/notes` flow fails, leave it and say so.
3. **`feat(watching): tinted Watching card`** (your old A2 commit 8)
   - The Watching card in `TintedHero` (card variant) with `GeneratedCover` (slot `watching`) when there's no cover.
   - `StatusDot` with the release name.
   - The tick strip in `--tint` (unwatched ticks `--rule-2`).
   - The quiet button reads *Open show*.
   - `EpisodeLoggedBar` stays attached underneath, with no glow.
4. **`test(visual): snapshots for the afterglow look`** (your old A2 commit 9)
   - `npm run e2e:visual -- --update-snapshots`.
   - Rename `notes-*` to `journal-*` in `visual.e2e.ts` if C4 hasn't.
   - Add `me-light`, `me-dark` and `recap-phone` if they're easy.
   - **Look at every PNG** before committing, and list anything that looks off: contrast, glow in a place it isn't allowed, overlap, empty bands.

**Checks:** `npm run typecheck && npm run lint && npm test` on every commit, `npm run build` before the last, and e2e as above.
