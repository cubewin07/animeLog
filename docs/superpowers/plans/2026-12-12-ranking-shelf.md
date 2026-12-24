# Rankings shelf and full-width pages: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pages use the full window width, and rankings are placed and reordered by dragging whole cards, including from a *Not ranked yet* shelf beside the ranking.

**Architecture:**
- The pure maths (which gap the pointer is over, the optimistic order, announcement text) lives in `ui/reorder.ts` with unit tests.
- One pointer-events hook, `ui/useRankDrag.ts`, drives mouse, touch, pen and keyboard drags for both the ranking rows and the shelf cards. `RankingBoard` owns it.
- Rows move with CSS transforms. Drops call the existing `ranking.place(target, { index })`, which the backend already supports in every view.

**Tech stack:** React 19 + TypeScript (strict), Vite, Vitest, Playwright + axe. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-12-ranking-shelf-design.md`

All paths below are under `Frontend/src/redesign/` unless they start with `Frontend/` or `docs/`.

## Global constraints

- Front end only. No backend change.
- Use the tokens; never a raw colour or size that has one (`Frontend/AGENTS.md`). The motion token is `--base` with `--ease`; the lifted shadow is `--shade-pop`.
- `prefers-reduced-motion: reduce` turns off sliding, settling and the lift scale.
- Touch targets are at least `--target` (44px). Axe (WCAG 2.2 AA) passes in light and dark.
- A button's spoken name contains its visible words (WCAG 2.5.3).
- Copy is exactly: *Not ranked yet*, *Add to the end*, *Everything here is ranked.*, *Drag something here, or use Add to the end.*
- Remove `PlaceSlot`, the *Place* / *Choose a slot* mode, and the native HTML5 `draggable` / `onDrag*` code. Use one pointer-events path.
- Dragging a ranked card back to the shelf does nothing; it does not unrank.
- Commit after each task to `design/afterglow-merge` (PR #33). Messages are conventional, ending with the attribution line.

## Review focus

1. **A tap or click on a card isn't a drag.** Mouse and pen start a drag only after 6px of movement; touch only after a 250ms press. Before that, buttons inside the card (↑ / ↓ / × / *Add to the end*) still work and the page still scrolls. Test: `startsDrag` in Task 2.
2. **Dropping in the same spot changes nothing**, with no request. Test: `samePlace` in Task 2; `useRankDrag` skips `onDrop`.
3. **A drop that fails puts the old order back** and shows the error as a toast. Test in Task 5.
4. **A view with one or zero ranked items can still be dropped into.** Test: `gapIndexAt` with `[]` returns 0 (Task 2), plus the e2e "drag the first one in" test (Task 7).
5. **The page scrolls while a card is dragged near the edge, without the gap going wrong.** Row positions are measured in page coordinates (rect plus `scrollY`) so the gap stays right after scrolling. Test: `gapIndexAt` with scroll offsets (Task 2).

---

### Task 1: Full-width pages

**Files:**
- Modify: `styles/tokens.css` (and the copy in `docs/plans/afterglow-merge/design/tokens.css`)
- Modify: `styles/base.css:132-136`
- Modify: `pages/show/show.css:3-7`, `pages/finished.css:8`, `shell/shell.css:153`
- Modify: the CSS behind long prose: `pages/journal.css`, `pages/show/show.css`, `pages/characters/characters.css`, and `.quote` in `styles/base.css`

- [ ] **Step 1:** In `tokens.css`, delete `--content` and set `--gutter: clamp(16px, 4vw, 72px)`. Add `--measure: 70ch; /* longest comfortable line of prose */`. Mirror both in the design copy.
- [ ] **Step 2:** Remove every `max-width: var(--content)`. Keep `margin: 0 auto` off and the padding on `--gutter`. Run `grep -rn "var(--content)" src`. Expected: no matches.
- [ ] **Step 3:** Put `max-width: var(--measure)` on long-prose elements only: the Journal entry text, `.quote`, a show's note in *What it left me with*, the why on a character page, and the Then → Now note text. Headings, grids, rankings and heroes stay full width.
- [ ] **Step 4:** Run `npm run typecheck && npm run lint && npm test`. Expected: all pass.
- [ ] **Step 5:** Screenshot `/`, `/library`, `/show/1`, `/journal` and `/favorites` at 1440×900 and 2048×1152 on a copy of the journal (scratch settings, never the real DB). Check that the Library and Gallery grids gain columns, the prose stops at about 70 characters, and nothing stretches oddly (for example the Watching card's buttons).
- [ ] **Step 6:** Commit: `feat(layout): pages use the full width; prose keeps a readable measure`.

### Task 2: Pure drag maths

**Files:**
- Create: `ui/reorder.ts`, `ui/reorder.test.ts`

**Interfaces, produced:**
- `type RowBox = { top: number; height: number }`: page coordinates, so `rect.top + scrollY`.
- `gapIndexAt(pointerY: number, rows: RowBox[]): number` returns the insertion index from 0 to `rows.length`. `rows` excludes the dragged row. The pointer goes before the first row whose midpoint is below it.
- `samePlace(fromIndex: number | null, gap: number): boolean` is true when `fromIndex` isn't null and `gap === fromIndex`, because `rows` already excludes the dragged row.
- `startsDrag(kind: 'mouse' | 'pen' | 'touch', moved: number, heldMs: number): boolean` is `moved >= 6` for mouse or pen, and `heldMs >= 250 && moved < 10` for touch.
- `moveInto<T>(list: T[], item: T, gap: number, same: (a: T, b: T) => boolean): T[]` returns a new array: `item` is removed if present, then inserted at `gap`.
- `announce(kind: 'pick' | 'move' | 'drop' | 'cancel', title: string, place: number, total: number): string` returns exactly:
  - pick: `Picked up {title}. Place {place} of {total}. Use arrow keys, Space to drop, Escape to cancel.`
  - move: `Place {place} of {total}.`
  - drop: `{title} dropped at place {place}.`
  - cancel: `{title} put back.`

- [ ] **Step 1: Write the failing tests**:
  - `gapIndexAt`:
    - `[]` → 0
    - three rows at tops 0/100/200 with height 100: pointer 40 → 0, 160 → 2, 990 → 3
    - the same rows shifted by 500 with the pointer at 640 → 1 (the scroll case)
  - `samePlace(2, 2)` → true, `samePlace(null, 0)` → false
  - `startsDrag`:
    - mouse with 5px → false, mouse with 6px → true
    - touch held 200ms → false, touch held 260ms with 4px → true, touch held 260ms with 12px → false (that's a scroll)
  - `moveInto(['a','b','c'], 'a', 2)` → `['b','c','a']`; `moveInto(['a','b'], 'x', 0)` → `['x','a','b']`
  - each `announce` string, exactly as above
- [ ] **Step 2:** Run `npx vitest run src/redesign/ui/reorder.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement the five functions in `ui/reorder.ts`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(rankings): drag maths: gap under the pointer, same place, drag start, announcements`.

### Task 3: `useRankDrag`, one pointer and keyboard drag

**Files:**
- Create: `ui/useRankDrag.ts`, `ui/rankDrag.css`

**Interfaces:**
- Consumes: everything in Task 2.
- Produces:

```ts
export type DragSource = { from: 'list'; index: number } | { from: 'shelf' };
export interface RankDrag {
  /** Spread onto a draggable card (row or shelf card). */
  cardProps(key: string, target: RankTarget, source: DragSource): {
    'data-drag-key': string; tabIndex: 0; 'aria-roledescription': 'draggable card';
    onPointerDown: (e: React.PointerEvent) => void; onKeyDown: (e: React.KeyboardEvent) => void;
  };
  /** Put on the <ol> of ranked rows; rows inside carry data-drag-key. */
  listRef: (el: HTMLOListElement | null) => void;
  /** The key being dragged and the current gap, for row classes and the "#N" gap label. */
  state: { key: string; gap: number; source: DragSource } | null;
  /** Rendered once by the board: the floating lifted card plus the aria-live region. */
  overlay: ReactNode;
}
export function useRankDrag(opts: {
  total: number;                       // ranked rows in this view
  onDrop: (target: RankTarget, gap: number) => void;
  renderLifted: (target: RankTarget) => ReactNode;
  disabled?: boolean;
}): RankDrag;
```

- [ ] **Step 1: Pointer drags.**
  - On `pointerdown`, ignore it when it comes from a `button`, `a` or `input`, or when the hook is `disabled`. Otherwise record the start point, time and pointer kind.
  - Begin the drag once `startsDrag` says so. Then call `setPointerCapture`, measure the rows (page coordinates, excluding the dragged row) and record the dragged card's height.
  - On `pointermove`, move the overlay card with `transform: translate3d(...)` through a ref (no React state per move). Update `gap` only when `gapIndexAt` changes.
  - Auto-scroll with `requestAnimationFrame` while the pointer is within 72px of the viewport edge, at most 18px per frame scaled by closeness.
  - On `pointerup`, call `onDrop(target, gap)` unless `samePlace` is true, then clear. `pointercancel` and Escape cancel.
  - While a touch drag is armed, call `preventDefault` on `touchmove` so the page doesn't scroll under the finger.
- [ ] **Step 2: Keyboard drags.**
  - On the focused card, Space picks it up: the gap starts at its own index, or at `total` for a shelf card. Announce `pick`.
  - ↑ / ↓ moves the gap by one, clamped to 0..`total`, and announces `move`.
  - Space or Enter drops (with the same `samePlace` rule) and announces `drop`. Escape cancels and announces `cancel`.
  - The `overlay` holds a `role="status" aria-live="assertive"` region that is visually hidden.
- [ ] **Step 3: `rankDrag.css`.**
  - The lifted card: `position: fixed; pointer-events: none; box-shadow: var(--shade-pop); scale: 1.02`.
  - The page gets `cursor: grabbing` during a drag.
  - Reduced motion: no scale.
- [ ] **Step 4:** Run `npm run typecheck && npm run lint && npm test`. Expected: all pass. The hook's behaviour is covered by the e2e tests in Task 7.
- [ ] **Step 5:** Commit: `feat(rankings): useRankDrag, one drag for mouse, finger, pen and keyboard`.

### Task 4: Ranking rows are the draggable cards

**Files:**
- Modify: `ui/RankingList.tsx` and `ui/ranking.css`
- Modify: `pages/FinishedShow.tsx` (it uses the props being removed; it's fully redone in Task 6)

**Interfaces:**
- Consumes: `RankDrag` from Task 3.
- `RankingList` props become `{ entries, variant?, drag?: RankDrag, onMove, onRemove?, detail?, busy?, isSlice? }`. Remove `placing`, `onPlaceAt`, `onDrop` and the `DropPlace` export. Keep exporting `keyOf` and `RankingEntry`. `halfOf` goes, because `gapIndexAt` replaces it.

- [ ] **Step 1:** Delete `PlaceSlot`, `rowAt`, `scrollNearEdge`, `isMouse`, `nativeDrag`, the grip `<span className="rank-handle">` and every `onDrag*` handler. Delete `GripIcon` from `ui/icons.tsx` if nothing else uses it.
- [ ] **Step 2:** Each `<li>` spreads `drag.cardProps(key, target, { from: 'list', index })` when `drag` is given. The `<ol>` takes `drag.listRef`.
- [ ] **Step 3: Rows slide with CSS.** While `drag.state` is set, give each row a `--shift`:
  - if the dragged row comes from the list, rows between its old index and the gap shift by ∓ the card height
  - for a shelf card, rows at or after the gap shift down by the card height

  Use `transform: translateY(var(--shift))` with `transition: transform var(--base) var(--ease)`. The dragged row keeps its space with `opacity: 0.25`. Draw the gap label `#{gap + 1}` as a thin accent line at the gap's position. Reduced motion: no transition.
