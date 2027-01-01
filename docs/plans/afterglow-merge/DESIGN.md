# AnimeLog design spec: Afterglow merge

- **Values:** [design/tokens.css](./design/tokens.css). Never hard-code a colour, size or font that has a token.
- **Draft canvas:** [design/*.dc.html](./design/canvas.json). Where the draft and this spec differ, this spec and the tokens win.
- **Plan and decisions:** [README.md](./README.md) (M1–M8) and [Moments design spec](../moments-redesign/DESIGN.md).

This spec states what changes from the Moments spec. Anything not mentioned here (typography scale, spacing, dropzones, toasts, motion rules, accessibility checklist, copy rules) stays as in [the Moments spec](../moments-redesign/DESIGN.md).

## 1. Principles

1. **Pictures first, words underneath.** Every show, character and moment has an image slot. Missing show covers use a generated cover (`GeneratedCover`). Missing character portraits and moment image slots remain dashed holders that say what to add ("+ Add a portrait", "+ Add image"), never a grey box.
2. **Show the important thing; reveal the rest when asked.** Cards show the image, the name and one line of context. Metadata appears on hover, behind a tab, or on the detail page.
3. **Explicit, not clever.** Buttons say what they do ("Log episode 15", "Watch episode 15 with clock", "Add a line", "Add to the end"). Nothing guesses from typed syntax. Putting something in order is done by moving it there with your hand (drag) or the keyboard, never by choosing among slots.
4. **One ranking per kind.** Genre, show and custom views are slices of that one order (D2). The UI never asks you to rank the same thing twice.
5. **Paper, graphite and ink.** Moments paper is the light theme; Afterglow graphite is the dark theme. Same layout, hairline rules, and three pencil colours; no glass, no pills, no bouncing. The only surface gradients are image scrims, generated cover shading, and `--tint-glow` in its five allowed places.
6. **The show brings the colour.** Large colour comes only from a show's tint. Kind colours (`--blue` scene, `--red` line, `--ochre` character) stay confined to labels, card edges, editor kind buttons and add-kind buttons; status uses shape, word, and one `--st-watching` accent.
7. **Use the room.** Pages run the full width of the window with `--gutter` sides (`clamp(16px, 4vw, 72px)`); there is no page max-width. Only running prose (quotes, notes, lessons, Journal text) stops at `--measure` (70ch) so its lines stay readable.

## 2. Colour and tint

### Palette and status correction

- **Dark theme becomes Afterglow graphite:** `--bg` `#0e0f12`, `--paper` `#17181c`, `--hold` `#23252a`, `--rule` `#2a2c33`, `--rule-2` `#43474f`, `--field` `#6a6e77`, `--ink` `#ece9e2`, `--ink-2` `#a29e95`, `--red` `#ff6d60`, `--blue` `#8cb0ec`, `--ochre` `#e5a955`, `--on-accent` `#111214`. Light theme values remain identical to the Moments spec.
- **WCAG AA contrast:** `--ink` (15.1:1 light, 15.8:1 dark on `--bg`) and `--ink-2` (4.7:1 light, 7.2:1 dark on `--bg`) pass 4.5:1 on both `--bg` and `--paper`. `--red`, `--blue`, and `--ochre` pass 4.5:1 on `--bg` and `--paper` in both themes, and `--on-accent` passes 5.5:1 or better on all three. `--field` passes 3.2:1 or better.
- **Status tokens (correction to the draft):** The draft coloured status dots with the kind colours (`--red`, `--blue`, `--ochre`), which broke "each pencil colour means one thing". Status is a **shape** plus a word, with one status accent `--st-watching` (`#1f7a66` light, `#4fd1b5` dark). Because `--st-watching` in light mode is 4.49:1 on `--bg` (4.95:1 on `--paper`), it is reserved for the 8–10 px non-text dot (passing 3:1 non-text contrast) and never used for body text on `--bg`.

### Per-show tint tokens

The four tint custom properties (`--tint`, `--tint-glow`, `--cover-bg`, `--cover-ink`) are set inline on a show container element, **never globally on `:root`**. `:root` defines neutral slate defaults so components render cleanly without a show.

- **Where the base colour comes from:** Sample a 1×1 average from the show's chosen cover image through Cloudinary, cached per image URL in memory/storage. When a show has no cover image or sampling fails, derive a deterministic base colour from a hash of the show's title (`hashTint(title)`).
- **How the four tokens are derived:**
  - `--cover-bg`: base hue with calm saturation (25–55%), HSL lightness clamped to **24–34%**. If relative luminance still exceeds `0.155` (which can occur on bright yellow-green hues near 34% HSL lightness), step lightness down until contrast against `--cover-ink` reaches at least **4.5:1**.
  - `--cover-ink`: `#F4F1EA` in both themes, guaranteed at least **4.5:1** on any `--cover-bg`.
  - `--tint`: base hue with HSL lightness **70%** in dark mode and **38%** in light mode. Used for fills only (watched progress ticks, lit episode tiles), never for text.
  - `--tint-glow`: linear gradient top-to-bottom from the base colour at alpha **0.30 → 0.06** (to 70%) in dark mode and **0.34 → 0.08** (to 70%) in light mode, written with `light-dark(rgba(...), rgba(...))` inside the colour stops so switching themes updates without recomputing inline styles.
- **Text readability on tinted surfaces (`clampForText`):** Near the top stop of a 30–34% tint wash, `--ink-2` can dip below 4.5:1 (for example, 3.8:1 in dark mode or 4.0:1 in light mode over a light-blue tint). `clampForText(hex, theme)` clamps the glow base lightness so `--ink` stays readable, and secondary metadata inside tinted hero containers uses `--ink` (differentiated by size and weight) or a contrast-checked colour at **4.5:1** or better on the top stop of `--tint-glow` in both themes.
- **Where the glow is allowed:** Strictly five surfaces:
  1. The **Watching now** card
  2. The **Show hero** (and the **Character page hero**, using its show's tint)
  3. The **Finale**
  4. The **Recap**
  5. **Journal read mode**

  **Nowhere else.** Explicitly, there is no glow on the Watch session screen (overriding the draft's wash on `Session.dc.html`), Library, Characters wall, Gallery, Favorites, Me, Settings, or standard dialogs.
- **Character pages:** Never derive a tint from a character's portrait. A character page uses its parent show's tint tokens.

## 3. Generated cover

`GeneratedCover` renders wherever a show has no cover image: the Watching card, Show hero, Library wall, Up next, Finale, Journal thumbnails, Favorites anime rows, Gallery show picker, and ⌘K show results. It is not used for character portraits, which keep dashed empty holders.

- **Frame:** Fixed `2:3` container (`--ratio-cover`), background `var(--cover-bg)`, `overflow: hidden`, radius matching its slot (`--radius-sm` for thumbnails, `--radius` for wall cards and heroes, `--radius-lg` for the Finale).
- **Shade:** Soft top-to-bottom overlay `linear-gradient(180deg, rgba(255, 255, 255, 0.08), rgba(0, 0, 0, 0) 40%, rgba(0, 0, 0, 0.35))`.
- **Typography (`var(--cover-ink)`, `#F4F1EA`):**
  - When `japanese_title` is set: rendered vertically (`writing-mode: vertical-rl`) top-right in `--font-display`, weight 800, scaled to the slot (40 px Finale, 32 px Show hero, 26 px Watching card, 22 px Library wall, 16 px Up next and compact thumbnails; omitted on tiny swatches under 40 px wide such as 26 px ⌘K icons, where `--cover-bg` and the shade alone act as the swatch). On standalone large covers (such as the Watching card), the English title may sit bottom-left in `--font-ui` 700, 13 px; on Library cards where the title already appears directly below, keep the cover clean with `japanese_title` only.
  - When `japanese_title` is absent: set the English `title` horizontally at the bottom in `--font-ui` 700 (clamped to 2–3 lines) in `var(--cover-ink)`.
- **Accessible name:** `<Show title> cover`, or `aria-hidden="true"` when inside a link or card whose visible heading already names the show.

## 4. Components

Components from [the Moments spec](../moments-redesign/DESIGN.md) not listed below (buttons, tabs, segments, library and character cards, moment cards, ranking rows, dialogs, dropzones, toasts) carry over with the Afterglow tokens.

The top bar keeps the Moments `記` hanko mark and `AnimeLog` wordmark, lists the six places (**Watching · Library · Characters · Gallery · Favorites · Journal**), followed by the search/action trigger, the **level chip**, and the **live-session pill** when an episode clock is running.

### `MetaLine`

Every quiet "A · B · C" line (`ui/MetaLine.tsx`). Short parts stay whole when the line wraps, and a dot never starts or ends a line: it is clipped where the line breaks.

### `StatusDot`

Status is always a **shape** plus its word, never colour alone. The dot is an 8–10 px inline SVG (`aria-hidden="true"`) paired beside the status text:

| Backend `AnimeStatus` | UI label | Shape | Colour token |
|-----------------------|----------|-------|--------------|
| `WATCHING` | Watching | Filled circle | `--st-watching` |
| `COMPLETED` | Finished | Filled circle | `--ink-2` |
| `PLAN_TO_WATCH` | Plan to watch | Hollow ring (1.5 px stroke) | `--ink-2` |
| `ON_HOLD` | On hold | Half-filled circle (left half filled, outer ring) | `--ink-2` |
| `DROPPED` | Dropped | Dashed ring (1.5 px dashed stroke) | `--ink-2` |

`AnimeStatus` values on the frontend remain identical to the Django `TextChoices` (`WATCHING`, `COMPLETED`, `ON_HOLD`, `DROPPED`, `PLAN_TO_WATCH`). Moments' display labels *Not started* and *Paused* update to *Plan to watch* and *On hold*.

### `TintedHero`

A container wrapping any of the five allowed glow surfaces. It resolves `--tint`, `--tint-glow`, `--cover-bg`, and `--cover-ink` from the given `series` (falling back to `:root` defaults when no show is supplied) and applies them as CSS custom properties on that element only.

- **Card variant** (Watching now, Journal read mode): `background: var(--tint-glow), var(--paper); border: 1px solid var(--rule);`
- **Full-width variant** (Show hero, Character hero, Finale, Recap): `background: var(--tint-glow), var(--bg);` (with `border-bottom: 1px solid var(--rule)` on Show and Character heroes).
- **Contrast guard:** Text inside `TintedHero` uses `--ink` (or a contrast-checked colour at 4.5:1 or better on the top stop of `--tint-glow` in both themes) rather than unchecked `--ink-2`.

### `EpisodeLoggedBar`

Replaces `FinishPanel` in `WatchPage` and attaches directly underneath the **Watching now** card after clicking *Log episode N*. Surface is `--paper` with `1px solid var(--rule)` (top border omitted when attached below a Watching card, `--radius-lg` bottom corners).

- **Controls:** status heading (`Episode N logged`), 1–10 score toggle buttons (`aria-pressed`, at least 44×44 px hit area), `One thought (optional)` text input (16 px, saves on blur or Enter), `+ Scene` (`--blue`), `+ Line` (`--red`), `+ Character` (`--ochre`), `Undo` (calls `POST /api/sessions/{id}/unlog/`), and `×` Dismiss (`aria-label="Dismiss"`).
- **Five states:**
  1. **Just logged:** shows `Episode N logged`, unselected 1–10 score buttons, empty thought field, moment buttons, `Undo`, and `Dismiss`.
  2. **Scored:** chosen score button flips to filled `--ink` with `--bg` text (`aria-pressed="true"`) and saves immediately via `PATCH`. Clicking the active score clears it back to null.
  3. **Thought saved:** displays a quiet inline `Saved` status in `--ink-2` (announced via polite live region); the input stays editable to revise.
  4. **Undone:** the bar closes, release progress returns to what it was before the log (not simply minus 1), the episode note that log created is removed, and a polite toast confirms `Episode N unlogged` (`Movie unlogged` for a movie).
  5. **Last episode:** logging the final episode of a season (or finishing a movie) skips the inline bar and opens the **Finale** screen instead.
- **Accessibility and lifecycle:** `role="region"` with `aria-label="Episode N logged"`, keyboard-reachable in natural tab order right after the card or session action, never blocks the rest of the page or traps focus, and stays open until you dismiss it, undo it, or log the next episode.

### `EpisodeMap`

A compact grid of episode `<button>` tiles on the Show page Overview (`grid-template-columns: repeat(auto-fill, minmax(44px, 1fr))`, up to 14 columns on desktop, 6 px gap).

- **Size and type:** every tile is at least **44×44 px** (`min-width: 44px; min-height: 44px`) with centered episode numerals in `font-variant-numeric: tabular-nums`.
- **Visual states (combinable):**
  - **Unwatched:** `--hold` fill, `--ink-on-hold` numeral.
  - **Lit (watched):** `--tint` fill, numeral in `--on-accent` (with a luminance guard in light mode so bright hues fall back to `--ink` and stay at 4.5:1 or better).
  - **Dot (has moments):** 6 px `--red` circle at top-right (`4 px` inset).
  - **Ring (has a note):** `inset 0 0 0 2px var(--ochre)` inner border.
- **Legend:** shown right-aligned in the section header: `Lit: watched · dot: has moments · ring: has a note`.
- **Accessible name (WCAG 2.5.3):** visible number plus visually-hidden context (e.g. `Episode 16, has a note, has moments` or `Episode 20, not watched yet`). Clicking any tile opens `EpisodeDialog` for that episode.

### Finale layout

Full-screen `TintedHero` page (replaces the `FinishedShow` dialog) shown when logging or finishing the last episode of a season or finishing a movie.

- **Top strip:** release progress summary (`Season 1 · 28 of 28 episodes`) on the left and a quiet `Later` button (44 px tall) on the right that returns to Watching or the Show page without discarding the logged episode.
- **Main two-column layout (full width, 48 px gap):**
  - **Left column (300 px):** large `2:3` cover (or `GeneratedCover`), `Cover: pick one of your images` label, 4-column thumbnail picker (`aria-pressed`, `2px solid var(--ink)` chosen outline), and an upload slot when no gallery images exist yet.
  - **Right column (`flex: 1 1 520px`):** `You finished` lead-in, display `h1` show title (`clamp(36px, 5vw, 60px)`), metadata summary (`Started <date> · N moments · N lines · N characters`), **Your score** 1–10 button fieldset (all ten scores 1–10, 44×44 px each), **What stayed with you?** textarea (`--font-display` 600, 20 px, `--field` bottom rule), two-column placement row (**Place it all-time** inline `RankingList` with dashed `--red` *Place here* slots on the left, **Add to your lists** checkboxes with 44 px row height and `+ New list` on the right), and a top-ruled action row with primary `Save` and secondary `Save and make a share card` (52 px tall).
- **No XP (M7):** the finale shows no XP earned, level progress, or achievement banners.

### ⌘K *Actions* group

Extends the existing `shell/Search` dialog (`searchModel.ts`) rather than adding a second modal.

- **Surface:** centered dialog (`max-width: 700px`), `--paper` background, `1px solid var(--rule)`, `--shade-pop`, 60 px top input (`Search or run an action`, `Esc` badge), and keyboard footer (`↑ ↓ move · ↵ run or open · On any page: S scene · L line · C character moment`).
- **Group order:** **Actions**, then **Shows and characters** (plus Moments), then **Journal** (renamed from Notes).
- **Logging from ⌘K:** there is no card on screen to hang `EpisodeLoggedBar` from, so *Log <Show> episode <N>* answers with a toast (`Episode N of <Show> logged`) that carries *Undo*.
- **Actions list:** populated contextually for the active show (the show on the current route, else the latest `WATCHING` show) when the input is empty, and filtered by title/action as you type:
  - `Log <Show> episode <N>` (`+`)
  - `Watch <Show> episode <N> with the clock` (`●` `--red`)
  - `Add a scene to <Show>` (`S` `--blue`)
  - `Add a line to <Show>` (`L` `--red`)
  - `Add a character moment to <Show>` (`C` `--ochre`)
  - `Open <Show>`
  - `Go to <Place>` (Watching, Library, Characters, Gallery, Favorites, Journal, Me, Settings)
- **Active row:** `--hold` background, `2px` `--ink` left bar, and `↵` key hint.

### Level chip

Links to `/me` from the right side of the top bar (after the search/action trigger).

- **Appearance:** `--paper` background, `--radius` (3 px), 40 px height on desktop (at least 44 px tap height on phones), displaying `Level <N>` in bold `--ink` and `· <X>-day streak` in `--ink-2` (streak segment omitted when streak is 0).
- **Visibility (M7):** controlled by Settings → *Show XP and streak*. When turned off, the level chip is hidden and `/me` stays reachable from the footer `Me` link and ⌘K *Go to Me*.

## 5. Screens

### 5.1 Watching (`/`)

- **Layout:** Title row (`Watching` h1 and a one-line weekly summary, e.g. `This week: 4 episodes, 3 moments saved, 1 thought written.`). Below it, one or more **Watching now** cards wrapped in `TintedHero`: 190 px `2:3` cover (or `GeneratedCover`), `StatusDot` Watching + release name, display `h2` show title, `Episode N of M` and `X to go` with an episode progress tick strip, primary `--red` `Log episode N`, secondary `Watch episode N with clock`, and quiet `Open show`; `EpisodeLoggedBar` attaches directly beneath after logging. Middle two-column band (`420 px` flex basis): **Up next** (`PLAN_TO_WATCH` shows with cover, episode count and added date, `Start watching` button, plus dashed `+ Add a show to watch next` link) and **From your journal** (resurfaced entry from `pickResurfaced`, showing a subtitle-style quote or lesson frame, coloured kind label, show, relative time, and `Read more` link). Bottom band: **Moments lately** 3-column moment grid with a `Favorites` link (there is no page listing every moment, so no `All N`).
- **What's tinted:** Watching now card background (`--tint-glow` over `--paper`), watched ticks in the episode strip (`--tint`, unwatched in `--rule-2`), and `GeneratedCover` (`--cover-bg` / `--cover-ink`) wherever a show has no cover image (including Up next thumbnails). `EpisodeLoggedBar`, From your journal, and Moments lately carry no glow.
- **Phone layout (390 px):** Top bar keeps the search trigger and compact `Level N` chip (streak omitted if space is tight); navigation tabs move to the fixed bottom bar. Weekly summary wraps below `Watching`. Inside the Watching now card, cover shrinks or sits beside the title above the tick strip, and action buttons wrap/stack at 44–48 px height. `EpisodeLoggedBar` wraps the 1–10 score buttons into two rows of 5 (each 44×44 px) above the thought input and moment buttons. Up next and From your journal stack to 1 column; Moments lately becomes 1 column.
- **Empty, loading and error states:** Loading shows `<Loading>` skeletons for the Watching card and lower bands. Empty Watching shows "Nothing in progress yet" with `Start watching` from Up next or `+ Add a show` (and omits the weekly summary when zero). Empty Up next shows only `+ Add a show to watch next`. Empty From your journal omits the card or prompts "Log an episode or save a moment to start your journal". Empty Moments lately says "No moments saved yet" with an S / L / C hint. Errors render `<ErrorState>` with `Try again`.

### 5.2 Watch session (`/watch/:sessionId`)

- **Layout:** Distraction-free header without main nav tabs: `‹ Watching` back link, live status (`--red` pulsing dot, show title, release and episode), and quiet `Close without saving` button. Two-column main (`600 px+` left, `300 px` right aside): left holds the oversized display `Episode clock` (`96 px` tabular numerals) with `Pause` / `Resume` and `Set time`, three `72 px` capture buttons (`Add a scene [S]`, `Add a line [L]`, `Character moment [C]`), and **Saved this episode** chronological rows (timestamp, kind label, text, 16:9 frame or dashed `+ Add image` holder, plus an inline quick-entry row when triggered). Right aside holds a `--paper` card with `--red` `Finish episode N` (opens `EpisodeLoggedBar`, or the Finale on the last episode), **Your thought on episode N−1** in display quote style, and a **Keys** legend (`Space` pause or resume, `⌘V` paste a screenshot into the newest row).
- **What's tinted:** **None.** The surface stays plain `--bg` (overriding the draft's top gradient wash on `Session.dc.html` so the glow remains restricted to the five allowed places). Only kind colours appear on the three capture buttons and saved-row labels, plus `--red` on the live dot and `Finish episode N`.
- **Phone layout (390 px):** Header wraps cleanly with 44 px tap targets; the clock scales down (`clamp(56px, 16vw, 96px)`); capture buttons form 3 equal-width 56 px buttons without keyboard keycap badges on touch; `Finish episode N` stays easy to reach right after capture or above the saved list; saved rows stack thumbnails below text when narrow; the aside stacks below.
- **Empty, loading and error states:** Loading renders `<Loading label="Loading watch session">`. No moments saved yet in the episode shows "Nothing saved in this episode yet. Press S, L or C to capture one." When episode N−1 has no note, the previous-thought block is omitted. A closed or missing session shows "This watch session is not open" with a link back to Watching. Network or save errors appear inline via `<ErrorState>` without losing clock state or typed text.

### 5.3 Show page (`/show/:id/[episodes|moments|gallery|rewatches]`)

- **Layout:** Full-bleed `TintedHero` header band (`border-bottom: 1px solid var(--rule)`): `Library / <Show>` breadcrumb, 220 px `2:3` cover (or `GeneratedCover`) with `Change cover` chip, `StatusDot` + status word + genres + studios, display `h1` show title, 4-stat row (`your score`, or *Score it* on a finished show without one and nothing on an unfinished one; `all-time` in `--red`, genre rank, `episodes`), action row (`Start a rewatch` on finished shows, `Mark finished` with Undo when every episode is watched, or `Log episode N` and `Watch episode N with clock` on watching shows; `Add a moment`; `⋯` menu for Edit show, Add season or movie, Delete with Undo), and horizontal scrollable **Season / movie switcher** (`role="tablist"`, kept in URL via `?release=season-N` or `?release=movie-N`, plus dashed `+ Season or movie`). Below the hero: 5 section tabs (`Overview`, `Episodes N`, `Moments N`, `Gallery N`, `Rewatches N`).
  - **Overview:** two-column (`560 px+` main, `300 px` aside). Main contains **What it left me with** (selected release's dates, score, display-font note, inline `Edit season note` preserving existing text), **`EpisodeMap`** (compact 44 px tile grid opening `EpisodeDialog`), and **Best moments** (2-column preview + `All N`). Aside contains **Rewatches** preview (*Then → Now* side-by-side summary + `Open`), **Characters** preview + dashed `+ Add a character`, and **Gallery** 3-tile square preview + `All N`.
  - **Episodes / Moments / Gallery tabs:** retain Moments layouts with updated tokens (`Episodes` keeps the 16:9 frame tiles; `Overview` holds the compact `EpisodeMap`).
  - **Rewatches tab (`/show/:id/rewatches`):** list of *Then → Now* cards comparing each release's original date, score, and note on the left against the rewatch's date, score, and note on the right, with `Start a rewatch`, inline edit, and `Delete rewatch` (undoable via `useDeletedToast`).
- **What's tinted:** Show hero band (`--tint-glow` over `--bg`), `GeneratedCover` when cover art is missing, and watched tiles in `EpisodeMap` (`--tint`). Section tabs, Overview body, Rewatches tab, and aside cards use plain `--bg` / `--paper` with no glow.
- **Phone layout (390 px):** Hero stacks a 160 px cover and title/stats vertically; season switcher and section tabs scroll horizontally; Overview stacks aside below main; `EpisodeMap` wraps cleanly via `repeat(auto-fill, minmax(44px, 1fr))` (around 7 tiles per row); Best moments becomes 1 column; *Then → Now* cards stack Then above Now separated by a hairline rule.
- **Empty, loading and error states:** Loading shows `<Loading label="Loading show">`. Unknown ID renders `NotFound`. Missing release note shows "Nothing written for this release yet" with `Write a note`. Empty Rewatches shows "No rewatches yet" with `Start a rewatch`. Empty Moments, Characters, and Gallery preserve Moments empty states with direct add actions. Failed edits show inline errors or a toast without discarding typed text.

### 5.4 Finale

- **Layout:** Full-screen `TintedHero` page matching §4 Finale layout: top progress summary and `Later`, left 300 px cover and 4-column cover picker, right `You finished`, show title, metadata summary, 1–10 score buttons, *What stayed with you?* textarea, *Place it all-time* (the show waits on a one-card shelf, *Where does it go?*: drag it into the ranking beside it or *Add to the end*) and *Add to your lists*, plus `Save` and `Save and make a share card`. Shows no XP (M7).
- **What's tinted:** Full-screen backdrop (`--tint-glow` over `--bg`) and `GeneratedCover` when the show has no gallery images yet.
- **Phone layout (390 px):** Single column: cover shrinks to 180 px above the 4-tile picker strip; 1–10 score buttons wrap into 2 rows of 5 (each 44×44 px); *Place it all-time* and *Add to your lists* stack vertically; `Save` and `Save and make a share card` stack full-width at the bottom.
- **Empty, loading and error states:** Ranking and list sections show inline `<Loading>` while score and lesson remain immediately editable. If the show has no images yet, the picker shows a dashed `+ Add image` upload slot. If no shows are ranked yet, the ranking is a dashed drop zone, *Drag it here to start your ranking.* If no custom lists exist, *Add to your lists* offers `+ New list`. Save errors display `<ErrorState>` inline and keep all entered values.

### 5.5 Library (`/library`) and Add a show

- **Layout:** Header with `Library` h1 and primary `+ Add a show` button. Filter bar (`border-bottom: 1px solid var(--rule)`): status filter links with counts (`All N`, plus all five statuses with `StatusDot`: `Watching`, `Plan to watch`, `On hold`, `Dropped`, `Finished`) on the left, `Sort` `<select>` (`My rank`, `Score`, `Last watched`, `A–Z`) on the right — filter and sort kept in URL search params. Below: `2:3` wall (`auto-fill, minmax(170px, 1fr)`, 30 px / 22 px gaps); each card has cover (or `GeneratedCover`), hover/focus scrim (score, ranks, genres, moments and seasons counts), 2-line clamped title, and `StatusDot` + metadata line. **Add a show** opens as a side panel/dialog (`--paper` / `--bg`, `1px solid var(--rule)`): `Search MyAnimeList` input, selected match card, 5-status button grid (`Watching`, `Plan to watch`, `Finished`, `On hold`, `Dropped` with `aria-pressed`), conditional inputs (`Watching` asks current episode; `Finished` asks 1–10 score; `Plan to watch` explains it lands in Up next), and primary `Add <Title>`.
- **What's tinted:** **No glow.** Only `GeneratedCover` tiles (`--cover-bg` / `--cover-ink`) for shows without cover art.
- **Phone layout (390 px):** Status filters scroll horizontally; `Sort` sits on its own row below; wall becomes 2 columns (`minmax(150px, 1fr)`, 16 px column gap); hover overlay is disabled on touch (`(hover: none)`), tap opens the show; Add a show opens as a near-full-screen dialog with 44 px status buttons.
- **Empty, loading and error states:** Loading shows `<Loading label="Loading library">`. Empty library shows "No shows in your library yet" and `+ Add a show`. Empty status filter shows "No shows with this status" and a link back to `All`. Empty MyAnimeList lookup shows "Nothing found on MyAnimeList" with a manual entry option. API errors render `<ErrorState>` with `Try again`.

### 5.5b Coming back to what you wrote (issues #10–13, #18)
- **From your journal (Watching):** one old lesson a day (`GET /lessons/today/`, at least 60 days old, resting 90 days after an answer) as a `.quote` on paper with **Still true**, **I see it differently now** and **Reword it**. The first words never change; answers are dated and listed under the note on the show page as "When it came back". With no lesson due, the resurfaced entry shows as before.
- **Letter to yourself:** asked for after `Start watching` and on the Overview until the first episode; sealed ("opens when you finish", with `Read it now`) and shown above "What stayed with you?" in the Finale.
- **Then and now:** a wide dialog from any rewatch, with every pass side by side and the change in score in words ("7 → 9 after the rewatch").
- **How it felt (Overview):** scores by episode once two have one. First watch is a solid `--ink` line, rewatches are dashed `--ink-2`; unscored episodes are gaps. Always with a table under it.
- **Give me a question:** a `--blue` link button under every empty reflection box; the question stays while you answer. Questions live in `Backend/animeLog/reflection_questions.json`.

### 5.5c Around this time (issue #14)
- **On the Overview, between Moments and Characters:** your own words about your life then (`context`, "Add what was going on"), the dates, up to 12 other things you watched within a week of them (`GET /seasons|movies/{id}/around/`), and one line from Pulse ("You were working on tiny-game: 7 commits and 2 h in focus on 2 days."). Hidden for a planned show; without dates it asks for them.
- **Similar series (Overview, after Characters):** up to 6 shows you have started that share its genres, closest first, each with the genres they share (`data/similar.ts`; a genre few of your shows have counts for more). Six covers across, three on a phone. A show without genres asks for them.
- **Rewatches:** each has its own `context`, set beside its note by a `--rule` line, and an `Around this time` button. Then and now shows the lives side by side too.
- **Pulse is optional:** `GET /work-days/` runs `pulse query` (0.4 or later) and copies nothing into the journal. No Pulse, an old one or no recorded days: the line is left out, never an error. No glow.

### 5.6 Journal (`/journal`; `/notes` redirects) and read mode

- **Layout:** Header (`Journal` h1 and `Everything you wrote · N entries`). Filter bar: kind tabs (`All`, `Episode thoughts`, `Lessons`, `Why a moment matters`, `Characters`, `Rewatches`), search input (`Search your words`, 16 px), and `Read mode` button — kind and search kept in URL (`?kind=&q=`). Timeline grouped by month (`December 2026` display `h2` in `--ink-2`), each row separated by `--rule` with a 52 px `2:3` cover/portrait thumbnail (or `GeneratedCover`), coloured kind label (`--red` Lesson/Line, `--blue` Scene, `--ochre` Character, `--ink-2` Episode thought/Rewatch), entry text in `--font-display` 600 (19 px, max 620 px line width), and metadata (`Show · release · score/date`). Selecting an entry or clicking `Read mode` opens the **Read mode dialog** (`?read=<id>`): centered `<dialog>` using `TintedHero` for that entry's show, displaying `Read mode · M of N`, optional 16:9 frame or subtitle card, entry text in `--font-display` 22 px, attribution line, 48 px `←` / `→` buttons, `Open the show` link, and `×` close (`Esc`).
- **What's tinted:** Timeline has **no glow** (only `GeneratedCover` thumbnails where needed). **Read mode** uses `--tint-glow` of the current entry's show.
- **Phone layout (390 px):** Kind tabs scroll horizontally; search input and `Read mode` span full width below; timeline thumbnails shrink to 44 px; Read mode fills the screen with horizontal swipe and 48 px `←` / `→` buttons pinned near the bottom.
- **Empty, loading and error states:** Loading shows `<Loading label="Loading journal">`; pagination offers `Load earlier entries`. Empty journal shows "Nothing written yet. Log an episode or save a moment to start your journal." Empty filter/search shows "No entries match this filter" with `Clear filters`. API failure renders `<ErrorState>` with `Try again`.

### 5.7 Me (`/me`)

- **Layout:** Top band: `Me` h1, `Level N · <Title>` (30 px display) + `<X> XP · <Y> to <Next>` and 8 px progress bar (`--ink` fill on `--rule` track, `role="progressbar"`; none at the top level); right side has primary `Your <year> recap` link (last year's in January and until this year has something in it) and quiet `Turn XP off in Settings` link. When *Show XP and streak* is off in Settings, the level/XP bar and streak stat are hidden while all other stats remain visible. 6-cell bordered stat grid (`episodes`, `watched, about` hours, `streak` with rest-day note, `scenes` in `--blue`, `lines` in `--red`, `characters` in `--ochre`). **Last 52 weeks** activity heatmap (`7 × 52` cells filling the width, 26 weeks on a phone, in 4 stepped neutral/ink shades, `role="img"` with summary `aria-label`, helper text `Any episode, moment or note counts`). Bottom two columns: **How you score** (10-bar vertical chart for 1–10 in `--ink`, plus top genres and studios) and **Achievements** (plain paper-and-ink rows showing earned and in-progress milestones, including moment achievements such as *Quotable: save 25 lines*).
- **What's tinted:** **None.** No glow anywhere on Me; the heatmap uses stepped neutral/ink shades from tokens rather than per-show tints.
- **Phone layout (390 px):** Action buttons stack below the XP bar; stat grid wraps to 2 columns; the heatmap shows 26 weeks, filling the width without scrolling with recent weeks on the right; How you score and Achievements stack to 1 column.
- **Empty, loading and error states:** Loading shows `<Loading label="Loading stats">`. Brand-new journals render zeroes cleanly, empty heatmap cells in `--hold`, "No scores recorded yet" in How you score, and omit or disable the Recap button when the year has no logged activity. Errors show `<ErrorState>` with `Try again`.

### 5.8 Recap (`/me/recap/:year`)

- **Layout:** Full-viewport story view (centered 440–520 px column on desktop over a full-bleed tinted backdrop; edge-to-edge on phone). Top 6-segment progress track (`Slide M of 6`), header row (`Your <year> in anime` and 44 px `×` `Close recap`), slide body (eyebrow, display `h1`, hero visual — 16:9 subtitle frame, scene frame, character portrait, show cover, or the year's figures as ruled rows, zeros left out — and attribution), bottom footer (`Next: …` hint, primary `Share this card`, and 50 px `←` / `→` buttons). Six slides: (1) Year in numbers, (2) Line of the year, (3) Scene of the year, (4) Character moment of the year, (5) Character of the year, (6) Show of the year. **Thin year (under 10 episodes):** collapses to a shorter 2–3 slide edition containing only slides with real data rather than blank placeholders. Controlled by `←` / `→`, horizontal swipe, tap buttons, and `Esc` (returns to `/me`).
- **What's tinted:** Full-screen backdrop uses `--tint-glow` of the current slide's show (or the default neutral glow on Year in numbers). `GeneratedCover` is used if the show of the year has no cover art.
- **Phone layout (390 px):** Built phone-first at `390×844` with `safe-area-inset` padding; `Share this card` and `→` pin to the bottom at 50 px height; swipe moves between slides.
- **Empty, loading and error states:** Loading shows `<Loading label="Building your recap">`. A year with zero logged episodes and zero moments shows one calm screen ("Nothing logged in <year> yet") with `Back to Me`. API errors render `<ErrorState>` with `Try again` and `Back to Me`.

### 5.9 ⌘K (Search and actions)

- **Layout:** Follows §4 ⌘K *Actions* group: centered dialog over a dimmed backdrop, 60 px search input with `Esc` hint, grouped rows (**Actions**, **Shows and characters**, **Journal**), `<mark>` underline highlight on matched text, and keyboard hint footer.
- **What's tinted:** **No glow.** `GeneratedCover` swatches (`--cover-bg`) appear for shows without cover art in the Shows group.
- **Phone layout (390 px):** Opens as a near-full-screen dialog from the top-bar search trigger; keyboard hint footer is omitted on touch; all rows are at least 48 px tall.
- **Empty, loading and error states:** Empty input shows contextual Actions for the active/latest Watching show plus `Go to <Place>` shortcuts. While searching, a quiet inline indicator updates without clearing Actions. No matches displays `Nothing matches "…"` while keeping matching navigation actions if any apply. Search API failure shows "Search is unavailable right now" inline while local Actions keep working.

## 6. Screens the draft skipped

Each screen below keeps its Moments structure and states while adopting the Afterglow tokens (`--bg`, `--paper`, `--ink`, `--ink-2`, `--rule`, `--rule-2`, `--field`, `--red`, `--blue`, `--ochre`, `--on-accent`):

- **Characters (`/characters`):** Token swap, no glow. Keeps Ranking / All characters segments, show filter, sort (`My ranking`, `Most moments`, `A–Z`), and the `RankingBoard` (see *Rankings*). Missing character portraits stay dashed `No portrait yet` / `+ Add a portrait` holders rather than `GeneratedCover`. On phones (390 px), the sidebar becomes a horizontal scroller and the character wall is 2 columns.
- **Character page (`/character/:id/[moments|gallery]`):** Token swap plus **its show's tint** on the hero (`TintedHero` wrapping `.show-hero.is-character`, bound to the parent `series` tint — never derived from the character's portrait). No glow below the hero. Keeps the `3:4` portrait (or dashed `+ Add a portrait`), parent show link, 4-stat row (`My ranking`, `Moments`, `Lines`, `Images`), `Change portrait`, `Edit character`, `Overview · Moments · Gallery` tabs, and `Add a line by <Name>` / `Add a moment for <Name>`. On phones (≤ 600 px), the hero stacks portrait above stats and section tabs scroll horizontally.
- **Gallery (`/gallery/:showId?`):** Token swap, no glow. The top show picker strip renders `GeneratedCover` (`--cover-bg` / `--cover-ink`) for shows without a cover. Keeps full-page drag-and-drop, `+ Add images`, source filters (`All`, `Series art`, `Scenes`, `Lines`, `Characters`), and masonry columns (4 desktop, 3 tablet, 2 phone).
- **Favorites (`/favorites/:kind?`):** Token swap, no glow. The place name stays **Favorites**. Keeps kind segments (`Anime`, `Scenes`, `Lines`, `Character moments`) and the `RankingBoard` (see *Rankings* below). Anime ranking thumbnails use `GeneratedCover` when a show has no cover.
- **Rankings (`RankingBoard`, on Favorites and Characters):** three columns at ≥1200 px: the views (`All-time`, `By show`, `By genre`, `Your lists`, `+ New list`), the ranking, and the **shelf** of what isn't ranked yet (sticky, 280–340 px). Ranking works by dragging, never by choosing a slot: drag a shelf card to where it belongs, or press *Add to the end*. Every row is a draggable card (the whole row, no grip): mouse and pen after 6 px, a finger after a 250 ms press (a moving finger scrolls), the keyboard with Space, ↑ / ↓, Space to drop and Esc to put it back, announced as it goes. The card lifts (`--shade-pop`), the rows in between slide aside, a dashed `--blue` gap shows `#N`, every numeral shows its place-to-be, and the page scrolls near the edges. A shelf card let go over the shelf goes back. A **ranked row** let go over the shelf comes off the ranking (in one of your lists, off the list): while it's in the air the shelf is overlaid with *Drop here to take it off the ranking.*, without changing size. Drops are optimistic and revert with a toast. Every drop answers with a toast that names the place and carries *Undo* (*Pluto is now #3 all-time*, *… #2 in Drama*; ⌘Z works): Undo puts the item back at its old all-time place, or back on the shelf, and off the list it joined. The row that landed scrolls into view and flashes once (`--hold`, 1.6 s; a static rule under reduced motion). `↑` / `↓` stay on every row, with `×` beside them (*Take <title> off the ranking*, or *off this list*), which also answers with *Undo*; on phones (≤ 600 px) `↑` sits over `↓` with `×` beside them. While a card is picked up with the keyboard, Home and End jump to the first and last place. Shelf cards carry the same facts as ranked rows (your score, genres and length for shows; why for characters). *Not ranked yet* leaves out shows you haven't started. A show's or character's page says *Place it* / *Place them* where its rank would be while it waits on the shelf; the link opens the ranking with that card focused and marked. In one of your lists the shelf is *Add to <list>*: everything of this kind not in it yet; dropping one in adds it there. With nothing ranked, the list is a dashed drop zone (*Drag something here, or use Add to the end.*); an empty shelf says *Everything here is ranked.* 820–1199 px: the views become a row of links above, ranking + 300 px shelf. Phones (390 px): the shelf is a swipeable strip of compact cards above the ranking (long-press to lift; hidden when empty).
- **Moment editor (`MomentEditor`):** Token swap (`--bg` dialog, `--paper` / `--field` inputs, `--shade-dialog`), no glow. Keeps the left form + right live card preview, 3 coloured kind buttons (`--blue`, `--red`, `--ochre`), dropzone + clickable "Shown first" thumbnails, `⌘Enter` to save, and single confirmation + `useDeletedToast` Undo on delete. On phones (390 px), opens near full-screen with the preview stacked below.
- **Image viewer (`ImageViewer`):** Token swap, no glow. Stage remains `--frame` (`#141416`) in both themes and asks for the picture at the stage's size, with the strip's small one standing in until it arrives; side panel uses `--bg` / `--paper` with owner link and actions (*Use as cover*, *Use as X's portrait*, *Edit*); `←` / `→` and `Esc`. On phones (390 px), the side panel stacks below the stage and the thumbnail strip scrolls horizontally.
- **Episode dialog (`EpisodeDialog`):** Token swap, no glow. Opened from either `EpisodeMap` on Show Overview or the `Episodes` tab; displays the episode thought (display quote style), episode score, `AddButtons` (`+ Scene`, `+ Line`, `+ Character`), and `MomentGrid`. On phones (390 px), opens near full-screen with a 1-column moment list.
- **Settings (`/settings`):** Token swap, no glow. Organized into three sections:
  - **Appearance:** `System / Light / Dark` switch (defaults to **System**, saved in `localStorage`, applied to `html[data-theme]` before first paint).
  - **Progress:** **Show XP and streak** toggle switch (defaults on, saved in `localStorage`). Turning it off hides the top-bar level chip (keeping `/me` reachable from the footer `Me` link and ⌘K) and hides the XP bar and streak cell on Me while keeping watch counts, the heatmap, score spread, and Recap visible.
  - **Backup** (plus a **Find art** link to `/settings/find-art` in Stage 5): keeps JSON and Markdown export and JSON import with inline status or error feedback.

## 7. Interaction

### Global `S` / `L` / `C` shortcuts

- **Every page:** pressing `S` (scene), `L` (line), or `C` (character moment) opens `MomentEditor` prefilled with that kind and a resolved target show:
  1. If you are on `/show/:id/*` or `/character/:id/*`, use that show (and prefill the character when on a character page).
  2. Otherwise, use the most recently active `WATCHING` show.
  3. If no show can be resolved (no route show and nothing currently Watching), do not open a broken editor; show a quiet toast ("Start watching a show to capture a moment").
- **Inside a Watch session (`/watch/:sessionId`):** `S` / `L` / `C` keep the clock version, stamping the current episode clock timestamp onto the new moment.
- **Guards:** ignored while typing in an input, textarea, select, or `contenteditable` element (`isTyping(event.target)`), while any `<dialog>` is open, or while modifier keys (`metaKey`, `ctrlKey`, `altKey`) are held.

### Keyboard shortcuts

| Key | Where | Does |
|-----|-------|------|
| `/` or `⌘K` | Anywhere | Open or focus Search and actions |
| `S` / `L` / `C` | Every page | Add a scene / line / character moment for the active or latest Watching show (with clock timestamp inside a watch session) |
| `Space` | Watch session | Pause or resume the episode clock |
| `⌘V` | Dropzone, Watch session | Paste image(s) from the clipboard (into the newest row in a watch session) |
| `⌘Enter` | Moment editor | Save moment |
| `←` / `→` | Image viewer, Journal read mode, Recap | Previous / next image, entry, or slide |
| `⌘Z` | After delete toast | Undo last delete |
| `Esc` | Search, dialogs, Recap | Clear or close |

### ⌘K *Actions* list

Actions appear in the top **Actions** group of `shell/Search` (filtered as you type, or populated for the active/latest `WATCHING` show when the input is empty):

1. `Log <Show> episode <N>` — calls `POST /api/sessions/log/` and shows `EpisodeLoggedBar` (or opens the Finale on the last episode).
2. `Watch <Show> episode <N> with the clock` — starts or opens the watch session at `/watch/:sessionId`.
3. `Add a scene to <Show>` — opens `MomentEditor` with `SCENE`.
4. `Add a line to <Show>` — opens `MomentEditor` with `LINE`.
5. `Add a character moment to <Show>` — opens `MomentEditor` with `CHARACTER`.
6. `Open <Show>` — navigates to `/show/:id`.
7. `Go to <Place>` — navigates to Watching, Library, Characters, Gallery, Favorites, Journal, Me, or Settings.

### URLs

- `/` (Watching), `/watch/:sessionId` (Watch session)
- `/library` (Library), `/show/:id/[episodes|moments|gallery|rewatches]?release=` (Show page)
- `/characters` (Characters), `/character/:id/[moments|gallery]` (Character page)
- `/gallery/:showId?` (Gallery), `/favorites/:kind?` (Favorites)
- `/journal?kind=&q=&read=` (Journal and read mode; `/notes` redirects to `/journal`)
- `/me` (Me), `/me/recap/:year` (Recap)
- `/settings` (Settings), `/settings/find-art` (Find art, Stage 5)

## 8. Decisions

Settled in Stage 0 alongside M1–M8 in [README.md](./README.md):

1. **Default theme:** Keeps following the system setting (D6), with Dark (Afterglow graphite) and Light (Moments paper) selectable in Settings. Overrides the draft's dark-only assumption.
2. **Place name:** Stays **Favorites** rather than changing to Rankings.
3. **Finale XP:** Shows **no XP** (M7). XP, level, streak and achievements live only on Me and in the top-bar level chip, and can be hidden from Settings.
