# B3: Recap API and add-show statuses (Stages 3 and 5 backend)

**Worktree:** `.worktrees/backend` · **Branch:** `afterglow/b3-recap-api`, already created for you from `design/afterglow-merge`, which has your B2 work. **Backend only.**

**Read first:**
- the design spec `docs/plans/afterglow-merge/DESIGN.md` §5.5 (Add a show) and §5.8 (Recap)
- `services/rankings.py`, `services/activity.py`, `services/journal.py` and the `StatsView` you extended in B2

## 1. Add a show with any of the five statuses

The Library's Add a show form (spec §5.5) sends a status with the new show:
- **Watching** sends the current episode, so the progress is already set.
- **Finished** sends a 1–10 score; progress is complete and the finish date is today.
- **Plan to watch** sends progress 0 and no start date.
- **On hold** and **Dropped** keep whatever progress was sent.

Find the existing create path (series and first season, or the MAL lookup flow) and check that it accepts each of these with the right validation. Fix any gap with the smallest change.

Test each status, including bad combinations: a score on Plan to watch, or progress past the total.

Commit: `feat(api): add a show with any of the five statuses` (or `test(api): …` if nothing needed changing).

## 2. `GET /api/recap/<year>/`

Put it in `services/recap.py` and `views_recap.py`, as a DRF `APIView` with plain JSON.

**Response:**

```json
{
  "year": 2026,
  "episodes": 212, "minutes": 5088,
  "moment_counts": {"SCENE": 30, "LINE": 41, "CHARACTER": 12},
  "thin": false,
  "line": <moment|null>, "scene": <moment|null>, "character_moment": <moment|null>,
  "character": <character|null>,
  "show": <show|null>
}
```

**Item shapes:**
- `<moment>`: `{id, kind, text, why, episode_number, image_url, character {id, name, image_url} | null, series {id, title, japanese_title, cover_url}}`
- `<character>`: `{id, name, why, image_url, moment_count, series {…}}`
- `<show>`: `{id, title, japanese_title, cover_url, score, finished_release {type, id, title, finish_date}}`

**How the year is counted:**
- **Episodes and minutes:** use the same source and rules as B2's `episodesWatched` and `minutesWatched`, limited to the year. Say in the docstring which dates count.
- **Moments of the year:** among moments created that year, of that kind, take the one with the highest all-time rank for its kind. If none is ranked, take the newest one that has both a `why` and an image, then the newest at all.
- **Character of the year:** among characters with a moment created that year, take the highest all-time character rank. Otherwise take the one with the most moments that year, with ties going to the newest moment.
- **Show of the year:** among shows with a season or movie finished that year, take the highest all-time anime rank. Otherwise the best release score, and on a tie the latest finish.
- **`thin`:** true when `episodes < 10`.

**Errors:** a year outside 1970 to next year returns 400. A year with nothing in it returns 200 with zeros and nulls.

**Tests:**
- Use one fixed dataset across two years, so items from the other year never leak in.
- Cover every fallback path.
- Pin the query count, and check it stays the same with 3× the data.

Commit: `feat(api): GET /recap/<year>/`.

## 3. MCP

Add a `get_recap(year)` tool that returns the same JSON, and bump the MCP server version to 1.4.0 the way you did for 1.3.0.

Commit: `feat(mcp): get_recap tool, 1.4.0`.

**Checks:** `manage.py test animeLog` and `makemigrations --check` on every commit.