- [ ] **Step 4:** `FinishedShow.tsx` passes no `drag` for now, only ↑ / ↓.
- [ ] **Step 5:** Run `npm run typecheck && npm run lint && npm test`. Expected: all pass. Fix `ui/ranking.test.ts` if it tested `halfOf`: move those cases to `reorder.test.ts`.
- [ ] **Step 6:** Commit: `feat(rankings): drag a whole row, rows slide aside; slots and the grip removed`.

### Task 5: The shelf, the board layout and optimistic drops

**Files:**
- Create: `rankings/Shelf.tsx`, `rankings/shelf.css`
- Modify: `rankings/RankingBoard.tsx`, `rankings/board.css`, `data/rankings.ts`; test `data/rankings.test.ts` (create if missing)
- Modify: `ui/RankingList.tsx` to delete `UnrankedList` (the Shelf replaces it)

**Interfaces:**
- `Shelf` props: `{ items: RankTarget[]; drag: RankDrag; onAddToEnd: (t: RankTarget) => void; busy?: boolean; title?: string /* default "Not ranked yet" */ }`.
- `Shelf` renders `<section aria-labelledby>` with `<h2>{title} <span class="num">{n}</span></h2>`, then a `<ul>` of cards: the thumb (reuse `Thumb`, exported from `RankingList.tsx`), name, show, and an *Add to the end* button whose spoken name is `Add {title} to the end`.
- `useRanking(...).place` becomes optimistic. Before the request, `setData(path, optimisticView(view, target, index))`. On error, `setData(path, previous)` and `toast(describeError(err))`.
- `optimisticView(view: Ranking, target: RankTarget, index: number): Ranking` is exported from `data/rankings.ts`. It uses `moveInto` on `entries` (renumbering `rank` 1..n) and removes the target from `unranked`.

