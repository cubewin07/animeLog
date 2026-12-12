# AnimeLog design spec

Stage 1 of the [moments redesign](./README.md). Stages 4–7 build the real app from this file.

- **Values:** [design/tokens.css](./design/tokens.css). Never hard-code a colour, size or font that has a token.
- **Visual reference:** [prototype.html](./prototype.html). Where the two disagree, this spec and the tokens win.
- **Decisions D1–D6:** README §11.

## 1. Principles

1. **Pictures first, words underneath.** Every show, character and moment has an image slot. An empty slot is a dashed holder that says what to add ("+ Add image"), never a grey box.
2. **Show the important thing; reveal the rest when asked.** Cards show the image, the name and one line of context. Metadata appears on hover, behind a tab, or on the detail page.
3. **Explicit, not clever.** Buttons say what they do ("Add a line", "Place here", "Save to Kurisu Makise"). Nothing guesses from typed syntax.
4. **One ranking per kind.** Genre, show and custom views are slices of that one order (D2). The UI never asks you to rank the same thing twice.
5. **Paper and ink.** Warm paper, black ink, hairline rules, three pencil colours. No gradients on surfaces, no glass, no pills, no glow. The only gradients are scrims over images, there to keep text readable.

## 2. Colour

| Token | Use | Never |
|-------|-----|-------|
| `--bg` | Page background | |
| `--paper` | Panels, the selected list in a sidebar, dropdown surfaces, chips | Whole-page backgrounds |
| `--ink` | Text, primary buttons (filled), active tab underline | |
| `--ink-2` | Secondary text, counts, captions, inactive tabs | Text smaller than 12px |
| `--rule` / `--rule-2` | Hairlines between rows; dashed holder borders | Borders that identify a control |
| `--field` | Input underlines, select borders, ↑/↓ buttons | |
| `--red` | Lines, rank #1 numeral, live-session dot, *Watch episode*, *Place here* slots | Errors (use text, not colour alone), decoration |
| `--blue` | Scenes, focus ring, drop-zone hover | Links (links are ink, underlined) |
| `--ochre` | Characters and character moments | Warnings |
| `--on-accent` | Text on a filled red/blue/ochre button | |

- Each pencil colour means **one kind of thing**. A scene is always blue, a line always red, a character always ochre, in labels, card edges, editor buttons and the *Add* buttons.
- Colour never carries meaning alone: every kind also has its icon and its word ("Scene", "Line", "Character moment").
- Text over images is white on the `--scrim` gradient, or on a `--scrim-soft` chip.
- **Contrast** (WCAG AA, checked): body and secondary text pass 4.5:1 in both themes, and so do red, blue and ochre text on `--bg` and `--paper`. Control borders (`--field`) pass 3:1. `--rule` and `--rule-2` are decorative only.

### Themes (D6)

