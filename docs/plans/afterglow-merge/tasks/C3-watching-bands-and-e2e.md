# C3: The rest of Watching, and e2e for the logging flow (Stage 2, part 2)

**Worktree:** `.worktrees/logic` · **Branch:** `afterglow/c3-watching`, already created for you from `design/afterglow-merge`, which holds your merged C2 work and the A1 spec. **Front end.**

**Spec:** `docs/plans/afterglow-merge/DESIGN.md` §5.1 (Watching).
- Build the bands below with the **current** tokens and classes. Don't add the tint, glow, `GeneratedCover` or `StatusDot`: agy-a is building those in Stage 1 and applies them to Watching after you.
- Don't touch `styles/tokens.css` or anything under `ui/` except a new file of your own.

**e2e:** you may run `npm run e2e` (the flows project only) in this task. Nobody else runs e2e until you report. Run it from `Frontend/` with `ANIMELOG_PYTHON=/Users/letanthang/learning_software/Django_projects/anime_log/Backend/.venv/bin/python`. Never run `e2e:visual` or `--update-snapshots`; agy-a owns the snapshots.

## Commits

1. **`test(e2e): watch flow ends in the Episode logged bar`**
   - Update `e2e/watch.e2e.ts` to the new buttons and the bar: score, thought, the last episode reaching the finale.
   - Fix `e2e/accessibility.e2e.ts` for the Actions group coming first.
   - Run `npm run e2e` and make it pass.
2. **`test(e2e): quick log and undo`**
   - A new flow test: on Watching, *Log episode N* three times in a row. Each time, check the card's episode line and that the bar names the new episode.
   - Score one episode and write a thought, then *Undo* the last one: progress goes back by one and the toast says "Episode N unlogged".
   - Test that S on a show page opens the moment editor for that show.
   - This is the Stage 2 "You check" list, automated.
3. **`feat(watching): Up next`**
   - **Data:** `PLAN_TO_WATCH` seasons and movies (newest added first, at most 4).
   - **Each row:** the cover (or the existing holder), the title, the episode count, the date it was added, and *Start watching*.
   - *Start watching* sets the release to `WATCHING` with today's `start_date`, using the existing season or movie update call, so it moves into the Watching cards. Undo isn't needed, since status changes are not deletes.
   - Below the rows, a dashed *+ Add a show to watch next* link to the Library's add flow.
   - With nothing planned, show only that link.
   - Pure selection logic goes in `data/` and gets tests.
4. **`feat(watching): weekly summary line`**
   - The line under the `Watching` title, e.g. "This week: 4 episodes, 3 moments saved, 1 thought written." Leave out any count that is zero, and leave out the whole line when everything is zero.
   - "This week" means the last 7 days.
   - Find the cheapest source that is already loaded or already exists, such as `GET /api/activity/` (see `ActivityListView`), finished sessions, moments or notes.
   - Counting goes in a pure, tested function.
   - If no existing endpoint can answer it without fetching everything, stop and tell the orchestrator which backend field you need instead of adding one.
5. **`feat(watching): From your journal`**
   - Use `GET /api/journal/?limit=200`, which another agent is building now. Its contract:
     - The response is `{count, results}`.
     - Each entry has `id` (string, e.g. `"moment-12"`), `kind` (`episode | lesson | moment | character | rewatch`), `text`, `date` (`YYYY-MM-DD` or null), `rating`, `series {id, title, japanese_title, cover_url}`, `release {type, id, title} | null`, `episode_number`, `moment {id, kind, text, timestamp_seconds, image_url} | null` and `character {id, name, image_url} | null`.
   - Add `api.journal.list(params)` and the types.
   - Pick the entry with your `pickResurfaced` (`seriesId` from `series.id`). Entries with a null date are skipped.
   - Show it as spec §5.1 says, with a *Read more* link to `/show/<id>` for now; the Journal page comes later.
   - Leave the card out when nothing qualifies.
   - If `/api/journal/` isn't merged when you reach this commit, write it against the contract, and make the card render nothing on a 404 so the page still works.

The Watching layout follows §5.1's order: cards, then the Up next and From your journal band, then Moments lately.

**Checks:** `npm run typecheck && npm run lint && npm test` on every commit, plus `npm run e2e` on commits 1, 2 and the last one. Run `npm run build` before the last commit.
