from datetime import date, datetime, timezone as dt_timezone

from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework import status
from rest_framework.test import APITestCase

from .models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    AnimeStatus,
    FavoriteCharacter,
    Image,
    Moment,
    MomentKind,
    RankKind,
)
from .services import rankings
from .test_moments import GIF, LOCAL_MEDIA


def _set_created(model, obj, when):
    model.objects.filter(pk=obj.pk).update(created_at=when)


@LOCAL_MEDIA
class RecapAPITests(APITestCase):
    def setUp(self):
        self.y2025 = datetime(2025, 6, 15, 12, 0, tzinfo=dt_timezone.utc)
        self.y2026_early = datetime(2026, 2, 10, 12, 0, tzinfo=dt_timezone.utc)
        self.y2026_mid = datetime(2026, 5, 10, 12, 0, tzinfo=dt_timezone.utc)
        self.y2026_late = datetime(2026, 9, 10, 12, 0, tzinfo=dt_timezone.utc)

        self.cover_frieren = Image.objects.create(file=SimpleUploadedFile("frieren.gif", GIF, content_type="image/gif"))
        self.cover_ping = Image.objects.create(file=SimpleUploadedFile("ping.gif", GIF, content_type="image/gif"))
        self.portrait_himmel = Image.objects.create(file=SimpleUploadedFile("himmel.gif", GIF, content_type="image/gif"))
        self.frame_line = Image.objects.create(file=SimpleUploadedFile("line.gif", GIF, content_type="image/gif"))
        self.frame_scene = Image.objects.create(file=SimpleUploadedFile("scene.gif", GIF, content_type="image/gif"))

        # Series A: Frieren (2026 finished season, score 9, ranked #2 anime)
        self.frieren = AnimeSeries.objects.create(
            title="Frieren",
            japanese_title="葬送のフリーレン",
            cover_image=self.cover_frieren,
        )
        self.frieren_s1 = AnimeSeason.objects.create(
            series=self.frieren,
            title="Season 1",
            season_number=1,
            status=AnimeStatus.COMPLETED,
            progress=12,
            total_episodes=12,
            rating=9,
            finish_date=date(2026, 3, 1),
        )
        self.himmel = FavoriteCharacter.objects.create(
            series=self.frieren,
            name="Himmel",
            why="Kindness remembered.",
            cover_image=self.portrait_himmel,
        )
        self.fern = FavoriteCharacter.objects.create(
            series=self.frieren,
            name="Fern",
            why="Quiet resolve.",
        )

        # Series B: Ping Pong (2026 finished movie, score 10, ranked #1 anime)
        self.ping = AnimeSeries.objects.create(title="Ping Pong", cover_image=self.cover_ping)
        self.ping_movie = AnimeMovie.objects.create(
            series=self.ping,
            title="Ping Pong Film",
            status=AnimeStatus.COMPLETED,
            progress_minutes=100,
            total_minutes=100,
            rating=10,
            finish_date=date(2026, 4, 20),
        )
        self.peco = FavoriteCharacter.objects.create(series=self.ping, name="Peco", why="Hero appears.")

        # Series C: 2025-only data (must NEVER leak into 2026)
        self.mushishi = AnimeSeries.objects.create(title="Mushishi")
        self.mushishi_s1 = AnimeSeason.objects.create(
            series=self.mushishi,
            title="Season 1",
            season_number=1,
            status=AnimeStatus.COMPLETED,
            progress=26,
            total_episodes=26,
            rating=10,
            finish_date=date(2025, 11, 5),
        )
        self.ginko = FavoriteCharacter.objects.create(series=self.mushishi, name="Ginko", why="Observer.")
        self.m_2025_line = Moment.objects.create(
            kind=MomentKind.LINE,
            series=self.mushishi,
            season=self.mushishi_s1,
            text="2025 line.",
            why="Last year.",
        )
        self.m_2025_line.characters.add(self.ginko)
        _set_created(Moment, self.m_2025_line, self.y2025)

        # 2026 Moments:
        # LINE: unranked newer without why/image vs ranked #1 older with image
        self.line_ranked = Moment.objects.create(
            kind=MomentKind.LINE,
            series=self.frieren,
            season=self.frieren_s1,
            episode_number=1,
            text="A mere ten years.",
            why="Perspective.",
        )
        self.line_ranked.characters.add(self.himmel)
        self.line_ranked.image_links.create(image=self.frame_line, position=0)
        _set_created(Moment, self.line_ranked, self.y2026_early)

        self.line_newer = Moment.objects.create(
            kind=MomentKind.LINE,
            series=self.frieren,
            season=self.frieren_s1,
            episode_number=2,
            text="Newer unranked line.",
            why="",
        )
        self.line_newer.characters.add(self.fern)
        _set_created(Moment, self.line_newer, self.y2026_late)

        # SCENE: none ranked -> older with why+image beats newer bare scene
        self.scene_rich = Moment.objects.create(
            kind=MomentKind.SCENE,
            series=self.frieren,
            season=self.frieren_s1,
            episode_number=3,
            text="Sunrise.",
            why="Worth remembering.",
        )
        self.scene_rich.image_links.create(image=self.frame_scene, position=0)
        _set_created(Moment, self.scene_rich, self.y2026_early)

        self.scene_bare = Moment.objects.create(
            kind=MomentKind.SCENE,
            series=self.frieren,
            season=self.frieren_s1,
            episode_number=4,
            text="Bare scene.",
            why="",
        )
        _set_created(Moment, self.scene_bare, self.y2026_late)

        # CHARACTER moments: none ranked, none have why+image -> newest wins
        self.cm_early = Moment.objects.create(
            kind=MomentKind.CHARACTER,
            series=self.ping,
            movie=self.ping_movie,
            text="Early smile.",
            why="",
        )
        self.cm_early.characters.add(self.peco)
        _set_created(Moment, self.cm_early, self.y2026_early)

        self.cm_late = Moment.objects.create(
            kind=MomentKind.CHARACTER,
            series=self.frieren,
            season=self.frieren_s1,
            episode_number=5,
            text="Fern stayed steady.",
            why="",
        )
        self.cm_late.characters.add(self.fern)
        _set_created(Moment, self.cm_late, self.y2026_mid)

        # Rankings:
        # Anime: Ping Pong #1, Frieren #2 (Mushishi 2025 unranked)
        rankings.place(RankKind.ANIME, self.ping)
        rankings.place(RankKind.ANIME, self.frieren)
        # Line: line_ranked #1
        rankings.place(RankKind.LINE, self.line_ranked)
        # Character: Himmel #1 (Fern has 2 moments in 2026, Himmel has 1, so rank wins)
        rankings.place(RankKind.CHARACTER, self.himmel)

    def test_recap_isolates_year_returns_expected_shapes_and_respects_rankings(self):
        res = self.client.get("/api/recap/2026/")
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.data)
        data = res.data
        self.assertEqual(data["year"], 2026)
        self.assertEqual(data["episodes"], 12)
        self.assertEqual(data["minutes"], 12 * 24 + 100)
        self.assertEqual(data["moment_counts"], {"SCENE": 2, "LINE": 2, "CHARACTER": 2})
        self.assertFalse(data["thin"])

        self.assertEqual(data["line"]["id"], self.line_ranked.pk)
        self.assertEqual(data["line"]["image_url"], self.frame_line.url)
        self.assertEqual(
            data["line"]["character"],
            {"id": self.himmel.pk, "name": "Himmel", "image_url": self.portrait_himmel.url},
        )
        self.assertEqual(data["line"]["series"]["japanese_title"], "葬送のフリーレン")

        self.assertEqual(data["scene"]["id"], self.scene_rich.pk)
        self.assertEqual(data["scene"]["image_url"], self.frame_scene.url)
        self.assertIsNone(data["scene"]["character"])

        self.assertEqual(data["character_moment"]["id"], self.cm_late.pk)
        self.assertIsNone(data["character_moment"]["image_url"])

        # Character of the year: ranked Himmel wins over unranked Fern (2 moments)
        self.assertEqual(
            data["character"],
            {
                "id": self.himmel.pk,
                "name": "Himmel",
                "why": "Kindness remembered.",
                "image_url": self.portrait_himmel.url,
                "moment_count": 1,
                "series": {
                    "id": self.frieren.pk,
                    "title": "Frieren",
                    "japanese_title": "葬送のフリーレン",
                    "cover_url": self.cover_frieren.url,
                },
            },
        )

        # Show of the year: Ping Pong (#1) beats Frieren (#2), and 2025 Mushishi is excluded
        self.assertEqual(
            data["show"],
            {
                "id": self.ping.pk,
                "title": "Ping Pong",
                "japanese_title": None,
                "cover_url": self.cover_ping.url,
                "score": 10,
                "finished_release": {
                    "type": "movie",
                    "id": self.ping_movie.pk,
                    "title": "Ping Pong Film",
                    "finish_date": "2026-04-20",
                },
            },
        )

        # 2025 recap contains only 2025 data
        res_2025 = self.client.get("/api/recap/2025/")
        self.assertEqual(res_2025.status_code, 200)
        self.assertEqual(res_2025.data["episodes"], 26)
        self.assertEqual(res_2025.data["minutes"], 26 * 24)
        self.assertEqual(res_2025.data["moment_counts"], {"SCENE": 0, "LINE": 1, "CHARACTER": 0})
        self.assertEqual(res_2025.data["character"]["id"], self.ginko.pk)
        self.assertEqual(res_2025.data["show"]["id"], self.mushishi.pk)

    def test_fallback_paths_when_unranked_and_thin_year(self):
        # Clear all rankings and shrink episodes under 10 for thin=True
        rankings.remove(RankKind.ANIME, self.ping)
        rankings.remove(RankKind.ANIME, self.frieren)
        rankings.remove(RankKind.LINE, self.line_ranked)
        rankings.remove(RankKind.CHARACTER, self.himmel)
        self.frieren_s1.progress = 8
        self.frieren_s1.save(update_fields=["progress"])

        # Add another 2026 finished show tied at score 10 with a later finish date
        orb = AnimeSeries.objects.create(title="Orb")
        orb_s1 = AnimeSeason.objects.create(
            series=orb,
            title="Season 1",
            season_number=1,
            status=AnimeStatus.COMPLETED,
            progress=1,
            total_episodes=1,
            rating=10,
            finish_date=date(2026, 10, 1),
        )

        res = self.client.get("/api/recap/2026/")
        self.assertEqual(res.status_code, 200)
        # 8 + 1 = 9 < 10 -> thin=True
        self.assertEqual(res.data["episodes"], 9)
        self.assertTrue(res.data["thin"])

        # Unranked line: line_ranked has why+image so it still beats line_newer
        self.assertEqual(res.data["line"]["id"], self.line_ranked.pk)

        # Unranked character: Fern has 2 moments vs Himmel (1) and Peco (1)
        self.assertEqual(res.data["character"]["id"], self.fern.pk)
        self.assertEqual(res.data["character"]["moment_count"], 2)

        # Unranked character tie-break: remove Fern's moments -> Himmel vs Peco both have 1; Peco is tied? Wait: cm_early=early, line_ranked=early
        # Give Peco a newer moment in late 2026 so Peco wins tie on newest moment.
        m_peco_late = Moment.objects.create(kind=MomentKind.SCENE, series=self.ping, text="Fly.")
        m_peco_late.characters.add(self.peco)
        _set_created(Moment, m_peco_late, self.y2026_late)
        self.cm_late.delete()
        self.line_newer.delete()
        res_tie = self.client.get("/api/recap/2026/")
        self.assertEqual(res_tie.data["character"]["id"], self.peco.pk)

        # Unranked show: Orb (score 10, finish 2026-10-01) beats Ping Pong (score 10, finish 2026-04-20) and Frieren (score 9)
        self.assertEqual(res_tie.data["show"]["id"], orb.pk)
        self.assertEqual(res_tie.data["show"]["finished_release"]["id"], orb_s1.pk)

    def test_empty_year_and_invalid_years(self):
        empty = self.client.get("/api/recap/2020/")
        self.assertEqual(empty.status_code, status.HTTP_200_OK)
        self.assertEqual(
            empty.data,
            {
                "year": 2020,
                "episodes": 0,
                "minutes": 0,
                "moment_counts": {"SCENE": 0, "LINE": 0, "CHARACTER": 0},
                "thin": True,
                "line": None,
                "scene": None,
                "character_moment": None,
                "character": None,
                "show": None,
            },
        )

        self.assertEqual(self.client.get("/api/recap/1969/").status_code, 400)
        next_plus_two = date.today().year + 2
        self.assertEqual(self.client.get(f"/api/recap/{next_plus_two}/").status_code, 400)

    def test_query_count_stays_constant_with_three_times_the_data(self):
        with self.assertNumQueries(8):
            res_base = self.client.get("/api/recap/2026/")
        self.assertEqual(res_base.status_code, 200)

        # Add 3x more 2026 shows, seasons, movies, characters, moments, images, and rankings
        for i in range(6):
            show = AnimeSeries.objects.create(title=f"Extra {i}", cover_image=self.cover_frieren)
            season = AnimeSeason.objects.create(
                series=show,
                title=f"S{i}",
                season_number=1,
                status=AnimeStatus.COMPLETED,
                progress=12,
                total_episodes=12,
                rating=8,
                finish_date=date(2026, 7, 1),
            )
            AnimeMovie.objects.create(
                series=show,
                title=f"M{i}",
                status=AnimeStatus.COMPLETED,
                progress_minutes=90,
                total_minutes=90,
                rating=7,
                finish_date=date(2026, 7, 2),
            )
            char = FavoriteCharacter.objects.create(
                series=show, name=f"Char {i}", why="Why.", cover_image=self.portrait_himmel
            )
            rankings.place(RankKind.ANIME, show)
            rankings.place(RankKind.CHARACTER, char)
            for kind in (MomentKind.SCENE, MomentKind.LINE, MomentKind.CHARACTER):
                m = Moment.objects.create(
                    kind=kind, series=show, season=season, text=f"{kind} {i}", why="Meaning."
                )
                m.characters.add(char)
                m.image_links.create(image=self.frame_line, position=0)
                _set_created(Moment, m, self.y2026_mid)

        with self.assertNumQueries(8):
            res_scaled = self.client.get("/api/recap/2026/")
        self.assertEqual(res_scaled.status_code, 200)
        self.assertEqual(res_scaled.data["episodes"], 12 + 6 * 12)
