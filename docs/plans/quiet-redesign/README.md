# Quiet redesign (follow-up to Keyframe)

Last updated: 2026-12-02. Status: **plan only, nothing implemented.** Waiting on two decisions (below).

Keyframe (phases 0–12) works, but the look is visually noisy and does not feel premium. This plan keeps Keyframe's behaviour and data contract and replaces its visual layer with a quieter one: one accent, one serif for headings and notes, and very little chrome.

## Design sketches

Canvas: https://claude.ai/artifact/D9KX4LxaiMow8h4brByX6e

- **Direction A, "Screening Room":** near-black background, cover art is the only colour. Screens: Home, Library, Title page, Journal, phone Home.
- **Direction B, "Notebook":** the same layouts on warm paper (`#F5F1E8`) with dark ink. Screens: Home, Journal.

| Token | A (dark) | B (paper) |
|---|---|---|
| Background | `#0F0F11` | `#F5F1E8` |
| Text | `#ECEAE4` | `#1E1B16` |
| Secondary text | `#A19E96` | `#6A6359` |
| Divider | `rgba(236,234,228,0.09)` | `rgba(30,27,22,0.09)` |
| Accent (primary action only) | `#F0603F`, dark text | `#B8432A`, white text |

Fonts: **Newsreader** (headings and notes), **Inter** (UI), **Noto Sans JP** (small original-title line only).

## Decisions needed before coding

1. **Direction:** A, B, or A with B's paper used only for the Journal.
2. **Branch:** keep stacking on `design/keyframe-redesign` (PR #5), or branch off it.

## What makes the current build noisy

Found by running this branch with `seed_journal` data at 1440×900 and 390×844. Full-page "before" screenshots (taken at `6cb3a06`) are in [`baseline/`](./baseline): `d-*` desktop (downscaled to 1000px wide), `m-*` phone. Covers show placeholders because the seed data has no artwork.

| Desktop | Phone |
|---|---|
| [Home](./baseline/d-home.jpg), [Anime](./baseline/d-anime.jpg), [Title](./baseline/d-title.jpg), [Books](./baseline/d-books.jpg), [Book](./baseline/d-book.jpg), [Characters](./baseline/d-characters.jpg), [Journal](./baseline/d-journal.jpg), [Me](./baseline/d-me.jpg), [Settings](./baseline/d-settings.jpg) | [Home](./baseline/m-home.jpg), [Title](./baseline/m-title.jpg), [Journal](./baseline/m-journal.jpg) |

1. Too many colour systems on one screen: blue-black studio, bright paper slips, vermilion, gold, teal, per-title accent, vertical Japanese text.
2. Every section heading is condensed all-caps (MOMENTUM, NEXT UP, EPISODE MAP), so nothing stands out.
3. Notes carry the most decoration: a white paper slip with binder holes, ruled lines and a row of bordered tags. On the dark background they glare.
4. Too much is boxed: Home has 4 stat cards, Me has 6 stat cards and 20 achievement cards, the title page has 3 stat cards.
5. The game layer leads Home (XP, level, "0 DAY STREAK"). A zero streak shown daily is discouraging.
6. Duplicated metadata and controls: Journal shows each entry's details twice plus 4 buttons per entry (~96 buttons on the page). The title page shows "Season 1 · Season 1".
7. Placeholder covers use large capitals that break mid-word ("MEDITATION S", "STEIN S;GAT E").
8. Bugs: the sidebar stops at 900px instead of the full page height; the Library header wraps to two rows; the Library toolbar has 3 dropdowns plus 4 view modes.

## Phases

Frontend only. Keep: the API contract, optimistic +1, append-safe notes, Quick Log, Finale, ⌘K, and the progression toggles in `animelog_game_prefs_v1`.

| # | Phase | Status | What changes |
|---|-------|--------|--------------|
| 1 | Foundations | ⬜ | Replace `--kf-*` with a small token set (background, surface, divider, 3 text greys, 1 accent). Status = text + small dot. Rating = plain number, no gold chip. Newsreader + Inter, sentence-case headings; drop Archivo and all-caps. Placeholder cover = solid colour + small serif title, never breaking words; per-title accent only feeds that colour. |
| 2 | Navigation | ⬜ | Sidebar → top bar: Home, Library, Journal, Me, search (⌘K), "+ Log". Phone keeps the bottom tab bar. Remove nested Library links, counts, footer stats and Collapse. |
| 3 | Home | ⬜ | Four parts: continue item, one past note, a one-line monthly summary, shelves (recently finished, up next). XP, streak and milestone move to Me. "Finish the story" shows only when a finished title has no note. |
| 4 | Title page | ⬜ | No boxed hero. Cover beside title; releases as pills; one progress line with 2–3 actions. Two columns: note, episodes, rewatches, characters on the left; plain details list on the right. Drop the 3 stat cards. |
| 5 | Journal | ⬜ | Filters in a left column. Entries grouped by month: small cover, one meta line, serif note, rating. Edit / Add to note / Copy / Make card appear on hover or focus only. Read mode becomes the default look. |
| 6 | Library, Characters, Books | ⬜ | One toolbar: filter, Status, Sort, "More filters" (genre, studio). Grid and List only; By Year and Hall of Fame move to Sort or Me. Characters: round initial/portrait + serif "why", no blank lined cards. |
| 7 | Me | ⬜ | One summary sentence, activity calendar, top genres. Achievements as a compact list with unlocked ones collapsed. Hall of Fame and Recap stay as links. |
| 8 | Cleanup | ⬜ | Remove unused CSS (about 15k lines of CSS under `Frontend/src` today). Update `Frontend/design.md`. Browser check on desktop and mobile per `Frontend/AGENTS.md`. |

## Running it locally for review

```bash
cd Backend
# needs SECRET_KEY and CLOUDINARY_* in Backend/.env (dummy values are fine for local review)
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed_journal
.venv/bin/python manage.py runserver
cd ../Frontend && npm run dev
```