- [ ] **Step 1: Failing tests for `optimisticView`:**
  - moving a ranked entry from 0 to 2 renumbers the ranks to 1,2,3
  - a shelf item placed at 1 leaves `unranked`, and `entries` gains one
  - an index past the end clamps to the end
- [ ] **Step 2:** Run `npx vitest run src/redesign/data/rankings.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `optimisticView` and the optimistic `place`, with revert and toast. `useRanking` needs `useToast`. The hook is used inside `ToastProvider`, so this is safe.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Board.** `RankingBoard` creates `useRankDrag({ total: view.entries.length, onDrop: (t, gap) => drop(t, gap), renderLifted })`, where `drop` does the following:
  - in a list view, when `t` isn't a member: `await api.rankLists.addItem(list.id, t)`, then `ranking.place(t, { index: gap })`
  - otherwise: `ranking.place(t, { index: gap })`

  *Add to the end* calls the same `drop` with `gap = view.entries.length`. In a list view, the shelf's items are what `AddToList` computes today (everything of this kind not in the list), with the heading `Add to {list.name}`. Delete `AddToList`, the `placing` state and the *Placing X. Choose a slot.* line.
- [ ] **Step 6: Layout in `board.css`.**
  - `≥ 1200px`: `grid-template-columns: 220px minmax(0, 1fr) minmax(280px, 340px)`. The shelf is `position: sticky; top: calc(var(--topbar) + var(--space-4)); max-height: calc(100vh - var(--topbar) - var(--space-6)); overflow: auto`.
  - `820–1199px`: the views become a horizontally scrolling row above the board, using the same links, and the columns become `minmax(0,1fr) 300px`.
  - `< 820px`: the shelf comes first as a horizontal strip (`overflow-x: auto; scroll-snap-type: x mandatory`) of 132px cards, with the ranking below.
- [ ] **Step 7: Empty states.**
  - No ranked rows: the `<ol>` area is a dashed drop zone (min-height 160px) with *Drag something here, or use Add to the end.*, and it still takes `listRef`, so a gap of 0 works.
  - Empty shelf: *Everything here is ranked.*
- [ ] **Step 8:** Run `npm run typecheck && npm run lint && npm test`. Expected: all pass.
- [ ] **Step 9:** On the journal copy, click through `/favorites` and `/characters` at 1440 and 390 in light and dark:
  - drag a shelf card in
  - reorder
  - *Add to the end*
  - the keyboard pick-up
  - a list view: drag in adds it to the list
  - a genre view

  Screenshot the results.
- [ ] **Step 10:** Commit: `feat(rankings): Not ranked yet becomes a shelf you drag from; optimistic drops`.

### Task 6: The finale uses the shelf

**Files:**
- Modify: `pages/FinishedShow.tsx` (and `pages/finished.css` if needed)

- [ ] **Step 1:** While the finished show is unranked, render `Shelf` with that one show (`title="Where does it go?"`) above the `RankingList`, and wire `useRankDrag` and `drop` as in Task 5. Remove `placingOpen` and `onPlaceAt`. Once the show is placed, the shelf disappears because its items are empty, so render nothing in that case, not the empty copy.
- [ ] **Step 2:** Run `npm run typecheck && npm run lint && npm test`. Expected: all pass.
- [ ] **Step 3:** Commit: `feat(finale): drag the finished show into your ranking`.

### Task 7: End-to-end tests, accessibility, baselines and docs

**Files:**
- Modify: `Frontend/e2e/ranking.e2e.ts`, `Frontend/e2e/watch.e2e.ts` (the finale test if it used *Place … here*), `Frontend/e2e/accessibility.e2e.ts` (no new page; check it still visits Favorites and Characters)
- Modify: `Frontend/AGENTS.md` (building blocks: `useRankDrag`, `Shelf`, *no slots*), `docs/plans/afterglow-merge/DESIGN.md` §6 (rankings), `docs/plans/afterglow-merge/PROGRESS.md` (polish section)
- Update: `Frontend/e2e/visual.e2e.ts-snapshots/*`

- [ ] **Step 1: Rewrite `ranking.e2e.ts`** with these tests (helpers stay as they are; drags use `page.mouse` steps of at least 8 moves, since the 6px threshold must be crossed):
  - `drag a show from the shelf into place #2`: after `['Frieren','Mushishi','Ping Pong']`, drag the *Vinland Saga* shelf card to the lower half of row 1 → `['Frieren','Vinland Saga','Mushishi','Ping Pong']`.
  - `Add to the end`: press `Add Vinland Saga to the end` → it's last.
  - `drag a row with the mouse`: row 0 dropped below row 2 → `['Mushishi','Ping Pong','Frieren']`.
  - `pick up with the keyboard`: focus row 2, press Space, ArrowUp, ArrowUp, Space → `['Ping Pong','Frieren','Mushishi']`, and the status region says `Ping Pong dropped at place 1.`.
  - `a click on ↑ is not a drag`: press `Move Mushishi up` → `['Mushishi','Frieren','Ping Pong']`.
  - `drag the first one in`: with no ranked shows, drag a shelf card onto the drop zone → it's #1.
  - phone: `drag a row with a finger` (CDP touch, held 300ms before moving) and `long-press a shelf card and drag it in`.
- [ ] **Step 2:** Run `cd Frontend && npx playwright test --project=flows`. Expected: everything passes, including axe in both themes.
- [ ] **Step 3:** Run `npx playwright test --project=visual`, look at every diff, then `npm run e2e:update-visual`. Commit the snapshots only after looking.
- [ ] **Step 4:** Update the docs listed above (the shelf, dragging, no slots, full width and `--measure`).
- [ ] **Step 5:** Run `npm run build`. Expected: success.
- [ ] **Step 6:** Commit, in this order:
  1. `test(e2e): drag from the shelf, keyboard pick-up, Add to the end`
  2. `test(visual): full-width pages and the shelf`
  3. `docs: rankings shelf and full-width pages`

  Then push.
