from unittest.mock import patch

from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from .models import AnimeSeries, FavoriteCharacter, Folder
from .serializers import FavoriteCharacterSerializer
from .test_moments import LOCAL_MEDIA, make_image


@LOCAL_MEDIA
class SeriesListQueryTests(APITestCase):
    def add_character(self, show, name):
        image = make_image(f"{name}.gif")
        image.folder = Folder.objects.create(name=name)
        image.save()
        FavoriteCharacter.objects.create(series=show, name=name).images.add(image)

    def count_queries(self):
        with CaptureQueriesContext(connection) as queries:
            res = self.client.get("/api/series/")
        self.assertEqual(res.status_code, 200)
        return len(queries), res

    def test_more_character_images_do_not_mean_more_queries(self):
        show = AnimeSeries.objects.create(title="Steins;Gate")
        self.add_character(show, "Kurisu")
        self.count_queries()  # content types are looked up once, then cached
        one, _ = self.count_queries()
        for name in ("Okabe", "Mayuri", "Daru"):
            self.add_character(show, name)
        four, res = self.count_queries()
        self.assertEqual(four, one)
        characters = {c["name"]: c for c in res.data[0]["favorite_characters"]}
        self.assertEqual(characters["Daru"]["images"][0]["folder"], Folder.objects.get(name="Daru").pk)

    def test_each_character_is_serialized_once(self):
        show = AnimeSeries.objects.create(title="Steins;Gate")
        self.add_character(show, "Kurisu")
        original = FavoriteCharacterSerializer.to_representation
        with patch.object(
            FavoriteCharacterSerializer, "to_representation", autospec=True, side_effect=original
        ) as serialize:
            res = self.client.get("/api/series/")
        self.assertEqual(serialize.call_count, 1)
        self.assertEqual(res.data[0]["favorite_characters"][0]["name"], "Kurisu")
