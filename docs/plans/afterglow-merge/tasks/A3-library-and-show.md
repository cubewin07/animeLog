# A3: Library and show depth (Stage 3 front end)

**Worktree:** `.worktrees/design` · **Branch:** `afterglow/a3-library-show`, already created for you from `design/afterglow-merge`, which has your A2 commits 1–7 merged. **Front end.**

**Spec:** `docs/plans/afterglow-merge/DESIGN.md`:
- §5.3: Show page, season switcher, Overview, `EpisodeMap`, Rewatches tab
- §5.4 and §4: Finale
- §5.5: Library and Add a show

Use your own components (`TintedHero`, `GeneratedCover`, `StatusDot`).

**Other agents right now:**
- **agy-c** is finishing the Watching page (`pages/WatchingPage.tsx`, `data/watching.ts`). It also added an *+ Add a show to watch next* link that opens the Library's add flow, which changed `LibraryPage.tsx`. Don't touch the Watching files. In `LibraryPage.tsx`, keep your changes to the filter bar, sort and wall; the orchestrator will merge agy-c's version into your branch when it lands.
- **agy-b** is making the backend accept every status on create: Watching with the current episode, Finished with a score (progress complete, finish date today), Plan to watch with no score. Code the Add a show form to that contract.

Your A2 commits 8–9 (the Watching card and the snapshots) come after this task, once agy-c's work is merged.

## Commits

1. **`feat(library): status filters with counts and sort in the URL`**
   - All · Watching · Plan to watch · On hold · Dropped · Finished, each with `StatusDot` and a count.
   - A series' status is derived in `data/library.ts`, since series have no status of their own. Write down and test the rule, for example "Watching if any release is Watching, else the latest release's status".
   - Sort: My rank, Score, Last watched, A–Z. Both filter and sort live in the URL (`?status=&sort=`).
   - Empty states as the spec says. Pure functions get tests.
2. **`feat(library): add a show with any status`**
   - Add a show (spec §5.5): MyAnimeList search, the chosen match, a five-status button grid (`aria-pressed`), and the extra field per status: current episode for Watching, a score for Finished, an explanation for Plan to watch.
   - Reuse the existing `AddShowDialog` and `MalSearch`; extend them, don't rebuild them.
3. **`feat(show): season and movie switcher in the URL`**
   - In the hero, a `role="tablist"` switcher kept in the URL as `?release=season-3` or `?release=movie-1`, plus a dashed *+ Season or movie*.
   - The hero's actions follow the selected release:
     - Watching: *Log episode N* and *Watch episode N with clock*, through the same hook and `EpisodeLoggedBar` the Watching page uses.
     - Finished: *Start a rewatch*.
   - Pure release parsing and selection get tests.
4. **`feat(show): Overview note and EpisodeMap`**
   - *What it left me with*: the selected release's note, edited in place without dropping older text.
   - `ui/EpisodeMap.tsx` per spec §4:
     - 44 px tiles.
     - Lit `--tint` for watched; the numeral passes 4.5:1 or falls back to `--ink`. Test that rule as a pure function.
     - A `--red` dot for moments and an `--ochre` ring for a note.
     - The legend, and an accessible name per tile.
     - Clicking a tile opens the existing `EpisodeDialog`.
5. **`feat(show): Rewatches tab`**
   - `/show/:id/rewatches` with *Then → Now* cards. On the left, the release's original date, score and note; on the right, the rewatch's.
   - Start, inline edit, and *Delete rewatch*. Deletes are already undoable in the API (B2); use `useDeletedToast`.
   - `redirects.ts` currently sends `/rewatches` to `/notes`. Leave that top-level redirect alone; the tab lives under `/show/:id/`.
6. **`feat(finale): full-screen tinted finale`**
   - `FinishedShow` becomes the full-screen `TintedHero` page from spec §4 and §5.4: cover picker, 1–10 score, *What stayed with you?*, *Place it all-time*, *Add to your lists*, *Later*, *Save*.
   - Leave out *Save and make a share card*; it comes in Stage 5.
   - No XP.
   - Make `TintedHero`'s bottom border apply only to the show and character heroes, not the Finale or Recap. Add a `bordered` prop or a modifier class.

**Checks:** `npm run typecheck && npm run lint && npm test` on every commit, `npm run build` before the last. No e2e in this task; agy-c holds the e2e slot. List in your report every e2e test your changes will affect.
