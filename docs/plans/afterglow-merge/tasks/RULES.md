# Rules for every agent on the Afterglow merge

Read these before your task brief. The orchestrator reviews every commit against them.

## Where you work

- You work **only in your own worktree** (the path is in your brief). Never edit, switch branches or commit in the main checkout (`anime_log/` itself); the orchestrator owns it.
- Your branch is cut from `design/afterglow-merge`. Don't merge, rebase or push. The orchestrator merges your commits.
- Backend Python: use `/Users/letanthang/learning_software/Django_projects/anime_log/Backend/.venv/bin/python` (worktrees have no venv of their own). Run Django from your worktree's `Backend/`.
- Front end: run `npm ci` once in your worktree's `Frontend/` before the first check.
- **Never** touch `Backend/db.sqlite3` or run migrations or scripts against it. Tests make their own database.
- Don't run `npm run dev`, `npm run e2e` or `runserver` unless your brief says so: other agents share the ports.

## How you commit

- **Small commits, one step each.** A commit is one reviewable change with its tests: for example "add `log` to the sessions service with its tests", then "expose `POST /sessions/log/`", then "add the MCP tool". Never one commit for a whole task.
- Conventional messages: `feat(sessions): …`, `test(…)`, `refactor(…)`, `docs(…)`, `style(…)`. Say *why* in the body when it isn't obvious.
- Stage files by name (`git add path/one path/two`), never `git add -A` or `git add .`.
- Every commit passes the checks for what it touches:
  - Backend: `…/.venv/bin/python manage.py test animeLog`
  - Front end: `npm run typecheck && npm run lint && npm test`, and `npm run build` before your last commit
- Don't commit generated files, `node_modules`, `.venv`, `__pycache__` or databases.

## What to follow

- `AGENTS.md`, `Backend/AGENTS.md`, `Frontend/AGENTS.md` (the repo's rules win over habits).
- The plan: `docs/plans/afterglow-merge/README.md` (decisions M1–M8).
- The design draft: `docs/plans/afterglow-merge/design/*.dc.html`, the source of the canvas at https://claude.ai/artifact/KuTpxDkhgHtkrzzwxS2rrj. It's a **draft**: follow its layout and intent; the spec (`docs/plans/afterglow-merge/DESIGN.md`, once written) wins where they differ.
- Every delete is undoable (`services/undo.py`, `useDeletedToast`). `AnimeStatus` values match on both sides. Rating is 1–10 or null.

## When you finish, or get stuck

- Finish with every check passing and a clean `git status` in your worktree.
- Reply with:
  - the list of commits (`git log --oneline design/afterglow-merge..HEAD`)
  - what you decided that the brief left open
  - anything you couldn't do
- If the brief is wrong about the code, stop and say so instead of guessing.
