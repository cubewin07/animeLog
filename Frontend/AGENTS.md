# Frontend

SPA for the personal anime journal (books were removed in the moments redesign, D5). React 19, TypeScript, Vite and React Router. Proxies to the Django REST API at `/api/`.

## The app (`src/redesign/`)

The moments redesign (plan: `docs/plans/moments-redesign/`) replaced the old Keyframe app in Stage 6. `src/main.tsx` only loads `src/redesign/main.tsx`; the folder keeps its name so history stays readable.

- **Design:** follow `docs/plans/afterglow-merge/DESIGN.md`, which builds on `docs/plans/moments-redesign/DESIGN.md` and wins where they differ. Tokens are in `src/redesign/styles/tokens.css` (keep in step with `design/tokens.css`). Use the tokens, never a raw colour or size that has one.
- **Data:** call the API only through `api/endpoints.ts`. Read with `useApi(paths.x())`: GETs are cached and shared by path. After a write, call `invalidate('/prefix/')`, or `setData(path, response)` when the server returns the new state (rankings do: use `data/rankings.ts`). Render reads through `<Async>` for loading, error and empty states.
- **The tint:** a show's colour comes from its cover (`ui/tint.ts`, `tintVars`, `clampForText`). Wrap a surface in `TintedHero` to tint it. The glow is allowed only on the Watching card, show and character heroes, the finale, the Recap and Journal read mode; everything else stays paper and ink. A show with no cover gets `GeneratedCover` (one glyph in the `compact` slot) and a character with no portrait gets `GeneratedPortrait` (initials on their show's colour), never an empty box. Status is a `StatusDot` shape plus a word, never colour alone.
- **Logging:** log through `useLogEpisode` (`data/sessions.ts`). After a log on a page with a card, show `EpisodeLoggedBar` (a labelled `region` with score, one thought, S / L / C moment buttons and *Undo*, which calls `unlog`); elsewhere (⌘K) a toast with *Undo*. S, L and C open a new moment anywhere (`shell/useCaptureKeys.ts`).
- **Width:** pages use the whole window (no `max-width` on `.page` or its sections; sides are `--gutter`). Put `max-width: var(--measure)` only on running prose.
- **Building blocks** (`ui/`): `Dialog`, `ImageViewer`, `Dropzone`, `Toast` (`useToast`), `MomentCard` / `MomentGrid`, `RankingList` (every row a draggable card, plus ↑/↓) with `useRankDrag` (one drag for mouse, finger, pen and keyboard; the maths in `reorder.ts`), `rankings/Shelf` (what isn't ranked yet, dragged in or *Add to the end*; never "Place here" slots), `ImageTile`, `KindLabel`, `TintedHero`, `GeneratedCover`, `StatusDot`, `EpisodeMap`, `shareCard.ts` (draws a Recap slide or finale card to PNG, then shares or downloads it), `tabs.ts` (`rovingTabIndex` for arrow keys in a tablist), icons, `format.ts`, `keys.ts` (`isTyping` for shortcuts) and `images.ts`.
- **Pictures:** draw every picture through `sized(url, SLOT.x)` from `ui/images.ts`, so Cloudinary sends one sized for its slot. In long walls and lists use `useLazyBackground` (or `ImageTile`) so pictures load as they come into view. Add a `SLOT` entry for a new kind of slot.
- **Deletes:** every DELETE answers with an `undo` token. Show it with `useDeletedToast` (`data/useUndo.ts`), which offers *Undo* and ⌘Z for 8 seconds. Never delete without it.
- **Features:** `moments/` (the editor, `useMomentOpener` for viewer-or-editor, `AddButtons`, and the pure `draft.ts`), `gallery/` (`useGalleryViewer` with Use as cover / portrait, `useUpload`, `CoverPicker`, `AddImagesDialog`, the Gallery tab), `rankings/RankingBoard` (a ranking with its sidebar of views; Characters and Favorites use it), `titles/` (+ Add show with the MyAnimeList search, the season / movie editor, Edit show; rules in `titles.ts`). Render each hook's `element` once in the page.
- **Pages** (`pages/`): one file or folder per place, wired in `routes.tsx`, plus `MePage` (`/me`), `RecapPage` (`/me/recap/:year`), `FinishedShow` (the full-screen finale), `SettingsPage` (theme, XP switch, backup) and `FindArtPage` (`/settings/find-art`). Keep logic that needs no React in `data/` (`library.ts`, `watching.ts`, `journal.ts`, `recap.ts`, `resurface.ts`, `findArt.ts`, `backup.ts`…) with a test beside it. XP, streak and achievements live in `data/progression/` and show only on Me and in the level chip (M7; replaces D1).
- **Old addresses:** `redirects.ts` sends the old app's URLs (`/anime/:id`, `/notes`, `/rewatches`, `/new/...`) to their new place. Add a rule there when a URL moves.
- **Shell** (`shell/`): top bar, the six places in `nav.ts`, search and ⌘K (`searchModel.ts`: the Actions group comes first, but a typed title puts *Open <Show>* first), the level chip, the live-session pill, and the theme switch (`theme.ts`; `index.html` applies the saved theme before first paint).

## Intended stack (locked)

Vite + React + TypeScript. Talks to the Django API at `/api/`.

Not Next.js, not Vue, not Django templates. Skip Next.js/RSC rules in `vercel-react-best-practices`; keep client, re-render, and bundle rules that apply to a Vite SPA.

## Commands (after scaffold)

Run from `Frontend/`.

| Command | What |
|---------|------|
| `npm install` | Install deps |
| `npm run dev` | Vite dev server (proxy `/api` to Django `:8000`) |
| `npm run typecheck` | TypeScript strict typecheck (`tsc --noEmit`) |
| `npm run build` | Production build |
| `npm run lint` | ESLint check |
| `npm test` | Vitest unit tests |
| `npm run e2e` | Playwright flows and axe checks (`e2e/`). Starts its own Django on `Backend/.e2e` (`config.e2e_settings`) and its own Vite; uses your installed Chrome |
| `npm run e2e:visual` | Compare screenshots with `e2e/visual.e2e.ts-snapshots` (macOS only; not in CI) |
| `npm run e2e:update-visual` | Save new screenshots after a deliberate visual change. Look at them first |

Proxy `/api` in `vite.config.ts` to `http://127.0.0.1:8000` (or `ANIMELOG_API`, which the end-to-end tests set) so the browser stays same-origin during dev.

Every end-to-end test starts from an empty journal and builds what it needs through `e2e/support.ts` (`journal.show`, `journal.moment`, `journal.rank`…). Find things by role and name, the way a person or a screen reader would. The accessibility test runs axe (WCAG 2.2 AA) on every screen in light and dark: add a new page to its list.

## Product

The UI is a **journal**, not MyAnimeList.

- A title row without `notes` / `why` is incomplete. Make writing the lesson easy, not buried behind a tiny icon.
- The six places: **Watching** (`/`, with the watch session at `/watch/:id`), **Library** (`/library`, show pages at `/show/:id`), **Characters** (`/characters`, `/character/:id`), **Gallery**, **Favorites** and **Journal** (`/journal`, with read mode), plus **Me** (`/me`) and **Settings** (`/settings`), both linked in the footer.
- Use plain fan vocabulary everywhere (`Show`, `Season`, `Movie`, `Episode`, `Moment`, `Scene`, `Line`, `Character`, `Note`).
- Status values must match `AnimeStatus` in `Backend/animeLog/models.py` (`titles/titles.ts` `STATUSES`).
- Rating is 1–10 or empty. Progress is episodes (or a movie's minutes) vs an optional total.

## Visual direction

See `docs/plans/afterglow-merge/DESIGN.md` (on top of `docs/plans/moments-redesign/DESIGN.md`): images first, paper and ink in light, graphite in dark, with the show's tint only where the spec allows it. The old Keyframe system (`--kf-*`, `design.md`) is gone; don't bring it back, and don't add GSAP or an icon library (icons are in `ui/icons.tsx`).

After building a screen, check desktop (`1440×900`) and mobile (`390×844`) viewports, keyboard focus (`Tab`/`Escape`/`⌘K`), accessible labels, and `prefers-reduced-motion`. A button's spoken name must contain its visible words (WCAG 2.5.3): prefer naming it by its own text, with `visually-hidden` words added, over an `aria-label` that says something else.

## Talking to Django

- Types for API payloads live in the frontend and must follow DRF JSON (plain objects). Do not invent a `{ data: { attributes } }` wrapper.
- Shared enums (status strings, rating range) stay in sync with the backend models. If you need a new status, change the Django `TextChoices` first.
- Do not call SQLite or import Python. The API is the contract.
- Loading / empty / error states are required on every list and form.

## Code style

- Functional components, TypeScript strict.
- Colocate component + styles. No giant `utils.ts` dumping ground.
- Fetch through `src/redesign/api/endpoints.ts`, not inside random components.
- Accessible labels, keyboard focus, `prefers-reduced-motion`.

## Scaffolding the app

If `package.json` is missing, create a Vite React TypeScript app in this directory (not a nested extra folder). Add a `/api` proxy and a README only if asked.

Until the API exists, you may mock the contract from `Backend/animeLog/models.py` — same field names — then swap the mock for `fetch`.
