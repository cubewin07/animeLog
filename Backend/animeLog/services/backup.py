"""Moments, rankings, lists and watch sessions in the JSON backup.

Everything refers to other things by name, not by id, so a backup can be
restored into another database: a show by its title, a season by its number,
a movie or a character by its name within the show, and a moment by its uuid.
Images refer to their file; the file must already be in this library (images
aren't in the backup), otherwise the link is skipped and counted.

Restoring merges: what's already here is kept, and only what's missing is added.
Ranked items that aren't ranked here yet go to the bottom, in the backup's order.
"""

import uuid
from typing import Any, Optional

from django.utils import timezone
from django.utils.dateparse import parse_datetime

from ..models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    CaptureSource,
    EpisodeNote,
    ExternalId,
    FavoriteCharacter,
    Image,
    LessonRevision,
    LessonVerdict,
    Moment,
    MomentImage,
    MomentKind,
    RankEntry,
    RankKind,
    RankList,
    WatchSession,
)
from . import rankings
from .clips import is_valid_clip_public_id


# --- Export -----------------------------------------------------------------


def _ref(obj) -> Optional[dict]:
    if isinstance(obj, AnimeSeries):
        return {"type": "series", "series": obj.title}
    if isinstance(obj, AnimeSeason):
        return {"type": "season", "series": obj.series.title, "season_number": obj.season_number}
    if isinstance(obj, AnimeMovie):
        return {"type": "movie", "series": obj.series.title, "title": obj.title}
    if isinstance(obj, EpisodeNote):
        return {**_ref(obj.season), "type": "episode", "episode_number": obj.episode_number}
    if isinstance(obj, Moment):
        return {"type": "moment", "uuid": str(obj.uuid)}
    if isinstance(obj, FavoriteCharacter):
        return {"type": "character", "series": obj.series.title, "name": obj.name}
    return None


def _image(image: Image) -> dict:
    return {"file": image.file.name, "title": image.title}


def export_data() -> dict[str, Any]:
    moments = (
        Moment.objects.select_related("series", "season", "movie")
        .prefetch_related("characters", "image_links__image")
        .order_by("created_at", "id")
    )
    sessions = (
        WatchSession.objects.filter(finished_at__isnull=False)
        .select_related("season__series", "movie__series")
        .order_by("started_at", "id")
    )
    ranked = {}
    for kind in RankKind:
        refs = [_ref(entry.content_object) for entry in rankings.all_time(kind)]
        ranked[kind.value] = [ref for ref in refs if ref]
    lists = RankList.objects.prefetch_related("items__content_object").order_by("kind", "name")
    return {
        "moments": [
            {
                "uuid": str(m.uuid),
                "kind": m.kind,
                "series": m.series.title,
                "season_number": m.season.season_number if m.season else None,
                "movie": m.movie.title if m.movie else None,
                "episode_number": m.episode_number,
                "timestamp_seconds": m.timestamp_seconds,
                "text": m.text,
                "why": m.why,
                "characters": sorted(c.name for c in m.characters.all()),
                "images": [_image(link.image) for link in sorted(m.image_links.all(), key=lambda l: l.position)],
                "source": m.source,
                "source_meta": m.source_meta,
                "clip": (
                    {"public_id": m.clip_public_id, "bytes": m.clip_bytes, "duration_seconds": m.clip_duration_seconds}
                    if m.clip_public_id
                    else None
                ),
                "client_id": m.client_id,
                "created_at": m.created_at.isoformat(),
            }
            for m in moments
        ],
        "rankings": ranked,
        "rank_lists": [
            {
                "uuid": str(rl.uuid),
                "name": rl.name,
                "kind": rl.kind,
                "items": [ref for ref in (_ref(item.content_object) for item in rl.items.all()) if ref],
            }
            for rl in lists
        ],
        "sessions": [
            {
                "uuid": str(s.uuid),
                "target": _ref(s.season or s.movie),
                "episode_number": s.episode_number,
                "started_at": s.started_at.isoformat(),
                "finished_at": s.finished_at.isoformat(),
                "elapsed_seconds": s.elapsed_seconds,
                "episode_score": s.episode_score,
                "thought": s.thought,
                "source": s.source,
                "client_id": s.client_id,
            }
            for s in sessions
            if s.season or s.movie
        ],
        "external_ids": [
            {"provider": link.provider, "value": link.value, "target": _ref(link.season or link.movie or link.series)}
            for link in ExternalId.objects.select_related("series", "season__series", "movie__series")
        ],
        "lesson_revisions": [
            {
                "uuid": str(r.uuid),
                "target": _ref(r.content_object),
                "verdict": r.verdict,
                "text": r.text,
                "created_at": r.created_at.isoformat(),
            }
            for r in LessonRevision.objects.prefetch_related("content_object").order_by("created_at", "id")
            if r.content_object
        ],
    }


# --- Import -----------------------------------------------------------------


