# C4: Journal and Me (Stage 4 front end)

**Worktree:** `.worktrees/logic` · **Branch:** `afterglow/c4-journal-me`, already created for you from `design/afterglow-merge`. It has the journal API, the extended stats API, the recap API (coming), and A2's components (`TintedHero`, `GeneratedCover`, `StatusDot`). **Front end.**

**Spec:** `docs/plans/afterglow-merge/DESIGN.md`:
- §5.6: Journal and read mode
- §5.7: Me
- §4: Level chip
- §6: Settings → Progress
- M6 and M7 in `README.md`

**APIs (merged):**
- `GET /api/journal/?kind=&q=&series=&limit=&offset=` returns `{count, results}`. You already have the types from C3.
- `GET /api/stats/` now also has `episodesWatched`, `minutesWatched`, `momentCounts`, `scoreSpread` (10 counts), `topGenres` and `topStudios`. Read `StatsView` for the exact keys.
- `GET /api/activity/?since=`.

**Other agents:** agy-a is on Library, the Show page and the Finale (`pages/LibraryPage.tsx`, `pages/show/*`, `pages/FinishedShow.tsx`, `ui/EpisodeMap.tsx`), so stay out of those. You hold the e2e slot again (flows only, never `e2e:visual`).

## Commits

1. **`feat(journal): Journal page replaces Notes`**
   - The place is now *Journal* at `/journal`. `/notes`, `/reflections` and `/rewatches` redirect there; `redirects.ts` currently does the reverse.
   - Update the `nav.ts` label and `owns`, and rename the ⌘K group from *Notes* to *Journal*.
   - Build the page from spec §5.6:
     - Month groups.
     - Kind tabs and search kept in the URL (`?kind=&q=`).
     - Rows with a 52 px thumbnail: `GeneratedCover` for a show with no cover, the portrait for character entries.
     - The kind label in its colour.
     - *Load earlier entries* paging.
     - The empty and error states.
   - Remove the XP line and the Progress section from this page (M7).
   - Grouping and URL parsing are pure, tested functions.
2. **`feat(journal): read mode`**
   - Spec §5.6: a `<dialog>` at `?read=<id>` inside `TintedHero` (card variant) for that entry's show.
   - *Read mode · M of N*, the moment frame or subtitle card when there is one, ← / → (keys and 48 px buttons), swipe on touch, *Open the show*, and Esc to close.
   - Opening it moves focus in, and closing it moves focus back to the row.
3. **`feat(progression): moment achievements`**
   - Add moment achievements next to the existing ones in `data/progression/achievements.ts`. Include *Quotable* (save 25 lines) plus a scene one and a character-moment one at sensible thresholds.
   - Tested.
4. **`feat(me): Me page`**
   - `/me` per spec §5.7:
     - Level and XP bar.
     - Six-cell stat grid.
     - 26-week heatmap from `/api/activity/?since=` (7 × 26 cells, `role="img"` with a summary label).
     - *How you score* (10 bars from `scoreSpread`), top genres and studios.
     - Achievements.
     - *Your <year> recap* linking to `/me/recap/<year>`; that route arrives in Stage 5, and it's fine if it 404s until then.
   - No glow on Me.
   - Heatmap bucketing and stat formatting are pure, tested functions.
5. **`feat(shell): level chip and Show XP and streak`**
   - The level chip in the top bar after the search trigger (spec §4), linking to `/me`.
   - Settings → *Progress* → *Show XP and streak* (default on, `localStorage`). Off hides the chip, and the XP bar and streak cell on Me.
   - Add a footer *Me* link and the ⌘K actions *Go to Me* and *Go to Journal*.
   - Pure setting read/write gets a test.
6. **`test(e2e): journal, read mode and Me`**
   - Update flows that used `/notes` or the Notes tab.
   - Add one flow: write a thought through the Episode logged bar, find it in the Journal, open read mode, press →, press Esc.
   - Add one Me check: the level chip hides when the setting is off.

**Checks:** `npm run typecheck && npm run lint && npm test` on every commit, `npm run e2e` on commits 1 and 6, `npm run build` before the last. List any visual snapshot your change affects (the `notes-*` ones will become `journal-*`), since agy-a owns them.
