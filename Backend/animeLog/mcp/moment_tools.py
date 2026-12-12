"""
MCP tools for the moments redesign: moments, the episode clock and rankings.

They call the same services as the REST API, so an agent follows the same
rules as the app: one open session, progress moved on finish, one all-time
order per ranking kind.
"""

from typing import Any

from asgiref.sync import sync_to_async
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Count, Q

from animeLog.models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    CaptureSource,
    EpisodeNote,
    Genre,
    Image,
    Moment,
    RankKind,
    RankList,
    WatchSession,
)
from animeLog.serializers_moments import (
    MOMENT_KIND_ALIASES,
    SLUG_FOR_RANK_KIND,
    TARGET_MODELS,
    rank_kind_from,
    rank_target_ref,
)
from animeLog.services import rankings
from animeLog.services import recap as recap_service
from animeLog.services import sessions as session_service
from animeLog.services import undo
from animeLog.services.moments import resolve_characters, save_moment


def _error(exc):
    if hasattr(exc, "message_dict"):
        details = "; ".join(f"{field}: {' '.join(msgs)}" for field, msgs in exc.message_dict.items())
        return {"success": False, "error": details}
    return {"success": False, "error": " ".join(getattr(exc, "messages", [str(exc)]))}


def _moment_dict(moment):
    return {
        "id": moment.pk,
        "kind": moment.kind,
        "series_id": moment.series_id,
        "series_title": moment.series.title,
        "season_id": moment.season_id,
        "movie_id": moment.movie_id,
        "episode_number": moment.episode_number,
        "timestamp_seconds": moment.timestamp_seconds,
        "text": moment.text,
        "why": moment.why,
        "characters": [c.name for c in moment.characters.all()],
        "image_ids": [link.image_id for link in sorted(moment.image_links.all(), key=lambda l: (l.position, l.id))],
    }


def _session_dict(session):
    release = session.season if session.season_id else session.movie
    return {
        "id": session.pk,
        "season_id": session.season_id,
        "movie_id": session.movie_id,
        "series_title": release.series.title,
        "release_title": release.title,
        "episode_number": session.episode_number,
        "elapsed_seconds": session.elapsed(),
        "is_running": session.is_running,
        "started_at": session.started_at.isoformat(),
        "finished_at": session.finished_at.isoformat() if session.finished_at else None,
        "episode_score": session.episode_score,
        "thought": session.thought,
    }


def _rank_kind(kind):
    value = rank_kind_from(kind)
    if value is None:
        raise ValidationError("Ranking kind must be one of: anime, scene, line, character-moment, character.")
    return value


def _target(target_type, target_id):
    model = TARGET_MODELS.get((target_type or "").lower().strip())
    if model is None:
        raise ValidationError("target_type must be one of: series, season, movie, moment, character.")
    try:
        return model.objects.get(pk=target_id)
    except model.DoesNotExist:
        raise ValidationError(f"No {target_type} with id {target_id}.")


# ---------------------------------------------------------------------------
# Moments
# ---------------------------------------------------------------------------


