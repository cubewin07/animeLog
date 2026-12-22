from rest_framework.test import APITestCase

from .models import AnimeSeries, FavoriteCharacter, Genre, Moment, MomentKind, RankKind, RankList
from .services import rankings


class RankingAPITests(APITestCase):
    def setUp(self):
        self.action = Genre.objects.create(name="Action")
        self.a = AnimeSeries.objects.create(title="Alpha")
        self.b = AnimeSeries.objects.create(title="Bravo")
        self.c = AnimeSeries.objects.create(title="Charlie")
        self.a.genres.add(self.action)
        self.c.genres.add(self.action)

    def ref(self, obj, type_="series"):
        return {"type": type_, "id": obj.pk}

    def titles(self, res):
        return [e["target"]["title"] for e in res.data["entries"]]

    def place(self, obj, **extra):
        return self.client.post("/api/rankings/anime/place/", {"target": self.ref(obj), **extra}, format="json")

    def test_overview_lists_every_kind(self):
        res = self.client.get("/api/rankings/")
        self.assertEqual([k["slug"] for k in res.data], ["anime", "scene", "line", "character-moment", "character"])
        self.assertEqual(res.data[0]["unranked"], 3)

    def test_place_at_the_bottom_then_before_and_after(self):
        self.place(self.a)
        self.place(self.b, before=self.ref(self.a))
        res = self.place(self.c, after=self.ref(self.b))
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(self.titles(res), ["Bravo", "Charlie", "Alpha"])
        self.assertEqual([e["rank"] for e in res.data["entries"]], [1, 2, 3])
        self.assertEqual(res.data["unranked"], [])

    def test_unknown_kind_is_404(self):
        self.assertEqual(self.client.get("/api/rankings/books/").status_code, 404)

    def test_genre_view_and_place_by_index_follow_all_time(self):
        for show in (self.a, self.b):
            self.place(show)
        res = self.client.get(f"/api/rankings/anime/?genre={self.action.pk}")
        self.assertEqual(self.titles(res), ["Alpha"])
        self.assertEqual([u["title"] for u in res.data["unranked"]], ["Charlie"])
        # Slot 0 in Action puts Charlie above Alpha all-time.
        res = self.place(self.c, index=0, genre=self.action.pk)
        self.assertEqual(self.titles(res), ["Charlie", "Alpha"])
        self.assertEqual([e["rank"] for e in res.data["entries"]], [1, 2])
        all_time = self.client.get("/api/rankings/anime/")
        self.assertEqual(self.titles(all_time), ["Charlie", "Alpha", "Bravo"])

    def test_move_and_remove(self):
        for show in (self.a, self.b, self.c):
            self.place(show)
        res = self.client.post("/api/rankings/anime/move/", {"target": self.ref(self.c), "step": -1}, format="json")
        self.assertEqual(self.titles(res), ["Alpha", "Charlie", "Bravo"])
        res = self.client.post("/api/rankings/anime/remove/", {"target": self.ref(self.a)}, format="json")
        self.assertEqual(self.titles(res), ["Charlie", "Bravo"])
        self.assertEqual([e["rank"] for e in res.data["entries"]], [1, 2])

    def test_bad_step_and_bad_target(self):
        res = self.client.post("/api/rankings/anime/move/", {"target": self.ref(self.a), "step": 2}, format="json")
        self.assertEqual(res.status_code, 400)
        res = self.place(self.a, before={"type": "planet", "id": 1})
        self.assertEqual(res.status_code, 400)
        res = self.client.post("/api/rankings/anime/place/", {"target": {"type": "series", "id": 999}}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_a_line_cannot_go_into_the_scene_ranking(self):
        line = Moment.objects.create(series=self.a, kind=MomentKind.LINE, text="Hi.")
        res = self.client.post("/api/rankings/scene/place/", {"target": {"type": "moment", "id": line.pk}}, format="json")
        self.assertEqual(res.status_code, 400)
        res = self.client.post("/api/rankings/line/place/", {"target": {"type": "moment", "id": line.pk}}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        target = res.data["entries"][0]["target"]
        self.assertEqual((target["title"], target["subtitle"]), ("Hi.", "Alpha"))

    def test_character_ranking_and_show_slice(self):
        fern = FavoriteCharacter.objects.create(series=self.a, name="Fern")
        FavoriteCharacter.objects.create(series=self.b, name="Okabe")
        url = "/api/rankings/character/"
        self.client.post(f"{url}place/", {"target": {"type": "character", "id": fern.pk}}, format="json")
        res = self.client.get(f"{url}?series={self.a.pk}")
        self.assertEqual(self.titles(res), ["Fern"])
        self.assertEqual(res.data["unranked"], [])

    def test_list_view_and_placing_into_a_list(self):
        comfort = RankList.objects.create(name="Comfort", kind=RankKind.ANIME)
        for show in (self.a, self.b):
            self.place(show)
        rankings.add_to_list(comfort, self.b)
        res = self.client.get(f"/api/rankings/anime/?list={comfort.pk}")
        self.assertEqual(self.titles(res), ["Bravo"])
        self.assertEqual(res.data["lists"], [{"id": comfort.pk, "name": "Comfort"}])
        res = self.place(self.c, index=0, list=comfort.pk)
        self.assertEqual(self.titles(res), ["Charlie", "Bravo"])

    def test_list_of_another_kind_is_rejected(self):
        lines = RankList.objects.create(name="Quotes", kind=RankKind.LINE)
        res = self.client.get(f"/api/rankings/anime/?list={lines.pk}")
        self.assertEqual(res.status_code, 400)

    def test_query_count_does_not_grow_with_entries(self):
        for show in (self.a, self.b, self.c):
            self.place(show)
        with self.assertNumQueries(4):
            self.client.get("/api/rankings/anime/")
        extra = [AnimeSeries.objects.create(title=f"S{i}") for i in range(5)]
        for show in extra:
            self.place(show)
        with self.assertNumQueries(4):
            self.client.get("/api/rankings/anime/")


class RankListAPITests(APITestCase):
    def setUp(self):
        self.show = AnimeSeries.objects.create(title="Frieren")

    def test_create_with_a_slug_kind_and_reject_duplicates(self):
        res = self.client.post("/api/rank-lists/", {"name": "Comfort", "kind": "anime"}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual((res.data["kind"], res.data["kind_slug"], res.data["item_count"]), ("ANIME", "anime", 0))
        res = self.client.post("/api/rank-lists/", {"name": "comfort", "kind": "anime"}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(
            self.client.post("/api/rank-lists/", {"name": "Comfort", "kind": "line"}, format="json").status_code, 201
        )

    def test_add_and_remove_items(self):
        rl = RankList.objects.create(name="Comfort", kind=RankKind.ANIME)
        url = f"/api/rank-lists/{rl.pk}/items/"
        res = self.client.post(url, {"target": {"type": "series", "id": self.show.pk}}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["item_count"], 1)
        res = self.client.delete(f"{url}?type=series&id={self.show.pk}")
        self.assertEqual(res.data["item_count"], 0)

    def test_wrong_item_type_for_the_list(self):
        rl = RankList.objects.create(name="Leaders", kind=RankKind.CHARACTER)
        res = self.client.post(
            f"/api/rank-lists/{rl.pk}/items/", {"target": {"type": "series", "id": self.show.pk}}, format="json"
        )
        self.assertEqual(res.status_code, 400)

    def test_filter_by_kind(self):
        RankList.objects.create(name="Comfort", kind=RankKind.ANIME)
        RankList.objects.create(name="Leaders", kind=RankKind.CHARACTER)
        res = self.client.get("/api/rank-lists/?kind=character")
        self.assertEqual([r["name"] for r in res.data], ["Leaders"])
