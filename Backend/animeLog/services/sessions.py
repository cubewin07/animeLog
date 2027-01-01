"""
Watch sessions: start, pause, resume and finish.

Finishing is where a session touches the rest of the journal. It moves
progress with the same rule as the progress buttons, keeps the score and
thought as that episode's EpisodeNote, and records activity, so Notes,
streaks and stats keep working.
"""

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone

from animeLog.models import (
    AnimeMovie,
    AnimeSeason,
    AnimeStatus,
    CaptureSource,
    EpisodeNote,
    WatchSession,
)
from animeLog.services.activity import record_episode_note_activity
from animeLog.services.progress import ProgressError, apply_progress_delta


class SessionConflict(Exception):
    """Another session is still open."""

    def __init__(self, open_session):
        super().__init__("Another episode is already running. Finish it first.")
        self.open_session = open_session


def current():
    return (
        WatchSession.objects.filter(finished_at__isnull=True)
        .select_related("season__series", "movie__series")
        .first()
    )


def start(*, season=None, movie=None, episode_number=None, source=CaptureSource.MANUAL, client_id=None, now=None):
    """Start the clock. Returns (session, created). Raises SessionConflict if one is open."""
    if client_id:
        existing = WatchSession.objects.filter(client_id=client_id).first()
        if existing is not None:
            return existing, False
    open_session = current()
    if open_session is not None:
        raise SessionConflict(open_session)
    now = now or timezone.now()
    session = WatchSession(
        season=season,
        movie=movie,
        episode_number=episode_number if season is not None else None,
        started_at=now,
        running_since=now,
        source=source,
        client_id=client_id or None,
    )
    session.full_clean()
    try:
        with transaction.atomic():
            session.save()
    except IntegrityError:
        # Two starts raced; the database kept the other one.
        raise SessionConflict(current())
    return session, True


def _locked(session):
    return WatchSession.objects.select_related("season__series", "movie__series").select_for_update().get(pk=session.pk)


_UNSET = object()


def _strip_thought(note_text, thought):
    """Remove a session's previous thought from an episode note without touching older text."""
    text = note_text or ""
    thought = (thought or "").strip()
    if not thought:
        return text
    if text == thought:
        return ""
    suffix = f"\n\n{thought}"
    if text.endswith(suffix):
        return text[: -len(suffix)]
    return text


@transaction.atomic
def pause(session, now=None):
    session = _locked(session)
    session.pause(now)
    session.save(update_fields=["elapsed_seconds", "running_since"])
    return session


@transaction.atomic
def resume(session, now=None):
    session = _locked(session)
    session.resume(now)
    session.save(update_fields=["running_since"])
    return session


def _keep_episode_note(season, episode_number, score, thought):
    """Save the score and thought as that episode's note. A new thought is added below an old one."""
    thought = (thought or "").strip()
    if not thought and score is None:
        return None
    note = EpisodeNote.objects.filter(season=season, episode_number=episode_number).first()
    if note is None and not thought:
        # A note needs words; a bare score stays on the session.
        return None
    prev_note = note.note if note else ""
    if note is None:
        note = EpisodeNote(season=season, episode_number=episode_number, note=thought)
    elif thought and thought not in (note.note or ""):
        note.note = f"{note.note}\n\n{thought}" if note.note else thought
    if score is not None:
        note.rating = score
    note.save()
    record_episode_note_activity(note, prev_note=prev_note)
    return note


