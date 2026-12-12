from datetime import date, timedelta
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    DeletedBatch,
    EpisodeNote,
    FavoriteCharacter,
    Genre,
    Image,
    Moment,
    MomentKind,
    RankEntry,
    RankKind,
    RankList,
    RankListItem,
    Rewatch,
    WatchSession,
)
from .services import rankings
from .services import sessions as session_service
from .test_moments import GIF, LOCAL_MEDIA


@LOCAL_MEDIA
class UndoTests(APITestCase):
    def setUp(self):
        self.genre = Genre.objects.create(name="Fantasy")
        self.image = Image.objects.create(file=SimpleUploadedFile("cover.gif", GIF, content_type="image/gif"))
        self.series = AnimeSeries.objects.create(title="Frieren", cover_image=self.image)
        self.series.genres.add(self.genre)
        self.series.gallery_images.add(self.image)
        self.season = AnimeSeason.objects.create(series=self.series, title="Season 1", season_number=1, total_episodes=28)
        self.movie = AnimeMovie.objects.create(series=self.series, title="The Movie")
        self.note = EpisodeNote.objects.create(season=self.season, episode_number=1, note="Time passes.")
        self.himmel = FavoriteCharacter.objects.create(series=self.series, name="Himmel")
        self.moment = Moment.objects.create(kind=MomentKind.LINE, series=self.series, season=self.season, text="Hmm.")
        self.moment.characters.add(self.himmel)
        self.moment.image_links.create(image=self.image, position=0)
        self.other = AnimeSeries.objects.create(title="Mushishi")
        rankings.place(RankKind.ANIME, self.other)
        rankings.place(RankKind.ANIME, self.series)
        rankings.place(RankKind.LINE, self.moment)
        self.comfort = RankList.objects.create(name="Comfort", kind=RankKind.ANIME)
        rankings.add_to_list(self.comfort, self.series)
        session_service.start(season=self.season, episode_number=2)

    def undo(self, token):
        return self.client.post(f"/api/undo/{token}/")

    def anime_order(self):
        return [e.object_id for e in RankEntry.objects.filter(kind=RankKind.ANIME).order_by("position")]

    def test_deleting_a_show_and_undoing_brings_everything_back(self):
        ids = {
            "season": self.season.pk,
            "movie": self.movie.pk,
            "note": self.note.pk,
            "character": self.himmel.pk,
            "moment": self.moment.pk,
        }
        with patch.object(self.image.file.storage, "delete") as delete_file:
            res = self.client.delete(f"/api/series/{self.series.pk}/")
        self.assertEqual(res.status_code, 200)
        delete_file.assert_not_called()
        self.assertFalse(AnimeSeries.objects.filter(pk=self.series.pk).exists())
        self.assertFalse(Moment.objects.exists())
        self.assertEqual(self.anime_order(), [self.other.pk])

        res = self.undo(res.data["undo"])
        self.assertEqual(res.status_code, 200, res.data)

        series = AnimeSeries.objects.get(pk=self.series.pk)
        self.assertEqual(series.cover_image_id, self.image.pk)
        self.assertEqual(list(series.genres.all()), [self.genre])
        self.assertEqual(list(series.gallery_images.all()), [self.image])
        self.assertTrue(AnimeSeason.objects.filter(pk=ids["season"]).exists())
        self.assertTrue(AnimeMovie.objects.filter(pk=ids["movie"]).exists())
        self.assertTrue(EpisodeNote.objects.filter(pk=ids["note"]).exists())
        moment = Moment.objects.get(pk=ids["moment"])
        self.assertEqual(list(moment.characters.values_list("pk", flat=True)), [ids["character"]])
        self.assertEqual(list(moment.images.all()), [self.image])
        self.assertEqual(WatchSession.objects.count(), 1)
        # Back in its old place, on the list, and the moment keeps its rank.
        self.assertEqual(self.anime_order(), [self.other.pk, self.series.pk])
        self.assertEqual(list(RankEntry.objects.filter(kind=RankKind.ANIME).values_list("position", flat=True)), [0, 1])
        self.assertTrue(RankListItem.objects.filter(rank_list=self.comfort, object_id=self.series.pk).exists())
        self.assertTrue(RankEntry.objects.filter(kind=RankKind.LINE, object_id=ids["moment"]).exists())
        self.assertFalse(DeletedBatch.objects.exists())

    def test_deleting_a_season_keeps_its_moments_and_undo_links_them_again(self):
        res = self.client.delete(f"/api/seasons/{self.season.pk}/")
        self.assertEqual(res.status_code, 200)
        self.moment.refresh_from_db()
        self.assertIsNone(self.moment.season_id)

        self.assertEqual(self.undo(res.data["undo"]).status_code, 200)
        self.moment.refresh_from_db()
        self.assertEqual(self.moment.season_id, self.season.pk)
        self.assertTrue(EpisodeNote.objects.filter(pk=self.note.pk).exists())

    def test_moment_delete_and_undo(self):
        res = self.client.delete(f"/api/moments/{self.moment.pk}/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.undo(res.data["undo"]).status_code, 200)
        moment = Moment.objects.get(pk=self.moment.pk)
        self.assertEqual(moment.text, "Hmm.")
        self.assertEqual(list(moment.characters.all()), [self.himmel])

    def test_episode_thought_delete_and_undo(self):
        res = self.client.delete(f"/api/episode-notes/{self.note.pk}/")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(EpisodeNote.objects.filter(pk=self.note.pk).exists())
        self.assertEqual(self.undo(res.data["undo"]).status_code, 200)
        self.assertEqual(EpisodeNote.objects.get(pk=self.note.pk).note, "Time passes.")

    def test_taking_a_show_out_of_the_ranking_can_be_undone_in_place(self):
        third = AnimeSeries.objects.create(title="Ping Pong")
        rankings.place(RankKind.ANIME, third)
        res = self.client.post("/api/rankings/anime/remove/", {"target": {"type": "series", "id": self.other.pk}}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.anime_order(), [self.series.pk, third.pk])
        self.assertEqual(self.undo(res.data["undo"]).status_code, 200)
        self.assertEqual(self.anime_order(), [self.other.pk, self.series.pk, third.pk])

    def test_removing_from_a_list_and_deleting_a_list_can_be_undone(self):
        res = self.client.delete(f"/api/rank-lists/{self.comfort.pk}/items/", {"target": {"type": "series", "id": self.series.pk}}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["item_count"], 0)
        self.assertEqual(self.undo(res.data["undo"]).status_code, 200)
        self.assertEqual(self.comfort.items.count(), 1)

        res = self.client.delete(f"/api/rank-lists/{self.comfort.pk}/")
        self.assertEqual(self.undo(res.data["undo"]).status_code, 200)
        self.assertEqual(RankList.objects.get(pk=self.comfort.pk).items.count(), 1)

    def test_undo_works_once_and_only_for_an_hour(self):
        res = self.client.delete(f"/api/moments/{self.moment.pk}/")
        token = res.data["undo"]
        self.assertEqual(self.undo(token).status_code, 200)
        self.assertEqual(self.undo(token).status_code, 404)

        res = self.client.delete(f"/api/moments/{self.moment.pk}/")
        DeletedBatch.objects.update(created_at=timezone.now() - timedelta(hours=2))
        self.assertEqual(self.undo(res.data["undo"]).status_code, 404)
        self.assertEqual(self.undo("00000000-0000-0000-0000-000000000000").status_code, 404)

    def test_undo_is_refused_when_what_it_belonged_to_is_gone(self):
        token = self.client.delete(f"/api/moments/{self.moment.pk}/").data["undo"]
        self.client.delete(f"/api/series/{self.series.pk}/")
        res = self.undo(token)
        self.assertEqual(res.status_code, 409)
        self.assertFalse(Moment.objects.exists())
        # The refused batch stays, in case the show comes back first.
        self.assertTrue(DeletedBatch.objects.filter(token=token).exists())

    def test_undo_is_refused_when_a_new_list_took_the_name(self):
        token = self.client.delete(f"/api/rank-lists/{self.comfort.pk}/").data["undo"]
        RankList.objects.create(name="Comfort", kind=RankKind.ANIME)
        self.assertEqual(self.undo(token).status_code, 409)

    def test_deleting_top_ranked_show_closes_gaps_and_undo_restores_positions(self):
        res = self.client.delete(f"/api/series/{self.other.pk}/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.anime_order(), [self.series.pk])
        self.assertEqual(list(RankEntry.objects.filter(kind=RankKind.ANIME).values_list("position", flat=True)), [0])

        self.assertEqual(self.undo(res.data["undo"]).status_code, 200)
        self.assertEqual(self.anime_order(), [self.other.pk, self.series.pk])
        self.assertEqual(list(RankEntry.objects.filter(kind=RankKind.ANIME).values_list("position", flat=True)), [0, 1])

    def test_undo_refuses_removed_rank_entry_when_target_is_gone(self):
        token = self.client.post(
            "/api/rankings/anime/remove/",
            {"target": {"type": "series", "id": self.series.pk}},
            format="json",
        ).data["undo"]
        self.client.delete(f"/api/series/{self.series.pk}/")
        res = self.undo(token)
        self.assertEqual(res.status_code, 409)
        self.assertEqual(self.anime_order(), [self.other.pk])

    def test_undo_refuses_removed_list_item_when_target_is_gone(self):
        token = self.client.delete(
            f"/api/rank-lists/{self.comfort.pk}/items/",
            {"target": {"type": "series", "id": self.series.pk}},
            format="json",
        ).data["undo"]
        self.client.delete(f"/api/series/{self.series.pk}/")
        res = self.undo(token)
        self.assertEqual(res.status_code, 409)
        self.assertEqual(self.comfort.items.count(), 0)

    def test_undo_refuses_rank_entry_and_list_item_when_moment_kind_changed(self):
        line_list = RankList.objects.create(name="Best lines", kind=RankKind.LINE)
        rankings.add_to_list(line_list, self.moment)
        rank_token = self.client.post(
            "/api/rankings/line/remove/",
            {"target": {"type": "moment", "id": self.moment.pk}},
            format="json",
        ).data["undo"]
        list_token = self.client.delete(
            f"/api/rank-lists/{line_list.pk}/items/",
            {"target": {"type": "moment", "id": self.moment.pk}},
            format="json",
        ).data["undo"]

        self.moment.kind = MomentKind.SCENE
        self.moment.save()

        self.assertEqual(self.undo(rank_token).status_code, 409)
        self.assertFalse(RankEntry.objects.filter(kind=RankKind.LINE).exists())
        self.assertEqual(self.undo(list_token).status_code, 409)
        self.assertEqual(line_list.items.count(), 0)

    def test_rewatch_delete_and_undo(self):
        rewatch = Rewatch.objects.create(
            content_object=self.season,
            start_date=date(2025, 1, 10),
            finish_date=date(2025, 1, 20),
            rating=10,
            notes="Even richer on the second pass.",
        )
        res = self.client.delete(f"/api/rewatches/{rewatch.pk}/")
        self.assertEqual(res.status_code, 200)
        self.assertIn("undo", res.data)
        self.assertFalse(Rewatch.objects.filter(pk=rewatch.pk).exists())

        undo_res = self.undo(res.data["undo"])
        self.assertEqual(undo_res.status_code, 200, undo_res.data)
        restored = Rewatch.objects.get(pk=rewatch.pk)
        self.assertEqual(restored.content_object, self.season)
        self.assertEqual(restored.start_date, date(2025, 1, 10))
        self.assertEqual(restored.finish_date, date(2025, 1, 20))
        self.assertEqual(restored.rating, 10)
        self.assertEqual(restored.notes, "Even richer on the second pass.")

    def test_undo_refuses_rewatch_when_target_season_is_gone(self):
        rewatch = Rewatch.objects.create(content_object=self.season, notes="Rewatch pass.")
        token = self.client.delete(f"/api/rewatches/{rewatch.pk}/").data["undo"]
        self.client.delete(f"/api/seasons/{self.season.pk}/")

        res = self.undo(token)
        self.assertEqual(res.status_code, 409)
        self.assertFalse(Rewatch.objects.filter(pk=rewatch.pk).exists())
