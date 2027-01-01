from rest_framework import status
from rest_framework.test import APITestCase

from .models import AnimeMovie, AnimeSeason, AnimeSeries, ExternalId


class ExternalIdAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.frieren = AnimeSeries.objects.create(title="Frieren")
        cls.frieren_s1 = AnimeSeason.objects.create(series=cls.frieren, title="Season 1", season_number=1, total_episodes=28)
        cls.other = AnimeSeries.objects.create(title="Steins;Gate")
        cls.other_s1 = AnimeSeason.objects.create(series=cls.other, title="Season 1", season_number=1, total_episodes=24)
        cls.other_movie = AnimeMovie.objects.create(series=cls.other, title="Load Region of Déjà Vu")

    def test_create_and_lookup_by_provider_and_value(self):
        res = self.client.post(
            "/api/external-ids/",
            {"provider": "MyAnimeList", "value": "52991", "series": self.frieren.pk, "season": self.frieren_s1.pk},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["provider"], "myanimelist")
        self.assertEqual(res.data["series_title"], "Frieren")

        hit = self.client.get("/api/external-ids/?provider=MYANIMELIST&value=52991")
        self.assertEqual(hit.status_code, status.HTTP_200_OK)
        self.assertEqual(hit.data["id"], res.data["id"])
        self.assertEqual(hit.data["season"], self.frieren_s1.pk)

        miss = self.client.get("/api/external-ids/?provider=myanimelist&value=999999")
        self.assertEqual(miss.status_code, status.HTTP_404_NOT_FOUND)

    def test_duplicate_provider_value_rejected(self):
        self.client.post(
            "/api/external-ids/",
            {"provider": "anikoto", "value": "6273", "series": self.frieren.pk},
            format="json",
        )
        dup = self.client.post(
            "/api/external-ids/",
            {"provider": "ANIKOTO", "value": "6273", "series": self.other.pk},
            format="json",
        )
        self.assertEqual(dup.status_code, status.HTTP_400_BAD_REQUEST)

    def test_validates_season_and_movie_belong_to_series(self):
        bad_season = self.client.post(
            "/api/external-ids/",
            {"provider": "anikoto", "value": "100", "series": self.frieren.pk, "season": self.other_s1.pk},
            format="json",
        )
        self.assertEqual(bad_season.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("season", bad_season.data)

        bad_movie = self.client.post(
            "/api/external-ids/",
            {"provider": "anikoto", "value": "101", "series": self.frieren.pk, "movie": self.other_movie.pk},
            format="json",
        )
        self.assertEqual(bad_movie.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("movie", bad_movie.data)

        both = self.client.post(
            "/api/external-ids/",
            {
                "provider": "anikoto",
                "value": "102",
                "series": self.other.pk,
                "season": self.other_s1.pk,
                "movie": self.other_movie.pk,
            },
            format="json",
        )
        self.assertEqual(both.status_code, status.HTTP_400_BAD_REQUEST)

    def test_filter_by_series_patch_and_undoable_delete(self):
        a = self.client.post(
            "/api/external-ids/",
            {"provider": "myanimelist", "value": "52991", "series": self.frieren.pk},
            format="json",
        ).data
        self.client.post(
            "/api/external-ids/",
            {"provider": "myanimelist", "value": "9253", "series": self.other.pk},
            format="json",
        )

        listed = self.client.get(f"/api/external-ids/?series={self.frieren.pk}")
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in listed.data], [a["id"]])

        patched = self.client.patch(
            f"/api/external-ids/{a['id']}/",
            {"season": self.frieren_s1.pk},
            format="json",
        )
        self.assertEqual(patched.status_code, status.HTTP_200_OK, patched.data)
        self.assertEqual(patched.data["season"], self.frieren_s1.pk)

        deleted = self.client.delete(f"/api/external-ids/{a['id']}/")
        self.assertEqual(deleted.status_code, status.HTTP_200_OK)
        self.assertIn("undo", deleted.data)
        self.assertFalse(ExternalId.objects.filter(pk=a["id"]).exists())

        restored = self.client.post(f"/api/undo/{deleted.data['undo']}/")
        self.assertEqual(restored.status_code, status.HTTP_200_OK)
        self.assertTrue(ExternalId.objects.filter(pk=a["id"]).exists())
