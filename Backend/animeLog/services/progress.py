"""
Progress rule shared by the progress endpoints and finishing a watch session.

Moving progress also moves status: the first step starts a planned title,
reaching the total completes it (and sets the finish date), and stepping back
from the end reopens it, which is what makes Undo work.
"""

from datetime import date

from animeLog.models import AnimeStatus
from animeLog.services.activity import record_release_activity


class ProgressError(Exception):
    """A progress change that breaks a rule. `field` names the offending field."""

    def __init__(self, field, message):
        super().__init__(message)
        self.field = field
        self.message = message


def apply_progress_delta(
    release,
    delta,
    *,
    progress_field="progress",
    total_field="total_episodes",
    response_field="progress",
    total_label="total episodes",
    planned_status=AnimeStatus.PLAN_TO_WATCH,
    active_status=AnimeStatus.WATCHING,
    completed_status=AnimeStatus.COMPLETED,
    record_activity_fn=record_release_activity,
):
    """Add `delta` to a release's progress, adjust its status and record activity.

    The caller should hold a row lock (select_for_update inside a transaction).
    Raises ProgressError without saving anything when the change isn't allowed.
    """
    current_progress = getattr(release, progress_field)
    prev_status = release.status
    total = getattr(release, total_field)
    new_progress = current_progress + delta

    if new_progress < 0:
        raise ProgressError(response_field, "Progress cannot be negative.")
    if total is not None and new_progress > total:
        raise ProgressError(
            response_field, f"Progress ({new_progress}) cannot exceed {total_label} ({total})."
        )

    setattr(release, progress_field, new_progress)
    changed_fields = [progress_field]

    if release.status == planned_status and new_progress > 0:
        release.status = active_status
        changed_fields.append("status")

    if total is not None and new_progress >= total and release.status == active_status:
        release.status = completed_status
        changed_fields.append("status")
        if not release.finish_date:
            release.finish_date = date.today()
            changed_fields.append("finish_date")

    # Stepping back from completion reopens the entry, which is what makes Undo work.
    # A finish date set today came from reaching the end just now; an older one is history.
    elif delta < 0 and release.status == completed_status and (total is None or new_progress < total):
        release.status = active_status
        changed_fields.append("status")
        if release.finish_date == date.today():
            release.finish_date = None
            changed_fields.append("finish_date")

    release.save(update_fields=list(dict.fromkeys(changed_fields)))
    record_activity_fn(
        release,
        prev_progress=current_progress,
        prev_status=prev_status,
        prev_notes=release.notes or "",
        progress_delta=delta,
    )
    return release
