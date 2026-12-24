#!/usr/bin/env python3
"""Stands in for `pulse query --day <day> --summary` in the end-to-end tests: two working days."""

import json
import sys

day = sys.argv[sys.argv.index("--day") + 1]
commits = {"2024-01-10": 4, "2024-01-11": 3}.get(day, 0)
none = {"pass": 0, "fail": 0}
work = {"commits": commits, "pushes": 0, "tests": none, "builds": none}
print(
    json.dumps(
        {
            "summary_v": 1,
            "date": day,
            **work,
            "repos": {"me/tiny-game": work} if commits else {},
            "agents": {"sessions": 0, "running_min": 0, "waiting_min": 0},
            "focus": {"sessions": 1 if commits else 0, "min": 60 if commits else 0},
            "presence": {"active_min": 300 if commits else 0, "idle_min": 0, "away_min": 0, "untracked_min": 0},
        }
    )
)