@sync_to_async
def add_moment(
    series_id: int,
    kind: str,
    text: str,
    season_id: int | None = None,
    movie_id: int | None = None,
    episode_number: int | None = None,
    timestamp_seconds: int | None = None,
    why: str = "",
    characters: list[str] | None = None,
    image_ids: list[int] | None = None,
    client_id: str | None = None,
) -> dict[str, Any]:
    """
    Save a moment: a scene, a line someone said, or a character moment.

    Args:
        series_id: ID of the AnimeSeries.
        kind: 'scene', 'line' or 'character'.
        text: What happened (scene), the quote (line), or what the character did.
        season_id / movie_id: Optional release the moment is from (not both).
        episode_number: Optional episode number.
        timestamp_seconds: Optional time in the episode, in seconds.
        why: Optional: why it matters to the user.
        characters: Optional character names. Known names (or one word of them, like
            'Okabe') match existing characters of the show; new names are created.
        image_ids: Optional IDs of already uploaded images, in display order.
        client_id: Optional idempotency key. Saving again with the same key returns the first moment.
    """
    if client_id:
        existing = Moment.objects.select_related("series").filter(client_id=client_id).first()
        if existing is not None:
            return {"success": True, "created": False, "moment": _moment_dict(existing)}
    try:
        series = AnimeSeries.objects.get(pk=series_id)
    except AnimeSeries.DoesNotExist:
        return {"success": False, "error": f"Series with ID {series_id} not found."}
    if season_id is not None and movie_id is not None:
        return {"success": False, "error": "A moment belongs to a season or a movie, not both."}
    season = movie = None
    if season_id is not None:
        try:
            season = AnimeSeason.objects.get(pk=season_id)
        except AnimeSeason.DoesNotExist:
            return {"success": False, "error": f"Season with ID {season_id} not found."}
    if movie_id is not None:
        try:
            movie = AnimeMovie.objects.get(pk=movie_id)
        except AnimeMovie.DoesNotExist:
            return {"success": False, "error": f"Movie with ID {movie_id} not found."}
    moment_kind = MOMENT_KIND_ALIASES.get((kind or "").lower(), (kind or "").upper())
    images = list(Image.objects.filter(pk__in=image_ids or []))
    missing = set(image_ids or []) - {i.pk for i in images}
    if missing:
        return {"success": False, "error": f"Images not found: {sorted(missing)}."}
    images.sort(key=lambda image: (image_ids or []).index(image.pk))
    moment = Moment(
        series=series,
        kind=moment_kind,
        text=(text or "").strip(),
        season=season,
        movie=movie,
        episode_number=episode_number,
        timestamp_seconds=timestamp_seconds,
        why=(why or "").strip(),
        source=CaptureSource.MCP,
        client_id=client_id or None,
    )
    try:
        with transaction.atomic():
            people = resolve_characters(series, (), characters or [])
            save_moment(moment, characters=people, images=images)
    except ValidationError as exc:
        return _error(exc)
    return {"success": True, "created": True, "moment": _moment_dict(moment)}


@sync_to_async
def update_moment(
    moment_id: int,
    text: str | None = None,
    why: str | None = None,
    kind: str | None = None,
    episode_number: int | None = None,
    timestamp_seconds: int | None = None,
    characters: list[str] | None = None,
    image_ids: list[int] | None = None,
    season_id: int | None = None,
    movie_id: int | None = None,
) -> dict[str, Any]:
    """
    Update an existing moment. Only the fields you pass are changed.
    Changing kind removes the moment from its old ranking (it stays under Not ranked yet for the new kind).

    Args:
        moment_id: ID of the Moment to update.
        text: New text for the scene, line, or character moment.
        why: New explanation of why it matters.
        kind: 'scene', 'line' or 'character'.
        episode_number: Episode number.
        timestamp_seconds: Time in the episode or movie, in seconds.
        characters: Character names to replace the moment's tagged characters (known names match, new names are created; pass [] to clear).
        image_ids: Ordered image IDs to replace the moment's images (pass [] to clear).
        season_id: Season of this series to move the moment to (clears movie_id).
        movie_id: Movie of this series to move the moment to (clears season_id).
    """
    try:
        moment = Moment.objects.select_related("series", "season", "movie").get(pk=moment_id)
    except Moment.DoesNotExist:
        return {"success": False, "error": f"Moment with ID {moment_id} not found."}

    if season_id is not None and movie_id is not None:
        return {"success": False, "error": "A moment belongs to a season or a movie, not both."}
    if season_id is not None:
        try:
            moment.season = AnimeSeason.objects.get(pk=season_id)
        except AnimeSeason.DoesNotExist:
            return {"success": False, "error": f"Season with ID {season_id} not found."}
        moment.movie = None
    elif movie_id is not None:
        try:
            moment.movie = AnimeMovie.objects.get(pk=movie_id)
        except AnimeMovie.DoesNotExist:
            return {"success": False, "error": f"Movie with ID {movie_id} not found."}
        moment.season = None

    previous_kind = moment.kind
    if text is not None:
        moment.text = text.strip()
    if why is not None:
        moment.why = why.strip()
    if kind is not None:
        moment.kind = MOMENT_KIND_ALIASES.get(kind.lower().strip(), kind.upper().strip())
    if episode_number is not None:
        moment.episode_number = episode_number
    if timestamp_seconds is not None:
        moment.timestamp_seconds = timestamp_seconds

    images = None
    if image_ids is not None:
        found_images = {i.pk: i for i in Image.objects.filter(pk__in=image_ids)}
        missing = [pk for pk in image_ids if pk not in found_images]
        if missing:
            return {"success": False, "error": f"Images not found: {sorted(set(missing))}."}
        images = [found_images[pk] for pk in dict.fromkeys(image_ids)]

    try:
        with transaction.atomic():
            people = resolve_characters(moment.series, (), characters) if characters is not None else None
            save_moment(moment, characters=people, images=images, previous_kind=previous_kind)
    except ValidationError as exc:
        return _error(exc)
    return {"success": True, "moment": _moment_dict(moment)}


