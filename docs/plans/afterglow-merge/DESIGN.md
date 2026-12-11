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
