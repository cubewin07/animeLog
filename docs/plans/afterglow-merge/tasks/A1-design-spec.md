# A1: Lock the design (Stage 0)

**Worktree:** `.worktrees/design` · **Branch:** `afterglow/a1-design-spec` · **Docs only, no app code.**

Turn the draft (`docs/plans/afterglow-merge/design/*.dc.html`) into the spec the code follows. Read the Moments spec first (`docs/plans/moments-redesign/DESIGN.md`, `docs/plans/moments-redesign/design/tokens.css`). The new spec says what changes; anything it doesn't mention stays as in the Moments spec.

## Deliverables

1. `docs/plans/afterglow-merge/design/tokens.css`: a copy of the Moments tokens with these changes, plus the contrast ratio in a comment beside each text colour (compute it):
   - **Dark values become Afterglow graphite:**

     | Token | Value |
     |-------|-------|
     | `--bg` | `#0E0F12` |
     | `--paper` | `#17181C` |
     | `--hold` | `#23252A` |
     | `--rule` | `#2A2C33` |
     | `--rule-2` | `#43474F` |
     | `--field` | `#6A6E77` |
     | `--ink` | `#ECE9E2` |
     | `--ink-2` | `#A29E95` |
     | `--red` | `#FF6D60` |
     | `--blue` | `#8CB0EC` |
     | `--ochre` | `#E5A955` |
     | `--on-accent` | `#111214` |

     Light stays as it is.
   - **Status tokens** (correction to the draft): the draft coloured status dots with the kind colours, which breaks "each pencil colour means one thing". Status is a **shape** plus a word, with one accent:

     | Status | Shape and colour |
     |--------|------------------|
     | Watching | Filled `--st-watching` (teal: dark `#4FD1B5`, light `#1F7A66`) |
     | Finished | Filled `--ink-2` |
     | Plan to watch | Hollow ring `--ink-2` |
     | On hold | Half-filled `--ink-2` |
     | Dropped | Dashed ring `--ink-2` |

   - **Tint hooks** (set per show on a container, never globally): `--tint`, `--tint-glow`, `--cover-bg`, `--cover-ink`. They have defaults so components render without a show.
2. `docs/plans/afterglow-merge/DESIGN.md`: the merged spec, with these sections:
   - **Principles.** Moments' five principles, plus "The show brings the colour": large colour comes only from a show's tint; kind colours are labels and card edges.
   - **Tint:**
     - Where a show's base colour comes from: the cover's average, else a hash of its title.
     - How the four tokens are derived:
       - `--cover-bg`: lightness clamped to 24–34 %.
       - `--cover-ink`: `#F4F1EA`, at least 4.5:1 on any `--cover-bg`.
       - `--tint`: lightness 70 % in dark, 38 % in light; used for fills, never text.
       - `--tint-glow`: base colour at alpha .30 → .06 in dark and .34 → .08 in light, top to bottom.
     - Where the glow is allowed: the Watching now card, the show hero, the finale, the Recap and Journal read mode. Nowhere else.
     - What a character page uses: its show's tint.
   - **Generated cover:** `--cover-bg`, the `japanese_title` set vertically top-right in the display font (the English title at the bottom when there's no Japanese title), and a soft top-to-bottom shade. Used wherever a show has no cover.
   - **Components:**
     - `StatusDot`
     - `TintedHero`
     - `EpisodeLoggedBar`: states are just logged, scored, thought saved, undone, and last episode (opens the finale). It's keyboard-reachable, doesn't block the page, and stays until you dismiss it or log the next episode.
     - `EpisodeMap`: lit = watched (`--tint`), dot = has moments (`--red`), ring = has a note (`--ochre`), unwatched = `--hold`. A tile is at least 44 px.
     - The finale layout
     - ⌘K's *Actions* group
     - The level chip
   - **Screens**, one subsection each, from the draft: Watching, Watch session, Show page (with the season switcher and Rewatches tab), Finale, Library and Add a show, Journal and read mode, Me, Recap, ⌘K. For each:
     - layout
     - what's tinted
     - the phone layout at 390 px
     - empty, loading and error states
   - **Screens the draft skipped:** Characters, Character page, Gallery, Favorites, the moment editor, the image viewer, the episode dialog, Settings. Say how each takes the new look: token swap, plus where tint applies, plus the Settings *Show XP and streak* switch.
   - **Interaction:** S / L / C on every page (show from the route, else the latest Watching show; ignored while typing or in a dialog; the clock version inside a session), and the ⌘K actions list.
   - **Decisions** (record them, already settled by the orchestrator):
     - The theme keeps following the system (D6), with Dark as a choice.
     - The place stays **Favorites**.
     - The finale shows no XP (M7).
3. Update `docs/plans/afterglow-merge/README.md`: replace "Open until Stage 0" with those three decisions.

## Commits (one each)

1. `docs(design): afterglow tokens`
2. `docs(design): principles, tint and generated covers`
3. `docs(design): components`
4. `docs(design): screens from the draft`
5. `docs(design): screens the draft skipped, interaction and decisions`
6. `docs(plan): settle stage 0 decisions`

Copy rules carry over: sentence case, no exclamation marks, no emoji, buttons are a verb and an object.