def _complete(session, *, episode_score=None, advance_progress=True, release=None):
    """Apply progress, episode note and rating updates after a session closes."""
    episode_note = None
    if session.season_id:
        release = release or AnimeSeason.objects.select_for_update().select_related("series").get(pk=session.season_id)
        was_completed = release.status == AnimeStatus.COMPLETED
        before = release.progress
        if session.progress_before != before:
            session.progress_before = before
            session.save(update_fields=["progress_before"])
        if advance_progress and session.episode_number > release.progress:
            try:
                apply_progress_delta(release, session.episode_number - release.progress)
            except ProgressError as exc:
                raise ValidationError({exc.field: exc.message})
        thought = (session.thought or "").strip()
        if thought:
            old_note = EpisodeNote.objects.filter(season=release, episode_number=session.episode_number).first()
            session.added_thought = old_note is None or thought not in (old_note.note or "")
            session.save(update_fields=["added_thought"])
        episode_note = _keep_episode_note(release, session.episode_number, episode_score, session.thought)
    else:
        release = release or AnimeMovie.objects.select_for_update().select_related("series").get(pk=session.movie_id)
        was_completed = release.status == AnimeStatus.COMPLETED
        before = release.progress_minutes
        if session.progress_before != before:
            session.progress_before = before
            session.save(update_fields=["progress_before"])
        if advance_progress and release.total_minutes and release.progress_minutes < release.total_minutes:
            try:
                apply_progress_delta(
                    release,
                    release.total_minutes - release.progress_minutes,
                    progress_field="progress_minutes",
                    total_field="total_minutes",
                    response_field="progress_minutes",
                    total_label="total minutes",
                )
            except ProgressError as exc:
                raise ValidationError({exc.field: exc.message})
        if episode_score is not None:
            session.set_rating = release.rating is None
            session.save(update_fields=["set_rating"])
            if session.set_rating:
                release.rating = episode_score
                release.save(update_fields=["rating"])

    completed_now = not was_completed and release.status == AnimeStatus.COMPLETED
    return release, completed_now, episode_note


@transaction.atomic
def log(*, season=None, movie=None, episode_number=None, source=CaptureSource.MANUAL, client_id=None, now=None):
    """Log an already-finished episode or movie without running the clock.

    Returns (session, release, completed_now, episode_note, created).
    """
    if client_id:
        existing = (
            WatchSession.objects.select_related("season__series", "movie__series")
            .filter(client_id=client_id)
            .first()
        )
        if existing is not None:
            release = existing.season if existing.season_id else existing.movie
            note = (
                EpisodeNote.objects.filter(
                    season_id=existing.season_id, episode_number=existing.episode_number
                ).first()
                if existing.season_id
                else None
            )
            return existing, release, False, note, False

    if bool(season) == bool(movie):
        raise ValidationError({"season": "Pick a season episode or a movie."})

    open_session = current()
    if open_session is not None and (
        (season is not None and open_session.season_id == season.pk)
        or (movie is not None and open_session.movie_id == movie.pk)
    ):
        raise SessionConflict(open_session)

    if season is not None:
        release = AnimeSeason.objects.select_for_update().select_related("series").get(pk=season.pk)
        if episode_number is None:
            next_episode = release.progress + 1
            if release.total_episodes is not None and next_episode > release.total_episodes:
                raise ValidationError({"episode_number": "This season is already finished. Which episode?"})
            episode_number = next_episode
        season = release
    else:
        release = AnimeMovie.objects.select_for_update().select_related("series").get(pk=movie.pk)
        episode_number = None
        movie = release

    now = now or timezone.now()
    session = WatchSession(
        season=season,
        movie=movie,
        episode_number=episode_number,
        started_at=now,
        finished_at=now,
        running_since=None,
        elapsed_seconds=0,
        progress_before=release.progress if season is not None else release.progress_minutes,
        source=source,
        client_id=client_id or None,
    )
    session.full_clean()
    session.save()

    release, completed_now, episode_note = _complete(
        session, episode_score=None, advance_progress=True, release=release
    )
    return session, release, completed_now, episode_note, True


@transaction.atomic
def finish(session, *, episode_score=None, thought="", advance_progress=True, now=None):
    """End the session. Returns (session, release, completed_now, episode_note).

    `completed_now` is True when this episode finished the season or movie,
    which is when the app shows "You finished …".
    """
    session = _locked(session)
    if not session.is_open:
        raise ValidationError("This session is already finished.")
    now = now or timezone.now()
    session.pause(now)
    session.finished_at = now
    session.episode_score = episode_score
    session.thought = (thought or "").strip()
    session.full_clean()
    session.save()

    release, completed_now, episode_note = _complete(
        session,
        episode_score=episode_score,
        advance_progress=advance_progress,
    )
    return session, release, completed_now, episode_note


