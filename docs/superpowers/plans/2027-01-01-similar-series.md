# Similar Series Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Similar series" section on the show Overview with up to 6 shows from your library.

**Architecture:** A pure ranking function over the `/api/series/` list the page already loads, and one section component. No backend change.

**Tech Stack:** React, TypeScript, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2027-01-01-similar-series-design.md`

## Global Constraints

- No new dependency, no page max-width, no icon library.
- Loading, empty and error states; spoken names contain the visible words.
- Base: PR #43 (`feat/life-context`).

## Review Focus

- A show with no genres: a way to add them, not an empty gap (Task 2).
- A library with nothing in common: a plain sentence (Task 2).
- Equal matches whose genres load in another order: still a tie (Task 1).
- Long titles on a phone: no sideways scrolling (Task 2).
- Shows without a cover: the generated cover (Task 2).

### Task 1: Ranking

**Files:** Create `Frontend/src/redesign/data/similar.ts`, `similar.test.ts`; modify `api/types.ts` (`studios?: Genre[]` on `Season` and `Movie`, which the API already sends).

**Interfaces:** Produces `similarShows(series: Series, library: Series[], limit = 6): { series: Series; shared: Genre[] }[]`

- [ ] Write failing tests: rarer genre wins; ties by studio, finished, score, title; leaves out itself, planned-only, release-less and unrelated shows; genre order does not break a tie; shared genres rarest first; limit; no genres gives `[]`.
- [ ] Run `npx vitest run src/redesign/data/similar.test.ts`: fails, then implement, then passes.

### Task 2: Section

**Files:** Create `Frontend/src/redesign/pages/show/SimilarShows.tsx`, `similarShows.css`, `Frontend/e2e/similar.e2e.ts`; modify `ShowOverview.tsx` (after `<Characters>`), `docs/plans/afterglow-merge/DESIGN.md`.

**Interfaces:** Consumes `similarShows`. Produces `SimilarShows({ series }: { series: Series })`.

- [ ] Write failing e2e tests: covers in order with shared genres and a click that opens the show; planned show absent; no genres → add them in Edit show → matches appear; nothing in common → sentence; no sideways scroll at 390px.
- [ ] Run `npx playwright test --project=flows similar`: fails, then implement, then passes.
- [ ] Run typecheck, lint, unit, build and the full e2e flows; look at 1440 and 390, light and dark; update the affected visual snapshots after looking at them.
