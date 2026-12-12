# A2: The look (Stage 1, front end)

**Worktree:** `.worktrees/design` · **Branch:** `afterglow/a2-the-look`, already created for you from `design/afterglow-merge`. It holds your A1 spec, C1's `ui/tint.ts` and the B1 backend. **Front end.**

**The spec is yours:** `docs/plans/afterglow-merge/DESIGN.md` and `design/tokens.css`. Build what §1–§4 and §6 say. Read `Frontend/AGENTS.md` and `ui/tint.ts` before you start.

**Another agent (agy-c) is changing `pages/WatchingPage.tsx`, `pages/WatchPage.tsx`, `shell/Layout.tsx`, `shell/Search.tsx` and `shell/searchModel.ts` right now.**
- Don't edit those five files in commits 1–7. CSS for them is fine if it lives in a stylesheet they already import.
- After commit 7, stop and report. The orchestrator merges agy-c's work into your branch and then sends you commits 8–9.

## Commits

1. **`feat(tokens): afterglow graphite dark theme and tint hooks`**
   - Copy the values from `docs/plans/afterglow-merge/design/tokens.css` into `Frontend/src/redesign/styles/tokens.css`.
   - Update the header comment so it points to the afterglow-merge spec.
   - Light values must not change.
2. **`feat(tint): clampForText and tint variables`**
   - Add `clampForText(hex, theme)` to `ui/tint.ts` (spec §2).
   - Add `tintVars(tint: ShowTint): CSSProperties` that returns the four custom properties.
   - Add `ui/useResolvedTheme.ts`. It returns `'dark' | 'light'` from `html[data-theme]`, else `prefers-color-scheme`, and updates when either changes. Reuse whatever Settings already uses to set the theme. Put the pure part (`resolveTheme(attr, prefersDark)`) in a tested function.
   - Tests: `--ink` stays at 4.5:1 or better on the glow's top stop for at least these bases: a light-blue, a yellow-green and a saturated red, in both themes.
3. **`feat(ui): StatusDot and status labels`**
   - Add `ui/StatusDot.tsx` with the shapes from spec §4 as inline SVG. `aria-hidden` goes on the SVG; the word is always visible.
   - In `data/library.ts`, change *Not started* to *Plan to watch* and *Paused* to *On hold*. Check `titles/titles.ts` and the e2e files for those words, and list in your report every e2e line that will need changing.
   - Use `StatusDot` wherever a status word is shown today. Your edits must stay outside the five files above.
4. **`feat(ui): GeneratedCover`**
   - Build spec §3: sizes by slot, a vertical `japanese_title`, the English title when it's missing, and the accessible name rules.
   - Replace the show-cover `hold` holders with it in Library, Show, Notes, Favorites, Gallery's show picker and the image tiles that stand for a show. Leave the five files above for later.
   - Character portraits keep their dashed holders.
5. **`feat(ui): TintedHero`**
   - Add the card and full variants from spec §4.
   - It takes `series` (may be null), uses `useShowTint(series, useResolvedTheme())` and sets `tintVars` on its own element only.
6. **`feat(show): tinted show and character heroes`**
   - Wrap the show hero and the character hero (with the parent show's tint) in `TintedHero`.
   - Lit `--tint` fills go only where the spec lists them.
   - Use `GeneratedCover` when there's no cover.
7. **`style: graphite pass over every screen`**
   - Go through every page and dialog in both themes and fix anything that looks wrong with the new dark values: hard-coded colours, shadows, scrims that were tuned for the old dark.
   - No glow outside the five places.
   - **Stop here and report.**

The orchestrator then sends these two:

8. **`feat(watching): tinted Watching card`**
   - Watching card in `TintedHero`, with `GeneratedCover`, `StatusDot` and the tick strip in `--tint`. This happens after agy-c's Watching work is in your branch.
9. **`test(visual): update snapshots for the afterglow look`**
   - You're the only agent allowed to run e2e. Run it from `Frontend/` with `ANIMELOG_PYTHON=/Users/letanthang/learning_software/Django_projects/anime_log/Backend/.venv/bin/python`.
   - First `npm run e2e` (flows), then `npm run e2e:visual -- --update-snapshots`.
   - Look at every new PNG before committing it, and list in the report anything that looks off.

**Checks:** `npm run typecheck && npm run lint && npm test` on every commit, `npm run build` before commit 7. Report what you checked by eye and what you could not.