@sync_to_async
def list_moments(
    series_id: int | None = None,
    kind: str | None = None,
    character_id: int | None = None,
    query: str = "",
    limit: int = 20,
) -> dict[str, Any]:
    """
    List saved moments, newest first.

    Args:
        series_id: Only this show.
        kind: Only 'scene', 'line' or 'character' moments.
        character_id: Only moments tagged with this character.
        query: Words to find in the text, the why, or a character's name.
        limit: Most results to return (default 20).
    """
    queryset = Moment.objects.select_related("series").prefetch_related("characters", "image_links")
    if series_id:
        queryset = queryset.filter(series_id=series_id)
    if kind:
        queryset = queryset.filter(kind=MOMENT_KIND_ALIASES.get(kind.lower(), kind.upper()))
    if character_id:
        queryset = queryset.filter(characters__id=character_id)
    if query:
        queryset = queryset.filter(
            Q(text__icontains=query) | Q(why__icontains=query) | Q(characters__name__icontains=query)
        )
    moments = queryset.distinct().order_by("-created_at", "-id")[: max(1, min(limit, 100))]
    return {"success": True, "moments": [_moment_dict(m) for m in moments]}


# ---------------------------------------------------------------------------
# Watch sessions
# ---------------------------------------------------------------------------


@sync_to_async
def start_watch_session(
    season_id: int | None = None,
    movie_id: int | None = None,
    episode_number: int | None = None,
    client_id: str | None = None,
) -> dict[str, Any]:
    """
    Start the clock for an episode (or a movie). Only one session can be open at a time.

    Args:
        season_id: The season being watched (or give movie_id).
        movie_id: The movie being watched.
        episode_number: Episode number. Defaults to the episode after the season's progress.
        client_id: Optional idempotency key.
    """
    season = movie = None
    try:
        if season_id:
            season = AnimeSeason.objects.select_related("series").get(pk=season_id)
        if movie_id:
            movie = AnimeMovie.objects.select_related("series").get(pk=movie_id)
    except (AnimeSeason.DoesNotExist, AnimeMovie.DoesNotExist):
        return {"success": False, "error": "Season or movie not found."}
    if bool(season) == bool(movie):
        return {"success": False, "error": "Give a season_id or a movie_id."}
    if season is not None and episode_number is None:
        episode_number = season.progress + 1
    try:
        session, created = session_service.start(
            season=season, movie=movie, episode_number=episode_number, source=CaptureSource.MCP, client_id=client_id
        )
    except session_service.SessionConflict as conflict:
        result = {"success": False, "error": str(conflict)}
        if conflict.open_session is not None:
            result["open_session"] = _session_dict(conflict.open_session)
        return result
    except ValidationError as exc:
        return _error(exc)
    return {"success": True, "created": created, "session": _session_dict(session)}


@sync_to_async
def get_current_watch_session() -> dict[str, Any]:
    """The episode that is running (or paused) right now, if any."""
    session = session_service.current()
    return {"success": True, "session": _session_dict(session) if session else None}