@transaction.atomic
def amend(session, *, episode_score=_UNSET, thought=_UNSET):
    """Set score and/or thought on a finished session, keeping its episode note or movie rating in step."""
    session = _locked(session)
    if session.is_open:
        raise ValidationError("Finish this session before amending it.")

    prev_score = session.episode_score
    prev_thought = (session.thought or "").strip()

    if episode_score is not _UNSET:
        session.episode_score = episode_score
    if thought is not _UNSET:
        session.thought = (thought or "").strip()
    session.full_clean()
    session.save(update_fields=["episode_score", "thought"])

    episode_note = None
    if session.season_id:
        note = (
            EpisodeNote.objects.select_related("season__series")
            .filter(season_id=session.season_id, episode_number=session.episode_number)
            .first()
        )
        prev_note = note.note if note else ""

        if thought is not _UNSET:
            base = _strip_thought(prev_note, prev_thought) if session.added_thought is not False else prev_note
            session.added_thought = bool(session.thought) and session.thought not in base
            session.save(update_fields=["added_thought"])
            if session.thought:
                if not base:
                    updated_text = session.thought
                elif session.thought in base:
                    updated_text = base
                else:
                    updated_text = f"{base}\n\n{session.thought}"
            else:
                updated_text = base

            if note is None:
                if updated_text:
                    note = EpisodeNote(
                        season=session.season,
                        episode_number=session.episode_number,
                        note=updated_text,
                        rating=session.episode_score,
                    )
                    note.save()
                    record_episode_note_activity(note, prev_note="")
            elif not updated_text:
                note.delete()
                note = None
            else:
                note.note = updated_text
                if episode_score is not _UNSET:
                    note.rating = session.episode_score
                note.save()
                record_episode_note_activity(note, prev_note=prev_note)
        elif episode_score is not _UNSET and note is not None:
            note.rating = session.episode_score
            note.save(update_fields=["rating"])

        episode_note = note
    else:
        if episode_score is not _UNSET:
            release = AnimeMovie.objects.select_for_update().get(pk=session.movie_id)
            own_rating = session.set_rating is not False and prev_score is not None and release.rating == prev_score
            session.set_rating = session.episode_score is not None and (release.rating is None or own_rating)
            session.save(update_fields=["set_rating"])
            if release.rating is None or own_rating:
                release.rating = session.episode_score
                release.save(update_fields=["rating"])

    return session, episode_note


@transaction.atomic
def unlog(session):
    """Revert what a finished session logged: progress, note text/creation, and the session itself."""
    session = _locked(session)
    if session.is_open:
        raise ValidationError("Only a finished session can be unlogged.")

    if session.season_id:
        release = AnimeSeason.objects.select_for_update().select_related("series").get(pk=session.season_id)
        if release.progress == session.episode_number:
            delta = (session.progress_before - release.progress) if session.progress_before is not None else -1
            if delta < 0:
                try:
                    apply_progress_delta(release, delta)
                except ProgressError as exc:
                    raise ValidationError({exc.field: exc.message})

        thought = (session.thought or "").strip()
        if thought and session.added_thought is not False:
            note = EpisodeNote.objects.filter(
                season_id=session.season_id, episode_number=session.episode_number
            ).first()
            if note is not None:
                text = note.note or ""
                if text == thought:
                    note.delete()
                else:
                    stripped = _strip_thought(text, thought)
                    if stripped != text:
                        note.note = stripped
                        note.save(update_fields=["note"])
    else:
        release = AnimeMovie.objects.select_for_update().select_related("series").get(pk=session.movie_id)
        if release.total_minutes and release.progress_minutes == release.total_minutes:
            delta = (
                (session.progress_before - release.progress_minutes)
                if session.progress_before is not None
                else -release.progress_minutes
            )
            if delta < 0:
                try:
                    apply_progress_delta(
                        release,
                        delta,
                        progress_field="progress_minutes",
                        total_field="total_minutes",
                        response_field="progress_minutes",
                        total_label="total minutes",
                    )
                except ProgressError as exc:
                    raise ValidationError({exc.field: exc.message})
        if session.set_rating is not False and session.episode_score is not None and release.rating == session.episode_score:
            release.rating = None
            release.save(update_fields=["rating"])

    session.delete()
    return release
