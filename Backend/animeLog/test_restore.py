"""Restoring a backup into another database, and looking titles up by their Japanese name."""

from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase, override_settings

from .models import AnimeSeason, AnimeSeries, FavoriteCharacter, Rewatch
from .services.importer import import_journal_json
from .services.metadata_lookup import import_remote_image, search_anime_metadata, search_character_metadata


class RestoreTests(TestCase):
    def test_a_character_goes_to_the_show_with_its_title_not_its_old_id(self):
        other = AnimeSeries.objects.create(title="Something Else")
        result = import_journal_json(
            {
                "series": [{"title": "Frieren"}],
                "characters": [{"name": "Himmel", "series": other.id, "series_title": "Frieren", "why": "Kindness"}],
            }
        )
        self.assertEqual(result["imported"]["characters"], 1)
        self.assertEqual(FavoriteCharacter.objects.get().series.title, "Frieren")

    def test_a_character_whose_show_is_missing_is_left_out(self):
        other = AnimeSeries.objects.create(title="Something Else")
        import_journal_json({"characters": [{"name": "Himmel", "series": other.id, "series_title": "Frieren"}]})
        self.assertFalse(FavoriteCharacter.objects.exists())

    def test_restoring_twice_adds_each_rewatch_once(self):
        rewatch = {
            "target_type": "season",
            "series_title": "Frieren",
            "release_title": "Season 1",
            "start_date": "2026-01-02",
            "finish_date": None,
            "rating": 9,
            "notes": "Slower, and better for it.",
        }
        data = {
            "series": [{"title": "Frieren", "seasons": [{"season_number": 1, "title": "Season 1"}]}],
            # Two passes that look the same are still two passes.
            "rewatches": [rewatch, rewatch, {**rewatch, "notes": "Third time."}],
        }
        self.assertEqual(import_journal_json(data)["imported"]["rewatches"], 3)
        self.assertEqual(import_journal_json(data)["imported"]["rewatches"], 0)
        self.assertEqual(Rewatch.objects.count(), 3)

    def test_a_rewatch_still_going_stays_open(self):
        series = AnimeSeries.objects.create(title="Frieren")
        AnimeSeason.objects.create(series=series, season_number=1, title="Season 1")
        import_journal_json(
            {"rewatches": [{"target_type": "season", "series_title": "Frieren", "start_date": "2026-01-02"}]}
        )
        self.assertIsNone(Rewatch.objects.get().finish_date)


class LookupTests(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)

    @patch("animeLog.services.metadata_lookup.requests.get")
    def test_japanese_searches_do_not_share_a_cached_answer(self, get):
        get.return_value.status_code = 200
        for search, field in ((search_anime_metadata, "title"), (search_character_metadata, "name")):
            get.return_value.json.return_value = {"data": [{field: "First"}]}
            self.assertEqual(search("葬送のフリーレン")[0][field], "First")
            get.return_value.json.return_value = {"data": [{field: "Second"}]}
            self.assertEqual(search("進撃の巨人")[0][field], "Second")
            self.assertEqual(search("葬送のフリーレン")[0][field], "First")

    @override_settings(
        STORAGES={
            "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
            "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        }
    )
    @patch("animeLog.services.metadata_lookup.requests.get")
    def test_another_picture_for_the_same_title_is_a_new_image(self, get):
        get.return_value.status_code = 200
        get.return_value.headers = {"Content-Type": "image/jpeg"}
        get.return_value.iter_content.return_value = [b"jpeg"]
        first = import_remote_image("https://cdn.myanimelist.net/a.jpg", title="Frieren")
        again = import_remote_image("https://cdn.myanimelist.net/a.jpg", title="Frieren")
        other = import_remote_image("https://cdn.myanimelist.net/b.jpg", title="Frieren")
        self.assertEqual(first.id, again.id)
        self.assertNotEqual(first.id, other.id)
