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

## Polish pass (2026-12-12)

The user asked for more polish to the UI and workflow, committed in phases on this branch (PR #33):

1. **No empty picture boxes.** `GeneratedPortrait` stands in for a missing character portrait everywhere. The watch session gets a generated cover, and compact generated covers show one glyph instead of a clipped title.
2. **Show page and shell.** One cover action (*Choose a cover*, then *Change cover*). *All-time* and *My ranking* show only once the show or character is placed. Dates read like words, the seasons list shows `10/10` or *No score*, the Rewatches band links to *All rewatches* and the logged bar has a visible *Score* label. On a phone the hero cover is 140px wide and the bottom tabs are six equal slots. The level chip no longer runs into its streak text.
3. **Watch flow.** After *Finish episode* the page offers *Watch episode N+1 with clock* and *Back to Watching* instead of ending there.
4. A `<p>` inside a `<p>` in the Rewatches empty state, and new phone visual baselines.

5. **Full width and the ranking shelf** (asked: "I hate it when it has a max width", dragging didn't work, choosing a slot was messy). Spec `docs/superpowers/specs/2026-12-12-ranking-shelf-design.md`, plan `docs/superpowers/plans/2026-12-12-ranking-shelf.md`. Pages lost the 1180px cap (prose keeps `--measure`). *Not ranked yet* became a shelf you drag from into the ranking (or *Add to the end*); the whole row drags with mouse, finger (long press), pen and keyboard, rows slide aside, drops are optimistic. The *Place here* slots, the grip and `UnrankedList` are gone; the finale drags the finished show in from a one-card shelf.

6. **Lost from `main`, brought back.** Character page: *Edit character* (name, why they matter) and *Delete character* with Undo. Episode dialog: *Write a thought* / *Edit thought* / *Delete thought* for any episode, with Undo in the dialog and the toast; deleting an episode thought is undoable on the backend.
7. **Page-by-page detail.** Episode tiles carry the thought, the score as n/10 and *Up next* (compact squares on phones). The Watching card says "17 of 28 watched · 11 to go" and shows your last thought when wide. Anime ranking rows read "9/10 · Drama · 24 episodes". Me shows 52 weeks on wide screens, and the heatmap no longer repeats a day where daylight saving ends.

8. **Delete an image, and type.** The image viewer deletes an image for good after a warning that names what uses it (asked for: no undo for images). Display type is fluid from phone to desktop; meta lines keep short parts together (DESIGN.md §3).

Not brought back on purpose: the MyAnimeList list import (the JSON backup import covers it; the old `/api/import/mal/` endpoint calls a Jikan list API that no longer answers). Still not in the redesign: single-episode rewatches, the global Rewatches page, studio display and studio/genre filters in the Library, and the shareable lesson quote card. Books were removed on purpose (D5).

Seen but left alone: Me's activity grid skips `backfilled` events on purpose, so a journal built mostly from imported history looks empty there until new logging fills it in.

## Polish pass (2026-12-16)

The user asked to go through PR #33 page by page and polish each page and workflow, one commit each on this branch:

1. **Watching.** The logged bar sits under its own card and no longer stretches the card beside it (the grid uses subgrid rows; containment moved to `.cw`, since `container-type` turns subgrid off). Its × no longer covers the title on a phone. A later season says *Season 2* even when it is the only one logged. Generated cover titles size to their cover.
2. **Show.** Overview always has a Characters section with *Add a character*, an unfinished season says when it started, and moment cards inside a show leave out the show's name. The episode map fills even rows of up to 14.
3. **Rankings.** Watching's status shelves were renamed `status-shelf-*`: they shared `.shelf-card` with the ranking shelf and restyled it.
4. **Journal.** Dates under a month read "25 Aug", the kind tabs scroll without a scrollbar on a phone, and the read view's meta line wraps whole.
5. **Me.** Month names over the activity heatmap; on a phone it opens scrolled to the latest weeks.
6. **Find art.** Full width like Settings, with each row's cover or portrait beside what it stands in for.
7. **Watch session and finale.** The session shows your thought on the episode before and which season you're in. The finale's ranking sits beside its shelf only when its own box is wide enough, and the meta line leaves out zero counts. The character page's stats read "1 Line", not "1 Lines".

Then asked: "fix those bugs + enhance the workflow for my ranking". Fixed, one commit each:

8. **This week.** Progress a season or movie is added with is `backfilled` (API and MCP), so it no longer counts as this week's episodes, today's square or the streak. XP still counts it.
9. **⌘K** is the centred dialog of DESIGN §5.9: a field-shaped button in the top bar opens it; Esc clears, then closes; near-full-screen on phones.
10. **Not ranked yet** leaves out shows you haven't started (backend `rankings.unranked`).
11. The Library button reads *+ Add a show*; Watching's card and shelf buttons are 44px.
12. **Ranking workflow** (still drag and shelf: no comparisons, no typed numbers). Every drop says where it landed with *Undo*; the landed row flashes and scrolls into view; `×` on each row, or dragging a ranked row back onto the shelf, takes it off the ranking with *Undo*; Home / End while a card is picked up; shelf cards show the same facts as rows; *Place it* / *Place them* on an unranked show's or character's page opens the ranking on that card.

## Polish pass (2027-01-01)

Every page at 1440×900 and 390×844, light and dark, on top of PR #44:

1. **Everywhere.** The browser tab is named after the page (`ui/usePageTitle`). Meta lines no longer leave a "·" hanging at a line's end (`ui/MetaLine`, replaces `tidyMeta`). A status word shares the baseline of the text beside it. Empty sections sit closer to the button that fills them, and text links have a taller hit area. The top bar is solid: over dark content its grey tabs fell to 4.2:1.
2. **Watching.** Card titles no longer lose the tails of g, j and y. On a narrow card *Open show* steps aside; the cover and title already open the show.
3. **Library, Characters, Gallery.** One filled *+ Add …* button, at the right of the title, also on a phone. No gap under one-line titles; the ring round the chosen show in the Gallery strip is whole.
4. **Show.** A fully watched season offers *Mark finished* (with *Undo*). A finished show without a score says *Score it*; an unfinished one shows no score instead of "—". The Moments tab has the three add buttons. On a phone, galleries are two across and the tab row scrolls to the current tab.
5. **Journal.** Its kind tabs are the same tabs as everywhere else.
6. **Me and Recap.** No half-full XP bar at the top level; numbers have separators. The Recap's first slide, and its share card, list what the year had and leave out zeros; dates are written out; the buttons stay on a phone's screen.
7. **Settings, Find art, Nothing here.** The app name field matches the other fields, with plainer words. Find art says *Waiting* only while it is looking things up. An unknown address offers two ways on.

A second round, at 820×1180 and 1920×1080 too, and in every dialog and a live episode:

8. **Tablets (601–820 px).** The cover sits beside the title on show, character and live-episode pages; Library's search and sort share a row; the gallery has three columns; ranking rows keep their three buttons side by side.
9. **Dialogs.** On a phone the title, fields and buttons share one left edge. The first field no longer floats under a double gap. *Plan to watch* is never cut in the season form. The image viewer shows the small picture at once instead of an empty stage, then one sized for the stage instead of the original.
10. **Me and Recap.** The heatmap fills the width everywhere. Six figures are one row, 3 × 2 or 2 × 3, never with holes. In January the button offers the year that just ended. The Recap's progress marks are 24 px tall to press.
11. **Live episode.** The red mark keeps its shape when the live title squeezes the top bar. S, L and C hints show only where there's likely a keyboard.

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
| [B5 MCP alignment](./tasks/B5-mcp-alignment.md) | agy-b (`wE:p5`) | `afterglow/b5-mcp` | Merged (265 backend tests); synopsis fix by the orchestrator |
