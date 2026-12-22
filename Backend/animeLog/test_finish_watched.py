from datetime import date

from rest_framework.test import APITestCase

from animeLog.models import ActivityEvent, ActivityKind, AnimeSeason, AnimeSeries, AnimeStatus


class FinishWatchedTests(APITestCase):
    def setUp(self):
        self.series = AnimeSeries.objects.create(title="Frieren")
        self.done = self.season(1, 12, 12)
        self.dated = self.season(2, 12, 12, finish_date=date(2024, 3, 1))
        self.midway = self.season(3, 5, 12)
        self.no_count = self.season(4, 5, None)
        self.on_hold = self.season(5, 12, 12, status=AnimeStatus.ON_HOLD)

    def season(self, number, progress, total, status=AnimeStatus.WATCHING, **extra):
        return AnimeSeason.objects.create(
            series=self.series, title=f"Season {number}", season_number=number,
            progress=progress, total_episodes=total, status=status, **extra,
        )

    def status_of(self, season):
        return AnimeSeason.objects.get(pk=season.pk).status

    def test_finishes_only_fully_watched_seasons_and_invents_no_date(self):
        ids = list(AnimeSeason.objects.values_list("pk", flat=True))
        response = self.client.post("/api/seasons/finish-watched/", {"seasons": ids}, format="json")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"seasons": [self.done.pk, self.dated.pk]})
        self.assertEqual(self.status_of(self.done), AnimeStatus.COMPLETED)
        self.assertEqual(self.status_of(self.midway), AnimeStatus.WATCHING)
        self.assertEqual(self.status_of(self.no_count), AnimeStatus.WATCHING)
        self.assertEqual(self.status_of(self.on_hold), AnimeStatus.ON_HOLD)
        self.done.refresh_from_db()
        self.dated.refresh_from_db()
        self.assertIsNone(self.done.finish_date)
        self.assertEqual(self.dated.finish_date, date(2024, 3, 1))
        events = ActivityEvent.objects.filter(kind=ActivityKind.COMPLETED)
        self.assertEqual([e.backfilled for e in events], [True, True])

    def test_reopen_puts_them_back(self):
        self.client.post("/api/seasons/finish-watched/", {"seasons": [self.done.pk]}, format="json")
        response = self.client.post("/api/seasons/reopen/", {"seasons": [self.done.pk]}, format="json")

        self.assertEqual(response.json(), {"seasons": [self.done.pk]})
        self.assertEqual(self.status_of(self.done), AnimeStatus.WATCHING)
        deltas = ActivityEvent.objects.filter(kind=ActivityKind.COMPLETED).values_list("delta", flat=True)
        self.assertEqual(sum(deltas), 0)

    def test_needs_a_list_of_ids(self):
        for body in ({}, {"seasons": []}, {"seasons": ["x"]}, [self.done.pk], "x"):
            response = self.client.post("/api/seasons/finish-watched/", body, format="json")
            self.assertEqual(response.status_code, 400)
            self.assertIn("seasons", response.json())
