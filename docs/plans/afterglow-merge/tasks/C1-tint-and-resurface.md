# C1: Show tint and journal resurfacing logic (Stages 1–2, pure logic)

**Worktree:** `.worktrees/logic` · **Branch:** `afterglow/c1-tint-logic` · **Front end, no visible UI yet.**

Pure functions with tests, which later screens build on. Don't change any page or stylesheet. Read `Frontend/AGENTS.md`, `Frontend/src/redesign/ui/images.ts` (`sized`, `UPLOAD`), and the draft `docs/plans/afterglow-merge/design/Watching.dc.html` (its tint and glow values).

## `Frontend/src/redesign/ui/tint.ts`

- `type Theme = 'dark' | 'light'`
- `interface ShowTint { tint: string; glow: string; coverBg: string; coverInk: string }`: CSS values, `glow` being a complete `linear-gradient(...)`.
- `hashTint(seed: string): string`:
  - Turns any seed (the show title) into a deterministic `#rrggbb`.
  - Uses an FNV-1a hash for the hue (0–359); saturation 38 %, lightness 46 %.
  - The same seed always gives the same colour; an empty seed gives a fixed neutral `#5F6B7A`.
- `tintPalette(base: string, theme: Theme): ShowTint`. Work in HSL. Keep the hue and saturation (saturation capped at 55 %).
  - `coverBg`: lightness clamped to 24–34 %.
  - `coverInk`: `#F4F1EA`.
  - `tint`: lightness 70 % in dark, 38 % in light.
  - `glow`: `linear-gradient(180deg, rgba(base, A), rgba(base, B) 70%)`, where A/B is .30/.06 in dark and .34/.08 in light.
- `contrastRatio(a: string, b: string): number`: the WCAG relative-luminance formula. It's used by the tests and later by the design checks.
- `averageColorUrl(url: string): string | null`: a Cloudinary URL that asks for the 1×1 average of the image (`w_1,h_1,c_scale` inserted after `/upload/`, replacing any sizing `sized()` added). Returns `null` for a URL that isn't from Cloudinary.
- `readAverageColor(url: string): Promise<string | null>`:
  - Loads `averageColorUrl(url)` with `crossOrigin = 'anonymous'` and reads the one pixel through a canvas.
  - Resolves `null` on any error.
  - Caches results in memory and in `localStorage` under `animelog_tint_v1` (an object keyed by URL, at most 300 entries, oldest dropped first).
- `useShowTint(series: { title: string; cover_url?: string | null } | null | undefined, theme: Theme): ShowTint`:
  - Returns the hash palette immediately, then the cover's palette once it's read.
  - Read the real cover field name off the series type in `api/types.ts`; don't invent one.
  - Read the theme from the existing `theme.ts` if it exposes the resolved theme; otherwise take it as a parameter as written here.

## `Frontend/src/redesign/data/resurface.ts`

- `interface ResurfaceEntry { id: string; seriesId: number; date: string /* ISO date */ }`. Extra fields pass through: make it generic, `pickResurfaced<T extends ResurfaceEntry>(...)`.
- `pickResurfaced<T>(entries: T[], today: Date, currentSeriesId?: number | null): T | null`. Only entries at least 30 days old count. In order:
  1. One from the same month and day in an earlier year (the most recent such).
  2. The most recent entry from `currentSeriesId`.
  3. A daily pick: the seed is `YYYY-MM-DD` of `today`, hashed with the same FNV-1a, and the result is the entry at `hash % length` over the entries sorted by `id`. It's stable for a day and changes the next.
  4. Otherwise `null`.

## Tests (Vitest, beside each file)

**`tint.test.ts`:**
- `hashTint` is deterministic and differs for different titles; an empty seed gives `#5F6B7A`.
- For 360 hues × both themes, `contrastRatio(coverInk, coverBg) >= 4.5`.
- `coverBg` lightness stays within 24–34 %.
- `averageColorUrl` works on plain and on `sized()` Cloudinary URLs; a URL from another host gives `null`.
- The cache drops the oldest entry past 300.

**`resurface.test.ts`:**
- Each of the three rules wins in its order.
- Entries under 30 days old are ignored.
- The same day gives the same pick; the next day may give a different one (use a set where it does).
- An empty list gives `null`.

## Commits

1. `feat(tint): hash and palette with contrast tests`
2. `feat(tint): average colour from Cloudinary with cache`
3. `feat(tint): useShowTint hook`
4. `feat(journal): pickResurfaced with tests`
