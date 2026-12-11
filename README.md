# AnimeLog 📖✨

> A personal anime journal designed to preserve **memories, reflections, and lessons learned** — not just catalog metadata.

[![Django](https://img.shields.io/badge/Django-6.1-092E20?logo=django&logoColor=white)](https://www.djangoproject.com/)
[![DRF](https://img.shields.io/badge/Django_REST_Framework-3.18-red?logo=django)](https://www.django-rest-framework.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Cloudinary](https://img.shields.io/badge/Cloudinary-Media_Storage-3448C5?logo=cloudinary&logoColor=white)](https://cloudinary.com/)

---

## 🌟 Philosophy & Overview

Most trackers treat media as a checkbox or status counter. **AnimeLog** is crafted with a different purpose: **every title, rewatch, and character is a vessel for personal insights and life lessons**.

Catalog fields (status, progress, ratings, release dates) exist to give each memory a structured home. Whether recording thoughts on a specific season, taking notes on a single pivotal episode, logging a deeper second viewing, or reflecting on why a fictional character left a mark, AnimeLog makes reflection the central experience.

---

## ✨ Key Features

### 📺 1. Multi-Tier Anime Architecture (Series → Seasons & Movies)
- **Hierarchical Structure**: Group multiple seasons and movies under unified Anime Series (e.g. *Frieren: Beyond Journey's End*, *Steins;Gate*, *Monogatari Series*).
- **Per-Season & Per-Movie Tracking**: Track status (`WATCHING`, `COMPLETED`, `ON_HOLD`, `DROPPED`, `PLAN_TO_WATCH`), progress (episodes/minutes), ratings (1–10 scale), dates, studios, and extensive reflections.
- **Episode-by-Episode Notes**: Take granular, timestamped notes and episode-specific ratings within any season.

### 🔁 2. First-Class Rewatch Timeline
- Rewatching media often uncovers nuances missed the first time. AnimeLog treats rewatches as first-class citizens, tracking repeat passes per season or movie along with evolving takeaways and updated scores.

### 🎭 3. Favorite Characters & Takeaways
- Log memorable characters and articulate *why* they resonated, linking them to their respective series and visual media galleries.

### 🖼️ 4. Media Library & Cloudinary Integration
- Built-in folder hierarchy and image manager (`Folder` & `Image` models).
- Direct integration with Cloudinary cloud storage for covers and gallery artwork.
- Media picker modal embedded across all entry creation and editing forms.

### 📊 5. Moments, Rankings & Notes
- Image-first pages: Watching, Library, each show's page, Favorites and Notes.
- Save moments from a show's images, rank shows, seasons and characters, and earn XP for writing.
- Settings for the light / dark theme and for JSON or Markdown backups.

> Books were removed in 2026. Migration `0014_remove_books` writes every book to `Backend/backups/books-*.json` before it deletes them, and the XP books earned is kept.

---

## 🏗️ Architecture & Tech Stack

```
anime_log/
├── Backend/                 # Django 6.1 + Django REST Framework backend
│   ├── animeLog/            # Core app (models, serializers, views, admin, signals)
│   │   ├── management/      # Custom commands (e.g., `seed_journal`)
│   │   ├── migrations/      # Database migrations
│   │   ├── models.py        # Domain schema & constraint validations
│   │   ├── serializers.py   # DRF ModelSerializers with nested representations
│   │   ├── signals.py       # File cleanup and lifecycle signals
│   │   ├── views.py         # DRF ViewSets & custom StatsView
│   │   └── tests.py         # Full automated test suite (APITestCase & Model tests)
│   ├── config/              # Project settings, URL routing, CORS & Cloudinary setup
│   ├── requirement.txt      # Python dependencies
│   └── manage.py            # Django CLI entrypoint
├── Frontend/                # Vite + React 19 + TypeScript Single Page Application
│   ├── src/
│   │   ├── main.tsx         # Entry point: loads the app in `redesign/`
│   │   └── redesign/        # The app: shell, pages, moments, rankings, titles, gallery
│   │       ├── api/         # Typed API client and endpoint paths
│   │       ├── data/        # Pure helpers (library, XP and achievements, backups)
│   │       ├── pages/       # Routed pages (Watching, Library, Show, Favorites, Notes, Settings)
│   │       └── styles/      # Plain CSS tokens and base styles
│   ├── package.json
│   └── vite.config.ts       # Vite configuration with `/api` proxy
└── docs/                    # Architecture plans and technical documentation
```

### Stack Summary

| Layer | Technologies |
|---|---|
| **Backend** | Python 3.14, Django 6.1, Django REST Framework, SQLite, `django-cors-headers`, `django-environ` |
| **Media Storage** | Cloudinary, `django-cloudinary-storage`, Pillow |
| **Frontend** | React 19, TypeScript, Vite 8, React Router 7 |
| **Styling** | Plain CSS with design tokens, light and dark themes, responsive layout |

---

## 🚀 Getting Started

### Prerequisites
- **Python 3.14+**
- **Node.js 18+** & **npm**
- (Optional) **Cloudinary Account** for cloud image uploads (local storage / placeholder fallbacks supported)

---

### Backend Setup

1. **Navigate to the Backend directory and activate a virtual environment**:
   ```bash
   cd Backend
   python3 -m venv .venv
   source .venv/bin/activate   # On Windows: .venv\Scripts\activate
   ```

2. **Install dependencies**:
   ```bash
   pip install -r requirement.txt
   ```

3. **Configure Environment Variables**:
   Create a `.env` file in `Backend/`:
   ```env
   SECRET_KEY=django-insecure-local-dev-key-change-in-production
   DEBUG=True
   CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
   CLOUDINARY_API_KEY=your_cloudinary_api_key
   CLOUDINARY_API_SECRET=your_cloudinary_api_secret
   ```

4. **Apply database migrations**:
   ```bash
   python manage.py migrate
   ```

5. **(Optional) Seed sample journal data**:
   Populate genres, studios, series (*Frieren*, *Steins;Gate*, *Vinland Saga*), seasons, movies, episode notes, rewatches, and characters:
   ```bash
   python manage.py seed_journal
   ```

6. **Create a superuser (for Django Admin)**:
   ```bash
   python manage.py createsuperuser
   ```

7. **Start the Django development server**:
   ```bash
   python manage.py runserver
   ```
   - Backend API: `http://127.0.0.1:8000/api/`
   - Django Admin: `http://127.0.0.1:8000/admin/`

---

### Frontend Setup

1. **Navigate to the Frontend directory**:
   ```bash
   cd ../Frontend
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Start the Vite development server**:
   ```bash
   npm run dev
   ```
   - Access the application at `http://localhost:5173` (requests to `/api` are automatically proxied to Django on port `8000`).

---

## 📡 REST API Reference

All endpoints return and consume DRF standard JSON objects:

| Endpoint | Method(s) | Description |
|---|---|---|
| `/api/series/` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | List & manage Anime Series (with nested seasons & movies) |
| `/api/seasons/` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | Manage Anime Seasons (ratings, progress, notes, studios) |
| `/api/movies/` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | Manage Anime Movies (minutes, ratings, notes, studios) |
| `/api/episode-notes/` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | Granular episode notes and episode ratings |
| `/api/characters/` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | Favorite characters and lessons learned |
| `/api/rewatches/` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | Rewatch logs targeting a season or movie |
| `/api/genres/` | `GET`, `POST`, `DELETE` | Shared genres |
| `/api/studios/` | `GET`, `POST`, `DELETE` | Production studios |
| `/api/folders/` | `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | Nested folder hierarchy for media organization |
| `/api/images/` | `GET`, `POST`, `DELETE` | Image uploads, metadata, and folder assignments |
| `/api/images/import-url/` | `POST` | Safely download and ingest remote artwork from trusted CDNs |
| `/api/lookup/` | `GET` | Zero-key search against MyAnimeList (Jikan v4) |
| `/api/export/` | `GET` | Full journal export in JSON or Obsidian-ready Markdown with `[[wikilinks]]` |
| `/api/import/mal/` | `POST` | Import user history from public MyAnimeList profile |
| `/api/import/json/` | `POST` | Merge or restore from structured JSON backup |
| `/api/stats/` | `GET` | Aggregated journal stats & overview analytics |
| `/api/moments/` | `GET`, `POST`, `PATCH`, `DELETE` | Scenes, lines and character moments, with ordered images |
| `/api/sessions/` | `GET`, `POST`, `DELETE` | The episode clock: start, pause, resume, finish |
| `/api/rankings/{kind}/` | `GET`, `POST` | One all-time order per kind, seen by genre, show or list; place, move, remove |
| `/api/rank-lists/` | `GET`, `POST`, `PATCH`, `DELETE` | Your own lists |
| `/api/gallery/`, `/api/search/` | `GET` | Every image once; the top-bar search |
| `/api/undo/{token}/` | `POST` | Puts back what a delete removed (every delete answers with a token, kept for an hour) |

---

## 🤖 AI Agent & Agensi.io Companion Skill

AnimeLog includes a standalone, commercial-grade AI Agent skill compatible with **Claude Code, Cursor, Windsurf, Copilot, and 20+ agents** under [`skills/animelog-journal/`](skills/animelog-journal/):

- **Dual-Mode Architecture:** Connects automatically to the running local Django/React desk (`http://127.0.0.1:8000`), or operates 100% offline via local storage (`~/.animelog/journal.json`).
- **Zero Third-Party Dependencies:** `scripts/animelog_cli.py` uses standard library Python only, with zero security attack surface.
- **Socratic Reflection Prompts:** Genre-specific 3-question reflection protocols for shonen, seinen, slice-of-life, and literature.
- **Linked Obsidian Vault Export:** Exports titles, characters, rewatches, and books into linked Obsidian `.md` notes connected with `[[wikilinks]]`.

```bash
# In Claude Code, Cursor, or terminal:
python3 skills/animelog-journal/scripts/animelog_cli.py lookup-anime "Frieren"
python3 skills/animelog_cli.py reflect --title "Frieren" --genre slice-of-life
python3 skills/animelog_cli.py log-anime "Frieren: Beyond Journey's End" --status COMPLETED --rating 10 --notes "A masterclass on the passage of time."
python3 skills/animelog_cli.py export-obsidian --out ./my-obsidian-vault
```

---

## ⚙️ Environment & Production Notes

- **Local Development:** Defaults to `DEBUG=True` with `ALLOWED_HOSTS=[]` and `AllowAny` permissions for smooth paired React SPA development.
- **Production Deployment:** Set `DEBUG=False`, configure explicit `ALLOWED_HOSTS` (e.g. `ALLOWED_HOSTS=yourdomain.com`), provide a strong `SECRET_KEY`, and enable authentication in `REST_FRAMEWORK['DEFAULT_PERMISSION_CLASSES']` as appropriate.

---

## 🧪 Testing & Validation

### Backend Tests
The backend includes test coverage for model constraints, database integrity checks, nested serializers, and API endpoints:

```bash
cd Backend
source .venv/bin/activate
python manage.py test animeLog
```

### Frontend Checks
```bash
cd Frontend
npm run lint
npm run typecheck
npm test
npm run build
npm run e2e          # Playwright flows + axe, on a throwaway database
npm run e2e:visual   # screenshot comparison (macOS)
```

---

## 📜 Domain & Design Guidelines

- **Memories First**: Always record the *lesson* or *reflection* alongside status and numbers.
- **Rating Consistency**: Normalized 1–10 scale across all media, seasons, movies, and episodes.
- **Progress Tracking**: Count-based (e.g. Episode 14 / 28), rather than percentage-based.
- **DRF Plain JSON**: Consistent JSON output from serializers without artificial wrapping envelopes.

---

## 📄 License

This project is open-source for personal use and learning.
