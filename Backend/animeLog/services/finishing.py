"""Catching up: mark many fully watched seasons Finished at once, and back again."""

from django.db import transaction
from django.db.models import F

from animeLog.models import AnimeSeason, AnimeStatus
from animeLog.services.activity import record_release_activity


def finish_watched(season_ids) -> list[int]:
    """Finish the seasons that are Watching with every episode logged; the rest are left alone.

    When they were finished isn't known, so `finish_date` stays as it is (often empty) and the
    completion is backfilled: it earns XP but isn't today's activity. Returns the ids changed.
    """
    return _move(
        AnimeSeason.objects.filter(
            pk__in=season_ids,
            status=AnimeStatus.WATCHING,
            total_episodes__isnull=False,
            progress__gte=F("total_episodes"),
        ),
        AnimeStatus.COMPLETED,
    )


def reopen_finished(season_ids) -> list[int]:
    """Undo for `finish_watched`: the Finished ones among these go back to Watching."""
    return _move(
        AnimeSeason.objects.filter(pk__in=season_ids, status=AnimeStatus.COMPLETED),
        AnimeStatus.WATCHING,
    )


@transaction.atomic
def _move(queryset, new_status) -> list[int]:
    changed = []
    for season in queryset.select_related("series").order_by("pk"):
        previous = season.status
        season.status = new_status
        season.save(update_fields=["status"])
        record_release_activity(
            season,
            prev_progress=season.progress,
            prev_status=previous,
            prev_notes=season.notes or "",
            backfilled=True,
        )
        changed.append(season.pk)
    return changed