@sync_to_async
def finish_watch_session(
    session_id: int | None = None,
    episode_score: int | None = None,
    thought: str = "",
    advance_progress: bool = True,
) -> dict[str, Any]:
    """
    Finish the open session: moves progress to this episode, and saves the score and
    thought as that episode's note.

    Args:
        session_id: Session to finish. Defaults to the open one.
        episode_score: Optional score for the episode (1-10).
        thought: Optional one thought about the episode.
        advance_progress: Set false when rewatching, to leave progress alone.
    """
    if session_id:
        session = WatchSession.objects.filter(pk=session_id).first()
    else:
        session = session_service.current()
    if session is None:
        return {"success": False, "error": "No open watch session."}
    try:
        session, release, completed_now, note = session_service.finish(
            session, episode_score=episode_score, thought=thought, advance_progress=advance_progress
        )
    except ValidationError as exc:
        return _error(exc)
    session = WatchSession.objects.select_related("season__series", "movie__series").get(pk=session.pk)
    return {
        "success": True,
        "session": _session_dict(session),
        "release_status": release.status,
        "completed_release": completed_now,
        "episode_note_id": note.pk if note else None,
    }


@sync_to_async
def log_episode(
    season_id: int | None = None,
    movie_id: int | None = None,
    episode_number: int | None = None,
    client_id: str | None = None,
) -> dict[str, Any]:
    """
    Log a finished episode (or movie) immediately without running the clock.
    Blocked only when a watch session is currently open for that same season or movie.

    Args:
        season_id: The season being logged (or give movie_id).
        movie_id: The movie being logged.
        episode_number: Episode number. Defaults to the episode after the season's progress.
        client_id: Optional idempotency key.
    """
    season = movie = None
    try:
        if season_id:
            season = AnimeSeason.objects.select_related("series").get(pk=season_id)
        if movie_id:
            movie = AnimeMovie.objects.select_related("series").get(pk=movie_id)
    except (AnimeSeason.DoesNotExist, AnimeMovie.DoesNotExist):
        return {"success": False, "error": "Season or movie not found."}
    if bool(season) == bool(movie):
        return {"success": False, "error": "Give a season_id or a movie_id."}
    try:
        session, release, completed_now, note, created = session_service.log(
            season=season,
            movie=movie,
            episode_number=episode_number,
            source=CaptureSource.MCP,
            client_id=client_id,
        )
    except session_service.SessionConflict as conflict:
        result: dict[str, Any] = {"success": False, "error": str(conflict)}
        if conflict.open_session is not None:
            result["open_session"] = _session_dict(conflict.open_session)
        return result
    except ValidationError as exc:
        return _error(exc)
    progress = release.progress if session.season_id else release.progress_minutes
    return {
        "success": True,
        "created": created,
        "session": _session_dict(session),
        "release_progress": progress,
        "release_status": release.status,
        "completed_release": completed_now,
        "episode_note_id": note.pk if note else None,
    }


