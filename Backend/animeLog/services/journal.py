"""
Unified journal feed service.

Combines every written reflection across the journal — episode thoughts,
season/movie lessons, moment `why`s, character `why`s and rewatch notes —
into one sorted, filterable, paginated feed.
"""

from django.contrib.contenttypes.prefetch import GenericPrefetch
from django.db.models import Prefetch

from animeLog.models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    EpisodeNote,
    FavoriteCharacter,
    Moment,
    MomentImage,
    MomentKind,
    Rewatch,
)
from animeLog.services.images import thumb_url

JOURNAL_KINDS = ("episode", "lesson", "moment", "character", "rewatch")
KIND_ORDER = {kind: idx for idx, kind in enumerate(JOURNAL_KINDS)}
DEFAULT_LIMIT = 50
MAX_LIMIT = 200


def _series_ref(series):
    return {
        "id": series.pk,
        "title": series.title,
        "japanese_title": series.japanese_title or None,
        "cover_url": thumb_url(series.cover_image) if series.cover_image_id else None,
    }


def _release_ref(release_type, release):
    return {"type": release_type, "id": release.pk, "title": release.title}


def _character_ref(character):
    return {
        "id": character.pk,
        "name": character.name,
        "image_url": thumb_url(character.cover_image, 240) if character.cover_image_id else None,
    }


def _matches_query(entry, q_lower):
    if q_lower in entry["text"].lower():
        return True
    if q_lower in entry["series"]["title"].lower():
        return True
    character = entry["character"]
    if character is not None and q_lower in character["name"].lower():
        return True
    return False


def _episode_entries(series_id):
    qs = EpisodeNote.objects.exclude(note__isnull=True).exclude(note="").select_related("season__series__cover_image")
    if series_id is not None:
        qs = qs.filter(season__series_id=series_id)
    items = []
    for note in qs:
        text = (note.note or "").strip()
        if not text:
            continue
        items.append((
            note.created_at.date(),
            note.pk,
            0,
            {
                "id": f"episode-{note.pk}",
                "kind": "episode",
                "text": text,
                "date": note.created_at.date().isoformat(),
                "rating": note.rating,
                "series": _series_ref(note.season.series),
                "release": _release_ref("season", note.season),
                "episode_number": note.episode_number,
                "moment": None,
                "character": None,
            },
        ))
    return items


def _lesson_entries(series_id):
    items = []
    for model, release_type, sub_order in ((AnimeSeason, "season", 0), (AnimeMovie, "movie", 1)):
        qs = model.objects.exclude(notes__isnull=True).exclude(notes="").select_related("series__cover_image")
        if series_id is not None:
            qs = qs.filter(series_id=series_id)
        for release in qs:
            text = (release.notes or "").strip()
            if not text:
                continue
            entry_date = release.finish_date or release.created_at.date()
            items.append((
                entry_date,
                release.pk,
                sub_order,
                {
                    "id": f"lesson-{release_type}-{release.pk}",
                    "kind": "lesson",
                    "text": text,
                    "date": entry_date.isoformat(),
                    "rating": release.rating,
                    "series": _series_ref(release.series),
                    "release": _release_ref(release_type, release),
                    "episode_number": None,
                    "moment": None,
                    "character": None,
                },
            ))
    return items


def _moment_entries(series_id):
    qs = (
        Moment.objects.exclude(why__isnull=True)
        .exclude(why="")
        .select_related("series__cover_image", "season", "movie")
        .prefetch_related(
            Prefetch("characters", queryset=FavoriteCharacter.objects.select_related("cover_image")),
            Prefetch("image_links", queryset=MomentImage.objects.select_related("image").order_by("position", "id")),
        )
    )
    if series_id is not None:
        qs = qs.filter(series_id=series_id)
    items = []
    for moment in qs:
        text = (moment.why or "").strip()
        if not text:
            continue
        release = None
        if moment.season_id:
            release = _release_ref("season", moment.season)
        elif moment.movie_id:
            release = _release_ref("movie", moment.movie)

        character = None
        if moment.kind in (MomentKind.LINE, MomentKind.CHARACTER):
            chars = list(moment.characters.all())
            if chars:
                character = _character_ref(chars[0])

        links = sorted(moment.image_links.all(), key=lambda link: (link.position, link.id))
        first_image = links[0].image if links else None

        entry_date = moment.created_at.date()
        items.append((
            entry_date,
            moment.pk,
            0,
            {
                "id": f"moment-{moment.pk}",
                "kind": "moment",
                "text": text,
                "date": entry_date.isoformat(),
                "rating": None,
                "series": _series_ref(moment.series),
                "release": release,
                "episode_number": moment.episode_number,
                "moment": {
                    "id": moment.pk,
                    "kind": moment.kind,
                    "text": moment.text,
                    "timestamp_seconds": moment.timestamp_seconds,
                    "image_url": thumb_url(first_image) if first_image else None,
                },
                "character": character,
            },
        ))
    return items


