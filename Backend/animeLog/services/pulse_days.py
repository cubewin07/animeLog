"""What you were working on, from Pulse's daily summaries (issue #14).

Pulse is a separate program on the same computer that records its events for 90 days, or longer if
its config says so. Nothing is copied into the journal: a day Pulse has deleted is gone here too.
Without Pulse, or with a version that keeps no history, there is simply nothing to show.
"""

import json
import os
import shutil
import subprocess
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

from django.conf import settings

MAX_DAYS = 366
SUMMARY_VERSION = 1


def _command() -> str | None:
    if settings.PULSE_COMMAND:
        return settings.PULSE_COMMAND
    # A server started at login may not have the folder Pulse installs itself in on its PATH
    return shutil.which("pulse") or shutil.which(str(Path.home() / ".local/bin/pulse"))


def _summary(command: str, day: date) -> dict | None:
    # Django sets TZ to its own TIME_ZONE; Pulse has to cut days where this computer does
    environment = {name: value for name, value in os.environ.items() if name != "TZ"}
    try:
        result = subprocess.run(
            [command, "query", "--day", day.isoformat(), "--summary"],
            capture_output=True,
            timeout=10,
            env=environment,
        )
        data = json.loads(result.stdout) if result.returncode == 0 else None
    except (OSError, subprocess.TimeoutExpired, ValueError):
        return None
    return data if isinstance(data, dict) and data.get("summary_v") == SUMMARY_VERSION else None


def _is_tracked(day: dict) -> bool:
    presence = day.get("presence", {})
    seen = sum(presence.get(name, 0) for name in ("active_min", "idle_min", "away_min"))
    return bool(seen or day.get("commits") or day.get("repos") or day.get("focus", {}).get("min"))


def days_between(start: date, end: date) -> dict | None:
    """The recorded days added up, or None when there are none. Long spans count their last year."""
    command = _command()
    if command is None or end < start:
        return None
    start = max(start, end - timedelta(days=MAX_DAYS - 1))
    # The last day first: if that can't be read, neither can the others
    last = _summary(command, end)
    if last is None:
        return None
    rest = [start + timedelta(days=n) for n in range((end - start).days)]
    with ThreadPoolExecutor(max_workers=6) as pool:
        days = [day for day in [last, *pool.map(lambda day: _summary(command, day), rest)] if day and _is_tracked(day)]
    if not days:
        return None
    projects: Counter[str] = Counter()
    for day in days:
        for name, work in day.get("repos", {}).items():
            # A commit says more about what a day was for than a test run
            runs = sum(sum(work.get(kind, {}).values()) for kind in ("tests", "builds"))
            projects[name] += work.get("commits", 0) * 10 + work.get("pushes", 0) + runs
    return {
        "days": len(days),
        "commits": sum(day.get("commits", 0) for day in days),
        "focus_min": sum(day.get("focus", {}).get("min", 0) for day in days),
        "active_min": sum(day.get("presence", {}).get("active_min", 0) for day in days),
        "projects": [name for name, _ in projects.most_common(3)],
    }