def restore_created_at(obj: Any, value: Any) -> None:
    """Keep the day something was written: `auto_now_add` would date the whole backup today."""
    try:
        created = parse_datetime(value) if isinstance(value, str) else None
    except ValueError:
        created = None
    if created is not None:
        if timezone.is_naive(created):
            created = timezone.make_aware(created)
        type(obj).objects.filter(pk=obj.pk).update(created_at=created)
        obj.created_at = created


def _series(title) -> Optional[AnimeSeries]:
    if not isinstance(title, str) or not title:
        return None
    return AnimeSeries.objects.filter(title__iexact=title).order_by("id").first()


def _resolve(ref) -> Optional[Any]:
    if not isinstance(ref, dict):
        return None
    kind = ref.get("type")
    if kind == "moment":
        return Moment.objects.filter(uuid=ref.get("uuid")).first() if ref.get("uuid") else None
    series = _series(ref.get("series"))
    if series is None:
        return None
    if kind == "series":
        return series
    if kind == "season":
        return series.seasons.filter(season_number=ref.get("season_number")).first()
    if kind == "episode":
        return EpisodeNote.objects.filter(
            season__series=series,
            season__season_number=_whole(ref.get("season_number"), 1),
            episode_number=_whole(ref.get("episode_number"), 1),
        ).first()
    if kind == "movie":
        return series.movies.filter(title__iexact=ref.get("title") or "").first()
    if kind == "character":
        return series.favorite_characters.filter(name__iexact=ref.get("name") or "").first()
    return None


def _valid_uuid(value) -> bool:
    try:
        uuid.UUID(str(value))
        return True
    except ValueError:
        return False


def _whole(value, low: int, high: Optional[int] = None) -> Optional[int]:
    """`value` as a whole number in [low, high], or None."""
    if isinstance(value, bool) or not isinstance(value, (int, str)):
        return None
    try:
        number = int(value)
    except ValueError:
        return None
    if number < low or (high is not None and number > high):
        return None
    return number


def _clip_fields(clip) -> dict[str, Any]:
    """The clip's fields, or none: the video itself stays in Cloudinary, the backup only points to it."""
    public_id = clip.get("public_id") if isinstance(clip, dict) else None
    if not isinstance(public_id, str) or not public_id or not is_valid_clip_public_id(public_id):
        return {}
    seconds = clip.get("duration_seconds")
    is_number = isinstance(seconds, (int, float)) and not isinstance(seconds, bool)
    return {
        "clip_public_id": public_id[:255],
        "clip_bytes": _whole(clip.get("bytes"), 0),
        "clip_duration_seconds": seconds if is_number and seconds >= 0 else None,
    }


def _import_moments(items, counts):
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict) or not _valid_uuid(item.get("uuid")):
            continue
        if Moment.objects.filter(uuid=item["uuid"]).exists():
            continue
        series = _series(item.get("series"))
        kind = item.get("kind")
        text = (item.get("text") or "").strip()
        if series is None or kind not in MomentKind.values or not text:
            counts["skipped_moments"] = counts.get("skipped_moments", 0) + 1
            continue
        number = _whole(item.get("season_number"), 1)
        season = series.seasons.filter(season_number=number).first() if number else None
        movie = series.movies.filter(title__iexact=item["movie"]).first() if isinstance(item.get("movie"), str) else None
        episode = _whole(item.get("episode_number"), 1, season.total_episodes if season else None)
        client_id = item.get("client_id")
        if client_id and Moment.objects.filter(client_id=client_id).exists():
            client_id = None
        moment = Moment.objects.create(
            uuid=item["uuid"],
            kind=kind,
            series=series,
            season=season,
            movie=None if season else movie,
            episode_number=episode if season else None,
            timestamp_seconds=_whole(item.get("timestamp_seconds"), 0),
            text=text,
            why=item.get("why") or "",
            source=item.get("source") if item.get("source") in CaptureSource.values else CaptureSource.IMPORT,
            source_meta=item["source_meta"] if isinstance(item.get("source_meta"), dict) else {},
            client_id=client_id,
            **_clip_fields(item.get("clip")),
        )
        restore_created_at(moment, item.get("created_at"))
        for name in item.get("characters") or []:
            if isinstance(name, str) and name.strip():
                character, _ = FavoriteCharacter.objects.get_or_create(series=series, name=name.strip())
                moment.characters.add(character)
        position = 0
        for ref in item.get("images") or []:
            file = ref.get("file") if isinstance(ref, dict) else None
            image = Image.objects.filter(file=file).order_by("id").first() if isinstance(file, str) and file else None
            if image is None:
                counts["skipped_images"] = counts.get("skipped_images", 0) + 1
                continue
            MomentImage.objects.get_or_create(moment=moment, image=image, defaults={"position": position})
            position += 1
        counts["moments"] = counts.get("moments", 0) + 1