@sync_to_async
def amend_episode(
    session_id: int,
    episode_score: int | None = None,
    thought: str | None = None,
    clear_episode_score: bool = False,
) -> dict[str, Any]:
    """
    Set score and/or thought on a finished watch session, keeping its episode note or movie rating in step.
    Only the arguments you pass are changed:
    - thought=None leaves the thought untouched; thought="" clears the thought.
    - episode_score=None leaves the score untouched; clear_episode_score=True clears the score.

    Args:
        session_id: ID of the finished WatchSession.
        episode_score: Optional score for the episode (1-10).
        thought: Optional thought about the episode (pass "" to clear).
        clear_episode_score: Pass True to clear an existing episode_score.
    """
    if clear_episode_score and episode_score is not None:
        return {"success": False, "error": "Give either episode_score or clear_episode_score, not both."}

    session = WatchSession.objects.select_related("season__series", "movie__series").filter(pk=session_id).first()
    if session is None:
        return {"success": False, "error": f"Watch session with ID {session_id} not found."}

    amend_kwargs: dict[str, Any] = {}
    if clear_episode_score:
        amend_kwargs["episode_score"] = None
    elif episode_score is not None:
        amend_kwargs["episode_score"] = episode_score
    if thought is not None:
        amend_kwargs["thought"] = thought

    before_note = None
    if session.season_id:
        before_note = (
            EpisodeNote.objects.filter(
                season_id=session.season_id, episode_number=session.episode_number
            )
            .values("pk", "note", "rating")
            .first()
        )

    try:
        session, note = session_service.amend(session, **amend_kwargs)
    except ValidationError as exc:
        return _error(exc)

    if not session.season_id:
        episode_note_change = "unchanged"
    elif before_note is None and note is not None:
        episode_note_change = "created"
    elif before_note is not None and note is None:
        episode_note_change = "deleted"
    elif before_note is not None and note is not None and (
        before_note["note"] != note.note or before_note["rating"] != note.rating
    ):
        episode_note_change = "updated"
    else:
        episode_note_change = "unchanged"

    return {
        "success": True,
        "session": _session_dict(session),
        "episode_note_id": note.pk if note else None,
        "episode_note_change": episode_note_change,
    }


@sync_to_async
def unlog_episode(session_id: int) -> dict[str, Any]:
    """
    Undo a finished watch session: puts release progress and status back and removes any note
    text that session added, then deletes the session. Refuses an open (unfinished) session.

    Args:
        session_id: ID of the finished WatchSession to undo.
    """
    session = WatchSession.objects.select_related("season__series", "movie__series").filter(pk=session_id).first()
    if session is None:
        return {"success": False, "error": f"Watch session with ID {session_id} not found."}

    is_season = bool(session.season_id)
    try:
        release = session_service.unlog(session)
    except ValidationError as exc:
        return _error(exc)

    return {
        "success": True,
        "release_type": "season" if is_season else "movie",
        "release_id": release.pk,
        "release_progress": release.progress if is_season else release.progress_minutes,
        "release_status": release.status,
    }


# ---------------------------------------------------------------------------
# Rankings
# ---------------------------------------------------------------------------


@sync_to_async
def get_ranking(
    kind: str,
    genre: str | None = None,
    series_id: int | None = None,
    list_name: str | None = None,
    limit: int = 50,
    list_id: int | None = None,
) -> dict[str, Any]:
    """
    Read a ranking, best first. There is one all-time order per kind; genre, show and
    list views are slices of it.

    Args:
        kind: 'anime', 'scene', 'line', 'character-moment' or 'character'.
        genre: Optional genre name to narrow to.
        series_id: Optional show to narrow to.
        list_name: Optional name of one of the user's lists of this kind.
        limit: Most entries to return (default 50).
        list_id: Optional ID of one of the user's lists of this kind.
    """
    try:
        rank_kind = _rank_kind(kind)
    except ValidationError as exc:
        return _error(exc)
    slice_kwargs = {"series": series_id}
    clean_genre = (genre or "").strip()
    if clean_genre:
        found = Genre.objects.filter(name__iexact=clean_genre).first()
        if found is None:
            return {"success": False, "error": f"No genre named {clean_genre}."}
        slice_kwargs["genre"] = found
    clean_list_name = (list_name or "").strip()
    if list_id is not None and clean_list_name:
        return {"success": False, "error": "Give either list_id or list_name, not both."}
    if list_id is not None:
        found = RankList.objects.filter(pk=list_id).first()
        if found is None:
            return {"success": False, "error": f"Rank list with ID {list_id} not found."}
        if found.kind != rank_kind:
            return {"success": False, "error": "That list belongs to a different ranking."}
        slice_kwargs["rank_list"] = found
    elif clean_list_name:
        found = RankList.objects.filter(kind=rank_kind, name__iexact=clean_list_name).first()
        if found is None:
            return {"success": False, "error": f"No {SLUG_FOR_RANK_KIND[rank_kind]} list named {clean_list_name}."}
        slice_kwargs["rank_list"] = found
    entries = rankings.ranked(rank_kind, **slice_kwargs)[: max(1, min(limit, 500))]
    unranked = rankings.unranked_in(rank_kind, **slice_kwargs)
    return {
        "success": True,
        "kind": SLUG_FOR_RANK_KIND[rank_kind],
        "entries": [
            {"rank": e.position + 1, **rank_target_ref(e.content_object)} for e in entries if e.content_object
        ],
        "unranked": [rank_target_ref(obj) for obj in unranked[:50]],
    }


