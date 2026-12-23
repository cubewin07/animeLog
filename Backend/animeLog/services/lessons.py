"""Lessons that come back (issue #10): one old takeaway a day, and what you think of it now.

The words you first wrote are never changed. An answer is a `LessonRevision`, dated, and the newest
rewording is what comes back next time.
"""

import hashlib
import math
from datetime import timedelta

from django.contrib.contenttypes.models import ContentType
from django.utils import timezone

from ..models import AnimeMovie, AnimeSeason, EpisodeNote, LessonRevision, LessonVerdict
from .images import thumb_url

MIN_AGE = timedelta(days=60)
REST = timedelta(days=90)

TARGETS = {"season": AnimeSeason, "movie": AnimeMovie, "episode": EpisodeNote}


def target_type(obj) -> str:
    return next(name for name, model in TARGETS.items() if isinstance(obj, model))


def original_text(obj) -> str:
    return ((obj.note if isinstance(obj, EpisodeNote) else obj.notes) or "").strip()


def written_on(obj):
    finished = getattr(obj, "finish_date", None)
    return finished or timezone.localtime(obj.created_at).date()


def revisions_of(obj):
    return LessonRevision.objects.filter(
        content_type=ContentType.objects.get_for_model(type(obj)), object_id=obj.pk
    )


def describe(obj, revisions) -> dict:
    """`revisions` are the target's, oldest first."""
    release = obj.season if isinstance(obj, EpisodeNote) else obj
    reworded = [r.text for r in revisions if r.verdict == LessonVerdict.REVISED]
    return {
        "target_type": target_type(obj),
        "target_id": obj.pk,
        "text": reworded[-1] if reworded else original_text(obj),
        "original": original_text(obj),
        "date": written_on(obj).isoformat(),
        "rating": obj.rating,
        "series": {
            "id": release.series.pk,
            "title": release.series.title,
            "cover_url": thumb_url(release.series.cover_image) if release.series.cover_image_id else None,
        },
        "release": {"type": "movie" if isinstance(obj, AnimeMovie) else "season", "id": release.pk, "title": release.title},
        "episode_number": getattr(obj, "episode_number", None),
    }


def _weight(age_days, rating, answers) -> float:
    """Older, better loved and never answered lessons come up more often."""
    weight = 1 + min(age_days, 1460) / 365
    weight *= (rating or 6) / 6
    return weight if answers else weight * 3


def _draw(day, key, weight) -> float:
    """A weighted draw that stays the same all day: the highest wins (Efraimidis and Spirakis)."""
    digest = hashlib.sha256(f"{day.isoformat()}:{key}".encode()).digest()
    uniform = (int.from_bytes(digest[:8], "big") + 1) / (2**64 + 1)
    return math.log(uniform) / weight


def lesson_of_the_day(now=None) -> dict | None:
    """Today's lesson, or None when none is old enough or today's is already answered."""
    now = now or timezone.now()
    today = timezone.localtime(now).date()
    answers: dict[tuple, list] = {}
    for revision in LessonRevision.objects.order_by("created_at", "id"):
        if timezone.localtime(revision.created_at).date() == today:
            return None
        answers.setdefault((revision.content_type_id, revision.object_id), []).append(revision)

    best = None
    for name, model in TARGETS.items():
        type_id = ContentType.objects.get_for_model(model).pk
        related = "season__series__cover_image" if model is EpisodeNote else "series__cover_image"
        for obj in model.objects.with_lesson().select_related(related):
            if not original_text(obj):
                continue
            age = today - written_on(obj)
            given = answers.get((type_id, obj.pk), [])
            if age < MIN_AGE or (given and now - given[-1].created_at < REST):
                continue
            draw = _draw(today, f"{name}-{obj.pk}", _weight(age.days, obj.rating, len(given)))
            if best is None or draw > best[0]:
                best = (draw, obj, given)
    return describe(best[1], best[2]) if best else None