def _import_rankings(ranked, counts):
    if not isinstance(ranked, dict):
        return
    for kind, refs in ranked.items():
        if kind not in RankKind.values or not isinstance(refs, list):
            continue
        for ref in refs:
            obj = _resolve(ref)
            if obj is None or rankings.entries_for(kind, obj).exists():
                continue
            try:
                rankings.check_target(kind, obj)
            except Exception:
                continue
            rankings.place(kind, obj)
            counts["ranked"] = counts.get("ranked", 0) + 1


def _import_lists(items, counts):
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict) or item.get("kind") not in RankKind.values or not (item.get("name") or "").strip():
            continue
        name = item["name"].strip()[:100]
        rank_list = RankList.objects.filter(uuid=item.get("uuid")).first() if _valid_uuid(item.get("uuid")) else None
        rank_list = rank_list or RankList.objects.filter(kind=item["kind"], name__iexact=name).first()
        if rank_list is None:
            fields = {"uuid": item["uuid"]} if _valid_uuid(item.get("uuid")) else {}
            rank_list = RankList.objects.create(name=name, kind=item["kind"], **fields)
            counts["lists"] = counts.get("lists", 0) + 1
        for ref in item.get("items") or []:
            obj = _resolve(ref)
            if obj is None:
                continue
            try:
                rankings.add_to_list(rank_list, obj)
            except Exception:
                continue


def _import_sessions(items, counts):
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict) or not _valid_uuid(item.get("uuid")):
            continue
        if WatchSession.objects.filter(uuid=item["uuid"]).exists():
            continue
        target = _resolve(item.get("target"))
        started = parse_datetime(item.get("started_at") or "")
        finished = parse_datetime(item.get("finished_at") or "")
        episode = _whole(item.get("episode_number"), 1)
        if not isinstance(target, (AnimeSeason, AnimeMovie)) or not started or not finished or finished < started:
            continue
        if isinstance(target, AnimeSeason) and episode is None:
            continue
        client_id = item.get("client_id")
        if client_id and WatchSession.objects.filter(client_id=client_id).exists():
            client_id = None
        WatchSession.objects.create(
            uuid=item["uuid"],
            season=target if isinstance(target, AnimeSeason) else None,
            movie=target if isinstance(target, AnimeMovie) else None,
            episode_number=episode if isinstance(target, AnimeSeason) else None,
            started_at=started,
            running_since=None,
            elapsed_seconds=_whole(item.get("elapsed_seconds"), 0) or 0,
            finished_at=finished,
            episode_score=_whole(item.get("episode_score"), 1, 10),
            thought=item.get("thought") or "",
            source=item.get("source") if item.get("source") in CaptureSource.values else CaptureSource.IMPORT,
            client_id=client_id,
        )
        counts["sessions"] = counts.get("sessions", 0) + 1


def _import_external_ids(items, counts):
    """Links from sites to shows. One that's already here keeps pointing where it does now."""
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        target = _resolve(item.get("target"))
        provider, value = item.get("provider"), item.get("value")
        if not isinstance(provider, str) or not isinstance(value, str):
            continue
        provider, value = provider.strip().lower()[:64], value.strip()[:255]
        if not provider or not value or not isinstance(target, (AnimeSeries, AnimeSeason, AnimeMovie)):
            continue
        _, created = ExternalId.objects.get_or_create(
            provider=provider,
            value=value,
            defaults={
                "series": target if isinstance(target, AnimeSeries) else target.series,
                "season": target if isinstance(target, AnimeSeason) else None,
                "movie": target if isinstance(target, AnimeMovie) else None,
            },
        )
        if created:
            counts["external_ids"] = counts.get("external_ids", 0) + 1


def _import_lesson_revisions(items, counts):
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict) or not _valid_uuid(item.get("uuid")):
            continue
        target = _resolve(item.get("target"))
        text = item["text"].strip() if isinstance(item.get("text"), str) else ""
        verdict = item.get("verdict")
        if not isinstance(target, (AnimeSeason, AnimeMovie, EpisodeNote)) or verdict not in LessonVerdict.values:
            continue
        if verdict == LessonVerdict.REVISED and not text:
            continue
        if LessonRevision.objects.filter(uuid=item["uuid"]).exists():
            continue
        revision = LessonRevision.objects.create(
            uuid=item["uuid"], content_object=target, verdict=verdict, text=text
        )
        restore_created_at(revision, item.get("created_at"))
        counts["lesson_revisions"] = counts.get("lesson_revisions", 0) + 1


def import_data(data: dict[str, Any], counts: dict[str, int]) -> None:
    """Merge moments, rankings, lists and sessions from a backup. Run after shows and characters."""
    _import_moments(data.get("moments"), counts)
    _import_rankings(data.get("rankings"), counts)
    _import_lists(data.get("rank_lists"), counts)
    _import_sessions(data.get("sessions"), counts)
    _import_external_ids(data.get("external_ids"), counts)
    _import_lesson_revisions(data.get("lesson_revisions"), counts)
