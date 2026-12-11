from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APITestCase

from .models import AnimeSeason, AnimeSeries, FavoriteCharacter, Image, Moment, MomentKind, RankKind
from .services import rankings
from .services.moments import save_moment
from .test_moments import GIF, LOCAL_MEDIA, make_image


def upload(name):
    return SimpleUploadedFile(name, GIF, content_type="image/gif")


@LOCAL_MEDIA
class GalleryAPITests(APITestCase):
    def setUp(self):
        self.show = AnimeSeries.objects.create(title="Steins;Gate")
        self.season = AnimeSeason.objects.create(series=self.show, title="S1", season_number=1, total_episodes=24)
        self.kurisu = FavoriteCharacter.objects.create(series=self.show, name="Kurisu Makise")
        self.other = AnimeSeries.objects.create(title="Frieren")

        self.art = make_image("art.gif")
        self.show.gallery_images.add(self.art)
        self.show.cover_image = self.art  # also the cover: listed once, as series art
        self.show.save()
        self.portrait = make_image("portrait.gif")
        self.kurisu.cover_image = self.portrait
        self.kurisu.save()
        self.scene_shot = make_image("scene.gif")
        scene = Moment(series=self.show, kind=MomentKind.SCENE, text="The microwave.", episode_number=3)
        save_moment(scene, images=[self.scene_shot])
        self.line_shot = make_image("line.gif")
        line = Moment(series=self.show, kind=MomentKind.LINE, text="I'm a mad scientist.")
        save_moment(line, characters=[self.kurisu], images=[self.line_shot])
        self.season.cover_image = make_image("season.gif")
        self.season.save()
        self.elsewhere = make_image("frieren.gif")
        self.other.gallery_images.add(self.elsewhere)

    def ids(self, res):
        return {item["id"] for item in res.data["results"]}

    def test_gallery_lists_every_image_once_with_its_source(self):
        res = self.client.get(f"/api/gallery/?series={self.show.pk}")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["counts"], {"all": 5, "series": 2, "scene": 1, "line": 1, "character": 1})
        by_id = {item["id"]: item for item in res.data["results"]}
        self.assertEqual(by_id[self.scene_shot.pk]["moment"]["episode_number"], 3)
        self.assertEqual(by_id[self.portrait.pk]["role"], "portrait")
        self.assertEqual(by_id[self.portrait.pk]["character"]["name"], "Kurisu Makise")
        self.assertEqual(by_id[self.art.pk]["series"]["title"], "Steins;Gate")
        self.assertNotIn(self.elsewhere.pk, by_id)

    def test_all_shows_and_source_filter(self):
        res = self.client.get("/api/gallery/")
        self.assertEqual(res.data["counts"]["all"], 6)
        res = self.client.get("/api/gallery/?source=line")
        self.assertEqual(self.ids(res), {self.line_shot.pk})
        self.assertEqual(self.client.get("/api/gallery/?source=books").status_code, 400)
        self.assertEqual(self.client.get("/api/gallery/?series=999").status_code, 404)

    def test_series_gallery_action_and_limit(self):
        res = self.client.get(f"/api/series/{self.show.pk}/gallery/?limit=2")
        self.assertEqual(len(res.data["results"]), 2)
        self.assertEqual(res.data["counts"]["all"], 5)

    def test_upload_to_a_show(self):
        res = self.client.post(
            "/api/gallery/", {"files": [upload("a.gif"), upload("b.gif")], "series": self.other.pk}, format="multipart"
        )
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual([item["title"] for item in res.data["results"]], ["a", "b"])
        self.assertEqual(self.other.gallery_images.count(), 3)

    def test_upload_to_a_character(self):
        res = self.client.post(
            "/api/gallery/", {"files": [upload("k.gif")], "character": self.kurisu.pk}, format="multipart"
        )
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["results"][0]["character"]["id"], self.kurisu.pk)
        self.assertEqual(self.kurisu.images.count(), 1)
        self.assertEqual(self.show.gallery_images.count(), 1)

    def test_upload_checks(self):
        res = self.client.post("/api/gallery/", {"files": [upload("a.gif")]}, format="multipart")
        self.assertEqual(res.status_code, 400)
        self.assertIn("series", res.data)
        res = self.client.post(
            "/api/gallery/",
            {"files": [upload("a.gif")], "series": self.other.pk, "character": self.kurisu.pk},
            format="multipart",
        )
        self.assertIn("character", res.data)
        bad = SimpleUploadedFile("notes.txt", b"hello", content_type="text/plain")
        res = self.client.post("/api/gallery/", {"files": [bad], "series": self.show.pk}, format="multipart")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(Image.objects.filter(title="notes").count(), 0)

    def test_series_images_action(self):
        res = self.client.post(f"/api/series/{self.other.pk}/images/", {"files": [upload("c.gif")]}, format="multipart")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(self.other.gallery_images.count(), 2)

    def test_query_count_is_fixed(self):
        with self.assertNumQueries(8):
            self.client.get("/api/gallery/")
        for i in range(4):
            self.show.gallery_images.add(make_image(f"more{i}.gif"))
            FavoriteCharacter.objects.create(series=self.show, name=f"C{i}", cover_image=make_image(f"p{i}.gif"))
        with self.assertNumQueries(8):
            self.client.get("/api/gallery/")


