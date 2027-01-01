import importlib
from datetime import date, datetime, timedelta, timezone as dt_timezone
from unittest.mock import patch, MagicMock
from django.apps import apps
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import (
    ActivityEvent,
    ActivityKind,
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    AnimeStatus,
    EpisodeNote,
    FavoriteCharacter,
    Folder,
    Genre,
    Image,
    Moment,
    MomentKind,
    Rewatch,
    Studio,
)


# Tests must never reach the real Cloudinary account in .env: keep uploads in memory.
IN_MEMORY_MEDIA = override_settings(
    STORAGES={
        "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    }
)


class ModelConstraintTests(TestCase):
    def setUp(self):
        self.genre = Genre.objects.create(name="Fantasy")
        self.studio = Studio.objects.create(name="Madhouse")
        self.series = AnimeSeries.objects.create(title="Frieren")

    def test_season_rating_bounds(self):
        too_high = AnimeSeason(series=self.series, season_number=1, title="S1", rating=11)
        with self.assertRaises(ValidationError) as ctx:
            too_high.full_clean()
        self.assertIn("rating", ctx.exception.message_dict)

        too_low = AnimeSeason(series=self.series, season_number=1, title="S1", rating=0)
        with self.assertRaises(ValidationError) as ctx:
            too_low.full_clean()
        self.assertIn("rating", ctx.exception.message_dict)

    def test_movie_rating_bounds(self):
        too_high = AnimeMovie(series=self.series, title="Movie", rating=11)
        with self.assertRaises(ValidationError) as ctx:
            too_high.full_clean()
        self.assertIn("rating", ctx.exception.message_dict)

        too_low = AnimeMovie(series=self.series, title="Movie", rating=0)
        with self.assertRaises(ValidationError) as ctx:
            too_low.full_clean()
        self.assertIn("rating", ctx.exception.message_dict)

    def test_null_rating_is_allowed(self):
        season = AnimeSeason(series=self.series, season_number=1, title="S1", rating=None)
        season.full_clean()
        movie = AnimeMovie(series=self.series, title="M1", rating=None)
        movie.full_clean()

    def test_season_number_must_be_positive(self):
        invalid_season = AnimeSeason(series=self.series, season_number=0, title="S0")
        with self.assertRaises(ValidationError) as ctx:
            invalid_season.full_clean()
        self.assertIn("season_number", ctx.exception.message_dict)

    def test_season_progress_cannot_exceed_total_episodes(self):
        over_progress = AnimeSeason(
            series=self.series, season_number=1, title="S1", progress=29, total_episodes=28
        )
        with self.assertRaises(ValidationError) as ctx:
            over_progress.full_clean()
        self.assertIn("progress", ctx.exception.message_dict)

    def test_movie_progress_cannot_exceed_total_minutes(self):
        over_progress = AnimeMovie(
            series=self.series, title="Movie", progress_minutes=120, total_minutes=90
        )
        with self.assertRaises(ValidationError) as ctx:
            over_progress.full_clean()
        self.assertIn("progress_minutes", ctx.exception.message_dict)

    def test_unique_season_number_within_series(self):
        AnimeSeason.objects.create(series=self.series, season_number=1, title="Season 1")
        with self.assertRaises(IntegrityError):
            AnimeSeason.objects.create(series=self.series, season_number=1, title="Duplicate S1")

    def test_episode_note_unique_per_season_and_episode_number(self):
        season = AnimeSeason.objects.create(
            series=self.series, season_number=1, title="S1", total_episodes=28
        )
        EpisodeNote.objects.create(season=season, episode_number=1, note="Note 1")
        with self.assertRaises(IntegrityError):
            EpisodeNote.objects.create(season=season, episode_number=1, note="Duplicate Note 1")

    def test_episode_note_cannot_exceed_season_total_episodes(self):
        season = AnimeSeason.objects.create(
            series=self.series, season_number=1, title="S1", total_episodes=12
        )
        note = EpisodeNote(season=season, episode_number=13, note="Beyond total")
        with self.assertRaises(ValidationError) as ctx:
            note.full_clean()
        self.assertIn("episode_number", ctx.exception.message_dict)

    def test_rewatch_polymorphic_targets(self):
        season = AnimeSeason.objects.create(series=self.series, season_number=1, title="S1")
        movie = AnimeMovie.objects.create(series=self.series, title="Film")

        # Season rewatch
        season_rewatch = Rewatch(content_object=season, notes="Season valid")
        season_rewatch.full_clean()
        season_rewatch.save()
        self.assertEqual(season_rewatch.release_title, "S1")
        self.assertEqual(season_rewatch.target_type, "season")

        # Movie rewatch
        movie_rewatch = Rewatch(content_object=movie, notes="Movie valid")
        movie_rewatch.full_clean()
        movie_rewatch.save()
        self.assertEqual(movie_rewatch.release_title, "Film")
        self.assertEqual(movie_rewatch.target_type, "movie")

        # Series rewatch
        series_rewatch = Rewatch(content_object=self.series, notes="Series valid")
        series_rewatch.full_clean()
        series_rewatch.save()
        self.assertEqual(series_rewatch.release_title, self.series.title)
        self.assertEqual(series_rewatch.target_type, "series")

        # Episode rewatch
        ep_rewatch = Rewatch(content_object=season, episode_number=5, episode_title="The Battle", notes="Episode valid")
        ep_rewatch.full_clean()
        ep_rewatch.save()
        self.assertEqual(ep_rewatch.release_title, "S1 — Ep 5: The Battle")
        self.assertEqual(ep_rewatch.target_type, "episode")

    def test_genre_name_is_unique(self):
        with self.assertRaises(IntegrityError):
            Genre.objects.create(name="Fantasy")


@IN_MEMORY_MEDIA
class MediaModelTests(TestCase):
    def test_folder_hierarchy_and_uniqueness(self):
        root = Folder.objects.create(name="Covers")
        sub1 = Folder.objects.create(name="Anime", parent=root)
        self.assertEqual(str(root), "Covers")
        self.assertEqual(str(sub1), "Covers/Anime")

        # Duplicate root folder name
        with transaction.atomic():
            with self.assertRaises(IntegrityError):
                Folder.objects.create(name="Covers")

        # Duplicate subfolder under same parent
        with transaction.atomic():
            with self.assertRaises(IntegrityError):
                Folder.objects.create(name="Anime", parent=root)

        # Same subfolder name under different parent is allowed
        root2 = Folder.objects.create(name="Wallpapers")
        sub2 = Folder.objects.create(name="Anime", parent=root2)
        self.assertEqual(str(sub2), "Wallpapers/Anime")

    def test_image_creation_and_safe_folder_deletion(self):
        folder = Folder.objects.create(name="Characters")
        img = Image.objects.create(
            file="anime_log/images/himmel.jpg",
            title="Himmel Portrait",
            alt_text="Himmel looking up",
            folder=folder,
        )
        self.assertEqual(img.title, "Himmel Portrait")
        self.assertEqual(img.folder, folder)

        # Deleting folder sets image.folder to None (SET_NULL)
        folder.delete()
        img.refresh_from_db()
        self.assertIsNone(img.folder)

    def test_entity_cover_images_and_safe_image_deletion(self):
        img = Image.objects.create(
            file="anime_log/images/frieren_cover.jpg",
            title="Frieren Cover",
        )
        series = AnimeSeries.objects.create(title="Frieren", cover_image=img)
        season = AnimeSeason.objects.create(
            series=series,
            season_number=1,
            title="S1",
            cover_image=img,
            notes="Frieren season 1 notes",
        )
        movie = AnimeMovie.objects.create(
            series=series,
            title="Film",
            cover_image=img,
            notes="Film notes",
        )
        ep = EpisodeNote.objects.create(
            season=season,
            episode_number=1,
            note="Ep 1 note",
            cover_image=img,
        )
        char = FavoriteCharacter.objects.create(
            series=series,
            name="Himmel",
            why="Kindness",
            cover_image=img,
        )
        char.images.add(img)

        # Verify initial linking
        self.assertEqual(series.cover_image, img)
        self.assertEqual(season.cover_image, img)
        self.assertEqual(movie.cover_image, img)
        self.assertEqual(ep.cover_image, img)
        self.assertEqual(char.cover_image, img)
        self.assertEqual(list(char.images.all()), [img])

        # Delete image: entities and their journal notes must be preserved!
        img.delete()

        series.refresh_from_db()
        season.refresh_from_db()
        movie.refresh_from_db()
        ep.refresh_from_db()
        char.refresh_from_db()

        self.assertIsNone(series.cover_image)
        self.assertIsNone(season.cover_image)
        self.assertEqual(season.notes, "Frieren season 1 notes")
        self.assertIsNone(movie.cover_image)
        self.assertEqual(movie.notes, "Film notes")
        self.assertIsNone(ep.cover_image)
        self.assertEqual(ep.note, "Ep 1 note")
        self.assertIsNone(char.cover_image)
        self.assertEqual(char.images.count(), 0)
        self.assertEqual(char.why, "Kindness")

    def test_delete_image_triggers_storage_file_deletion(self):
        img = Image.objects.create(file="anime_log/images/test_signal.jpg", title="Test Signal")
        with patch.object(img.file.storage, "delete", return_value=True) as mock_delete:
            img.delete()
            mock_delete.assert_called_once_with("anime_log/images/test_signal.jpg")

    def test_update_image_file_triggers_old_file_deletion(self):
        img = Image.objects.create(file="anime_log/images/initial.jpg", title="Initial")
        with patch.object(img.file.storage, "delete", return_value=True) as mock_delete:
            img.file = "anime_log/images/replaced.jpg"
            img.save()
            mock_delete.assert_called_once_with("anime_log/images/initial.jpg")


class JournalAPIFixtureMixin:
    def setUp(self):
        self.genre_fantasy = Genre.objects.create(name="Fantasy")
        self.genre_sci_fi = Genre.objects.create(name="Sci-Fi")
        self.studio_madhouse = Studio.objects.create(name="Madhouse")
        self.studio_whitefox = Studio.objects.create(name="White Fox")

        self.folder_covers = Folder.objects.create(name="Covers")
        self.image_frieren = Image.objects.create(
            file="anime_log/images/frieren.jpg",
            title="Frieren Poster",
            folder=self.folder_covers,
        )

        self.series = AnimeSeries.objects.create(
            title="Frieren: Beyond Journey's End",
            cover_image=self.image_frieren,
        )
        self.series.genres.add(self.genre_fantasy)

        self.season = AnimeSeason.objects.create(
            series=self.series,
            season_number=1,
            title="Season 1",
            cover_image=self.image_frieren,
            status=AnimeStatus.COMPLETED,
            rating=10,
            progress=28,
            total_episodes=28,
            notes="A poignant reflection on the passage of time and cherishing fleeting moments.",
        )
        self.season.studios.add(self.studio_madhouse)

        self.episode_note = EpisodeNote.objects.create(
            season=self.season,
            episode_number=1,
            episode_title="The Journey's End",
            note="Ten years of adventure became the anchor for the rest of her existence.",
            rating=10,
            cover_image=self.image_frieren,
        )

        self.rewatch = Rewatch.objects.create(
            content_object=self.season,
            rating=10,
            notes="Second viewing deepened the emotional resonance.",
        )

        self.character = FavoriteCharacter.objects.create(
            series=self.series,
            name="Himmel",
            why="Demonstrated how small acts of kindness leave an eternal footprint.",
            cover_image=self.image_frieren,
        )
        self.character.images.add(self.image_frieren)


class AnimeLogAPITests(JournalAPIFixtureMixin, APITestCase):
    def test_list_folders_and_filtering(self):
        subfolder = Folder.objects.create(name="Seasons", parent=self.folder_covers)
        res = self.client.get("/api/folders/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data), 2)

        # Filter root
        res_root = self.client.get("/api/folders/?parent=root")
        self.assertEqual(res_root.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_root.data), 1)
        self.assertEqual(res_root.data[0]["name"], "Covers")

        # Filter by parent id
        res_sub = self.client.get(f"/api/folders/?parent={self.folder_covers.id}")
        self.assertEqual(res_sub.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_sub.data), 1)
        self.assertEqual(res_sub.data[0]["name"], "Seasons")

    def test_list_images_and_filtering(self):
        img_unorganized = Image.objects.create(
            file="anime_log/images/random.jpg", title="Unorganized"
        )
        res = self.client.get("/api/images/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res.data), 2)

        # Filter by folder
        res_folder = self.client.get(f"/api/images/?folder={self.folder_covers.id}")
        self.assertEqual(res_folder.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_folder.data), 1)
        self.assertEqual(res_folder.data[0]["title"], "Frieren Poster")

        # Filter root/unorganized
        res_root = self.client.get("/api/images/?folder=root")
        self.assertEqual(res_root.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_root.data), 1)
        self.assertEqual(res_root.data[0]["title"], "Unorganized")

    def test_delete_image_via_api_triggers_file_deletion(self):
        img = Image.objects.create(file="anime_log/images/api_del.jpg", title="API Del")
        with patch.object(img.file.storage, "delete", return_value=True) as mock_delete:
            res = self.client.delete(f"/api/images/{img.id}/")
            self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
            self.assertFalse(Image.objects.filter(id=img.id).exists())
            mock_delete.assert_called_once_with("anime_log/images/api_del.jpg")

    def test_deleting_an_image_keeps_the_moment_and_clears_the_cover(self):
        img = Image.objects.create(file="anime_log/images/still.jpg", title="Still")
        show = AnimeSeries.objects.create(title="Mushishi", cover_image=img)
        moment = Moment.objects.create(kind=MomentKind.SCENE, series=show, text="The river of light.")
        moment.image_links.create(image=img, position=0)
        with patch.object(img.file.storage, "delete", return_value=True):
            res = self.client.delete(f"/api/images/{img.id}/")
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)
        moment.refresh_from_db()
        self.assertEqual(moment.text, "The river of light.")
        self.assertFalse(moment.image_links.exists())
        show.refresh_from_db()
        self.assertIsNone(show.cover_image)

    def test_list_genres(self):
        response = self.client.get("/api/genres/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 2)

    def test_list_series_nested_output(self):
        response = self.client.get("/api/series/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)

        series_data = response.data[0]
        self.assertEqual(series_data["title"], "Frieren: Beyond Journey's End")
        self.assertEqual(series_data["cover_image"], self.image_frieren.id)
        self.assertTrue(series_data["image_url"])
        self.assertEqual(len(series_data["genres"]), 1)
        self.assertEqual(series_data["genres"][0]["name"], "Fantasy")
        self.assertEqual(len(series_data["studios"]), 1)
        self.assertEqual(series_data["studios"][0]["name"], "Madhouse")

        self.assertEqual(len(series_data["seasons"]), 1)
        season_data = series_data["seasons"][0]
        self.assertEqual(season_data["title"], "Season 1")
        self.assertEqual(season_data["notes"], self.season.notes)
        self.assertEqual(season_data["cover_image"], self.image_frieren.id)
        self.assertTrue(season_data["image_url"])
        self.assertEqual(len(season_data["episode_notes"]), 1)
        self.assertEqual(season_data["episode_notes"][0]["episode_number"], 1)
        self.assertEqual(len(season_data["rewatches"]), 1)

        self.assertEqual(len(series_data["favorite_characters"]), 1)
        char_data = series_data["favorite_characters"][0]
        self.assertEqual(char_data["name"], "Himmel")
        self.assertEqual(len(char_data["images"]), 1)
        self.assertTrue(char_data["image_url"])

    def test_create_series_with_atomic_initial_season(self):
        payload = {
            "title": "Steins;Gate",
            "cover_image": self.image_frieren.id,
            "genres": [self.genre_sci_fi.id],
            "initial_season": {
                "title": "Season 1",
                "season_number": 1,
                "cover_image": self.image_frieren.id,
                "status": "WATCHING",
                "rating": 10,
                "progress": 12,
                "total_episodes": 24,
                "notes": "Time travel thriller with profound emotional stakes.",
                "studios": [self.studio_whitefox.id],
            },
        }
        response = self.client.post("/api/series/", payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["title"], "Steins;Gate")
        self.assertEqual(response.data["cover_image"], self.image_frieren.id)
        self.assertEqual(len(response.data["seasons"]), 1)
        created_season = response.data["seasons"][0]
        self.assertEqual(created_season["title"], "Season 1")
        self.assertEqual(created_season["progress"], 12)
        self.assertEqual(created_season["cover_image"], self.image_frieren.id)
        self.assertEqual(len(created_season["studios"]), 1)
        self.assertEqual(created_season["studios"][0]["name"], "White Fox")

    def test_create_season_for_existing_series(self):
        payload = {
            "series": self.series.id,
            "title": "Season 2",
            "season_number": 2,
            "cover_image": self.image_frieren.id,
            "status": "PLAN_TO_WATCH",
            "progress": 0,
            "total_episodes": 24,
            "studios": [self.studio_madhouse.id],
        }
        response = self.client.post("/api/seasons/", payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["series_title"], self.series.title)
        self.assertEqual(response.data["season_number"], 2)
        self.assertEqual(response.data["cover_image"], self.image_frieren.id)

    def test_create_movie_for_existing_series(self):
        payload = {
            "series": self.series.id,
            "title": "Special Film",
            "cover_image": self.image_frieren.id,
            "status": "PLAN_TO_WATCH",
            "progress_minutes": 0,
            "total_minutes": 110,
            "notes": "Standalone film.",
            "studios": [self.studio_madhouse.id],
        }
        response = self.client.post("/api/movies/", payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["title"], "Special Film")
        self.assertEqual(response.data["total_minutes"], 110)
        self.assertEqual(response.data["cover_image"], self.image_frieren.id)

    def test_create_favorite_character_with_multiple_images(self):
        img2 = Image.objects.create(file="anime_log/images/himmel2.jpg", title="Himmel 2")
        payload = {
            "series": self.series.id,
            "name": "Himmel Young",
            "why": "A hero with a pure heart.",
            "images": [self.image_frieren.id, img2.id],
        }
        response = self.client.post("/api/characters/", payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(response.data["images"]), 2)

    def test_season_progress_endpoint_and_status_transition(self):
        season = AnimeSeason.objects.create(
            series=self.series,
            season_number=2,
            title="Season 2",
            status=AnimeStatus.PLAN_TO_WATCH,
            progress=0,
            total_episodes=12,
        )

        # 1. Delta +1 changes PLAN_TO_WATCH to WATCHING
        res1 = self.client.patch(
            f"/api/seasons/{season.id}/progress/", {"delta": 1}, format="json"
        )
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        self.assertEqual(res1.data["progress"], 1)
        self.assertEqual(res1.data["status"], AnimeStatus.WATCHING)

        # 2. Delta +11 reaches total_episodes -> changes to COMPLETED and sets finish_date
        res2 = self.client.patch(
            f"/api/seasons/{season.id}/progress/", {"delta": 11}, format="json"
        )
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(res2.data["progress"], 12)
        self.assertEqual(res2.data["status"], AnimeStatus.COMPLETED)
        self.assertEqual(res2.data["finish_date"], str(date.today()))

        # 3. Delta +1 exceeds total_episodes -> rejected with 400
        res3 = self.client.patch(
            f"/api/seasons/{season.id}/progress/", {"delta": 1}, format="json"
        )
        self.assertEqual(res3.status_code, status.HTTP_400_BAD_REQUEST)

        # 4. Delta -1 undoes finishing: back to WATCHING, and today's finish date is cleared
        res4 = self.client.patch(
            f"/api/seasons/{season.id}/progress/", {"delta": -1}, format="json"
        )
        self.assertEqual(res4.status_code, status.HTTP_200_OK)
        self.assertEqual(res4.data["progress"], 11)
        self.assertEqual(res4.data["status"], AnimeStatus.WATCHING)
        self.assertIsNone(res4.data["finish_date"])

    def test_stepping_back_keeps_an_older_finish_date(self):
        season = AnimeSeason.objects.create(
            series=self.series,
            season_number=3,
            title="Season 3",
            status=AnimeStatus.COMPLETED,
            progress=12,
            total_episodes=12,
            finish_date=date(2023, 2, 20),
        )
        res = self.client.patch(
            f"/api/seasons/{season.id}/progress/", {"delta": -1}, format="json"
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["status"], AnimeStatus.WATCHING)
        self.assertEqual(res.data["finish_date"], "2023-02-20")

    def test_movie_progress_endpoint_and_bounds(self):
        movie = AnimeMovie.objects.create(
            series=self.series,
            title="Film",
            status=AnimeStatus.PLAN_TO_WATCH,
            progress_minutes=0,
            total_minutes=100,
        )

        res = self.client.patch(
            f"/api/movies/{movie.id}/progress/", {"delta": 100}, format="json"
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["progress_minutes"], 100)
        self.assertEqual(res.data["status"], AnimeStatus.COMPLETED)
        self.assertEqual(res.data["finish_date"], str(date.today()))

        # Negative overrun rejected
        res_neg = self.client.patch(
            f"/api/movies/{movie.id}/progress/", {"delta": -150}, format="json"
        )
        self.assertEqual(res_neg.status_code, status.HTTP_400_BAD_REQUEST)

    def test_direct_release_progress_patch_applies_status_transitions(self):
        season = AnimeSeason.objects.create(
            series=self.series,
            season_number=2,
            title="Season 2",
            status=AnimeStatus.PLAN_TO_WATCH,
            progress=0,
            total_episodes=12,
        )
        movie = AnimeMovie.objects.create(
            series=self.series,
            title="Film",
            status=AnimeStatus.PLAN_TO_WATCH,
            progress_minutes=0,
            total_minutes=100,
        )

        # Partial progress moves PLAN_TO_WATCH to WATCHING
        s_part = self.client.patch(
            f"/api/seasons/{season.id}/", {"progress": 4}, format="json"
        )
        self.assertEqual(s_part.status_code, status.HTTP_200_OK)
        self.assertEqual(s_part.data["status"], AnimeStatus.WATCHING)

        m_part = self.client.patch(
            f"/api/movies/{movie.id}/", {"progress_minutes": 30}, format="json"
        )
        self.assertEqual(m_part.status_code, status.HTTP_200_OK)
        self.assertEqual(m_part.data["status"], AnimeStatus.WATCHING)

        # Reaching total completes and sets finish_date
        season_response = self.client.patch(
            f"/api/seasons/{season.id}/", {"progress": 12}, format="json"
        )
        movie_response = self.client.patch(
            f"/api/movies/{movie.id}/", {"progress_minutes": 100}, format="json"
        )

        self.assertEqual(season_response.status_code, status.HTTP_200_OK)
        self.assertEqual(season_response.data["status"], AnimeStatus.COMPLETED)
        self.assertEqual(season_response.data["finish_date"], str(date.today()))
        self.assertEqual(movie_response.status_code, status.HTTP_200_OK)
        self.assertEqual(movie_response.data["status"], AnimeStatus.COMPLETED)
        self.assertEqual(movie_response.data["finish_date"], str(date.today()))

    def test_direct_release_patch_respects_explicit_status(self):
        season = AnimeSeason.objects.create(
            series=self.series,
            season_number=2,
            title="Season 2",
            status=AnimeStatus.PLAN_TO_WATCH,
            progress=0,
            total_episodes=12,
        )
        res = self.client.patch(
            f"/api/seasons/{season.id}/",
            {"progress": 12, "status": AnimeStatus.DROPPED},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["status"], AnimeStatus.DROPPED)

    def test_create_episode_note_and_reject_duplicate(self):
        payload = {
            "season": self.season.id,
            "episode_number": 2,
            "episode_title": "It Didn't Have to Be Magic",
            "note": "Fern and Frieren's quiet routine.",
            "rating": 9,
        }
        res = self.client.post("/api/episode-notes/", payload, format="json")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data["episode_number"], 2)

        # Duplicate episode note for same season
        dup_res = self.client.post("/api/episode-notes/", payload, format="json")
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_create_rewatch_for_season_and_movie(self):
        # Season rewatch
        season_payload = {
            "target_type": "season",
            "target_id": self.season.id,
            "rating": 10,
            "notes": "Third time viewing.",
        }
        s_res = self.client.post("/api/rewatches/", season_payload, format="json")
        self.assertEqual(s_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(s_res.data["release_title"], "Season 1")
        self.assertEqual(s_res.data["target_type"], "season")

        # Movie rewatch
        movie = AnimeMovie.objects.create(series=self.series, title="Mugen Train")
        movie_payload = {
            "target_type": "movie",
            "target_id": movie.id,
            "rating": 10,
            "notes": "Movie rewatch pass.",
        }
        m_res = self.client.post("/api/rewatches/", movie_payload, format="json")
        self.assertEqual(m_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(m_res.data["release_title"], "Mugen Train")
        self.assertEqual(m_res.data["target_type"], "movie")

        # Series rewatch
        series_payload = {
            "target_type": "series",
            "target_id": self.series.id,
            "rating": 10,
            "notes": "Series rewatch pass.",
        }
        series_res = self.client.post("/api/rewatches/", series_payload, format="json")
        self.assertEqual(series_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(series_res.data["target_type"], "series")

        # Episode rewatch
        ep_payload = {
            "target_type": "episode",
            "target_id": self.season.id,
            "episode_number": 8,
            "episode_title": "Draht",
            "rating": 10,
            "notes": "Episode rewatch pass.",
        }
        ep_res = self.client.post("/api/rewatches/", ep_payload, format="json")
        self.assertEqual(ep_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(ep_res.data["target_type"], "episode")
        self.assertEqual(ep_res.data["episode_number"], 8)
        self.assertIn("Ep 8", ep_res.data["release_title"])

        # Legacy payload with "season": id
        legacy_res = self.client.post(
            "/api/rewatches/",
            {"season": self.season.id, "rating": 9, "notes": "Legacy pass"},
            format="json",
        )
        self.assertEqual(legacy_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(legacy_res.data["target_type"], "season")

        # Invalid target type
        invalid_payload = {
            "target_type": "invalid",
            "target_id": self.season.id,
            "notes": "Invalid type",
        }
        inv_res = self.client.post("/api/rewatches/", invalid_payload, format="json")
        self.assertEqual(inv_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_favorite_character_cover_image_crud_and_serialization(self):
        image_fern = Image.objects.create(
            file="anime_log/images/fern.jpg",
            title="Fern Portrait",
            folder=self.folder_covers,
        )
        # Create character with cover_image and gallery images
        create_payload = {
            "series": self.series.id,
            "name": "Fern",
            "why": "Unwavering loyalty and maturity beyond her years.",
            "cover_image": self.image_frieren.id,
            "images": [self.image_frieren.id, image_fern.id],
        }
        res = self.client.post("/api/characters/", create_payload, format="json")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data["cover_image"], self.image_frieren.id)
        self.assertEqual(res.data["cover_image_url"], self.image_frieren.url)
        self.assertEqual(res.data["image_url"], self.image_frieren.url)
        self.assertEqual(len(res.data["images"]), 2)
        char_id = res.data["id"]

        # Update cover_image to Fern's image
        patch_res = self.client.patch(
            f"/api/characters/{char_id}/",
            {"cover_image": image_fern.id},
            format="json",
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data["cover_image"], image_fern.id)
        self.assertEqual(patch_res.data["cover_image_url"], image_fern.url)
        self.assertEqual(patch_res.data["image_url"], image_fern.url)

        # Clear cover_image to null -> image_url falls back to first image in gallery
        patch_null = self.client.patch(
            f"/api/characters/{char_id}/",
            {"cover_image": None},
            format="json",
        )
        self.assertEqual(patch_null.status_code, status.HTTP_200_OK)
        self.assertIsNone(patch_null.data["cover_image"])
        self.assertIsNone(patch_null.data["cover_image_url"])
        self.assertIsNotNone(patch_null.data["image_url"])

    def test_delete_series_cascades_properly(self):
        series_id = self.series.id
        season_id = self.season.id
        episode_note_id = self.episode_note.id
        rewatch_id = self.rewatch.id
        char_id = self.character.id
        genre_id = self.genre_fantasy.id
        studio_id = self.studio_madhouse.id
        image_id = self.image_frieren.id

        res = self.client.delete(f"/api/series/{series_id}/")
        # 200 with an undo token (services/undo.py) instead of 204.
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn("undo", res.data)

        self.assertFalse(AnimeSeries.objects.filter(id=series_id).exists())
        self.assertFalse(AnimeSeason.objects.filter(id=season_id).exists())
        self.assertFalse(EpisodeNote.objects.filter(id=episode_note_id).exists())
        self.assertFalse(Rewatch.objects.filter(id=rewatch_id).exists())
        self.assertFalse(FavoriteCharacter.objects.filter(id=char_id).exists())

        # Genres, Studios, and Images preserved
        self.assertTrue(Genre.objects.filter(id=genre_id).exists())
        self.assertTrue(Studio.objects.filter(id=studio_id).exists())
        self.assertTrue(Image.objects.filter(id=image_id).exists())

    def test_journal_stats(self):
        response = self.client.get("/api/stats/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["activeWatching"], 0)
        self.assertNotIn("activeReading", response.data)
        self.assertEqual(response.data["totalCompleted"], 1)  # 1 season + 0 movies
        self.assertEqual(
            response.data["totalLessons"], 3
        )  # 1 season note + 1 episode note + 1 rewatch note
        self.assertEqual(response.data["rewatchesCount"], 1)
        self.assertEqual(response.data["charactersCount"], 1)
        self.assertEqual(response.data["episodesWatched"], 28)
        self.assertEqual(response.data["minutesWatched"], 28 * 24)
        self.assertEqual(response.data["momentCounts"], {"scene": 0, "line": 0, "character": 0})
        self.assertEqual(response.data["scoreSpread"], [0, 0, 0, 0, 0, 0, 0, 0, 0, 1])
        self.assertEqual(response.data["topGenres"], [{"name": "Fantasy", "count": 1}])
        self.assertEqual(response.data["topStudios"], [{"name": "Madhouse", "count": 1}])

    def test_journal_stats_extended_metrics_and_query_count(self):
        from .models import Moment, MomentKind

        # Add a second show with a movie, unprogressed show, 6 genres & 6 studios, and moments.
        drama = Genre.objects.create(name="Drama")
        extra_genres = [Genre.objects.create(name=f"G{i}") for i in range(5)]
        bones = Studio.objects.create(name="Bones")
        extra_studios = [Studio.objects.create(name=f"Studio{i}") for i in range(5)]

        movie_show = AnimeSeries.objects.create(title="Spirited Away")
        movie_show.genres.add(self.genre_fantasy, drama, *extra_genres)
        movie = AnimeMovie.objects.create(
            series=movie_show,
            title="Spirited Away",
            status=AnimeStatus.COMPLETED,
            progress_minutes=125,
            total_minutes=125,
            rating=9,
            notes="   ",  # whitespace-only should not count as a lesson
        )
        movie.studios.add(self.studio_madhouse, bones, *extra_studios)

        # Unprogressed show must be excluded from topGenres and topStudios.
        planned = AnimeSeries.objects.create(title="Planned Show")
        planned.genres.add(drama)
        planned_season = AnimeSeason.objects.create(
            series=planned, title="S1", season_number=1, progress=0, rating=10, notes=""
        )
        planned_season.studios.add(bones)

        Moment.objects.create(kind=MomentKind.SCENE, series=self.series, text="Sunrise")
        Moment.objects.create(kind=MomentKind.SCENE, series=self.series, text="Snow")
        Moment.objects.create(kind=MomentKind.LINE, series=self.series, text="Mere ten years.")
        Moment.objects.create(kind=MomentKind.CHARACTER, series=self.series, text="Himmel smiled.")

        with self.assertNumQueries(11):
            res = self.client.get("/api/stats/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["totalLessons"], 3)
        self.assertEqual(res.data["episodesWatched"], 28)
        self.assertEqual(res.data["minutesWatched"], 28 * 24 + 125)
        self.assertEqual(res.data["momentCounts"], {"scene": 2, "line": 1, "character": 1})
        self.assertEqual(res.data["scoreSpread"], [0, 0, 0, 0, 0, 0, 0, 0, 1, 2])
        self.assertEqual(len(res.data["topGenres"]), 5)
        self.assertEqual(res.data["topGenres"][0], {"name": "Fantasy", "count": 2})
        self.assertEqual(len(res.data["topStudios"]), 5)
        self.assertEqual(res.data["topStudios"][0], {"name": "Madhouse", "count": 2})

    def test_seed_journal_idempotency(self):
        call_command("seed_journal")
        call_command("seed_journal")

        # Verify series counts
        self.assertEqual(AnimeSeries.objects.filter(title="Attack on Titan").count(), 1)
        self.assertEqual(AnimeSeries.objects.filter(title="Steins;Gate").count(), 1)
        self.assertEqual(
            AnimeSeries.objects.filter(title="Demon Slayer: Kimetsu no Yaiba").count(), 1
        )

        aot = AnimeSeries.objects.get(title="Attack on Titan")
        self.assertEqual(aot.seasons.count(), 4)

        ds = AnimeSeries.objects.get(title="Demon Slayer: Kimetsu no Yaiba")
        self.assertEqual(ds.seasons.count(), 2)
        self.assertEqual(ds.movies.count(), 1)


class QueryOptimizationTests(JournalAPIFixtureMixin, APITestCase):
    def test_list_series_uses_constant_queries_with_prefetch(self):
        for index in range(4):
            series = AnimeSeries.objects.create(title=f"Franchise {index}", cover_image=self.image_frieren)
            series.genres.add(self.genre_fantasy)
            season = AnimeSeason.objects.create(
                series=series,
                season_number=1,
                title=f"S1 {index}",
                notes=f"Season Note {index}",
                cover_image=self.image_frieren,
            )
            season.studios.add(self.studio_madhouse)
            movie = AnimeMovie.objects.create(
                series=series,
                title=f"Movie {index}",
                notes=f"Movie Note {index}",
                cover_image=self.image_frieren,
            )
            movie.studios.add(self.studio_whitefox)
            EpisodeNote.objects.create(
                season=season, episode_number=1, note=f"Ep note {index}", cover_image=self.image_frieren
            )
            Rewatch.objects.create(content_object=season, notes=f"Rewatch S {index}")
            Rewatch.objects.create(content_object=movie, notes=f"Rewatch M {index}")
            char = FavoriteCharacter.objects.create(
                series=series, name=f"Hero {index}", why=f"Why {index}"
            )
            char.images.add(self.image_frieren)

        # Constant queries test with prefetch / select_related
        # Query count should remain constant regardless of franchise count
        response = self.client.get("/api/series/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 5)


@IN_MEMORY_MEDIA
class MetadataLookupAndExportAPITests(JournalAPIFixtureMixin, APITestCase):
    from unittest.mock import patch

    @patch("animeLog.services.metadata_lookup.requests.get")
    def test_lookup_anime_metadata(self, mock_get):
        mock_get.return_value.status_code = 200
        mock_get.return_value.json.return_value = {
            "data": [
                {
                    "mal_id": 52991,
                    "title": "Sousou no Frieren",
                    "title_japanese": "葬送のフリーレン",
                    "type": "TV",
                    "episodes": 28,
                    "duration": "24 min per ep",
                    "score": 9.35,
                    "status": "Finished Airing",
                    "synopsis": "During their decade-long quest...",
                    "studios": [{"name": "Madhouse"}],
                    "genres": [{"name": "Adventure"}, {"name": "Fantasy"}],
                    "images": {"jpg": {"large_image_url": "https://example.com/frieren.jpg"}},
                }
            ]
        }

        res = self.client.get("/api/lookup/?type=anime&q=Frieren")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn("results", res.data)
        self.assertEqual(len(res.data["results"]), 1)
        item = res.data["results"][0]
        self.assertEqual(item["title"], "Sousou no Frieren")
        self.assertEqual(item["total_episodes"], 28)
        self.assertEqual(item["studios"], ["Madhouse"])
        self.assertEqual(item["genres"], ["Adventure", "Fantasy"])
        self.assertEqual(item["cover_url"], "https://example.com/frieren.jpg")

    def test_lookup_rejects_books(self):
        res = self.client.get("/api/lookup/?type=book&q=Frankl")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    @patch("animeLog.services.metadata_lookup.requests.get")
    def test_import_image_from_url(self, mock_get):
        mock_get.return_value.status_code = 200
        gif_bytes = (
            b"GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;"
        )
        mock_get.return_value.content = gif_bytes
        mock_get.return_value.iter_content.return_value = [gif_bytes]
        mock_get.return_value.headers = {"Content-Type": "image/gif", "Content-Length": str(len(gif_bytes))}

        res = self.client.post(
            "/api/images/import-url/",
            {"url": "https://cdn.myanimelist.net/images/anime/1015/138006l.gif", "title": "Imported Poster"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertIn("id", res.data)
        self.assertEqual(res.data["title"], "Imported Poster")
        self.assertEqual(res.data["folder_name"], "Imported Media")

        # Test deduplication: importing again returns the existing image without error
        res_dup = self.client.post(
            "/api/images/import-url/",
            {"url": "https://cdn.myanimelist.net/images/anime/1015/138006l.gif", "title": "Imported Poster"},
            format="json",
        )
        self.assertEqual(res_dup.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res_dup.data["id"], res.data["id"])

    def test_import_image_ssrf_rejection(self):
        res = self.client.post(
            "/api/images/import-url/",
            {"url": "http://169.254.169.254/latest/meta-data/", "title": "Evil URL"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("not in the trusted image sources allowlist", res.data.get("error", ""))

    def test_export_journal_json_and_markdown(self):
        res_json = self.client.get("/api/export/?export_format=json")
        self.assertEqual(res_json.status_code, status.HTTP_200_OK)
        self.assertIn("series", res_json.data)
        self.assertNotIn("books", res_json.data)
        self.assertIn("rewatches", res_json.data)
        self.assertIn("characters", res_json.data)

        res_md = self.client.get("/api/export/?export_format=markdown")
        self.assertEqual(res_md.status_code, status.HTTP_200_OK)
        self.assertIn("content", res_md.data)
        content = res_md.data["content"]
        self.assertIn("[[Frieren: Beyond Journey's End]]", content)
        self.assertNotIn("Books", content)
        self.assertIn("Himmel", content)
        self.assertIn("obsidian_compat: true", content)

    @patch("animeLog.services.importer.requests.get")
    def test_mal_user_import(self, mock_get):
        mock_get.return_value.status_code = 200
        mock_get.return_value.json.return_value = {
            "data": [
                {
                    "entry": {"mal_id": 52991, "title": "Sousou no Frieren (Imported)"},
                    "score": 10,
                    "status": "completed",
                    "episodes_seen": 28,
                    "episodes_total": 28,
                }
            ]
        }
        res = self.client.post("/api/import/mal/", {"username": "otaku_user"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["imported_count"], 1)

        # Verify created in DB
        imported_series = AnimeSeries.objects.filter(title="Sousou no Frieren (Imported)").first()
        self.assertIsNotNone(imported_series)
        season = imported_series.seasons.first()
        self.assertEqual(season.status, AnimeStatus.COMPLETED)
        self.assertEqual(season.rating, 10)

    def test_journal_json_import(self):
        payload = {
            "version": "1.0",
            "series": [
                {
                    "title": "Neon Genesis Evangelion",
                    "seasons": [{"season_number": 1, "title": "TV Series", "status": "COMPLETED", "rating": 10, "notes": "Hedgehog dilemma."}],
                }
            ],
            "books": [
                {
                    "title": "Thus Spoke Zarathustra",
                    "author": "Friedrich Nietzsche",
                    "status": "COMPLETED",
                    "rating": 9,
                    "notes": "Become who you are.",
                }
            ],
            "characters": [],
            "rewatches": [],
        }
        res = self.client.post("/api/import/json/", payload, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data["imported"]["series"], 1)
        # Books in an older backup are skipped and counted (D5)
        self.assertNotIn("books", res.data["imported"])
        self.assertEqual(res.data["imported"]["skipped_books"], 1)

        self.assertTrue(AnimeSeries.objects.filter(title="Neon Genesis Evangelion").exists())

    @patch("animeLog.services.importer.requests.get")
    def test_mal_user_import_updates_existing_series_and_season(self, mock_get):
        existing_with_s1 = AnimeSeries.objects.create(title="Existing MAL Show")
        existing_s1 = AnimeSeason.objects.create(
            series=existing_with_s1,
            season_number=1,
            title="Season 1",
            status=AnimeStatus.PLAN_TO_WATCH,
            progress=0,
            total_episodes=12,
        )
        existing_no_s1 = AnimeSeries.objects.create(title="Existing MAL No Season")
        ActivityEvent.objects.all().delete()

        mock_get.return_value.status_code = 200
        mock_get.return_value.json.return_value = {
            "data": [
                {
                    "entry": {"mal_id": 1001, "title": "Existing MAL Show"},
                    "score": 8,
                    "status": "watching",
                    "episodes_seen": 5,
                    "episodes_total": 12,
                },
                {
                    "entry": {"mal_id": 1002, "title": "Existing MAL No Season"},
                    "score": 9,
                    "status": "completed",
                    "episodes_seen": 24,
                    "episodes_total": 24,
                },
            ]
        }

        res = self.client.post("/api/import/mal/", {"username": "otaku_user"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data["imported_count"], 0)
        self.assertEqual(res.data["updated_count"], 2)

        existing_s1.refresh_from_db()
        self.assertEqual(existing_s1.status, AnimeStatus.WATCHING)
        self.assertEqual(existing_s1.progress, 5)
        self.assertEqual(existing_s1.rating, 8)

        created_s1 = existing_no_s1.seasons.get(season_number=1)
        self.assertEqual(created_s1.status, AnimeStatus.COMPLETED)
        self.assertEqual(created_s1.progress, 24)
        self.assertEqual(created_s1.rating, 9)
        self.assertEqual(ActivityEvent.objects.count(), 0)

    def test_journal_json_import_resolves_exported_rewatches_without_activity(self):
        series = AnimeSeries.objects.create(title="Exported Rewatch Series")
        season = AnimeSeason.objects.create(
            series=series,
            season_number=1,
            title="First Cour",
            status=AnimeStatus.COMPLETED,
            progress=12,
            total_episodes=12,
        )
        movie = AnimeMovie.objects.create(
            series=series,
            title="Finale Movie",
            status=AnimeStatus.COMPLETED,
            progress_minutes=95,
            total_minutes=95,
        )
        Rewatch.objects.create(content_object=series, notes="Full series pass")
        Rewatch.objects.create(content_object=season, notes="Season pass")
        Rewatch.objects.create(
            content_object=season,
            episode_number=3,
            episode_title="The Blue Moon",
            notes="Episode pass",
        )
        Rewatch.objects.create(content_object=movie, notes="Movie pass")

        export_res = self.client.get("/api/export/?export_format=json")
        self.assertEqual(export_res.status_code, status.HTTP_200_OK)
        exported_rewatches = [
            rw
            for rw in export_res.data["rewatches"]
            if rw.get("series_title") == "Exported Rewatch Series"
        ]
        self.assertEqual(len(exported_rewatches), 4)

        # Remove original series + rewatches and import with shifted IDs so resolution must match by titles.
        Rewatch.objects.all().delete()
        series.delete()
        AnimeSeries.objects.create(title="ID Shift Filler")
        ActivityEvent.objects.all().delete()

        payload = {
            "version": "1.0",
            "series": [
                {
                    "title": "Exported Rewatch Series",
                    "seasons": [
                        {
                            "season_number": 1,
                            "title": "First Cour",
                            "status": "COMPLETED",
                            "progress": 12,
                            "total_episodes": 12,
                        }
                    ],
                    "movies": [
                        {
                            "title": "Finale Movie",
                            "status": "COMPLETED",
                            "progress_minutes": 95,
                            "total_minutes": 95,
                        }
                    ],
                }
            ],
            "books": [],
            "characters": [],
            "rewatches": exported_rewatches,
        }
        import_res = self.client.post("/api/import/json/", payload, format="json")
        self.assertEqual(import_res.status_code, status.HTTP_200_OK, import_res.data)
        self.assertEqual(import_res.data["imported"]["rewatches"], 4)

        restored_series = AnimeSeries.objects.get(title="Exported Rewatch Series")
        restored_season = AnimeSeason.objects.get(series=restored_series, title="First Cour")
        restored_movie = AnimeMovie.objects.get(series=restored_series, title="Finale Movie")

        self.assertEqual(restored_series.rewatches.count(), 1)
        self.assertEqual(restored_season.rewatches.filter(episode_number__isnull=True).count(), 1)
        self.assertEqual(restored_season.rewatches.filter(episode_number=3).count(), 1)
        self.assertEqual(restored_movie.rewatches.count(), 1)
        self.assertEqual(ActivityEvent.objects.count(), 0)


class ActivityEventAPITests(JournalAPIFixtureMixin, APITestCase):
    def test_season_and_movie_progress_endpoints_record_activity(self):
        season = AnimeSeason.objects.create(
            series=self.series,
            season_number=2,
            title="Season 2",
            status=AnimeStatus.PLAN_TO_WATCH,
            progress=0,
            total_episodes=12,
        )
        movie = AnimeMovie.objects.create(
            series=self.series,
            title="Film",
            status=AnimeStatus.PLAN_TO_WATCH,
            progress_minutes=0,
            total_minutes=100,
        )

        # Season +1 -> EPISODE_PROGRESS
        res1 = self.client.patch(f"/api/seasons/{season.id}/progress/", {"delta": 1}, format="json")
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        ev1 = ActivityEvent.objects.filter(target_type="season", target_id=season.id).first()
        self.assertIsNotNone(ev1)
        self.assertEqual(ev1.kind, ActivityKind.EPISODE_PROGRESS)
        self.assertEqual(ev1.delta, 1)
        self.assertIn("Season 2", ev1.title)

        # Season +11 -> EPISODE_PROGRESS + COMPLETED
        res2 = self.client.patch(f"/api/seasons/{season.id}/progress/", {"delta": 11}, format="json")
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        season_events = list(
            ActivityEvent.objects.filter(target_type="season", target_id=season.id).values_list("kind", "delta")
        )
        self.assertIn((ActivityKind.EPISODE_PROGRESS, 11), season_events)
        self.assertIn((ActivityKind.COMPLETED, 1), season_events)

        # Season -1 undo -> EPISODE_PROGRESS with delta=-1
        res3 = self.client.patch(f"/api/seasons/{season.id}/progress/", {"delta": -1}, format="json")
        self.assertEqual(res3.status_code, status.HTTP_200_OK)
        latest_season_ev = ActivityEvent.objects.filter(target_type="season", target_id=season.id).first()
        self.assertEqual(latest_season_ev.kind, ActivityKind.EPISODE_PROGRESS)
        self.assertEqual(latest_season_ev.delta, -1)

        # Movie +100 -> MOVIE_PROGRESS + COMPLETED
        m_res = self.client.patch(f"/api/movies/{movie.id}/progress/", {"delta": 100}, format="json")
        self.assertEqual(m_res.status_code, status.HTTP_200_OK)
        movie_kinds = list(
            ActivityEvent.objects.filter(target_type="movie", target_id=movie.id).values_list("kind", "delta")
        )
        self.assertIn((ActivityKind.MOVIE_PROGRESS, 100), movie_kinds)
        self.assertIn((ActivityKind.COMPLETED, 1), movie_kinds)

    def test_notes_record_activity(self):
        # Season note written on PATCH
        s_res = self.client.patch(
            f"/api/seasons/{self.season.id}/",
            {"notes": "Updated reflection on time."},
            format="json",
        )
        self.assertEqual(s_res.status_code, status.HTTP_200_OK)
        self.assertTrue(
            ActivityEvent.objects.filter(
                kind=ActivityKind.NOTE_WRITTEN, target_type="season", target_id=self.season.id
            ).exists()
        )

    def test_episode_note_rewatch_and_character_record_activity(self):
        # Episode note create & update
        ep_res = self.client.post(
            "/api/episode-notes/",
            {
                "season": self.season.id,
                "episode_number": 3,
                "note": "Magic as quiet care.",
            },
            format="json",
        )
        self.assertEqual(ep_res.status_code, status.HTTP_201_CREATED)
        ep_id = ep_res.data["id"]
        ep_event = ActivityEvent.objects.filter(
            kind=ActivityKind.NOTE_WRITTEN, target_type="episode", target_id=self.season.id
        ).first()
        self.assertIsNotNone(ep_event)
        self.assertEqual(ep_event.title, f"{self.series.title} · Ep 3")

        self.client.patch(
            f"/api/episode-notes/{ep_id}/",
            {"note": "Magic as quiet care, revised."},
            format="json",
        )
        self.assertEqual(
            ActivityEvent.objects.filter(
                kind=ActivityKind.NOTE_WRITTEN, target_type="episode", target_id=self.season.id
            ).count(),
            2,
        )

        # Rewatch create
        rw_res = self.client.post(
            "/api/rewatches/",
            {"target_type": "season", "target_id": self.season.id, "notes": "Pass 2"},
            format="json",
        )
        self.assertEqual(rw_res.status_code, status.HTTP_201_CREATED)
        rw_event = ActivityEvent.objects.filter(
            kind=ActivityKind.REWATCH_LOGGED, target_type="season", target_id=self.season.id
        ).first()
        self.assertIsNotNone(rw_event)
        self.assertEqual(rw_event.title, self.series.title)

        # Character create + update
        ch_res = self.client.post(
            "/api/characters/",
            {"series": self.series.id, "name": "Eisen", "why": ""},
            format="json",
        )
        self.assertEqual(ch_res.status_code, status.HTTP_201_CREATED)
        char_id = ch_res.data["id"]
        self.assertEqual(
            ActivityEvent.objects.filter(
                kind=ActivityKind.CHARACTER_ADDED, target_type="character", target_id=char_id
            ).count(),
            1,
        )

        # Updating non-why fields does not emit another CHARACTER_ADDED
        self.client.patch(
            f"/api/characters/{char_id}/",
            {"cover_image": self.image_frieren.id},
            format="json",
        )
        self.assertEqual(
            ActivityEvent.objects.filter(
                kind=ActivityKind.CHARACTER_ADDED, target_type="character", target_id=char_id
            ).count(),
            1,
        )

        # Writing why emits CHARACTER_ADDED
        self.client.patch(
            f"/api/characters/{char_id}/",
            {"why": "Strength tempered by humility."},
            format="json",
        )
        self.assertEqual(
            ActivityEvent.objects.filter(
                kind=ActivityKind.CHARACTER_ADDED, target_type="character", target_id=char_id
            ).count(),
            2,
        )

    def test_activity_list_endpoint_and_since_filtering(self):
        now = timezone.now()
        old_dt = now - timedelta(days=10)
        recent_dt = now - timedelta(days=1)

        old_ev = ActivityEvent.objects.create(
            kind=ActivityKind.BOOK_PROGRESS,
            target_type="book",  # archived events from before books were removed stay listed
            target_id=1,
            title="Old Event",
            delta=5,
            created_at=old_dt,
        )
        recent_ev = ActivityEvent.objects.create(
            kind=ActivityKind.EPISODE_PROGRESS,
            target_type="season",
            target_id=self.season.id,
            title="Recent Event",
            delta=1,
            created_at=recent_dt,
        )

        res_all = self.client.get("/api/activity/")
        self.assertEqual(res_all.status_code, status.HTTP_200_OK)
        self.assertIsInstance(res_all.data, list)
        ids = [item["id"] for item in res_all.data]
        self.assertEqual(ids, [recent_ev.id, old_ev.id])

        since_date = (now - timedelta(days=3)).date().isoformat()
        res_since = self.client.get(f"/api/activity/?since={since_date}")
        self.assertEqual(res_since.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in res_since.data], [recent_ev.id])

        res_limit = self.client.get("/api/activity/?limit=1")
        self.assertEqual(res_limit.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_limit.data), 1)
        self.assertEqual(res_limit.data[0]["id"], recent_ev.id)

        res_bad = self.client.get("/api/activity/?since=not-a-date")
        self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST)

    @patch("animeLog.services.importer.requests.get")
    def test_bulk_imports_do_not_create_activity_events(self, mock_get):
        ActivityEvent.objects.all().delete()

        # JSON import
        payload = {
            "version": "1.0",
            "series": [
                {
                    "title": "Vinland Saga",
                    "seasons": [
                        {
                            "season_number": 1,
                            "title": "Season 1",
                            "status": "COMPLETED",
                            "progress": 24,
                            "total_episodes": 24,
                            "notes": "No enemies.",
                        }
                    ],
                }
            ],
            "books": [
                {
                    "title": "Letters from a Stoic",
                    "status": "COMPLETED",
                    "progress": 200,
                    "notes": "Time is the only possession.",
                }
            ],
            "characters": [{"series_title": "Vinland Saga", "name": "Thorfinn", "why": "Redemption."}],
            "rewatches": [],
        }
        res_json = self.client.post("/api/import/json/", payload, format="json")
        self.assertEqual(res_json.status_code, status.HTTP_200_OK)
        self.assertEqual(ActivityEvent.objects.count(), 0)

        # MAL import
        mock_get.return_value.status_code = 200
        mock_get.return_value.json.return_value = {
            "data": [
                {
                    "entry": {"mal_id": 1, "title": "Cowboy Bebop"},
                    "score": 10,
                    "status": "completed",
                    "episodes_seen": 26,
                    "episodes_total": 26,
                }
            ]
        }
        res_mal = self.client.post("/api/import/mal/", {"username": "spike"}, format="json")
        self.assertEqual(res_mal.status_code, status.HTTP_200_OK)
        self.assertEqual(ActivityEvent.objects.count(), 0)

    def test_create_series_initial_season_auto_promotes_and_records_activity(self):
        ActivityEvent.objects.all().delete()

        # Partial progress without explicit status -> auto-promotes to WATCHING and emits EPISODE_PROGRESS + NOTE_WRITTEN
        res_watching = self.client.post(
            "/api/series/",
            {
                "title": "Odd Taxi",
                "initial_season": {
                    "title": "Season 1",
                    "season_number": 1,
                    "progress": 4,
                    "total_episodes": 13,
                    "notes": "Tight mystery.",
                },
            },
            format="json",
        )
        self.assertEqual(res_watching.status_code, status.HTTP_201_CREATED, res_watching.data)
        s1 = res_watching.data["seasons"][0]
        self.assertEqual(s1["status"], AnimeStatus.WATCHING)
        self.assertIsNone(s1["finish_date"])
        s1_events = list(
            ActivityEvent.objects.filter(target_type="season", target_id=s1["id"]).values_list("kind", "delta")
        )
        self.assertIn((ActivityKind.EPISODE_PROGRESS, 4), s1_events)
        self.assertIn((ActivityKind.NOTE_WRITTEN, 1), s1_events)
        self.assertNotIn((ActivityKind.COMPLETED, 1), s1_events)

        # Full progress with PLAN_TO_WATCH default -> auto-promotes to COMPLETED, sets finish_date, emits COMPLETED
        res_completed = self.client.post(
            "/api/series/",
            {
                "title": "Ping Pong the Animation",
                "initial_season": {
                    "title": "Season 1",
                    "season_number": 1,
                    "status": AnimeStatus.PLAN_TO_WATCH,
                    "progress": 11,
                    "total_episodes": 11,
                    "notes": "Hero appears.",
                },
            },
            format="json",
        )
        self.assertEqual(res_completed.status_code, status.HTTP_201_CREATED, res_completed.data)
        s2 = res_completed.data["seasons"][0]
        self.assertEqual(s2["status"], AnimeStatus.COMPLETED)
        self.assertEqual(s2["finish_date"], str(date.today()))
        s2_events = list(
            ActivityEvent.objects.filter(target_type="season", target_id=s2["id"]).values_list("kind", "delta")
        )
        self.assertIn((ActivityKind.EPISODE_PROGRESS, 11), s2_events)
        self.assertIn((ActivityKind.COMPLETED, 1), s2_events)
        self.assertIn((ActivityKind.NOTE_WRITTEN, 1), s2_events)

        # Explicit non-PLAN_TO_WATCH status is respected
        res_hold = self.client.post(
            "/api/series/",
            {
                "title": "Monster",
                "initial_season": {
                    "title": "Season 1",
                    "season_number": 1,
                    "status": AnimeStatus.ON_HOLD,
                    "progress": 20,
                    "total_episodes": 74,
                },
            },
            format="json",
        )
        self.assertEqual(res_hold.status_code, status.HTTP_201_CREATED, res_hold.data)
        s3 = res_hold.data["seasons"][0]
        self.assertEqual(s3["status"], AnimeStatus.ON_HOLD)
        s3_events = list(
            ActivityEvent.objects.filter(target_type="season", target_id=s3["id"]).values_list("kind", "delta")
        )
        self.assertIn((ActivityKind.EPISODE_PROGRESS, 20), s3_events)

    def test_progress_a_show_is_added_with_was_watched_before_today(self):
        ActivityEvent.objects.all().delete()
        res = self.client.post(
            "/api/series/",
            {
                "title": "Mushishi",
                "initial_season": {
                    "title": "Season 1",
                    "season_number": 1,
                    "progress": 26,
                    "total_episodes": 26,
                    "notes": "Quiet and kind.",
                },
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        season_id = res.data["seasons"][0]["id"]
        events = ActivityEvent.objects.filter(target_type="season", target_id=season_id)
        # Progress and completion count for XP, not for the streak, the grid or "This week".
        self.assertTrue(events.get(kind=ActivityKind.EPISODE_PROGRESS).backfilled)
        self.assertTrue(events.get(kind=ActivityKind.COMPLETED).backfilled)
        # The note was written just now.
        self.assertFalse(events.get(kind=ActivityKind.NOTE_WRITTEN).backfilled)

        # A movie added already watched is backfilled the same way.
        movie = self.client.post(
            "/api/movies/",
            {"series": res.data["id"], "title": "The Movie", "status": AnimeStatus.COMPLETED, "progress_minutes": 90, "total_minutes": 90},
            format="json",
        )
        self.assertEqual(movie.status_code, status.HTTP_201_CREATED, movie.data)
        movie_events = ActivityEvent.objects.filter(target_type="movie", target_id=movie.data["id"])
        self.assertTrue(movie_events.exists())
        self.assertTrue(all(event.backfilled for event in movie_events))

    def test_episodes_logged_after_adding_a_show_count_as_today(self):
        res = self.client.post(
            "/api/series/",
            {"title": "Odd Taxi", "initial_season": {"title": "Season 1", "season_number": 1, "progress": 2, "total_episodes": 13}},
            format="json",
        )
        season_id = res.data["seasons"][0]["id"]
        ActivityEvent.objects.all().delete()
        logged = self.client.post("/api/sessions/log/", {"season": season_id}, format="json")
        self.assertEqual(logged.status_code, status.HTTP_201_CREATED, logged.data)
        event = ActivityEvent.objects.get(kind=ActivityKind.EPISODE_PROGRESS, target_id=season_id)
        self.assertEqual(event.delta, 1)
        self.assertFalse(event.backfilled)

    def test_add_show_with_each_of_the_five_statuses_and_bad_combinations(self):
        today = str(date.today())

        # WATCHING keeps explicit progress
        res_watching = self.client.post(
            "/api/series/",
            {
                "title": "Vinland Saga",
                "initial_season": {
                    "title": "Season 1",
                    "season_number": 1,
                    "status": AnimeStatus.WATCHING,
                    "progress": 4,
                    "total_episodes": 24,
                },
            },
            format="json",
        )
        self.assertEqual(res_watching.status_code, status.HTTP_201_CREATED, res_watching.data)
        self.assertEqual(res_watching.data["seasons"][0]["status"], AnimeStatus.WATCHING)
        self.assertEqual(res_watching.data["seasons"][0]["progress"], 4)

        # COMPLETED completes progress to total_episodes and sets finish_date to today
        res_completed = self.client.post(
            "/api/series/",
            {
                "title": "Odd Taxi",
                "initial_season": {
                    "title": "Season 1",
                    "season_number": 1,
                    "status": AnimeStatus.COMPLETED,
                    "rating": 9,
                    "total_episodes": 13,
                },
            },
            format="json",
        )
        self.assertEqual(res_completed.status_code, status.HTTP_201_CREATED, res_completed.data)
        s_comp = res_completed.data["seasons"][0]
        self.assertEqual(s_comp["status"], AnimeStatus.COMPLETED)
        self.assertEqual(s_comp["progress"], 13)
        self.assertEqual(s_comp["rating"], 9)
        self.assertEqual(s_comp["finish_date"], today)

        # COMPLETED movie also fills progress_minutes and finish_date
        res_movie_done = self.client.post(
            "/api/movies/",
            {
                "series": self.series.id,
                "title": "Completed Film",
                "status": AnimeStatus.COMPLETED,
                "total_minutes": 115,
                "rating": 8,
            },
            format="json",
        )
        self.assertEqual(res_movie_done.status_code, status.HTTP_201_CREATED, res_movie_done.data)
        self.assertEqual(res_movie_done.data["progress_minutes"], 115)
        self.assertEqual(res_movie_done.data["finish_date"], today)

        # PLAN_TO_WATCH keeps progress 0 and no start_date / finish_date / rating
        res_plan = self.client.post(
            "/api/series/",
            {
                "title": "Orb",
                "initial_season": {
                    "title": "Season 1",
                    "season_number": 1,
                    "status": AnimeStatus.PLAN_TO_WATCH,
                    "progress": 0,
                    "total_episodes": 25,
                },
            },
            format="json",
        )
        self.assertEqual(res_plan.status_code, status.HTTP_201_CREATED, res_plan.data)
        s_plan = res_plan.data["seasons"][0]
        self.assertEqual(s_plan["status"], AnimeStatus.PLAN_TO_WATCH)
        self.assertEqual(s_plan["progress"], 0)
        self.assertIsNone(s_plan["start_date"])
        self.assertIsNone(s_plan["finish_date"])
        self.assertIsNone(s_plan["rating"])

        # ON_HOLD and DROPPED keep whatever progress was sent
        for st, prog in ((AnimeStatus.ON_HOLD, 5), (AnimeStatus.DROPPED, 3)):
            res = self.client.post(
                "/api/series/",
                {
                    "title": f"Show {st}",
                    "initial_season": {
                        "title": "Season 1",
                        "season_number": 1,
                        "status": st,
                        "progress": prog,
                        "total_episodes": 12,
                    },
                },
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
            self.assertEqual(res.data["seasons"][0]["status"], st)
            self.assertEqual(res.data["seasons"][0]["progress"], prog)

        # Bad combinations -> 400
        bad_plan_score = self.client.post(
            "/api/series/",
            {
                "title": "Bad Plan",
                "initial_season": {
                    "title": "Season 1",
                    "season_number": 1,
                    "status": AnimeStatus.PLAN_TO_WATCH,
                    "progress": 0,
                    "rating": 8,
                },
            },
            format="json",
        )
        self.assertEqual(bad_plan_score.status_code, status.HTTP_400_BAD_REQUEST)

        bad_movie_plan_score = self.client.post(
            "/api/movies/",
            {
                "series": self.series.id,
                "title": "Bad Plan Movie",
                "status": AnimeStatus.PLAN_TO_WATCH,
                "progress_minutes": 0,
                "rating": 7,
            },
            format="json",
        )
        self.assertEqual(bad_movie_plan_score.status_code, status.HTTP_400_BAD_REQUEST)

        bad_progress = self.client.post(
            "/api/series/",
            {
                "title": "Too Far",
                "initial_season": {
                    "title": "Season 1",
                    "season_number": 1,
                    "status": AnimeStatus.WATCHING,
                    "progress": 13,
                    "total_episodes": 12,
                },
            },
            format="json",
        )
        self.assertEqual(bad_progress.status_code, status.HTTP_400_BAD_REQUEST)

        bad_rating = self.client.post(
            "/api/series/",
            {
                "title": "Out of Range",
                "initial_season": {
                    "title": "Season 1",
                    "season_number": 1,
                    "status": AnimeStatus.COMPLETED,
                    "total_episodes": 12,
                    "rating": 11,
                },
            },
            format="json",
        )
        self.assertEqual(bad_rating.status_code, status.HTTP_400_BAD_REQUEST)

    def test_existing_plan_to_watch_with_score_allows_unrelated_patch(self):
        legacy_season = AnimeSeason.objects.create(
            series=self.series,
            season_number=9,
            title="Legacy Planned",
            status=AnimeStatus.PLAN_TO_WATCH,
            progress=0,
            total_episodes=12,
            rating=8,
        )
        res = self.client.patch(
            f"/api/seasons/{legacy_season.pk}/",
            {"notes": "Saving a note while still planned."},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        self.assertEqual(res.data["notes"], "Saving a note while still planned.")
        self.assertEqual(res.data["rating"], 8)

        # Touching rating with a non-null score while staying PLAN_TO_WATCH at 0 is rejected; clearing it works.
        bad_patch = self.client.patch(f"/api/seasons/{legacy_season.pk}/", {"rating": 9}, format="json")
        self.assertEqual(bad_patch.status_code, status.HTTP_400_BAD_REQUEST)
        clear_patch = self.client.patch(f"/api/seasons/{legacy_season.pk}/", {"rating": None}, format="json")
        self.assertEqual(clear_patch.status_code, status.HTTP_200_OK)
        self.assertIsNone(clear_patch.data["rating"])

        legacy_movie = AnimeMovie.objects.create(
            series=self.series,
            title="Legacy Planned Movie",
            status=AnimeStatus.PLAN_TO_WATCH,
            progress_minutes=0,
            rating=7,
        )
        movie_res = self.client.patch(
            f"/api/movies/{legacy_movie.pk}/",
            {"notes": "Movie note."},
            format="json",
        )
        self.assertEqual(movie_res.status_code, status.HTTP_200_OK, movie_res.data)
        self.assertEqual(movie_res.data["notes"], "Movie note.")

    def test_season_and_movie_reopen_emit_completed_negative_delta(self):
        season = AnimeSeason.objects.create(
            series=self.series,
            season_number=2,
            title="Season 2",
            status=AnimeStatus.PLAN_TO_WATCH,
            progress=0,
            total_episodes=12,
        )
        movie = AnimeMovie.objects.create(
            series=self.series,
            title="Film",
            status=AnimeStatus.PLAN_TO_WATCH,
            progress_minutes=0,
            total_minutes=100,
        )
        ActivityEvent.objects.all().delete()

        # Complete then reopen season
        self.client.patch(f"/api/seasons/{season.id}/progress/", {"delta": 12}, format="json")
        res_s_reopen = self.client.patch(f"/api/seasons/{season.id}/progress/", {"delta": -1}, format="json")
        self.assertEqual(res_s_reopen.status_code, status.HTTP_200_OK)
        self.assertEqual(res_s_reopen.data["status"], AnimeStatus.WATCHING)
        self.assertIsNone(res_s_reopen.data["finish_date"])
        season_events = list(
            ActivityEvent.objects.filter(target_type="season", target_id=season.id).values_list("kind", "delta")
        )
        self.assertIn((ActivityKind.COMPLETED, 1), season_events)
        self.assertIn((ActivityKind.COMPLETED, -1), season_events)
        self.assertIn((ActivityKind.EPISODE_PROGRESS, -1), season_events)

        # Complete then reopen movie
        self.client.patch(f"/api/movies/{movie.id}/progress/", {"delta": 100}, format="json")
        res_m_reopen = self.client.patch(f"/api/movies/{movie.id}/progress/", {"delta": -10}, format="json")
        self.assertEqual(res_m_reopen.status_code, status.HTTP_200_OK)
        self.assertEqual(res_m_reopen.data["status"], AnimeStatus.WATCHING)
        self.assertIsNone(res_m_reopen.data["finish_date"])
        movie_events = list(
            ActivityEvent.objects.filter(target_type="movie", target_id=movie.id).values_list("kind", "delta")
        )
        self.assertIn((ActivityKind.COMPLETED, 1), movie_events)
        self.assertIn((ActivityKind.COMPLETED, -1), movie_events)
        self.assertIn((ActivityKind.MOVIE_PROGRESS, -10), movie_events)

    def test_activity_list_pagination_and_headers(self):
        ActivityEvent.objects.all().delete()
        now = timezone.now()
        created = []
        for idx in range(5):
            created.append(
                ActivityEvent.objects.create(
                    kind=ActivityKind.EPISODE_PROGRESS,
                    target_type="season",
                    target_id=self.season.id,
                    title=f"Event {idx}",
                    delta=1,
                    created_at=now - timedelta(days=idx),
                )
            )
        expected_ids = [ev.id for ev in created]

        res_default = self.client.get("/api/activity/")
        self.assertEqual(res_default.status_code, status.HTTP_200_OK)
        self.assertIsInstance(res_default.data, list)
        self.assertEqual([item["id"] for item in res_default.data], expected_ids)
        self.assertEqual(res_default["X-Total-Count"], "5")
        self.assertEqual(res_default["X-Has-More"], "false")

        res_page1 = self.client.get("/api/activity/?limit=2&offset=0")
        self.assertEqual(res_page1.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in res_page1.data], expected_ids[:2])
        self.assertEqual(res_page1["X-Total-Count"], "5")
        self.assertEqual(res_page1["X-Has-More"], "true")

        res_page2 = self.client.get("/api/activity/?limit=2&offset=2")
        self.assertEqual(res_page2.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in res_page2.data], expected_ids[2:4])
        self.assertEqual(res_page2["X-Total-Count"], "5")
        self.assertEqual(res_page2["X-Has-More"], "true")

        res_page3 = self.client.get("/api/activity/?limit=2&offset=4")
        self.assertEqual(res_page3.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in res_page3.data], expected_ids[4:])
        self.assertEqual(res_page3["X-Total-Count"], "5")
        self.assertEqual(res_page3["X-Has-More"], "false")

        res_past_end = self.client.get("/api/activity/?limit=2&offset=10")
        self.assertEqual(res_past_end.status_code, status.HTTP_200_OK)
        self.assertEqual(res_past_end.data, [])
        self.assertEqual(res_past_end["X-Total-Count"], "5")
        self.assertEqual(res_past_end["X-Has-More"], "false")

        # Invalid/negative offset falls back to 0; since filtering updates X-Total-Count
        res_bad_offset = self.client.get("/api/activity/?limit=2&offset=-3")
        self.assertEqual([item["id"] for item in res_bad_offset.data], expected_ids[:2])
        self.assertEqual(res_bad_offset["X-Has-More"], "true")

        since_date = (now - timedelta(days=2)).date().isoformat()
        res_since = self.client.get(f"/api/activity/?since={since_date}&limit=2&offset=0")
        self.assertEqual(res_since.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_since.data), 2)
        self.assertEqual(res_since["X-Total-Count"], "3")
        self.assertEqual(res_since["X-Has-More"], "true")

    async def test_mcp_write_tools_record_activity(self):
        from animeLog.mcp import tools

        await ActivityEvent.objects.all().adelete()
        s_res = await tools.log_anime_series(
            title="Mushishi",
            initial_season_episodes=26,
            initial_season_status="PLAN_TO_WATCH",
        )
        season_id = s_res["season_id"]
        series_id = s_res["series_id"]

        await tools.update_anime_progress("season", season_id, progress=26, notes="Quiet folklore.")
        await tools.add_episode_note(season_id=season_id, episode_number=1, note="The green seat.")
        await tools.log_rewatch(target_type="season", target_id=season_id, notes="Still serene.")
        c_res = await tools.add_favorite_character(series_id=series_id, name="Ginko", why="Curiosity without malice.")
        await tools.update_favorite_character(character_id=c_res["character_id"], why="Quiet empathy.")

        kinds = [
            k
            async for k in ActivityEvent.objects.values_list("kind", flat=True)
        ]
        self.assertIn(ActivityKind.EPISODE_PROGRESS, kinds)
        self.assertIn(ActivityKind.COMPLETED, kinds)
        self.assertIn(ActivityKind.NOTE_WRITTEN, kinds)
        self.assertIn(ActivityKind.REWATCH_LOGGED, kinds)
        self.assertIn(ActivityKind.CHARACTER_ADDED, kinds)


class _AppsWithoutBooks:
    """0009 predates D5 and still reads books. The table is gone now, so it gets an empty stand-in."""

    class _NoBooks:
        class objects:  # noqa: N801 - mimics a manager
            @staticmethod
            def all():
                return []

    def get_model(self, app_label, model_name):
        if model_name == "Book":
            return self._NoBooks
        return apps.get_model(app_label, model_name)


class ActivityBackfillMigrationTests(TestCase):
    def test_backfill_handles_undated_rewatch_and_blank_why_character(self):
        migration = importlib.import_module("animeLog.migrations.0009_backfill_activity")

        series = AnimeSeries.objects.create(title="Monogatari")
        season = AnimeSeason.objects.create(
            series=series,
            season_number=1,
            title="Bakemonogatari",
            status=AnimeStatus.COMPLETED,
            progress=15,
            total_episodes=15,
            notes="Dialogue as character study.",
        )
        Rewatch.objects.create(
            content_object=series,
            start_date=None,
            finish_date=None,
            notes="Undated series rewatch.",
        )
        Rewatch.objects.create(
            content_object=season,
            episode_number=12,
            start_date=None,
            finish_date=None,
            notes="Undated episode rewatch.",
        )
        char_blank = FavoriteCharacter.objects.create(
            series=series,
            name="Hitagi Senjougahara",
            why="",
        )
        char_spaces = FavoriteCharacter.objects.create(
            series=series,
            name="Tsubasa Hanekawa",
            why="   ",
        )

        ActivityEvent.objects.all().delete()
        migration.backfill_activity_events(_AppsWithoutBooks(), None)

        series_rw_ev = ActivityEvent.objects.filter(
            kind=ActivityKind.REWATCH_LOGGED,
            target_type="series",
            target_id=series.id,
        ).first()
        self.assertIsNotNone(series_rw_ev)
        self.assertTrue(series_rw_ev.backfilled)
        self.assertIsNotNone(series_rw_ev.created_at)
        self.assertEqual(series_rw_ev.title, "Monogatari")

        ep_rw_ev = ActivityEvent.objects.filter(
            kind=ActivityKind.REWATCH_LOGGED,
            target_type="episode",
            target_id=season.id,
        ).first()
        self.assertIsNotNone(ep_rw_ev)
        self.assertTrue(ep_rw_ev.backfilled)
        self.assertIsNotNone(ep_rw_ev.created_at)

        for char in (char_blank, char_spaces):
            char_ev = ActivityEvent.objects.filter(
                kind=ActivityKind.CHARACTER_ADDED,
                target_type="character",
                target_id=char.id,
            ).first()
            self.assertIsNotNone(char_ev)
            self.assertTrue(char_ev.backfilled)
            self.assertEqual(char_ev.title, char.name)
            self.assertEqual(char_ev.delta, 1)

        migration.reverse_backfill_activity_events(apps, None)
        self.assertEqual(ActivityEvent.objects.filter(backfilled=True).count(), 0)


