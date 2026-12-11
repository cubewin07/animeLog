# AnimeLog design spec: Afterglow merge

- **Values:** [design/tokens.css](./design/tokens.css). Never hard-code a colour, size or font that has a token.
- **Draft canvas:** [design/*.dc.html](./design/canvas.json). Where the draft and this spec differ, this spec and the tokens win.
- **Plan and decisions:** [README.md](./README.md) (M1–M8) and [Moments design spec](../moments-redesign/DESIGN.md).

This spec states what changes from the Moments spec. Anything not mentioned here (typography scale, spacing, dropzones, toasts, motion rules, accessibility checklist, copy rules) stays as in [the Moments spec](../moments-redesign/DESIGN.md).

## 1. Principles

1. **Pictures first, words underneath.** Every show, character and moment has an image slot. Missing show covers use a generated cover (`GeneratedCover`). Missing character portraits and moment image slots remain dashed holders that say what to add ("+ Add a portrait", "+ Add image"), never a grey box.
2. **Show the important thing; reveal the rest when asked.** Cards show the image, the name and one line of context. Metadata appears on hover, behind a tab, or on the detail page.
3. **Explicit, not clever.** Buttons say what they do ("Log episode 15", "Watch episode 15 with clock", "Add a line", "Place here"). Nothing guesses from typed syntax.
4. **One ranking per kind.** Genre, show and custom views are slices of that one order (D2). The UI never asks you to rank the same thing twice.
5. **Paper, graphite and ink.** Moments paper is the light theme; Afterglow graphite is the dark theme. Same layout, hairline rules, and three pencil colours; no glass, no pills, no bouncing. The only surface gradients are image scrims, generated cover shading, and `--tint-glow` in its five allowed places.
6. **The show brings the colour.** Large colour comes only from a show's tint. Kind colours (`--blue` scene, `--red` line, `--ochre` character) stay confined to labels, card edges, editor kind buttons and add-kind buttons; status uses shape, word, and one `--st-watching` accent.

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

- **Controls:** status heading (`Episode N logged`), 1–10 score toggle buttons (`aria-pressed`, at least 44×44 px hit area), `One thought (optional)` text input (16 px, saves on blur or Enter), `+ Scene` (`--blue`), `+ Line` (`--red`), `+ Character` (`--ochre`), `Undo` (triggers undoable `DELETE` on the quick-logged session), and `×` Dismiss (`aria-label="Dismiss"`).
- **Five states:**
  1. **Just logged:** shows `Episode N logged`, unselected 1–10 score buttons, empty thought field, moment buttons, `Undo`, and `Dismiss`.
  2. **Scored:** chosen score button flips to filled `--ink` with `--bg` text (`aria-pressed="true"`) and saves immediately via `PATCH`. Clicking the active score clears it back to null.
  3. **Thought saved:** displays a quiet inline `Saved` status in `--ink-2` (announced via polite live region); the input stays editable to revise.
  4. **Undone:** the bar closes, release progress reverts by 1, any episode note created by that log is removed, and a polite toast confirms `Episode N undone`.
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
- **Main two-column layout (`max-width: 1180px`, 48 px gap):**
  - **Left column (300 px):** large `2:3` cover (or `GeneratedCover`), `Cover: pick one of your images` label, 4-column thumbnail picker (`aria-pressed`, `2px solid var(--ink)` chosen outline), and an upload slot when no gallery images exist yet.
  - **Right column (`flex: 1 1 520px`):** `You finished` lead-in, display `h1` show title (`clamp(36px, 5vw, 60px)`), metadata summary (`Started <date> · N moments · N lines · N characters`), **Your score** 1–10 button fieldset (all ten scores 1–10, 44×44 px each), **What stayed with you?** textarea (`--font-display` 600, 20 px, `--field` bottom rule), two-column placement row (**Place it all-time** inline `RankingList` with dashed `--red` *Place here* slots on the left, **Add to your lists** checkboxes with 44 px row height and `+ New list` on the right), and a top-ruled action row with primary `Save` and secondary `Save and make a share card` (52 px tall).
- **No XP (M7):** the finale shows no XP earned, level progress, or achievement banners.

### ⌘K *Actions* group

Extends the existing `shell/Search` dialog (`searchModel.ts`) rather than adding a second modal.

- **Surface:** centered dialog (`max-width: 700px`), `--paper` background, `1px solid var(--rule)`, `--shade-pop`, 60 px top input (`Search or run an action`, `Esc` badge), and keyboard footer (`↑ ↓ move · ↵ run or open · On any page: S scene · L line · C character moment`).
- **Group order:** **Actions**, then **Shows and characters** (plus Moments), then **Journal** (renamed from Notes).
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
