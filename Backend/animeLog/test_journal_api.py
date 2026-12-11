from datetime import date, datetime, timezone as dt_timezone

from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework import status
from rest_framework.test import APITestCase

from .models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    EpisodeNote,
    FavoriteCharacter,
    Image,
    Moment,
    MomentKind,
    Rewatch,
)
from .test_moments import GIF, LOCAL_MEDIA


@LOCAL_MEDIA
class JournalAPITests(APITestCase):
    def setUp(self):
        self.cover = Image.objects.create(file=SimpleUploadedFile("cover.gif", GIF, content_type="image/gif"))
        self.frieren = AnimeSeries.objects.create(
            title="Frieren",
            japanese_title="葬送のフリーレン",
            cover_image=self.cover,
        )
        self.season = AnimeSeason.objects.create(
            series=self.frieren,
            title="Season 1",
            season_number=1,
            rating=10,
            finish_date=date(2025, 3, 10),
            notes="Time feels different when you slow down.",
        )
        self.movie = AnimeMovie.objects.create(
            series=self.frieren,
            title="The Movie",
            rating=9,
            finish_date=date(2025, 3, 12),
            notes="Quiet ending.",
        )
        self.ep_note = EpisodeNote.objects.create(
            season=self.season,
            episode_number=1,
            note="The journey begins.",
            rating=8,
        )
        EpisodeNote.objects.filter(pk=self.ep_note.pk).update(
            created_at=datetime(2025, 3, 11, 12, 0, tzinfo=dt_timezone.utc)
        )
        self.himmel = FavoriteCharacter.objects.create(
            series=self.frieren,
            name="Himmel",
            why="Kindness remembered.",
        )
        self.moment = Moment.objects.create(
            kind=MomentKind.LINE,
            series=self.frieren,
            season=self.season,
            episode_number=2,
            timestamp_seconds=90,
            text="It was a mere ten years.",
            why="Perspective on time.",
        )
        self.moment.characters.add(self.himmel)
        Moment.objects.filter(pk=self.moment.pk).update(
            created_at=datetime(2025, 3, 13, 12, 0, tzinfo=dt_timezone.utc)
        )
        self.rewatch = Rewatch.objects.create(
            content_object=self.season,
            start_date=date(2025, 4, 1),
            rating=10,
            notes="Second pass.",
        )

        # Blank entries should never appear
        self.mushishi = AnimeSeries.objects.create(title="Mushishi")
        AnimeSeason.objects.create(series=self.mushishi, title="S1", season_number=1, notes="   ")
        FavoriteCharacter.objects.create(series=self.mushishi, name="Ginko", why="")

    def test_all_kinds_shape_and_ordering(self):
        res = self.client.get("/api/journal/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["count"], 6)
        self.assertEqual(
            [e["id"] for e in res.data["results"]],
            [
                f"rewatch-{self.rewatch.pk}",
                f"moment-{self.moment.pk}",
                f"lesson-movie-{self.movie.pk}",
                f"episode-{self.ep_note.pk}",
                f"lesson-season-{self.season.pk}",
                f"character-{self.himmel.pk}",
            ],
        )

        moment_entry = res.data["results"][1]
        self.assertEqual(
            moment_entry,
            {
                "id": f"moment-{self.moment.pk}",
                "kind": "moment",
                "text": "Perspective on time.",
                "date": "2025-03-13",
                "rating": None,
                "series": {
                    "id": self.frieren.pk,
                    "title": "Frieren",
                    "japanese_title": "葬送のフリーレン",
                    "cover_url": moment_entry["series"]["cover_url"],
                },
                "release": {"type": "season", "id": self.season.pk, "title": "Season 1"},
                "episode_number": 2,
                "moment": {
                    "id": self.moment.pk,
                    "kind": "LINE",
                    "text": "It was a mere ten years.",
                    "timestamp_seconds": 90,
                },
                "character": {"id": self.himmel.pk, "name": "Himmel"},
            },
        )
        self.assertTrue(moment_entry["series"]["cover_url"])

    def test_filters_and_validation(self):
        mushishi_season = self.mushishi.seasons.first()
        mushishi_season.notes = "Traveler's quiet wisdom."
        mushishi_season.save(update_fields=["notes"])

        # Comma-separated kinds
        res = self.client.get("/api/journal/", {"kind": "lesson,rewatch"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual({e["kind"] for e in res.data["results"]}, {"lesson", "rewatch"})

        # Combined filters: kind + q + series
        res = self.client.get("/api/journal/", {"kind": "lesson", "q": "quiet", "series": self.frieren.pk})
        self.assertEqual(res.status_code, 200)
        self.assertEqual([e["id"] for e in res.data["results"]], [f"lesson-movie-{self.movie.pk}"])

        # Search by character name
        res = self.client.get("/api/journal/", {"q": "himmel"})
        self.assertEqual(
            {e["id"] for e in res.data["results"]},
            {f"moment-{self.moment.pk}", f"character-{self.himmel.pk}"},
        )

        # Validation errors
        self.assertEqual(self.client.get("/api/journal/", {"kind": "episode,bogus"}).status_code, 400)
        self.assertEqual(self.client.get("/api/journal/", {"series": "abc"}).status_code, 400)
        self.assertEqual(self.client.get("/api/journal/", {"limit": "0"}).status_code, 400)
        self.assertEqual(self.client.get("/api/journal/", {"offset": "-1"}).status_code, 400)

    def test_paging_and_stable_ids(self):
        first = self.client.get("/api/journal/", {"limit": 2, "offset": 0})
        second = self.client.get("/api/journal/", {"limit": 2, "offset": 2})
        repeat = self.client.get("/api/journal/", {"limit": 2, "offset": 0})
        self.assertEqual(first.data["count"], 6)
        self.assertEqual(second.data["count"], 6)
        self.assertEqual(len(first.data["results"]), 2)
        self.assertEqual(len(second.data["results"]), 2)
        self.assertEqual([e["id"] for e in first.data["results"]], [e["id"] for e in repeat.data["results"]])

    def test_query_count_does_not_grow_with_entries(self):
        # Clear non-query baseline so 3 entries and 30 entries share the same active sources (episode, lesson, moment, character, rewatch-on-season).
        EpisodeNote.objects.all().delete()
        AnimeSeason.objects.all().delete()
        AnimeMovie.objects.all().delete()
        Moment.objects.all().delete()
        FavoriteCharacter.objects.all().delete()
        Rewatch.objects.all().delete()

        s = AnimeSeason.objects.create(series=self.frieren, title="S1", season_number=1, notes="Lesson 0")
        EpisodeNote.objects.create(season=s, episode_number=1, note="Ep 1")
        Moment.objects.create(kind=MomentKind.LINE, series=self.frieren, season=s, text="Quote", why="Why 0")

        # 3 entries (episode, lesson, moment): episode + season + movie + moment + characters prefetch + character + rewatch = 7
        with self.assertNumQueries(7):
            res_small = self.client.get("/api/journal/")
        self.assertEqual(res_small.data["count"], 3)

        # Grow to 30 entries across those sources -> query count stays 7.
        for i in range(2, 11):
            EpisodeNote.objects.create(season=s, episode_number=i, note=f"Ep {i}")
            AnimeSeason.objects.create(series=self.frieren, title=f"S{i}", season_number=i, notes=f"Lesson {i}")
            Moment.objects.create(kind=MomentKind.SCENE, series=self.frieren, season=s, text=f"Scene {i}", why=f"Why {i}")

        with self.assertNumQueries(7):
            res_large = self.client.get("/api/journal/")
        self.assertEqual(res_large.data["count"], 30)
