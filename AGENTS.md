# anime_log

Personal anime/book journal. The product is not a catalog of titles — it is a place to keep **memories and lessons** from watching and reading. Catalog fields (title, status, progress, rating) exist so each lesson has a home.

This is one of my personal projects, built to be used daily and kept long-term. Prefer idiomatic Django/DRF over clever Python or a second backend framework, so the codebase stays consistent and easy to maintain.

## Layout

```
anime_log/
  AGENTS.md              # this file — full-stack / repo-wide
  Backend/               # Django 6.1 + SQLite (see Backend/AGENTS.md)
  Frontend/              # Vite + React + TypeScript SPA (see Frontend/AGENTS.md)
  Extension/             # Chromium MV3 watch-capture extension (see Extension/AGENTS.md); spikes/ is the Phase 0 test extension
  .grok/agents/          # spawnable agent types: backend, frontend, fullstack
  .grok/skills/          # project skills
```

Before changing a tree, read its `AGENTS.md`. Nested files win on conflict.

## What the models mean

Source of truth: `Backend/animeLog/models.py`.

| Model | Role |
|-------|------|
| `AnimeSeries` | A franchise that groups seasons and movies (e.g. *Frieren*). |
| `AnimeSeason` / `AnimeMovie` | A release you are logging (status, progress, rating, dates). `notes` is the lesson/memory. |
| `EpisodeNote` | A memory or note tied to one episode of a season, with an optional rating. |
| `Rewatch` | A later pass through a season, movie or single episode (generic relation). First-class because rewatching is how lessons deepen. |
| `Book` | A book you are logging. `notes` is the lesson/memory. |
| `FavoriteCharacter` | A character worth remembering. `why` is the lesson. |
| `Genre` | Shared tag across anime and books. |
| `Studio` | Anime-only production studio. |
| `Folder` / `Image` | Media library (Cloudinary-backed covers and galleries). |

## Agent routing

| Work | Agent |
|------|--------|
| Models, admin, migrations, DRF, tests under `Backend/` | `backend` |
| UI, Vite/React, client API, styling under `Frontend/` | `frontend` |
| Features that need both, API contract, CORS, end-to-end | `fullstack` |

Spawn `backend` / `frontend` for independent slices. Keep contract work (serializer shape, status enums, URL paths) on the parent or `fullstack` so the two sides do not drift.

## Stack decisions (locked)

- Backend: Django 6.1, app `animeLog`, SQLite, Django admin, **Django REST Framework** for the JSON API.
- Frontend: **Vite + React + TypeScript**. Not Next.js, not Django templates, not HTMX.
- API JSON: DRF serializer output. Do **not** wrap in a JSON:API `{ data: { type, attributes } }` envelope (the `rest-api-design` skill suggests that; this repo overrides it).
- API prefix: `/api/` with no version segment until a breaking change actually needs one.

## Cross-cutting rules

- Use Context7 (`/context7`) for Django 6.1 / DRF / React docs. Do not guess APIs from older Django.
- Python 3.14, venv at `Backend/.venv`. Deps file is `Backend/requirement.txt` (filename is a typo; do not rename unless asked).
- Keep `AnimeStatus` / `BookStatus` values identical on the frontend.
- Rating is 1–10 or null. Progress is a count (episodes or pages), not a percentage.
- CORS is required once the SPA talks to Django; configure it in Django, not by disabling the browser.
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
