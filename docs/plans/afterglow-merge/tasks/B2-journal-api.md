# B2: Undoable rewatch deletes, the Journal API, more stats (Stages 3–4 backend)

**Worktree:** `.worktrees/backend` · **Branch:** keep using `afterglow/b1-quick-log`. The orchestrator merges B1 first, then you continue on the same branch, which now holds B1 as well. **Backend only.**

## 0. Fix from the B1 review: unlog restores the progress the log replaced

`unlog` on a movie sets `progress_minutes` back to 0. If the movie had 40 of 120 minutes before the quick log, Undo loses those 40 minutes. Seasons have the same issue whenever a log jumped more than one episode.

- Add `progress_before = PositiveIntegerField(null=True, blank=True)` to `WatchSession`, with a migration and a `help_text`.
- `_complete` saves the release's progress (episodes or minutes) into it before moving it.
- `unlog` restores that value through `apply_progress_delta(release, progress_before - current)` when the release still shows exactly what the log set. When `progress_before` is null (older sessions), keep today's −1 / reset behaviour.
- **Tests:** a movie at 40 / 120, logged and then unlogged, is back at 40. A season logged with `episode_number` 5 while at 2, then unlogged, is back at 2.
- **Commit:** `fix(sessions): unlog restores the progress the log replaced`

## 1. Rewatch deletes become undoable

The repo rule is that every delete is undoable, and `RewatchViewSet` breaks it.

- Add `UndoableDestroyMixin` to `RewatchViewSet`.
- Confirm `services/undo.py` restores a `Rewatch`, which points at its target through a `GenericForeignKey` (`_check_generic_targets`).
- **Tests:** DELETE answers 200 with `undo`; `POST /api/undo/<token>/` brings it back with the same id, target, dates, rating and notes; undo after its season was deleted answers 409.

## 2. `GET /api/journal/`

One feed of everything you wrote, for the Journal page and its read mode. It's a DRF `APIView` in a new `views_journal.py`, routed in `urls.py`.

**Entries**, one per non-blank text:

| `kind` | Source | `text` | `date` |
|--------|--------|--------|--------|
| `episode` | `EpisodeNote.note` | note | `created_at` date |
| `lesson` | `AnimeSeason.notes`, `AnimeMovie.notes` | notes | `finish_date`, else `created_at` date |
| `moment` | `Moment.why` | why | `created_at` date |
| `character` | `FavoriteCharacter.why` | why | `null` (the model has no date) |
| `rewatch` | `Rewatch.notes` | notes | `finish_date`, else `start_date`, else `null` |

**Entry shape** (plain JSON, snake_case like the other moments endpoints):

```json
{
  "id": "lesson-season-4",
  "kind": "lesson",
  "text": "…",
  "date": "2024-03-10",
  "rating": 10,
  "series": {"id": 2, "title": "Attack on Titan", "japanese_title": "進撃の巨人", "cover_url": "…"},
  "release": {"type": "season", "id": 4, "title": "The Final Season"},
  "episode_number": null,
  "moment": null,
  "character": null
}
```

- `moment` is `{"id", "kind", "text", "timestamp_seconds"}` for a moment entry.
- `character` is `{"id", "name"}` for a character entry, and for a LINE or CHARACTER moment's main character.
- `rating`: the episode note's, the release's, or the rewatch's; `null` otherwise.
- `cover_url`: reuse whatever the series serializers already use. Don't add a new way to build image URLs.
- The `id` stays the same across requests. Read mode links to it.

**Query parameters:**
- `kind`: comma list of the five kinds (unknown kinds give 400).
- `q`: case-insensitive match on `text`, the series title and the character name.
- `series`: a series id.
- `limit` (default 50, max 200) and `offset`.

**Order and response:**
- Newest `date` first; entries with `date=null` come last. Ties go by kind order (episode, lesson, moment, character, rewatch), then id descending.
- Response: `{"count": N, "results": [...]}`.
- A personal journal is small. Build the merged list in Python from one query per source (with `select_related` / `prefetch_related`), then sort and slice.
- **Pin the query count** with `assertNumQueries`; it must not grow with the number of entries.

**Tests (`test_journal_api.py`):**
- Each kind appears with the right fields; blank texts are skipped.
- The order rules hold, including `null` dates last.
- Each filter works, and filters combine.
- Paging works.
- Ids are stable.
- The query count is the same with 3 entries and with 30.

## 3. More numbers on `GET /api/stats/`

Keep every existing key. Add these, camelCase like the existing ones, and update `JournalStatsSerializer`:

| Key | Value |
|-----|-------|
| `episodesWatched` | Sum of season `progress` |
| `minutesWatched` | `episodesWatched × 24` + the sum of movie `progress_minutes` |
| `momentCounts` | `{"scene": n, "line": n, "character": n}` |
| `scoreSpread` | A list of 10 counts, index 0 = score 1, over rated seasons and movies |
| `topGenres` | Up to 5 `{"name", "count"}`: series with any progress, by genre |
| `topStudios` | Up to 5 `{"name", "count"}`: seasons and movies with any progress, by studio |

Tests cover each value against a small fixture, plus a pinned query count.

## Commits

1. `feat(api): undoable rewatch deletes`
2. `feat(journal): journal feed service` (building and sorting the entries, as a function in `services/journal.py`, with tests)
3. `feat(api): GET /journal/ with filters and paging`
4. `feat(api): episodes, minutes, moments, score spread and top genres and studios in stats`
