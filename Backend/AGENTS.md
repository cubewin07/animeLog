# Backend

Django 6.1 project. Settings module: `config.settings`. Single app: `animeLog` (camelCase — keep it; do not rename).

## Commands

Run from `Backend/` with `.venv` active (`source .venv/bin/activate`).

| Command | What |
|---------|------|
| `python manage.py runserver` | Dev server, http://127.0.0.1:8000/ |
| `python manage.py test` | App tests |
| `python manage.py makemigrations` | After model changes |
| `python manage.py migrate` | Apply migrations |
| `python manage.py createsuperuser` | Admin login |
| `.venv/bin/pip install -r requirement.txt` | Install deps |

Admin: http://127.0.0.1:8000/admin/

## Current state

Shipped:
- Domain models (`AnimeSeries`, `AnimeSeason`, `AnimeMovie`, `EpisodeNote`, `Rewatch`, `FavoriteCharacter`, `Genre`, `Studio`, `Folder`, `Image`, `ActivityEvent`).
- Moments redesign, Stage 7: deletes are undoable for an hour. `services/undo.py` keeps every row a delete removes (cascades, m2m links) and every foreign key it nulls in a `DeletedBatch` (migration 0015); `POST /api/undo/{token}/` puts them back with their old ids. DELETE on shows, seasons, movies, characters, moments and lists answers 200 `{"undo": token}` (`views_undo.UndoableDestroyMixin`); removing from a ranking or a list adds `undo` to its response. Use `delete_with_undo` for any new delete the app offers. It refuses to delete `Image`s (their files would go).
- Moments redesign, Stage 7: the JSON backup (version 2.0) also holds moments, rankings, lists, finished watch sessions, clips (by public id) and site links, by name rather than id (`services/backup.py`), and import restores episode notes, genres, studios, dates and when each thing was written. Restoring the same file twice adds nothing.
- End-to-end tests: `config.e2e_settings` (throwaway database and files in `Backend/.e2e`, dummy keys), `python -m config.e2e_reset`, and `POST /api/e2e/reset/` (routed only in `config.e2e_urls`). Run them from `Frontend/` with `npm run e2e`.
- Moments redesign, Stage 6: books removed after a JSON backup (migration 0014, D5). Old JSON backups still import; their books are skipped and counted (`skipped_books`).
- Moments redesign, Stages 2–3: `Moment` + `MomentImage`, `AnimeSeries.gallery_images`, `WatchSession`, `RankEntry` / `RankList` / `RankListItem`, and their API: `/api/moments/`, `/api/sessions/`, `/api/rankings/`, `/api/rank-lists/`, `/api/gallery/`, `/api/search/`, plus gallery and character-page actions on `/api/series/` and `/api/characters/`. Views live in `animeLog/views_moments.py`, serializers in `animeLog/serializers_moments.py`, rules in `animeLog/services/` (`moments`, `sessions`, `rankings`, `progress`, `gallery`, `search`, `images`). Full list: `docs/plans/moments-redesign/README.md` §7.
- DRF ViewSets & REST API under `/api/` (series, seasons, movies — including atomic `/seasons/{id}/progress/` and `/movies/{id}/progress/` — rewatches, characters, episode-notes, images, folders, activity, stats, lookup, export, import).
- Streamable HTTP MCP Server (`Backend/animeLog/mcp/`, v1.5.0) with 45 tools (18 for moments, sessions including `log_episode`/`amend_episode`/`unlog_episode`, rankings, rank lists and recap in `moment_tools.py`; plus `get_journal`, `get_stats`, undoable deletes, `undo_delete`, and `export_journal_backup` among the 27 tools in `tools.py`), 5 resources (`journal://stats`, `journal://active`, `journal://lessons`, `journal://taste-profile`, `journal://markdown-export`), 5 prompts (`socratic_reflection_interview`, `rewatch_perspective_diff`, `character_virtue_study`, `reflect_on_lessons`, `recommend_from_journal`).
- Cloudinary media integration & local image fallback.
- Watch capture, Phase 1: `ClientToken` (`auth.py`: `ClientTokenAuthentication`, `HasScope`, `APIAuthPermission`, `SessionOnlyPermission`, plus `check_mcp_asgi_auth` on `/mcp` in `config/asgi.py`, gated by `API_REQUIRE_AUTH`, `create_client_token` command, `/api/client-tokens/`), `ExternalId` (`services/external_ids.py`, `/api/external-ids/` with `?provider=&value=` lookup and undoable delete), and `Moment` media additions (`image_files` multipart upload into the `Moments` folder preserving `client_id` idempotency and validating before upload, `clip_public_id`/`clip_bytes`/`clip_duration_seconds`/`clip_url`, `services/clips.py` signed Cloudinary upload at `POST /api/moments/clip-upload/` and cleanup on delete/undo prune, after the transaction commits; migration `0017_watch_capture_models`).
- Full automated test suite (296 passing tests under `python manage.py test animeLog`). Redesign & watch-capture tests live in `test_moments*.py`, `test_sessions*.py`, `test_rankings*.py`, `test_gallery_api.py`, `test_search_api.py`, `test_journal*.py`, `test_recap_api.py`, `test_mcp_moments.py`, `test_undo.py`, `test_backup.py`, `test_client_tokens.py` and `test_external_ids.py`.

