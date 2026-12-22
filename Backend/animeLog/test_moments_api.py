from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework import status
from rest_framework.test import APITestCase

from .models import AnimeSeason, AnimeSeries, FavoriteCharacter, Image, Moment, MomentKind, RankKind
from .services import rankings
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