@sync_to_async
def place_in_ranking(
    kind: str,
    target_type: str,
    target_id: int,
    rank: int | None = None,
) -> dict[str, Any]:
    """
    Put an item into a ranking, or move it. Without a rank it goes to the bottom.

    Args:
        kind: 'anime', 'scene', 'line', 'character-moment' or 'character'.
        target_type: 'series', 'season', 'movie' (anime rankings), 'moment' or 'character'.
        target_id: The item's ID.
        rank: Optional all-time rank to put it at (1 = top).
    """
    try:
        rank_kind = _rank_kind(kind)
        target = _target(target_type, target_id)
        if rank is None:
            rankings.place(rank_kind, target)
        else:
            rankings.check_target(rank_kind, target)
            rankings.place_in_slice(rank_kind, target, max(0, rank - 1))
    except ValidationError as exc:
        return _error(exc)
    return {
        "success": True,
        "rank": rankings.position_of(rank_kind, target),
        "item": rank_target_ref(target),
    }


@sync_to_async
def remove_from_ranking(kind: str, target_type: str, target_id: int) -> dict[str, Any]:
    """
    Take an item out of a ranking. The rest close the gap.
    Returns an undo_token (None if the item wasn't ranked) that can restore it for an hour via undo_delete.

    Args:
        kind: 'anime', 'scene', 'line', 'character-moment' or 'character'.
        target_type: 'series', 'season', 'movie', 'moment' or 'character'.
        target_id: The item's ID.
    """
    try:
        rank_kind = _rank_kind(kind)
        target = _target(target_type, target_id)
    except ValidationError as exc:
        return _error(exc)
    with transaction.atomic():
        entries = rankings.entries_for(rank_kind, target)
        token = undo.delete_with_undo(entries, label=f"{rank_kind} rank: {target}") if entries.exists() else None
        rankings.close_gaps(rank_kind)
    kind_label = RankKind(rank_kind).label.lower()
    message = (
        f"Removed from the {kind_label} ranking."
        if token is not None
        else f"Item was not in the {kind_label} ranking."
    )
    return {
        "success": True,
        "message": message,
        "undo_token": token,
    }


def _rank_list_dict(rank_list: RankList) -> dict[str, Any]:
    count = getattr(rank_list, "item_count", None)
    return {
        "id": rank_list.pk,
        "name": rank_list.name,
        "kind": SLUG_FOR_RANK_KIND[rank_list.kind],
        "item_count": count if count is not None else rank_list.items.count(),
    }


@sync_to_async
def list_rank_lists(kind: str | None = None) -> dict[str, Any]:
    """
    List the user's custom rank lists, with id, name, kind and item count.

    Args:
        kind: Optional filter ('anime', 'scene', 'line', 'character-moment' or 'character').
    """
    queryset = RankList.objects.annotate(item_count=Count("items"))
    if kind:
        try:
            rank_kind = _rank_kind(kind)
        except ValidationError as exc:
            return _error(exc)
        queryset = queryset.filter(kind=rank_kind)
    return {"success": True, "lists": [_rank_list_dict(rl) for rl in queryset]}