@LOCAL_MEDIA
class CharacterPageAPITests(APITestCase):
    def setUp(self):
        self.show = AnimeSeries.objects.create(title="Steins;Gate")
        self.okabe = FavoriteCharacter.objects.create(series=self.show, name="Rintaro Okabe")
        self.mayuri = FavoriteCharacter.objects.create(series=self.show, name="Mayuri Shiina")
        self.line = Moment.objects.create(series=self.show, kind=MomentKind.LINE, text="El Psy Kongroo.")
        self.line.characters.add(self.okabe)
        self.scene = Moment.objects.create(series=self.show, kind=MomentKind.SCENE, text="Okabe runs back to the lab.")
        Moment.objects.create(series=self.show, kind=MomentKind.SCENE, text="Mayuri's watch.")
        other = AnimeSeries.objects.create(title="Other")
        Moment.objects.create(series=other, kind=MomentKind.SCENE, text="A different Okabe.")
        rankings.place(RankKind.CHARACTER, self.mayuri)
        rankings.place(RankKind.CHARACTER, self.okabe)
        rankings.place(RankKind.SCENE, self.scene)

    def test_moments_include_tagged_and_scenes_that_name_them(self):
        res = self.client.get(f"/api/characters/{self.okabe.pk}/moments/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual({m["id"] for m in res.data}, {self.line.pk, self.scene.pk})
        res = self.client.get(f"/api/characters/{self.okabe.pk}/moments/?kind=line")
        self.assertEqual([m["id"] for m in res.data], [self.line.pk])

    def test_overview_has_rank_counts_and_best_moments_first(self):
        res = self.client.get(f"/api/characters/{self.okabe.pk}/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["name"], "Rintaro Okabe")
        self.assertEqual(res.data["rank"], 2)
        self.assertEqual(res.data["counts"]["moments"], 2)
        self.assertEqual(res.data["counts"]["lines"], 1)
        # The ranked scene comes before the unranked line.
        self.assertEqual(res.data["best_moments"][0]["id"], self.scene.pk)
        self.assertEqual(res.data["gallery_preview"], [])

    def test_character_gallery(self):
        self.okabe.images.add(make_image("okabe.gif"))
        shot = make_image("line.gif")
        save_moment(self.line, images=[shot])
        res = self.client.get(f"/api/characters/{self.okabe.pk}/gallery/")
        self.assertEqual(res.data["counts"]["all"], 2)
        self.assertEqual(res.data["counts"]["line"], 1)

    def test_list_endpoint_is_unchanged(self):
        res = self.client.get("/api/characters/")
        self.assertNotIn("counts", res.data[0])
