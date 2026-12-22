from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from .models import AnimeMovie, AnimeSeason, AnimeSeries, WatchSession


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
