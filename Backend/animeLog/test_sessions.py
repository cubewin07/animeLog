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