- Light and dark come from the same tokens through `light-dark()`.
- The app follows the system setting. Settings offers **System / Light / Dark**, saved in `localStorage` and applied as `data-theme` on `<html>` before first paint (an inline script in `index.html`, so there's no flash).
- Images, scrims and the subtitle style are identical in both themes.

## 3. Typography

Two families, loaded from Google Fonts with `display=swap`:

| Family | Token | Used for |
|--------|-------|----------|
| Shippori Mincho B1 (600, 800) | `--font-display` | Page titles, section titles, show and character names on cards, ranking numerals, stats, quotes and lessons, the episode clock, vertical Japanese titles |
| Zen Kaku Gothic New (400, 500, 700) | `--font-ui` | Everything else: body, buttons, labels, inputs, and line subtitles burned onto images |

| Role | Size / weight | Notes |
|------|---------------|-------|
| Page title (h1) | `--text-h1` (34px on a 390px phone → 64px at 1440px), display 800, leading 1.08 | One per page. `text-wrap: balance` |
| Section title (h2) | `--text-h2` (22 → 30px), display 800, leading 1.25 | 52px above, 16px below. An optional link on the right ("All 12") is UI 500, 15px, underlined |
| Card name | 16px UI 700 on the library wall (two lines, clamped); `--text-figure` display 800 in a character nameplate | |
| Card, dialog and row title | `--text-title` (18 → 22px), display 800, leading 1.25 | |
| Small numeral | `--text-figure` (22 → 28px), display 800 | Episode numbers, library stats, then/now scores |
| Body | 16px UI 400, leading 1.6 | Inputs are 16px or larger everywhere |
| Secondary | 13–15px UI, `--ink-2` | |
| Quote / lesson | `--text-quote` (18 → 22px) display 600, leading 1.7 (`--leading-serif`), 3px red rule on the left | Max 60 characters per line |
| Stat number | `--text-stat` (26 → 36px) display 800 over a 14px label | |
| Ranking numeral | 44px display 800, tabular numbers, right-aligned | 60px for a character top three; 28–36px on phones. Rank 1 is red |
| Subtitle on a line card | UI 700, `clamp(15px, 1.7vw, 19px)`, white, 4px `--subtitle-stroke` with `paint-order: stroke fill` | Mimics anime subtitles |

- Display sizes are fluid between a 390px phone and a 1440px screen and stop there; UI sizes (12, 13, 15, 16, 17px) stay fixed. Never set a display size in px by hand: use a token.
- Running text gets `text-wrap: pretty`, headings `balance`. Japanese text (`lang="ja"`) gets `palt` and `word-break: auto-phrase`.
- Meta lines ("Season 1 · 10/10 · 24 August 2026") go through `tidyMeta`: short parts never break inside and a line never starts with the dot. Scores read `9/10`.
- Stroke thinning (`-webkit-font-smoothing: antialiased`) is for dark mode only, so small grey text keeps its weight on light paper.
- Sentence case everywhere. No all-caps labels and no letter-spaced eyebrows.
- Numbers that change or line up (progress, timestamps, counts, ranks) use `font-variant-numeric: tabular-nums`.

## 4. Layout

- **Container:** content max 1180px, centred, with `--gutter` side padding. 34px above the first title, 120px at the bottom (room for the phone tab bar).
- **Top bar:** 58px, sticky, `--bg` at 92% with an 8px blur on desktop (no blur on phones, because it breaks the fixed bottom tabs). Left to right: the hanko mark and "AnimeLog", the tabs, the search box, and the live-session pill when an episode is running.
- **Tabs (6):** Watching · Library · Characters · Gallery · Favorites · Notes. Show pages highlight Library; character pages highlight Characters; gallery views highlight Gallery; a watch session highlights Watching.
- **Phone (≤ 820px):**
  - The tabs move to a fixed bottom bar (12px labels) with `safe-area-inset-bottom` padding.
  - The search box fills the top bar.
  - Two-column layouts stack.
  - Sidebars (ranking lists) become a horizontal scroller.
  - Dialogs go almost full-screen.
- **Grids:**

| Grid | Columns | Gap |
|------|---------|-----|
| Library wall, character wall | `auto-fill, minmax(170px, 1fr)` | 30px rows, 22px columns |
| Moment cards | CSS columns, `3 × 270px` | 20px |
| Gallery (masonry) | CSS columns, `4 × 210px`; 2 on phones | 12px (8px on phones) |
| Show gallery preview | `auto-fill, minmax(180px, 1fr)`, square tiles | 12px |
| Episode tiles | `auto-fill, minmax(150px, 1fr)`, 16:9 | 14px |
| Continue watching | `auto-fit, minmax(min(100%, 420px), 1fr)` | 20px |

## 5. Images

| What | Ratio | Notes |
|------|-------|-------|
| Show cover | 2:3 | Library wall, show hero (260px wide), picker strips, ranking thumbnails (56px) |
| Character portrait | 3:4 | Character wall, character hero, ranking rows (64px; 96px for a top three), chips (28px) |
| Scene and line frames | 16:9 | Moment cards, episode tiles, image viewer |
| Continue-watching card | 16:10 | Cover image with a bottom scrim, title, progress and buttons on top |
| Gallery tile | Natural for uploads; 16:9 or 3:4 for placeholder art | Square in the show-page preview |

- Images are `background-size: cover` in fixed-ratio frames, except in the image viewer (`contain`) and in the gallery masonry (natural ratio).
- **The cover and portrait are chosen by you.** Any image in a show's gallery (including its moments') can be its cover, and any image of a character can be their portrait.
- **Adding images:** file picker, drag and drop, or paste (⌘V) wherever there's a dropzone. Moments accept any number; the first is shown on the card and can be changed.
- **Empty states:** a dashed `--hold` box with an action ("+ Add image", "+ Add a portrait"). Clicking it opens the file picker.
- **Loading (Stage 7):** Cloudinary thumbnails sized to the slot (e.g. 340px wide for wall cards, 2× for retina), `loading="lazy"` below the fold, and a `--hold` background while loading.

