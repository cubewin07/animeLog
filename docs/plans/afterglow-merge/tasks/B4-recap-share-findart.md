# B4: Recap page, share cards, Find art (Stage 5 front end)

**Worktree:** `.worktrees/backend` · **Branch:** `afterglow/b4-recap-ui`, already created for you from `design/afterglow-merge`. It has your recap API and A2's components (`TintedHero`, `GeneratedCover`). **This one is front end.**

Run `npm ci` once in `.worktrees/backend/Frontend`, and read `Frontend/AGENTS.md` first.

**Spec:** `docs/plans/afterglow-merge/DESIGN.md` §5.8 (Recap), §4 Finale (the share-card button) and §6 Settings (the Find art link). The Stage 5 section of `README.md` too.

**Other agents:**
- **agy-a** owns `pages/FinishedShow.tsx` (the finale), `pages/LibraryPage.tsx` and `pages/show/*`.
- **agy-c** owns the Journal, `/me` (`pages/MePage.tsx` or similar), the top bar and `pages/SettingsPage.tsx`.

So:
- Put your Recap route in `routes.tsx` with a one-line change; expect a trivial merge.
- Don't edit `SettingsPage.tsx`. The *Find art* link from Settings is one line the orchestrator adds when merging. Your page lives at `/settings/find-art`.
- Don't wire the finale's *Save and make a share card*. Export a function it can call, and the orchestrator hands the wiring to agy-a.
- No e2e in this task (agy-c holds the slot). List the e2e flows you'd add, and the orchestrator schedules them.

## Commits

1. **`feat(api): recap client and types`**
   - `api.recap.get(year)` and the types, matching your own JSON exactly.
2. **`feat(recap): story slides`**
   - Slide selection in `data/recap.ts` as a pure, tested function `recapSlides(recap) => Slide[]`.
     - The six slides: Year in numbers, Line, Scene, Character moment, Character, Show.
     - A slide with no data is dropped.
     - A `thin` year keeps only the slides that have data (2–3), never blanks.
     - A year with nothing at all gives zero slides, and the page shows the calm "Nothing logged in <year> yet" screen with *Back to Me*.
3. **`feat(recap): Recap page`**
   - `/me/recap/:year` per spec §5.8:
     - Full-viewport story, with a 440–520 px column on desktop over a `TintedHero` full backdrop (no bottom border) using the current slide's show tint. Year in numbers uses the neutral default.
     - The segmented progress track.
     - ← / → keys and 50 px buttons, swipe on touch, Esc back to `/me`.
     - `safe-area-inset` padding.
   - The slide visuals: subtitle frame for a line, scene frame, portrait, cover or `GeneratedCover`, and the numbers.
4. **`feat(share): draw a card to PNG`**
   - `ui/shareCard.ts` draws a slide or a finale to a 1080×1920 canvas: background colour from the tint, image, text in the display font, AnimeLog mark.
   - It returns a `Blob`, which is then shared with `navigator.share({files})` when available, else downloaded.
   - Wait for the fonts with `document.fonts.ready` before drawing.
   - Load images with `crossOrigin='anonymous'` through the existing Cloudinary sizing, and fall back to the generated cover when an image taints the canvas.
   - Put layout maths (text wrapping, fitting) in pure, tested functions.
   - Wire *Share this card* on the Recap.
   - Export `shareFinaleCard(input)` for the finale.
5. **`feat(settings): Find art`**
   - `/settings/find-art`:
     - List shows with no cover and characters with no portrait.
     - For each, look it up through the existing `/api/lookup/` client, one request at a time, about one a second, with a visible *Pause*.
     - Show the match next to the item, with *Use this* and *Skip*.
     - *Use this* copies the image through `/api/images/import-url/` and sets it as the cover or portrait, with the existing calls.
     - Nothing is set without your click.
   - The queue logic is a pure, tested function (order, pacing, skip, pause).

**Checks:** `npm run typecheck && npm run lint && npm test` on every commit, `npm run build` before the last.