@sync_to_async
def create_rank_list(kind: str, name: str) -> dict[str, Any]:
    """
    Create a custom rank list (e.g. 'Comfort shows' or 'Leaders'). Names are unique per kind.

    Args:
        kind: 'anime', 'scene', 'line', 'character-moment' or 'character'.
        name: Name for the list.
    """
    try:
        rank_kind = _rank_kind(kind)
    except ValidationError as exc:
        return _error(exc)
    clean_name = (name or "").strip()
    if not clean_name:
        return {"success": False, "error": "List name cannot be empty."}
    if RankList.objects.filter(kind=rank_kind, name__iexact=clean_name).exists():
        return {"success": False, "error": "You already have a list with that name."}
    rank_list = RankList(kind=rank_kind, name=clean_name)
    try:
        rank_list.full_clean()
        rank_list.save()
    except ValidationError as exc:
        return _error(exc)
    except IntegrityError:
        return {"success": False, "error": "You already have a list with that name."}
    return {"success": True, "list": _rank_list_dict(rank_list)}


@sync_to_async
def rename_rank_list(list_id: int, name: str) -> dict[str, Any]:
    """
    Rename a custom rank list. Names are unique per kind.

    Args:
        list_id: ID of the RankList.
        name: New name for the list.
    """
    try:
        rank_list = RankList.objects.get(pk=list_id)
    except RankList.DoesNotExist:
        return {"success": False, "error": f"Rank list with ID {list_id} not found."}
    clean_name = (name or "").strip()
    if not clean_name:
        return {"success": False, "error": "List name cannot be empty."}
    if RankList.objects.filter(kind=rank_list.kind, name__iexact=clean_name).exclude(pk=rank_list.pk).exists():
        return {"success": False, "error": "You already have a list with that name."}
    rank_list.name = clean_name
    try:
        rank_list.full_clean()
        rank_list.save(update_fields=["name"])
    except ValidationError as exc:
        return _error(exc)
    except IntegrityError:
        return {"success": False, "error": "You already have a list with that name."}
    return {"success": True, "list": _rank_list_dict(rank_list)}


@sync_to_async
def add_to_rank_list(list_id: int, target_type: str, target_id: int) -> dict[str, Any]:
    """
    Add an item to a custom rank list. It appears in the list's slice in all-time order.

    Args:
        list_id: ID of the RankList.
        target_type: 'series', 'season', 'movie' (anime lists), 'moment' or 'character'.
        target_id: The item's ID.
    """
    try:
        rank_list = RankList.objects.get(pk=list_id)
    except RankList.DoesNotExist:
        return {"success": False, "error": f"Rank list with ID {list_id} not found."}
    try:
        target = _target(target_type, target_id)
        rankings.add_to_list(rank_list, target)
    except ValidationError as exc:
        return _error(exc)
    return {"success": True, "list": _rank_list_dict(rank_list), "item": rank_target_ref(target)}


@sync_to_async
def remove_from_rank_list(list_id: int, target_type: str, target_id: int) -> dict[str, Any]:
    """
    Take an item off a custom rank list.
    Returns an undo_token (None if it wasn't on the list) that can restore it for an hour via undo_delete.

    Args:
        list_id: ID of the RankList.
        target_type: 'series', 'season', 'movie', 'moment' or 'character'.
        target_id: The item's ID.
    """
    try:
        rank_list = RankList.objects.get(pk=list_id)
    except RankList.DoesNotExist:
        return {"success": False, "error": f"Rank list with ID {list_id} not found."}
    try:
        target = _target(target_type, target_id)
    except ValidationError as exc:
        return _error(exc)
    with transaction.atomic():
        items = rankings.list_items_for(rank_list, target)
        token = undo.delete_with_undo(items, label=f"{target} from {rank_list}") if items.exists() else None
    return {"success": True, "list": _rank_list_dict(rank_list), "undo_token": token}


# ---------------------------------------------------------------------------
# Recap
# ---------------------------------------------------------------------------


@sync_to_async
def get_recap(year: int) -> dict[str, Any]:
    """
    Build the yearly anime recap for `year` (1970 to next year): episodes, minutes,
    moment counts, top line/scene/character moment, character of the year and show of the year.

    Args:
        year: Calendar year to summarize.
    """
    try:
        data = recap_service.recap_for_year(year)
    except ValueError as exc:
        return {"success": False, "error": str(exc)}
    return {"success": True, **data}
