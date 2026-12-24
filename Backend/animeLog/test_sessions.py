from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from .models import (
    ActivityEvent,
    ActivityKind,
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    AnimeStatus,
    CaptureSource,
    EpisodeNote,
    WatchSession,
)
from .services import sessions as session_service


class WatchSessionTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.series = AnimeSeries.objects.create(title="Frieren: Beyond Journey's End")
        cls.season = AnimeSeason.objects.create(
            series=cls.series, title="Season 1", season_number=1, total_episodes=28
        )
        cls.movie = AnimeMovie.objects.create(series=cls.series, title="Frieren: The Movie")

    def test_clock_counts_running_time(self):
        start = timezone.now()
        session = WatchSession.objects.create(
            season=self.season, episode_number=15, started_at=start, running_since=start
        )
        self.assertTrue(session.is_running)
        self.assertEqual(session.elapsed(start + timedelta(seconds=90)), 90)

    def test_pause_banks_time_and_resume_continues(self):
        start = timezone.now()
        session = WatchSession(season=self.season, episode_number=15, started_at=start, running_since=start)
        session.pause(start + timedelta(seconds=100))
        self.assertFalse(session.is_running)
        self.assertEqual(session.elapsed_seconds, 100)
        self.assertEqual(session.elapsed(start + timedelta(hours=1)), 100)
        session.resume(start + timedelta(seconds=200))
        self.assertEqual(session.elapsed(start + timedelta(seconds=230)), 130)

    def test_only_one_open_session(self):
        WatchSession.objects.create(season=self.season, episode_number=15)
        with self.assertRaises(IntegrityError), transaction.atomic():
            WatchSession.objects.create(season=self.season, episode_number=16)

    def test_finished_sessions_do_not_block_a_new_one(self):
        first = WatchSession.objects.create(season=self.season, episode_number=15)
        first.finished_at = timezone.now()
        first.save()
        WatchSession.objects.create(season=self.season, episode_number=16)
        self.assertEqual(WatchSession.objects.filter(finished_at__isnull=True).count(), 1)

    def test_validation_reports_the_open_session(self):
        WatchSession.objects.create(season=self.season, episode_number=15)
        second = WatchSession(season=self.season, episode_number=16)
        with self.assertRaises(ValidationError) as ctx:
            second.full_clean()
        self.assertIn("Finish it first", str(ctx.exception))

    def test_season_or_movie_not_both(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            WatchSession.objects.create(season=self.season, episode_number=1, movie=self.movie)
        with self.assertRaises(IntegrityError), transaction.atomic():
            WatchSession.objects.create()

    def test_season_needs_an_episode(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            WatchSession.objects.create(season=self.season)

    def test_movie_session_needs_no_episode(self):
        session = WatchSession(movie=self.movie)
        session.full_clean()

    def test_episode_within_season_total(self):
        session = WatchSession(season=self.season, episode_number=29)
        with self.assertRaises(ValidationError) as ctx:
            session.full_clean()
        self.assertIn("episode_number", ctx.exception.message_dict)

    def test_score_is_one_to_ten(self):
        session = WatchSession(season=self.season, episode_number=1, episode_score=11)
        with self.assertRaises(ValidationError) as ctx:
            session.full_clean()
        self.assertIn("episode_score", ctx.exception.message_dict)


class SessionServiceLogTests(TestCase):
    def setUp(self):
        self.series = AnimeSeries.objects.create(title="Frieren: Beyond Journey's End")
        self.season = AnimeSeason.objects.create(
            series=self.series,
            title="Season 1",
            season_number=1,
            total_episodes=3,
            progress=1,
            status=AnimeStatus.WATCHING,
        )
        self.movie = AnimeMovie.objects.create(series=self.series, title="Frieren: The Movie", total_minutes=120)
        self.other_series = AnimeSeries.objects.create(title="Bocchi the Rock!")
        self.other_season = AnimeSeason.objects.create(
            series=self.other_series, title="Season 1", season_number=1, total_episodes=12
        )

    def test_log_defaults_to_next_episode_and_advances_progress(self):
        now = timezone.now()
        session, release, completed_now, note, created = session_service.log(season=self.season, now=now)
        self.assertTrue(created)
        self.assertFalse(completed_now)
        self.assertIsNone(note)
        self.assertEqual(session.episode_number, 2)
        self.assertEqual(session.started_at, now)
        self.assertEqual(session.finished_at, now)
        self.assertIsNone(session.running_since)
        self.assertEqual(session.elapsed_seconds, 0)
        self.assertFalse(session.is_open)
        self.assertFalse(session.is_running)
        self.assertEqual(release.progress, 2)
        self.assertEqual(release.status, AnimeStatus.WATCHING)

    def test_log_last_episode_completes_season(self):
        session_service.log(season=self.season)
        session, release, completed_now, note, created = session_service.log(season=self.season)
        self.assertTrue(created)
        self.assertTrue(completed_now)
        self.assertEqual(session.episode_number, 3)
        self.assertEqual(release.progress, 3)
        self.assertEqual(release.status, AnimeStatus.COMPLETED)

    def test_log_movie_completes_minutes_and_leaves_episode_empty(self):
        session, release, completed_now, note, created = session_service.log(movie=self.movie)
        self.assertTrue(created)
        self.assertTrue(completed_now)
        self.assertIsNone(session.episode_number)
        self.assertEqual(release.progress_minutes, 120)
        self.assertEqual(release.status, AnimeStatus.COMPLETED)

    def test_log_is_idempotent_on_client_id(self):
        session, _, completed_first, _, created_first = session_service.log(
            season=self.season, episode_number=3, client_id="log-1"
        )
        self.assertTrue(created_first)
        self.assertTrue(completed_first)

        again, release, completed_again, note, created_again = session_service.log(
            season=self.season, episode_number=3, client_id="log-1"
        )
        self.assertFalse(created_again)
        self.assertFalse(completed_again)
        self.assertIsNone(note)
        self.assertEqual(again.pk, session.pk)
        self.assertEqual(release.progress, 3)
        self.assertEqual(WatchSession.objects.count(), 1)

    def test_log_conflicts_only_with_same_release_open_session(self):
        open_session, _ = session_service.start(season=self.season, episode_number=2)
        with self.assertRaises(session_service.SessionConflict) as ctx:
            session_service.log(season=self.season, episode_number=2)
        self.assertEqual(ctx.exception.open_session.pk, open_session.pk)

        # Open session on another show does not block logging.
        session, release, _, _, created = session_service.log(season=self.other_season)
        self.assertTrue(created)
        self.assertEqual(release.progress, 1)

        # Open session on a movie blocks logging the same movie, not a season.
        open_session.finished_at = timezone.now()
        open_session.save(update_fields=["finished_at"])
        movie_open, _ = session_service.start(movie=self.movie)
        with self.assertRaises(session_service.SessionConflict) as ctx:
            session_service.log(movie=self.movie)
        self.assertEqual(ctx.exception.open_session.pk, movie_open.pk)

    def test_log_validates_target_and_episode_bounds(self):
        with self.assertRaises(ValidationError):
            session_service.log()
        with self.assertRaises(ValidationError):
            session_service.log(season=self.season, movie=self.movie)
        self.season.progress = 3
        self.season.save(update_fields=["progress"])
        with self.assertRaises(ValidationError):
            session_service.log(season=self.season)
        with self.assertRaises(ValidationError):
            session_service.log(season=self.season, episode_number=4)


class SessionServiceAmendTests(TestCase):
    def setUp(self):
        self.series = AnimeSeries.objects.create(title="Frieren")
        self.season = AnimeSeason.objects.create(
            series=self.series, title="Season 1", season_number=1, total_episodes=10, progress=1,
            status=AnimeStatus.WATCHING,
        )
        self.movie = AnimeMovie.objects.create(series=self.series, title="The Movie", total_minutes=100)

    def test_amend_with_thought_creates_note_and_records_activity(self):
        session, _, _, _, _ = session_service.log(season=self.season)
        session, note = session_service.amend(session, thought="Sunrise on the ridge.")
        self.assertIsNotNone(note)
        self.assertEqual(note.note, "Sunrise on the ridge.")
        self.assertEqual(session.thought, "Sunrise on the ridge.")
        self.assertTrue(ActivityEvent.objects.filter(kind=ActivityKind.NOTE_WRITTEN).exists())

    def test_amend_twice_replaces_thought_without_duplicating(self):
        session, _, _, _, _ = session_service.log(season=self.season)
        session, _ = session_service.amend(session, thought="First draft.")
        session, note = session_service.amend(session, thought="Second draft.")
        self.assertEqual(note.note, "Second draft.")
        self.assertEqual(EpisodeNote.objects.count(), 1)

    def test_amend_keeps_older_note_text_when_appending_and_reamending(self):
        EpisodeNote.objects.create(season=self.season, episode_number=2, note="First watch.")
        session, _, _, _, _ = session_service.log(season=self.season)
        session, note = session_service.amend(session, thought="Rewatch thought.")
        self.assertEqual(note.note, "First watch.\n\nRewatch thought.")

        session, note = session_service.amend(session, thought="Updated rewatch thought.")
        self.assertEqual(note.note, "First watch.\n\nUpdated rewatch thought.")

        # Clearing this session's thought leaves the older note intact.
        session, note = session_service.amend(session, thought="")
        self.assertEqual(note.note, "First watch.")

    def test_amend_score_sets_note_rating_and_bare_score_creates_no_empty_note(self):
        session, _, _, _, _ = session_service.log(season=self.season)
        session, note = session_service.amend(session, episode_score=9)
        self.assertIsNone(note)
        self.assertEqual(session.episode_score, 9)
        self.assertFalse(EpisodeNote.objects.exists())

        # Adding a thought afterwards carries the session's score onto the created note.
        session, note = session_service.amend(session, thought="Worth waiting for.")
        self.assertEqual((note.note, note.rating), ("Worth waiting for.", 9))

        session, note = session_service.amend(session, episode_score=10)
        self.assertEqual(note.rating, 10)

    def test_amend_clearing_sole_thought_deletes_note(self):
        session, _, _, _, _ = session_service.log(season=self.season)
        session, _ = session_service.amend(session, thought="Temporary thought.")
        session, note = session_service.amend(session, thought="")
        self.assertIsNone(note)
        self.assertFalse(EpisodeNote.objects.exists())

    def test_amend_movie_score_updates_rating_only_when_empty_or_from_this_session(self):
        session, _, _, _, _ = session_service.log(movie=self.movie)
        session, _ = session_service.amend(session, episode_score=8)
        self.movie.refresh_from_db()
        self.assertEqual(self.movie.rating, 8)

        session, _ = session_service.amend(session, episode_score=9)
        self.movie.refresh_from_db()
        self.assertEqual(self.movie.rating, 9)

        # If the user changed the movie's rating separately, amending the session doesn't overwrite it.
        self.movie.rating = 7
        self.movie.save(update_fields=["rating"])
        session_service.amend(session, episode_score=10)
        self.movie.refresh_from_db()
        self.assertEqual(self.movie.rating, 7)

    def test_amend_rejects_open_session_and_invalid_score(self):
        open_session, _ = session_service.start(season=self.season, episode_number=2)
        with self.assertRaises(ValidationError):
            session_service.amend(open_session, episode_score=8)

        open_session.finished_at = timezone.now()
        open_session.save(update_fields=["finished_at"])
        with self.assertRaises(ValidationError):
            session_service.amend(open_session, episode_score=11)


class SessionServiceUnlogTests(TestCase):
    def setUp(self):
        self.series = AnimeSeries.objects.create(title="Frieren")
        self.season = AnimeSeason.objects.create(
            series=self.series, title="Season 1", season_number=1, total_episodes=2, progress=1,
            status=AnimeStatus.WATCHING,
        )
        self.movie = AnimeMovie.objects.create(series=self.series, title="The Movie", total_minutes=100)

    def test_unlog_reverts_progress_and_reopens_completed_season(self):
        session, release, completed, _, _ = session_service.log(season=self.season)
        self.assertTrue(completed)
        self.assertEqual(release.status, AnimeStatus.COMPLETED)

        reverted = session_service.unlog(session)
        self.assertEqual(reverted.progress, 1)
        self.assertEqual(reverted.status, AnimeStatus.WATCHING)
        self.assertFalse(WatchSession.objects.filter(pk=session.pk).exists())

    def test_unlog_deletes_note_created_by_log(self):
        session, _, _, _, _ = session_service.log(season=self.season)
        session, note = session_service.amend(session, episode_score=9, thought="Great finale.")
        self.assertIsNotNone(note)

        session_service.unlog(session)
        self.assertFalse(EpisodeNote.objects.exists())

    def test_unlog_strips_appended_thought_and_keeps_older_text(self):
        EpisodeNote.objects.create(season=self.season, episode_number=2, note="Older note.")
        session, _, _, _, _ = session_service.log(season=self.season)
        session, _ = session_service.amend(session, thought="New thought.")

        session_service.unlog(session)
        note = EpisodeNote.objects.get(season=self.season, episode_number=2)
        self.assertEqual(note.note, "Older note.")

    def test_unlog_leaves_manually_modified_note_alone(self):
        session, _, _, _, _ = session_service.log(season=self.season)
        session, note = session_service.amend(session, thought="Initial thought.")
        note.note = "Rewritten by hand."
        note.save(update_fields=["note"])

        session_service.unlog(session)
        note.refresh_from_db()
        self.assertEqual(note.note, "Rewritten by hand.")

    def test_unlog_leaves_progress_alone_if_progress_moved_past(self):
        s2, _, _, _, _ = session_service.log(season=self.season)
        # Progress is 2; another log moves it to 3 (on an open-ended season or total=3).
        self.season.total_episodes = 3
        self.season.save(update_fields=["total_episodes"])
        session_service.log(season=self.season)

        reverted = session_service.unlog(s2)
        self.assertEqual(reverted.progress, 3)

    def test_unlog_movie_reverts_minutes_status_and_session_rating(self):
        session, release, _, _, _ = session_service.log(movie=self.movie)
        session, _ = session_service.amend(session, episode_score=8)
        self.movie.refresh_from_db()
        self.assertEqual((self.movie.progress_minutes, self.movie.status, self.movie.rating), (100, AnimeStatus.COMPLETED, 8))

        reverted = session_service.unlog(session)
        self.assertEqual((reverted.progress_minutes, reverted.status, reverted.rating), (0, AnimeStatus.WATCHING, None))
        self.assertFalse(WatchSession.objects.filter(pk=session.pk).exists())

    def test_unlog_keeps_a_rating_and_note_written_before_the_session(self):
        self.movie.rating = 9
        self.movie.save(update_fields=["rating"])
        session, _ = session_service.start(movie=self.movie)
        session, _, _, _ = session_service.finish(session, episode_score=9)
        self.assertEqual(session_service.unlog(session).rating, 9)

        EpisodeNote.objects.create(season=self.season, episode_number=2, note="Great finale.")
        session, _ = session_service.start(season=self.season, episode_number=2)
        session, _, _, _ = session_service.finish(session, thought="Great finale.")
        session_service.unlog(session)
        self.assertEqual(EpisodeNote.objects.get().note, "Great finale.")

    def test_unlog_rejects_open_session(self):
        open_session, _ = session_service.start(season=self.season, episode_number=2)
        with self.assertRaises(ValidationError):
            session_service.unlog(open_session)

    def test_unlog_movie_restores_partial_minutes_before_log(self):
        self.movie.progress_minutes = 40
        self.movie.status = AnimeStatus.WATCHING
        self.movie.save(update_fields=["progress_minutes", "status"])

        session, release, completed, _, _ = session_service.log(movie=self.movie)
        self.assertTrue(completed)
        self.assertEqual((release.progress_minutes, release.status), (100, AnimeStatus.COMPLETED))
        self.assertEqual(session.progress_before, 40)

        reverted = session_service.unlog(session)
        self.assertEqual((reverted.progress_minutes, reverted.status), (40, AnimeStatus.WATCHING))

    def test_unlog_season_restores_multi_episode_jump(self):
        self.season.total_episodes = 10
        self.season.progress = 2
        self.season.save(update_fields=["total_episodes", "progress"])

        session, release, _, _, _ = session_service.log(season=self.season, episode_number=5)
        self.assertEqual(release.progress, 5)
        self.assertEqual(session.progress_before, 2)

        reverted = session_service.unlog(session)
        self.assertEqual(reverted.progress, 2)
        self.assertEqual(reverted.status, AnimeStatus.WATCHING)

    def test_unlog_relogged_current_episode_leaves_progress_alone(self):
        self.season.total_episodes = 10
        self.season.progress = 2
        self.season.save(update_fields=["total_episodes", "progress"])

        session, release, _, _, _ = session_service.log(season=self.season, episode_number=2)
        self.assertEqual(release.progress, 2)
        self.assertEqual(session.progress_before, 2)

        reverted = session_service.unlog(session)
        self.assertEqual(reverted.progress, 2)

    def test_unlog_falls_back_when_progress_before_is_null(self):
        session, _, _, _, _ = session_service.log(season=self.season)
        WatchSession.objects.filter(pk=session.pk).update(progress_before=None)
        session.refresh_from_db()

        reverted = session_service.unlog(session)
        self.assertEqual((reverted.progress, reverted.status), (1, AnimeStatus.WATCHING))