## 6. Components

### Buttons

| Kind | Look | Used for |
|------|------|----------|
| Primary | Filled `--ink`, text `--bg` | The main action on a page or dialog: Save, + Add images |
| Watch | Filled `--red`, text `--on-accent` | *Watch episode N*, *Finish episode* |
| Secondary | 1px `--ink` border, transparent | Change cover, Open show, Place |
| Quiet | No border, `--ink-2` | Cancel, All characters |
| Add-kind | `--paper`, 1px `--rule-2`, coloured text and icon | *Add scene / line / character moment* |

All buttons are at least 44px tall, with 3px radius, 700 weight (quiet buttons 500). Icons are 14–18px line icons in the text colour.

### Navigation inside a page

- **Section tabs** (show page: Overview · Episodes · Moments · Gallery; character page: Overview · Moments · Gallery): text with a count, a 2px ink underline on the active tab, and a hairline track. They are links, so each tab has its own URL.
- **Segments** (Ranking / All characters; Gallery source filter): the same look as buttons with `aria-pressed`.
- **Sidebar lists** (rankings): All-time, then *By show* (characters only), *By genre*, *Your lists*, and *+ New list*. The selected item has a 2px red left rule on `--paper`.

### Library card

- Cover (2:3, shade), then the name (2 lines, clamped, always reserving two lines so rows align), then one line of season and episode text.
- **On hover or keyboard focus**, a scrim over the image shows score, all-time rank, genres, moments saved, status and progress.
- On touch devices there's no overlay; a tap opens the show.

### Character card

Portrait 3:4, then the name and the show. Hovering shows *why they matter* (5 lines max), and counts of moments, lines and images.

### Moment cards (the three kinds)

| Kind | Frame | On the image | Below |
|------|-------|--------------|-------|
| Scene | 16:9, 3px blue top edge | Timestamp chip top-left | Blue "Scene" label, description, show · episode |
| Line | 16:9; `--frame` black when there's no image | The line burned in as a subtitle (centred vertically when there's no image) | Red "Line · who" label, show · episode |
| Character moment | 3:4, 3px ochre inner outline | Nameplate: ochre bar, name (26px display), show | Ochre "Character moment" label, what they did |

- "+N" chip top-right when there's more than one image.
- The whole card is one button, with an `aria-label` of kind, who and text.
- Clicking a card with images opens the image viewer; clicking one without images opens the editor.

### Ranking row

- Columns: drag handle · numeral · thumbnail · title and subtitle · ↑/↓ (and × in your own lists).
- Rank 1 is red. Rows are separated by hairlines.
- **Placing:** *Place* on an unranked item shows a dashed red *Place here* slot between every row; choosing one inserts it there.
- **Reordering:** drag and drop (desktop) or ↑/↓ (always available; the only way on touch). Moving inside a slice moves the item next to the same neighbour in the all-time order.
- Character rows also show *why they matter* (2 lines) in the display font.

### Dialog

- Native `<dialog>` with `showModal`, `--bg`, 4px radius, `--shade-dialog`, up to 1040px wide.
- The header (title in display font, × close) is sticky.
- Esc closes it. Focus moves to the first field after opening, and returns to the trigger after closing.
- Dialogs in the app:
  - moment editor
  - image viewer
  - episode
  - change cover
  - change portrait
  - new character
  - add images (show + optional character)
  - finish episode
  - you finished…

