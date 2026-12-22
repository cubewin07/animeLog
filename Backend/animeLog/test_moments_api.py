import json
from datetime import timedelta
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import (
    AnimeSeason,
    AnimeSeries,
    ClientToken,
    DeletedBatch,
    FavoriteCharacter,
    Folder,
    Image,
    Moment,
    MomentKind,
    RankKind,
)
from .services import rankings, undo
from .test_moments import GIF, LOCAL_MEDIA


@LOCAL_MEDIA
class MomentAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.series = AnimeSeries.objects.create(title="Steins;Gate")
        cls.season = AnimeSeason.objects.create(series=cls.series, title="Season 1", season_number=1, total_episodes=24)
        cls.okabe = FavoriteCharacter.objects.create(series=cls.series, name="Rintaro Okabe")
        cls.other = AnimeSeries.objects.create(title="Frieren")
        cls.himmel = FavoriteCharacter.objects.create(series=cls.other, name="Himmel")

    def image(self, name):
        return Image.objects.create(file=SimpleUploadedFile(name, GIF, content_type="image/gif"))

    def post(self, **data):
        base = {"kind": "line", "series": self.series.pk, "season": self.season.pk, "episode_number": 12, "text": "El Psy Kongroo."}
        base.update(data)
        return self.client.post("/api/moments/", base, format="json")

    def test_create_line_with_known_and_new_characters(self):
        res = self.post(character_ids=[self.okabe.pk], character_names=["Okabe", "Mayuri"])
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["kind"], "LINE")
        names = sorted(c["name"] for c in res.data["characters"])
        # "Okabe" matches Rintaro Okabe; Mayuri is new and created for this show.
        self.assertEqual(names, ["Mayuri", "Rintaro Okabe"])
        self.assertTrue(FavoriteCharacter.objects.filter(series=self.series, name="Mayuri").exists())

    def test_images_come_back_in_the_given_order(self):
        a, b, c = self.image("a.gif"), self.image("b.gif"), self.image("c.gif")
        res = self.post(image_ids=[c.pk, a.pk, b.pk])
        self.assertEqual([i["id"] for i in res.data["images"]], [c.pk, a.pk, b.pk])
        res = self.client.patch(f"/api/moments/{res.data['id']}/", {"image_ids": [b.pk, c.pk]}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual([i["id"] for i in res.data["images"]], [b.pk, c.pk])
        self.assertTrue(res.data["images"][0]["url"])

    def test_rejects_characters_from_another_show(self):
        res = self.post(character_ids=[self.himmel.pk])
        self.assertEqual(res.status_code, 400)
        self.assertIn("character_ids", res.data)

    def test_rejects_episode_past_season_total(self):
        res = self.post(episode_number=25)
        self.assertEqual(res.status_code, 400)
        self.assertIn("episode_number", res.data)

    def test_rejects_unknown_kind_and_blank_text(self):
        self.assertEqual(self.post(kind="quote").status_code, 400)
        self.assertEqual(self.post(text="  ").status_code, 400)

    def test_client_id_makes_create_idempotent(self):
        first = self.post(client_id="ext-42")
        second = self.post(client_id="ext-42", text="Different text")
        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(second.data["id"], first.data["id"])
        self.assertEqual(Moment.objects.count(), 1)

    def test_filters(self):
        self.post(kind="scene", text="Okabe relives the same summer", character_ids=[self.okabe.pk])
        self.post(kind="line", text="El Psy Kongroo.")
        self.client.post("/api/moments/", {"kind": "scene", "series": self.other.pk, "text": "Funeral"}, format="json")
        self.assertEqual(len(self.client.get("/api/moments/?kind=scene").data), 2)
        self.assertEqual(len(self.client.get(f"/api/moments/?series={self.series.pk}").data), 2)
        self.assertEqual(len(self.client.get(f"/api/moments/?character={self.okabe.pk}").data), 1)
        self.assertEqual(len(self.client.get("/api/moments/?q=kongroo").data), 1)
        self.assertEqual(len(self.client.get("/api/moments/?q=okabe").data), 1)

    def test_rank_is_reported_and_kind_change_unranks(self):
        res = self.post()
        moment = Moment.objects.get(pk=res.data["id"])
        rankings.place(RankKind.LINE, moment)
        self.assertEqual(self.client.get(f"/api/moments/{moment.pk}/").data["rank"], 1)
        res = self.client.patch(f"/api/moments/{moment.pk}/", {"kind": "scene"}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertIsNone(res.data["rank"])
        self.assertEqual(rankings.ranked(RankKind.LINE), [])

    def test_delete(self):
        res = self.post()
        self.assertEqual(self.client.delete(f"/api/moments/{res.data['id']}/").status_code, 200)
        self.assertFalse(Moment.objects.exists())

    def test_list_query_count_is_flat(self):
        self.okabe.cover_image = self.image("portrait.gif")
        self.okabe.save()
        for i in range(5):
            self.post(text=f"Line {i}", character_ids=[self.okabe.pk], image_ids=[self.image(f"{i}.gif").pk])
        # moments, characters, portraits, image links, images, ranks
        with self.assertNumQueries(6):
            res = self.client.get("/api/moments/")
        self.assertEqual(len(res.data), 5)
        self.assertEqual(MomentKind.LINE, res.data[0]["kind"])

    def test_image_files_upload_in_moments_folder_after_image_ids_and_idempotent(self):
        existing = self.image("existing.gif")
        upload1 = SimpleUploadedFile("frame1.gif", GIF, content_type="image/gif")
        upload2 = SimpleUploadedFile("frame2.gif", GIF, content_type="image/gif")
        source_meta = {"provider": "anikoto", "detected_episode": 5}
        res = self.client.post(
            "/api/moments/",
            {
                "kind": "line",
                "series": self.series.pk,
                "season": self.season.pk,
                "episode_number": 5,
                "text": "Captured with frames.",
                "character_names": ["Mayuri"],
                "source": "EXTENSION",
                "source_meta": json.dumps(source_meta),
                "client_id": "ext-img-1",
                "image_ids": [existing.pk],
                "image_files": [upload1, upload2],
            },
            format="multipart",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(len(res.data["images"]), 3)
        self.assertEqual(res.data["images"][0]["id"], existing.pk)
        self.assertEqual([c["name"] for c in res.data["characters"]], ["Mayuri"])
        self.assertEqual(res.data["source_meta"], source_meta)
        moments_folder = Folder.objects.get(name="Moments", parent=None)
        uploaded_ids = [res.data["images"][1]["id"], res.data["images"][2]["id"]]
        self.assertEqual(Image.objects.filter(pk__in=uploaded_ids, folder=moments_folder).count(), 2)

        # Repeated client_id returns 200 without uploading or creating new Image rows.
        before_count = Image.objects.count()
        retry = self.client.post(
            "/api/moments/",
            {
                "kind": "line",
                "series": self.series.pk,
                "text": "Duplicate retry",
                "client_id": "ext-img-1",
                "image_files": [SimpleUploadedFile("retry.gif", GIF, content_type="image/gif")],
            },
            format="multipart",
        )
        self.assertEqual(retry.status_code, status.HTTP_200_OK)
        self.assertEqual(retry.data["id"], res.data["id"])
        self.assertEqual(Image.objects.count(), before_count)

    def test_invalid_moment_with_image_files_does_not_upload(self):
        before_count = Image.objects.count()
        res = self.client.post(
            "/api/moments/",
            {
                "kind": "scene",
                "series": self.series.pk,
                "season": self.season.pk,
                "episode_number": 999,
                "text": "Episode past season total.",
                "image_files": [SimpleUploadedFile("orphan.gif", GIF, content_type="image/gif")],
            },
            format="multipart",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("episode_number", res.data)
        self.assertEqual(Image.objects.count(), before_count)

    @override_settings(
        API_REQUIRE_AUTH=True,
        CLOUDINARY_STORAGE={"CLOUD_NAME": "demo-cloud", "API_KEY": "key123", "API_SECRET": "top-secret"},
    )
    def test_clip_prefix_validation_signed_upload_and_delete_cleanup(self):
        _, read_only = ClientToken.create_token("Read only", scopes=["read"])
        _, writer = ClientToken.create_token("Writer", scopes=["read", "moments:write"])
        read_auth = {"HTTP_AUTHORIZATION": f"Token {read_only}"}
        write_auth = {"HTTP_AUTHORIZATION": f"Token {writer}"}

        bad = self.client.post(
            "/api/moments/",
            {"kind": "line", "series": self.series.pk, "text": "Bad folder", "clip_public_id": "other_folder/clip1"},
            format="json",
            **write_auth,
        )
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("clip_public_id", bad.data)

        traversal = self.client.post(
            "/api/moments/",
            {
                "kind": "line",
                "series": self.series.pk,
                "text": "Traversal",
                "clip_public_id": "anime_log/clips/../escape",
            },
            format="json",
            **write_auth,
        )
        self.assertEqual(traversal.status_code, status.HTTP_400_BAD_REQUEST)

        created = self.client.post(
            "/api/moments/",
            {
                "kind": "line",
                "series": self.series.pk,
                "season": self.season.pk,
                "episode_number": 12,
                "text": "El Psy Kongroo.",
                "clip_public_id": "anime_log/clips/frieren-ep5",
                "clip_bytes": 1234567,
                "clip_duration_seconds": 18.5,
            },
            format="json",
            **write_auth,
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.assertEqual(
            created.data["clip_url"],
            "https://res.cloudinary.com/demo-cloud/video/upload/anime_log/clips/frieren-ep5.webm",
        )

        # clip-upload enforces moments:write scope.
        denied = self.client.post("/api/moments/clip-upload/", **read_auth)
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

        with patch("cloudinary.utils.api_sign_request", return_value="signed-hex") as sign_mock:
            sig = self.client.post("/api/moments/clip-upload/", **write_auth)
        self.assertEqual(sig.status_code, status.HTTP_200_OK, sig.data)
        self.assertEqual(sig.data["folder"], "anime_log/clips")
        self.assertEqual(sig.data["signature"], "signed-hex")
        self.assertEqual(sig.data["cloud_name"], "demo-cloud")
        self.assertNotIn("api_secret", sig.data)
        self.assertNotIn("top-secret", str(sig.data))
        sign_mock.assert_called_once()

        # Hard delete calls Cloudinary destroy.
        moment = Moment.objects.get(pk=created.data["id"])
        with patch("cloudinary.uploader.destroy") as destroy_mock, self.captureOnCommitCallbacks(execute=True):
            moment.delete()
        destroy_mock.assert_called_once()
        self.assertEqual(destroy_mock.call_args.args[0], "anime_log/clips/frieren-ep5")
        self.assertEqual(destroy_mock.call_args.kwargs["resource_type"], "video")

        # Undoable delete keeps the clip until the undo batch expires and is pruned.
        created2 = self.client.post(
            "/api/moments/",
            {
                "kind": "line",
                "series": self.series.pk,
                "season": self.season.pk,
                "episode_number": 12,
                "text": "Undo clip test.",
                "clip_public_id": "anime_log/clips/undo-test",
            },
            format="json",
            **write_auth,
        )
        with patch("cloudinary.uploader.destroy") as destroy_mock, self.captureOnCommitCallbacks(execute=True):
            del_res = self.client.delete(f"/api/moments/{created2.data['id']}/", **write_auth)
            self.assertEqual(del_res.status_code, status.HTTP_200_OK)
            destroy_mock.assert_not_called()

            DeletedBatch.objects.filter(token=del_res.data["undo"]).update(
                created_at=timezone.now() - timedelta(hours=2)
            )
            undo._prune()
        destroy_mock.assert_called_once()
        self.assertEqual(destroy_mock.call_args.args[0], "anime_log/clips/undo-test")

    def test_cloudinary_being_down_does_not_stop_a_delete(self):
        old = Moment.objects.create(kind="SCENE", series=self.series, text="Old", clip_public_id="anime_log/clips/old")
        new = Moment.objects.create(kind="SCENE", series=self.series, text="New")
        token = undo.delete_with_undo([old], "Old")
        DeletedBatch.objects.filter(token=token).update(created_at=timezone.now() - timedelta(hours=2))
        with (
            override_settings(CLOUDINARY_STORAGE={"CLOUD_NAME": "c", "API_KEY": "k", "API_SECRET": "s"}),
            patch("cloudinary.uploader.destroy", side_effect=OSError("no network")) as destroy,
            self.assertLogs("animeLog.services.clips", "WARNING"),
            self.captureOnCommitCallbacks(execute=True) as after_commit,
        ):
            response = self.client.delete(f"/api/moments/{new.pk}/")
            destroy.assert_not_called()  # not before the delete is saved
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(after_commit), 1)
        self.assertFalse(Moment.objects.exists())

    def test_the_same_moment_sent_twice_at_once_is_one_moment(self):
        payload = {"kind": "scene", "series": self.series.pk, "text": "Once.", "client_id": "same-id"}
        first = self.client.post("/api/moments/", payload, format="json")
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        # The second request looked before the first had saved.
        from .views_moments import MomentViewSet

        look, looks = MomentViewSet._sent_before, []

        def too_early(view, client_id):
            looks.append(client_id)
            return None if len(looks) == 1 else look(view, client_id)

        with patch.object(MomentViewSet, "_sent_before", too_early):
            second = self.client.post("/api/moments/", payload, format="json")
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(second.data["id"], first.data["id"])
