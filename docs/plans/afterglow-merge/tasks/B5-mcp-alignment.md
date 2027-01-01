# B5: Align the MCP server with the merged design

**Worktree:** `.worktrees/backend` · **Branch:** `afterglow/b5-mcp`, already created for you from `design/afterglow-merge`. **Backend only** (`Backend/animeLog/mcp/`, its tests, `Backend/AGENTS.md`).

**Read first:**
- [RULES.md](./RULES.md)
- `docs/plans/afterglow-merge/README.md`: decision **M4** (one way an episode gets logged) and Stages 2 and 4
- `AGENTS.md`, under *Cross-cutting rules*: logging is `services/sessions.log` and must stay undoable through `unlog`
- `Backend/animeLog/mcp/` (`server.py`, `tools.py`, `moment_tools.py`, `resources.py`, `prompts.py`), `test_mcp.py`, `test_mcp_moments.py`
- `services/sessions.py` (`log`, `finish`, `amend`, `unlog`), `services/journal.py` (`journal_feed`), `views.py` `StatsView`

## Why

The app went through the Afterglow merge, but the MCP server (v1.4.0) only picked up `log_episode` and `get_recap`. An assistant using it today:
- can log an episode but can't undo that log or give it a score and a thought, which the app's *Episode logged* bar does (M4)
- is told by the prompts to save reflections with `update_anime_progress`, which moves progress **without a session**, so the episode never shows up as logged
- can't read the Journal (episode thoughts, lessons, why a moment matters, why a character matters, rewatch notes), even though the app is built around it
- gets old, thin stats from `get_journal_overview` and `journal://stats`, not the numbers Me shows

## 1. Amend and undo a logged episode

Add these to `moment_tools.py`, next to `log_episode`:
- `amend_episode(session_id, episode_score=None, thought=None)`: wraps `session_service.amend`. Only the arguments you pass change, so make "not given" and "clear it" different, the way the service's `_UNSET` does. Return the session dict and say how the episode note changed.
- `unlog_episode(session_id)`: wraps `session_service.unlog`. Return what the release went back to (progress and status). Refuse an open (unfinished) session with a clear error.

Test both:
- amend the score only, the thought only, and clear the thought
- unlog puts progress back, and unlogging twice fails cleanly
- an unknown id

Commit: `feat(mcp): amend_episode and unlog_episode`.

## 2. Logging goes through sessions

- In `update_anime_progress`, start the docstring by saying it **corrects** progress, status, score or the season note, and that a watched episode should go through `log_episode` (or a watch session) so it counts as logged and can be undone. Don't change how it behaves.
- In `prompts.py`, point every "save it" step at the matching tool:
  - an episode → `log_episode`, then `amend_episode`
  - a season or movie lesson → `update_anime_season` / `update_anime_movie` notes (check those tools exist with that argument; if they don't, say so in your reply)
  - a rewatch → `log_rewatch`
  - a character → `add_favorite_character`
- Do the same check for any other tool docstring that sends the reader to `update_anime_progress` for logging an episode.

Commit: `docs(mcp): log episodes through sessions; prompts point at the right tools`.

## 3. Read the Journal

Add `get_journal(kind=None, q="", series_id=None, limit=…, offset=0)`, a thin wrapper over `services.journal.journal_feed`. It must accept the same `kind` values as `GET /api/journal/`: reuse `JOURNAL_KINDS` and reject anything else with the valid list. Return the entries and `has_more`, or whatever the view returns.

Rebuild the `journal://lessons` resource on `journal_feed`, so it includes episode thoughts and why each moment matters, as the Journal page does. Keep its URI.

Test:
- one entry of every kind comes back
- the kind filter, `q`, and paging
- the resource includes an episode thought and a moment's why

Commit: `feat(mcp): get_journal, and journal://lessons reads the Journal feed`.

## 4. The stats Me shows

Move the body of `StatsView.get` into a function, for example `services/stats.py` `journal_stats()`, and have the view call it, without changing the response. Then:
- add a `get_stats` tool that returns it
- make `journal://stats` return it
- make `get_journal_overview` include it under `stats`, keeping the keys it returns today so nothing that reads them breaks

The existing stats API tests must pass unchanged. Add an MCP test showing that the tool and the view return the same numbers.

Commit: `refactor(stats): journal_stats service shared by the API and MCP`, then `feat(mcp): get_stats; overview and journal://stats use it`.

## 5. Adding a show follows the app's rules

`log_anime_series` and `smart_log_anime` create a show with a status. Check that they follow the same rules as the API's add-a-show path (`serializers.py`, B3):
- Plan to watch: no score, progress 0
- Watching: progress is the current episode
- Finished: progress complete and the finish date set
- progress never past the total

Where they differ, apply the serializer's validation, or the same small rule, instead of copying it loosely. Test one good case and one rejected case per status rule.

Commit: `fix(mcp): add a show with the same status rules as the app`.

## 6. Version and docs

- Bump the server to **1.5.0** in `server.py`.
- Update the tool, resource and prompt counts and the list in `Backend/AGENTS.md`.

Commit: `docs(mcp): 1.5.0`.

## Out of scope

- XP or levels in MCP responses (M7 keeps them on Me).
- Images, covers or Find art.
- The front end.

## Checks

- `…/.venv/bin/python manage.py test animeLog` passes after every commit.
- `python manage.py makemigrations --check` stays clean: no model changes are expected.