### Moment editor

- **Left column:**
  - kind switch (3 coloured buttons)
  - text field (for a line: "the line"; for a character moment: "who" first)
  - who
  - episode
  - time
  - why it matters
  - images (dropzone + thumbnails; click a thumbnail to make it "Shown first")
- **Right column:** live preview of the card. ⌘Enter saves.

### Image viewer

- Large `contain` image on `--frame`, ‹ › buttons and a thumbnail strip.
- **Side panel:** what the image belongs to (moment, character or series), a link to it, and actions: *Use as cover*, *Use as X's portrait*, *Edit*.
- ← → move between images.

### Search

- Top-bar input with a search icon and a `/` hint; ⌘K or `/` focuses it.
- Results drop down as you type, in groups: Shows (cover), Characters (portrait), Moments (frame thumbnail and kind label), Notes.
- Matches are highlighted with `<mark>`. ↓/↑ move through results, Enter opens, Esc clears.
- No results: "Nothing matches '…'".

### Dropzone

- Dashed `--rule-2` box with a sentence saying what happens ("Drop or paste screenshots here, or click to choose. Next you pick the show…").
- Blue border and text while a file is dragged over it.

### Toast

`--ink` on `--bg`, bottom centre, about 2.5s, one short sentence ("2 images saved to Kurisu Makise"). Used to confirm, never to celebrate.

### XP (D1)

- **Only on Notes:**
  - one `--ink-2` line under the title ("Level 12 · 3,420 XP · 9-day streak")
  - a *Progress* section at the bottom with the XP bar and achievements in the same paper-and-ink style.
- No XP numbers, level-up pop-ups or achievement toasts anywhere else.

## 7. Interaction

| Key | Where | Does |
|-----|-------|------|
| `/` or ⌘K | Anywhere | Focus search |
| `S` / `L` / `C` | Watch session | New scene / line / character moment at the current time |
| ⌘Enter | Moment editor | Save |
| ← / → | Image viewer | Previous / next image |
| Esc | Search, dialogs | Clear or close |

- **Hover reveals metadata only.** Anything you can do is also reachable by click, keyboard or tap.
- **Destructive actions** (delete a moment, remove an image) ask once in plain words and offer *Undo* in the toast (Stage 7).
- **URLs:** every page and tab has its own URL, so back/forward and links work:
  - `/library`, `/show/:id/[episodes|moments|gallery]`
  - `/characters`, `/character/:id/[moments|gallery]`
  - `/gallery`, `/gallery/:showId`
  - `/favorites/:kind/:list`, `/notes`, `/watch/:sessionId`

## 8. Motion

- Cards lift 2px on hover (`--base`). The hover overlay and labels fade in (`--fast`). The live dot pulses.
- All of it sits behind `prefers-reduced-motion: no-preference`.
- No page transitions, no bouncing, no confetti.

## 9. Accessibility checklist (every screen)

- Targets are at least 44×44px; on-image chips are at least 34px.
- Visible focus ring: 2px `--blue`, 2px offset. Focus order follows reading order.
- Every image has an accessible name: cover → "Frieren cover", portrait → the name, moment → kind and text. Decorative art is `aria-hidden`.
- Every icon-only button has an `aria-label` (×, ‹ ›, ↑ ↓).
- Pressed state uses `aria-pressed`; the current tab uses `aria-current="page"`.
- Contrast as in §2. Never colour alone.
- Works at 200% zoom and at 320px wide without horizontal scrolling (except deliberate scrollers: tabs, picker strips, sidebars on phones).

## 10. Copy

- Places are named after what you do there: Watching, Library, Characters, Gallery, Favorites, Notes.
- Buttons are verbs plus objects: "Watch episode 15", "Add a line by Okabe", "Use as cover", "Save to Steins;Gate".
- Counts are words, not symbols: "3 moments · 1 line", "Episode 14 of 28".
- Empty states say what goes there and how to add it: "Nothing ranked here yet", "No images here yet".
- No exclamation marks, emoji, or "Oops".
