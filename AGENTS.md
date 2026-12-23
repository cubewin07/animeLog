# anime_log

Personal anime journal. The product is not a catalog of titles — it is a place to keep **memories and lessons** from watching. Catalog fields (title, status, progress, rating) exist so each lesson has a home.

This is one of my personal projects, built to be used daily and kept long-term. Prefer idiomatic Django/DRF over clever Python or a second backend framework, so the codebase stays consistent and easy to maintain.

## Layout

```
anime_log/
  AGENTS.md              # this file — full-stack / repo-wide
  Backend/               # Django 6.1 + SQLite (see Backend/AGENTS.md)
  Frontend/              # Vite + React + TypeScript SPA (see Frontend/AGENTS.md)
  Extension/             # Chromium MV3 watch-capture extension (see Extension/AGENTS.md)
  .grok/agents/          # spawnable agent types: backend, frontend, fullstack
  .grok/skills/          # project skills
```

Before changing a tree, read its `AGENTS.md`. Nested files win on conflict.

## What the models mean

Source of truth: `Backend/animeLog/models.py`.

| Model | Role |
|-------|------|
| `AnimeSeries` / `AnimeSeason` / `AnimeMovie` | A show you are logging and its releases. `notes` is the lesson/memory. A series has a `gallery_images` set and a chosen `cover_image`. |
| `Rewatch` | A later pass through an anime. First-class because rewatching is how lessons deepen. Seasons, movies and rewatches also keep a `context`: your life at the time. |
| `FavoriteCharacter` | A character worth remembering. `why` is the lesson; `cover_image` is the portrait; `images` is their gallery. |
| `Moment` | A scene, line or character moment from a show, with ordered images (`MomentImage`) and the characters involved. Asked for in the moments redesign. |
| `WatchSession` | One sitting with an episode or movie: the watch-along clock, then a score and one thought. At most one open at a time. |
| `RankEntry` / `RankList` / `RankListItem` | One all-time order per kind (anime, scenes, lines, character moments, characters) plus your own lists. Change positions only through `animeLog/services/rankings.py`. |
| `Genre` | Tag on a series. |
| `Studio` | Anime-only production studio. |
| `Folder` / `Image` | Media library (Cloudinary-backed covers and galleries). |
| `ActivityEvent` | Timestamped journal progress and writing milestones powering streaks and XP. Events for removed books (`target_type="book"`) are kept on purpose: XP still counts them. Progress a season or movie is added with is `backfilled` (watched before today): no streak, no activity grid, not in *This week*. |
| `ClientToken` | Scoped personal API token for the browser extension, MCP server, or other clients (`Authorization: Token <key>`). Stored SHA-256 hashed; raw key shown once on creation. |
| `ExternalId` | Maps an external provider ID (e.g. `myanimelist`, `anikoto`) to a series and optionally a season or movie. Unique on `(provider, value)`. |

Do not add quote/highlight/tag models unless asked. Extend the existing ones. (`Moment` is the one exception, asked for in the moments redesign: lines live there, not in a separate quote model.)

## Agent routing

| Work | Agent |
|------|--------|
| Models, admin, migrations, DRF, tests under `Backend/` | `backend` |
| UI, Vite/React, client API, styling under `Frontend/` | `frontend` |
| Chromium MV3 extension under `Extension/` | `extension` |
| Features that need both, API contract, CORS, end-to-end | `fullstack` |

Spawn `backend` / `frontend` for independent slices. Keep contract work (serializer shape, status enums, URL paths) on the parent or `fullstack` so the two sides do not drift.

## Stack decisions (locked)

- Backend: Django 6.1, app `animeLog`, SQLite, Django admin, **Django REST Framework** for the JSON API.
- Frontend: **Vite + React + TypeScript**. Not Next.js, not Django templates, not HTMX.
- Extension: **Chromium MV3 (Dia / Chrome)**, Vite + TypeScript, React for extension pages only.
- API JSON: DRF serializer output. Do **not** wrap in a JSON:API `{ data: { type, attributes } }` envelope (the `rest-api-design` skill suggests that; this repo overrides it).
- API prefix: `/api/` with no version segment until a breaking change actually needs one.

## Cross-cutting rules

- Use Context7 (`/context7`) for Django 6.1 / DRF / React docs. Do not guess APIs from older Django.
- Python 3.14, venv at `Backend/.venv`. Deps file is `Backend/requirement.txt` (filename is a typo; do not rename unless asked).
- Keep `AnimeStatus` values identical on the frontend.
- Deleting anything the app shows must be undoable: use `services/undo.py` on the backend and `useDeletedToast` on the frontend.
- Books were removed in the moments redesign (D5). Migration 0014 writes them to `Backend/backups/books-*.json` before dropping the table. Don't bring books back.
- XP, level, streak and achievements show only on Me (`/me`) and in the top-bar level chip, and Settings → *Show XP and streak* hides them (M7 in `docs/plans/afterglow-merge/DESIGN.md`, which replaces the moments redesign's D1). Never put XP on the finale or a logging screen.
- Logging an episode is one call, `POST /api/sessions/log/`, and must stay undoable through `POST /api/sessions/{id}/unlog/`, which restores the progress it replaced.
- Rating is 1–10 or null. Progress is a count (episodes, or a movie's minutes), not a percentage.
- CORS is required once the SPA talks to Django; configure it in Django, not by disabling the browser.
- API & MCP auth is gated by `API_REQUIRE_AUTH` (default `False` locally; set `True` when hosted). Clients such as the watch-capture browser extension authenticate with scoped `ClientToken`s via `Authorization: Token <key>`; token management (`/api/client-tokens/`) is session-only.
- Do not commit `.venv`, `__pycache__`, `node_modules`, or `db.sqlite3` going forward.
- Do not treat the checked-in `SECRET_KEY` as production-ready.

## Skills

| Skill | When |
|-------|------|
| `django-backend` | Models, migrations, admin, DRF, Django tests |
| `rest-api-design` | Resource URLs, methods, status codes (ignore its JSON:API envelope) |
| `frontend-design` | New screens or visual identity |
| `vercel-react-best-practices` | React code (SPA subset only — skip Next.js/RSC rules) |
| `web-design-guidelines` | UI/accessibility review |
| `webapp-testing` | Browser verification of local UI |
| `context7` | Current library docs |
| `animelog-journal` | Commercial Agensi Socratic journal companion skill (`skills/animelog-journal/`) |