def _character_entries(series_id):
    qs = (
        FavoriteCharacter.objects.exclude(why__isnull=True)
        .exclude(why="")
        .select_related("series__cover_image", "cover_image")
    )
    if series_id is not None:
        qs = qs.filter(series_id=series_id)
    items = []
    for char in qs:
        text = (char.why or "").strip()
        if not text:
            continue
        items.append((
            None,
            char.pk,
            0,
            {
                "id": f"character-{char.pk}",
                "kind": "character",
                "text": text,
                "date": None,
                "rating": None,
                "series": _series_ref(char.series),
                "release": None,
                "episode_number": None,
                "moment": None,
                "character": _character_ref(char),
            },
        ))
    return items


def _rewatch_entries(series_id):
    qs = (
        Rewatch.objects.exclude(notes__isnull=True)
        .exclude(notes="")
        .select_related("content_type")
        .prefetch_related(
            GenericPrefetch(
                "content_object",
                [
                    AnimeSeries.objects.select_related("cover_image"),
                    AnimeSeason.objects.select_related("series__cover_image"),
                    AnimeMovie.objects.select_related("series__cover_image"),
                ],
            )
        )
    )
    items = []
    for rw in qs:
        text = (rw.notes or "").strip()
        if not text:
            continue
        target = rw.content_object
        if target is None:
            continue
        if isinstance(target, AnimeSeries):
            show = target
            release = None
        elif isinstance(target, AnimeSeason):
            show = target.series
            release = _release_ref("season", target)
        elif isinstance(target, AnimeMovie):
            show = target.series
            release = _release_ref("movie", target)
        else:
            continue
        if series_id is not None and show.pk != series_id:
            continue
        entry_date = rw.finish_date or rw.start_date
        items.append((
            entry_date,
            rw.pk,
            0,
            {
                "id": f"rewatch-{rw.pk}",
                "kind": "rewatch",
                "text": text,
                "date": entry_date.isoformat() if entry_date is not None else None,
                "rating": rw.rating,
                "series": _series_ref(show),
                "release": release,
                "episode_number": rw.episode_number,
                "moment": None,
                "character": None,
            },
        ))
    return items


_BUILDERS = {
    "episode": _episode_entries,
    "lesson": _lesson_entries,
    "moment": _moment_entries,
    "character": _character_entries,
    "rewatch": _rewatch_entries,
}


def journal_feed(*, kinds=None, q="", series_id=None, limit=DEFAULT_LIMIT, offset=0):
    """Return {"count": total, "results": [...]} across the requested journal kinds."""
    if kinds is None:
        selected = JOURNAL_KINDS
    else:
        selected = tuple(dict.fromkeys(k.strip().lower() for k in kinds if k and k.strip()))
        unknown = [k for k in selected if k not in KIND_ORDER]
        if unknown:
            raise ValueError(f"Unknown journal kind(s): {', '.join(unknown)}")
        if not selected:
            selected = JOURNAL_KINDS

    raw = []
    for kind in selected:
        raw.extend(_BUILDERS[kind](series_id))

    q_lower = (q or "").strip().lower()
    if q_lower:
        raw = [item for item in raw if _matches_query(item[3], q_lower)]

    raw.sort(
        key=lambda item: (
            item[0] is None,
            -(item[0].toordinal()) if item[0] is not None else 0,
            KIND_ORDER[item[3]["kind"]],
            -item[1],
            item[2],
        )
    )

    limit = max(1, min(int(limit), MAX_LIMIT))
    offset = max(0, int(offset))
    entries = [item[3] for item in raw]
    return {"count": len(entries), "results": entries[offset : offset + limit]}
