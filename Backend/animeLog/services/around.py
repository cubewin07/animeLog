"""What else you were watching around the time of a watch (issue #14)."""

from datetime import date, timedelta

from ..models import AnimeMovie, AnimeSeason, AnimeSeries, AnimeStatus, Rewatch
from .images import thumb_url

NEAR = timedelta(days=7)
LIMIT = 12


def is_ongoing(watch) -> bool:
    if watch.finish_date or not watch.start_date:
        return False
    # A rewatch without a finish date is still going
    return isinstance(watch, Rewatch) or watch.status == AnimeStatus.WATCHING


def period(watch, today: date) -> tuple[date, date] | None:
    """First and last day of a watch, or None when it has no dates. One date alone is a one-day watch."""
    if not watch.start_date and not watch.finish_date:
        return None
    start = watch.start_date or watch.finish_date
    end = watch.finish_date or (max(today, start) if is_ongoing(watch) else start)
    return (start, end) if start <= end else (end, start)


def _describe(watch, start: date, end: date) -> dict:
    is_rewatch = isinstance(watch, Rewatch)
    release = watch.content_object if is_rewatch else watch
    series = release if isinstance(release, AnimeSeries) else release.series
    kind = {AnimeSeason: "season", AnimeMovie: "movie"}.get(type(release))
    return {
        "key": f"{'rewatch' if is_rewatch else kind}-{watch.pk}",
        "is_rewatch": is_rewatch,
        "series": {
            "id": series.pk,
            "title": series.title,
            "cover_url": thumb_url(series.cover_image) if series.cover_image_id else None,
        },
        "release": {"type": kind, "id": release.pk, "title": release.title} if kind else None,
        "from": start.isoformat(),
        "to": end.isoformat(),
        "ongoing": is_ongoing(watch),
        "rating": watch.rating,
    }


def _watches():
    planned = AnimeStatus.PLAN_TO_WATCH
    yield from AnimeSeason.objects.exclude(status=planned).select_related("series__cover_image")
    yield from AnimeMovie.objects.exclude(status=planned).select_related("series__cover_image")
    # An episode seen again is part of a day, not a time of your life
    for rewatch in Rewatch.objects.filter(episode_number=None).prefetch_related("content_object"):
        if rewatch.content_object:
            yield rewatch


def around(watch, today: date | None = None) -> dict:
    """The days of a watch, and the watches closest to them: at most a week before or after."""
    today = today or date.today()
    days = period(watch, today)
    if days is None:
        return {"from": None, "to": None, "ongoing": False, "watches": [], "more": 0}
    start, end = days
    found = []
    for other in _watches():
        span = period(other, today)
        if span is None or (type(other) is type(watch) and other.pk == watch.pk):
            continue
        # Days in common, or below zero the days between them
        shared = min(end, span[1]) - max(start, span[0])
        if shared >= -NEAR:
            found.append((shared, span, other))
    found.sort(key=lambda item: item[0], reverse=True)
    nearest = sorted(found[:LIMIT], key=lambda item: item[1])
    return {
        "from": start.isoformat(),
        "to": end.isoformat(),
        "ongoing": is_ongoing(watch),
        "watches": [_describe(other, *span) for _, span, other in nearest],
        "more": len(found) - len(nearest),
    }