## Domain rules

`animeLog/models.py` is the schema. Match it.

- `notes` on `Anime`/`Rewatch` and `why` on `FavoriteCharacter` are the journal. Do not drop or hide them on the API.
- `context` on seasons, movies and rewatches is your life at the time. `/around/` on each lists what else was watched then (`services/around.py`); `/api/work-days/` reads Pulse (`services/pulse_days.py`, `PULSE_COMMAND`), is closed to client tokens and stores nothing.
- `Genre` and `Studio` are anime tags.
- Status enums stay as `TextChoices` with the current values (`WATCHING`, `PLAN_TO_WATCH`, …).
- Nested writes: creating an anime may include genres, studios, favorite characters. Rewatches are added after the anime exists.
- Prefer `select_related` / `prefetch_related` on list endpoints (anime → genres, studios, characters, rewatches).
- Rankings: never write `RankEntry.position` directly. Use `services.rankings` (`place`, `move_in_slice`, `place_in_slice`, `remove`). Genre, show and list views are slices of one all-time order per kind. *Not ranked yet* (`unranked`) leaves out shows you haven't started (every season and movie still Plan to watch with no progress); they can still be placed by hand.
- A moment's images are ordered by `MomentImage.position`; the lowest is shown on its card.
- Only one `WatchSession` may be open (`finished_at` empty). The database enforces it. Start, pause and finish through `services.sessions`; finishing moves progress with `services.progress.apply_progress_delta`, the same rule as the progress endpoints.
- New endpoints return images through `services.images.image_ref` / `thumb_url`, never raw file URLs in full size for lists.
- A SQL CHECK passes when a column is NULL. Constraints that need a value must say `field__isnull=False` too.
- Verify migrations against a copy of `db.sqlite3` (a scratch settings module pointing at the copy), never the real file.

## How to grow the API

When adding HTTP:

1. Add `djangorestframework` (and `django-cors-headers` once the SPA exists) to `requirement.txt`, then `INSTALLED_APPS`.
2. Model → serializer → viewset/APIView → `animeLog/urls.py` included from `config/urls.py` under `/api/`.
3. Use DRF default JSON (plain objects / lists). Pagination via DRF page number or limit/offset.
4. Keep Django admin working. It is the data-entry UI until the SPA covers the same flows.

Resources to expose (nouns, plural):

```
/api/genres
/api/studios
/api/anime
/api/anime/{id}/rewatches
/api/anime/{id}/favorite-characters
```

Follow the `rest-api-design` skill for methods and status codes. Do not use its `{ data: { type, attributes } }` envelope.

## Code style

- Django coding style: 4-space indent, `Model.objects`, explicit `related_name`.
- Validation on the model (already: rating 1–10). Mirror it on serializers; do not rely on the client.
- Business rules that need two fields (e.g. `progress` vs `total_episodes`) belong on the model or a small service module, not in the view.
- Fat models / thin views. No Celery, Channels, or Django Ninja unless asked.

## Tests

Use `django.test.TestCase` / `APITestCase` in `animeLog/tests.py` or `animeLog/tests/`. Cover:

- Status and rating constraints
- Nested rewatch / favorite-character relations
- List/create/update API once it exists

## Gotchas

- Filename is `requirement.txt`, not `requirements.txt`.
- `AnimelogConfig.name` is `'animeLog'` — imports and `INSTALLED_APPS` must match.
- SQLite file `db.sqlite3` is local data. Do not delete it to "fix" migrations; make a new migration instead.
- Django 6.1: look up current docs with Context7. Do not copy Django 3/4 settings blindly (`MAILERS` is already a 6.x setting).
- `SECRET_KEY` in `settings.py` is the startproject default. Fine for local development; never deploy it.
