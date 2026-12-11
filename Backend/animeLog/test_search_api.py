from rest_framework.test import APITestCase

from .models import AnimeMovie, AnimeSeason, AnimeSeries, EpisodeNote, FavoriteCharacter, Moment, MomentKind
from .services.search import snippet


class SearchAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.show = AnimeSeries.objects.create(title="Frieren", japanese_title="葬送のフリーレン")
        cls.season = AnimeSeason.objects.create(
            series=cls.show, title="Season 1", season_number=1, total_episodes=28,
            notes="Time passes; Himmel stays.",
        )
        cls.himmel = FavoriteCharacter.objects.create(series=cls.show, name="Himmel")
        line = Moment.objects.create(series=cls.show, kind=MomentKind.LINE, text="It's what Himmel would have done.")
        line.characters.add(cls.himmel)
        cls.tagged = Moment.objects.create(series=cls.show, kind=MomentKind.SCENE, text="The statue in the square.")
        cls.tagged.characters.add(cls.himmel)
        EpisodeNote.objects.create(season=cls.season, episode_number=1, note="Himmel's funeral opens the show.")
        AnimeMovie.objects.create(series=cls.show, title="Recap", notes="Nothing about him.")

    def get(self, q):
        return self.client.get("/api/search/", {"q": q}).data

    def test_groups_results(self):
        data = self.get("himmel")
        self.assertEqual([c["name"] for c in data["characters"]], ["Himmel"])
        self.assertEqual(len(data["moments"]), 2)  # by text, and by tagged character
        self.assertEqual({n["type"] for n in data["notes"]}, {"episode", "season"})
        episode = next(n for n in data["notes"] if n["type"] == "episode")
        self.assertEqual(episode["title"], "Season 1 · Ep 1")
        self.assertEqual(episode["series"]["title"], "Frieren")
        self.assertEqual(data["shows"], [])

    def test_shows_match_other_titles(self):
        data = self.get("フリーレン")
        self.assertEqual([s["title"] for s in data["shows"]], ["Frieren"])
        self.assertEqual(data["shows"][0]["subtitle"], "葬送のフリーレン")

    def test_empty_query_returns_empty_groups(self):
        self.assertEqual(self.get("  "), {"q": "", "shows": [], "characters": [], "moments": [], "notes": []})

    def test_limits(self):
        for i in range(8):
            Moment.objects.create(series=self.show, kind=MomentKind.SCENE, text=f"Fern scene {i}")
        self.assertEqual(len(self.get("fern")["moments"]), 6)

    def test_query_count_is_fixed(self):
        with self.assertNumQueries(7):
            self.client.get("/api/search/", {"q": "himmel"})

    def test_snippet_cuts_around_the_match(self):
        text = "a" * 100 + " Himmel " + "b" * 100
        cut = snippet(text, "himmel", radius=10)
        self.assertTrue(cut.startswith("…") and cut.endswith("…"))
        self.assertIn("Himmel", cut)
