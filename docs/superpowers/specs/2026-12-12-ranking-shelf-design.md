# Rankings: drag from a shelf, and full-width pages

Date: 2026-12-12 · Status: approved approach (A); this doc waits for approval

## Why

The user, on the current Characters and Favorites rankings:
- The pages stop at a 1180px column, leaving the rest of the screen empty ("I hate it when it has a max width").
- Dragging doesn't work. Only a small grip at the left edge starts a drag, the rows don't make room, and nothing can be dragged in from *Not ranked yet*.
- Placing is bad: *Place* puts a dashed "Place X here" box between every row, which is cluttered and hard to choose from.

## Goals

1. Every page uses the window's width. Margins scale with the window, and long paragraphs (notes, Journal text, a moment's why) keep a readable line length (about 70 characters).
2. **Placing = dragging a card from a shelf.** *Not ranked yet* becomes a shelf column beside the ranking. Drag a shelf card into the ranking: the rows open a gap where it will land, and the gap shows the place it will take ("#3"). Drop it to rank it there.
3. **Reordering = dragging the card itself,** not a grip, with a mouse, a finger or a pen. The card lifts (slightly bigger, with a shadow) and follows the pointer. The other rows slide out of its way. On drop the card settles into the gap. Near the top or bottom edge, the page scrolls.
4. **No-drag paths stay explicit:**
   - every shelf card has *Add to the end*
   - every ranked row keeps ↑ / ↓
   - keyboard: focus a card, press Space to pick it up, ↑ / ↓ to move the gap, Space or Enter to drop, Esc to cancel; screen readers hear "Picked up X, place 3 of 7"
5. It works the same in every view: All-time, by show, by genre, and your lists. In a list, the shelf holds what isn't in the list yet, and adding to it replaces today's *Add to <list>* section.

## Non-goals

- No "which do you like more?" comparisons. The user rejected those in the first Moments prototype.
- No typing a number to place something (approach B, not picked).
- Dragging a ranked card back to the shelf does **not** unrank it, because unranking isn't undoable today. Taking something off stays with the ranking's own controls.
  - *Changed 2026-12-16:* taking something off a ranking is undoable now (Stage 7), so a ranked row let go over the shelf does come off, with *Undo*, and every row has a `×` for the same. See `docs/plans/afterglow-merge/DESIGN.md` (Rankings).
- No backend change: `place` (before / after / index within a view) and `move` already cover every drop.

## Approaches considered

- **A. Drag from a shelf (picked by the user).** A shelf column next to the ranking, dragging in with the rows opening up, plus *Add to the end*. It uses the freed width and makes placing a single motion.
- **B. Type its place.** Each shelf card gets a "#__" box. Fast for long lists, but you have to pick a number before you've seen where it sits. Not picked.
- **C. Comparisons.** Ruled out (see Non-goals).

## Layout

```
Desktop, ≥ 1200px wide
┌ views ──────┬ All-time ─────────────────────────────┬ Not ranked yet (5) ──┐
│ All-time    │ 1 [ES] Erwin Smith   Attack on Titan  │ [RO] Rintaro Okabe   │
│ By show     │ ┄┄┄┄┄┄┄┄┄┄┄┄┄ #2 ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │   Add to the end     │
│ By genre    │ 2 [KM] Kurisu Makise  Steins;Gate     │ [TS] Thors           │
│ Your lists  │ 3 [HH] Himmel the Hero  Frieren       │   Add to the end     │
└─────────────┴───────────────────────────────────────┴──────────────────────┘
```

- **The shelf** is a sticky column that scrolls on its own when it's long, with a count in its heading. Its cards are compact: picture, name, show, *Add to the end*.
- **Between 820 and 1200px:** the views list becomes a row of tabs above the board, and the shelf stays beside the ranking.
- **On a phone:** the shelf is a horizontal strip of cards above the ranking. Long-press a card to drag it down into the list. *Add to the end* stays on each card.
- **Empty ranking:** the ranking area is a large drop zone, "Drag something here, or use Add to the end."
- **Empty shelf:** "Everything here is ranked."

## Feel

- Rows move with transforms animated over the motion token, so React doesn't re-render on every pointer move.
- The gap is the height of the dragged card.
- The lifted card has a shadow (`--shade-pop`) and grows about 2%.
- Drops are optimistic: the order changes at once and the server answer confirms it. On an error the order snaps back with a toast.
- `prefers-reduced-motion`: there's no sliding or settling, the gap simply appears, and the lifted card has no scale.

## Constraints

- Front end only, in `ui/RankingList.tsx`, `rankings/RankingBoard.tsx` and their CSS. The pointer-drag logic goes in a hook with tests (for example `ui/useReorderDrag.ts`), since the pure hit-testing and index maths can be tested without a browser.
- Remove the old `PlaceSlot` / *Place* / *Choose a slot* mode, and native HTML5 drag-and-drop. Use one pointer-events path.
- Width: replace `--content` as a cap with fluid gutters (`clamp`). Add a `--measure` token for prose and apply it where text runs long. Check the Library and Gallery grids, which gain columns.
- Accessibility:
  - axe passes in both themes
  - the drag is announced through a live region
  - ↑ / ↓ buttons stay
  - targets are at least 44px on touch
- Update the e2e tests: placing from the shelf, dragging with a mouse and with a finger, the keyboard pick-up, *Add to the end*. Then new visual baselines.

## Left to the builder

The exact shelf card size, the column widths at each breakpoint, the auto-scroll speed, and the copy for the live-region announcements.
