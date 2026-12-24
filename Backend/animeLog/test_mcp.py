from datetime import timedelta
import json
from asgiref.sync import sync_to_async
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from animeLog.models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    AnimeStatus,
    DeletedBatch,
    EpisodeNote,
    FavoriteCharacter,
    Genre,
    Moment,
    MomentKind,
    RankKind,
    RankList,
    Rewatch,
    Studio,
)
from animeLog.mcp import moment_tools, tools, resources, prompts
from animeLog.mcp.server import mcp_server


class MCPToolsTestCase(TestCase):
    async def test_log_anime_series_and_initial_season(self):
        result = await tools.log_anime_series(
            title="Sousou no Frieren",
            japanese_title="葬送のフリーレン",
            romaji_title="Frieren: Beyond Journey's End",
            genres=["Fantasy", "Adventure", "Drama"],
            initial_season_title="Season 1",
            initial_season_episodes=28,
            initial_season_status="WATCHING",
            initial_season_rating=10,
            initial_season_notes="A masterpiece on time, memory, and appreciating human connections.",
            studios=["Madhouse"],
        )

        self.assertTrue(result["success"])
        series = await AnimeSeries.objects.aget(pk=result["series_id"])
        self.assertEqual(series.title, "Sousou no Frieren")
        
        season = await AnimeSeason.objects.aget(pk=result["season_id"])
        self.assertEqual(season.title, "Season 1")
        self.assertEqual(season.status, AnimeStatus.WATCHING)
        self.assertEqual(season.total_episodes, 28)
        self.assertEqual(season.rating, 10)

        # Check genres & studios created and linked
        genre_count = await series.genres.acount()
        self.assertEqual(genre_count, 3)
        studio_count = await season.studios.acount()
        self.assertEqual(studio_count, 1)

    async def test_add_anime_season_and_movie(self):
        series_res = await tools.log_anime_series(title="Demon Slayer")
        series_id = series_res["series_id"]

        # Add Season 2
        s2_res = await tools.add_anime_season(
            series_id=series_id,
            title="Entertainment District Arc",
            season_number=2,
            total_episodes=11,
            notes="Flashy animations and emotional brother-sister bonds.",
        )
        self.assertTrue(s2_res["success"])
        s2 = await AnimeSeason.objects.aget(pk=s2_res["season_id"])
        self.assertEqual(s2.season_number, 2)

        # Add Movie
        movie_res = await tools.add_anime_movie(
            series_id=series_id,
            title="Mugen Train",
            total_minutes=117,
            progress_minutes=117,
            status="COMPLETED",
            rating=9,
            notes="Set your heart ablaze. Rengoku's determination.",
        )
        self.assertTrue(movie_res["success"])
        movie = await AnimeMovie.objects.aget(pk=movie_res["movie_id"])
        self.assertEqual(movie.title, "Mugen Train")
        self.assertEqual(movie.status, AnimeStatus.COMPLETED)

    async def test_season_and_movie_edits_that_break_a_rule_answer_with_an_error(self):
        series = await AnimeSeries.objects.acreate(title="Frieren")
        first = await tools.add_anime_season(series_id=series.id, title="Season 1", season_number=1, total_episodes=28)
        movie = await tools.add_anime_movie(series_id=series.id, title="Film", total_minutes=90)
        answers = [
            await tools.add_anime_season(series_id=series.id, title="Again", season_number=1),
            await tools.update_anime_season(season_id=first["season_id"], rating=11),
            await tools.update_anime_season(season_id=first["season_id"], finish_date="last week"),
            await tools.add_anime_movie(series_id=series.id, title="Film 2", rating=0),
            await tools.update_anime_movie(movie_id=movie["movie_id"], progress_minutes=91),
        ]
        for answer in answers:
            self.assertFalse(answer["success"])
            self.assertTrue(answer["error"])
        season = await AnimeSeason.objects.aget(series=series)
        self.assertIsNone(season.rating)
        self.assertEqual(await AnimeMovie.objects.filter(series=series).acount(), 1)

    async def test_update_anime_progress_auto_completion(self):
        series_res = await tools.log_anime_series(
            title="Bocchi the Rock!",
            initial_season_episodes=12,
            initial_season_status="PLAN_TO_WATCH",
        )
        season_id = series_res["season_id"]

        # Progress from 0 to 6 -> should automatically become WATCHING
        up1 = await tools.update_anime_progress("season", season_id, progress=6)
        self.assertTrue(up1["success"])
        self.assertEqual(up1["status"], AnimeStatus.WATCHING)

        # Progress from 6 to 12 -> should automatically become COMPLETED
        up2 = await tools.update_anime_progress("season", season_id, progress=12, rating=10, notes="Relatable introversion and passion for music.")
        self.assertTrue(up2["success"])
        self.assertEqual(up2["status"], AnimeStatus.COMPLETED)
        
        season = await AnimeSeason.objects.aget(pk=season_id)
        self.assertEqual(season.status, AnimeStatus.COMPLETED)
        self.assertIsNotNone(season.finish_date)
        self.assertEqual(season.rating, 10)

    async def test_add_episode_note(self):
        series_res = await tools.log_anime_series(title="Violet Evergarden", initial_season_episodes=13)
        season_id = series_res["season_id"]

        ep_res = await tools.add_episode_note(
            season_id=season_id,
            episode_number=10,
            episode_title="Loved Ones Will Always Watch Over You",
            note="Anne's mother's letters written for the next 50 years. Pure catharsis.",
            rating=10,
        )
        self.assertTrue(ep_res["success"])

        note = await EpisodeNote.objects.aget(pk=ep_res["episode_note_id"])
        self.assertEqual(note.episode_number, 10)
        self.assertEqual(note.rating, 10)

    async def test_favorite_character_and_rewatch(self):
        series_res = await tools.log_anime_series(title="Gurren Lagann")
        series_id = series_res["series_id"]

        # Favorite Character
        char_res = await tools.add_favorite_character(
            series_id=series_id,
            name="Kamina",
            why="Believe in the you that believes in yourself. Unwavering faith in brothers.",
        )
        self.assertTrue(char_res["success"])
        char = await FavoriteCharacter.objects.aget(pk=char_res["character_id"])
        self.assertEqual(char.name, "Kamina")

        # Rewatch
        rewatch_res = await tools.log_rewatch(
            target_type="series",
            target_id=series_id,
            rating=10,
            notes="Rewatching the finale reminds me to keep moving forward no matter the odds.",
        )
        self.assertTrue(rewatch_res["success"])
        rewatch = await Rewatch.objects.aget(pk=rewatch_res["rewatch_id"])
        self.assertEqual(rewatch.rating, 10)

    async def test_search_journal_and_overview(self):
        await tools.log_anime_series(
            title="Steins;Gate",
            initial_season_notes="El Psy Kongroo. The weight of time travel and sacrifice.",
            genres=["Sci-Fi", "Thriller"],
        )

        # Search across all
        results = await tools.search_journal("sacrifice")
        self.assertGreaterEqual(len(results), 1)
        self.assertEqual(results[0]["title"], "Steins;Gate")

        # Books are gone (D5): the search no longer knows the type
        self.assertEqual(await tools.search_journal("Ishiguro", media_type="books"), [])

        # Overview stats
        overview = await tools.get_journal_overview()
        self.assertIn("stats", overview)
        self.assertGreaterEqual(overview["stats"]["total_lessons_count"], 1)
        self.assertNotIn("active_reading_count", overview["stats"])

    async def test_get_journal_and_lessons_resource(self):
        from animeLog.services.journal import JOURNAL_KINDS

        s1 = await tools.log_anime_series(
            title="Frieren",
            initial_season_episodes=28,
            initial_season_notes="Time feels different when you slow down.",
        )
        series_id = s1["series_id"]
        season_id = s1["season_id"]
        await tools.add_episode_note(
            season_id=season_id,
            episode_number=1,
            note="The journey begins after the quest ends.",
            rating=9,
        )
        await moment_tools.add_moment(
            series_id=series_id,
            kind="line",
            text="It was a mere ten years.",
            why="Perspective on fleeting human lives.",
            season_id=season_id,
            episode_number=1,
        )
        await tools.add_favorite_character(
            series_id=series_id,
            name="Himmel",
            why="Kindness remembered outlives a hero.",
        )
        await tools.log_rewatch(
            target_type="season",
            target_id=season_id,
            rating=10,
            notes="Second pass reveals quiet foreshadowing.",
        )

        # Extra show to test series_id filter and paging.
        s2 = await tools.log_anime_series(
            title="Mushishi",
            initial_season_notes="Quiet coexistence with nature.",
        )

        # All five kinds come back.
        all_feed = await tools.get_journal()
        self.assertTrue(all_feed["success"], all_feed)
        self.assertEqual(all_feed["count"], 6)
        self.assertFalse(all_feed["has_more"])
        self.assertEqual(
            {entry["kind"] for entry in all_feed["results"]},
            set(JOURNAL_KINDS),
        )

        # Kind filter (single and comma-separated) and invalid kind rejection.
        ep_only = await tools.get_journal(kind="episode")
        self.assertTrue(ep_only["success"])
        self.assertEqual([e["kind"] for e in ep_only["results"]], ["episode"])

        combo = await tools.get_journal(kind="moment, character")
        self.assertTrue(combo["success"])
        self.assertEqual({e["kind"] for e in combo["results"]}, {"moment", "character"})

        bad_kind = await tools.get_journal(kind="episode,bogus")
        self.assertFalse(bad_kind["success"])
        for valid in JOURNAL_KINDS:
            self.assertIn(valid, bad_kind["error"])

        # Query and series_id filters.
        q_res = await tools.get_journal(q="fleeting")
        self.assertEqual(q_res["count"], 1)
        self.assertEqual(q_res["results"][0]["kind"], "moment")

        series_res = await tools.get_journal(series_id=s2["series_id"])
        self.assertEqual(series_res["count"], 1)
        self.assertEqual(series_res["results"][0]["series"]["title"], "Mushishi")

        # Paging.
        page1 = await tools.get_journal(limit=2, offset=0)
        self.assertTrue(page1["has_more"])
        self.assertEqual(len(page1["results"]), 2)
        page3 = await tools.get_journal(limit=2, offset=4)
        self.assertFalse(page3["has_more"])
        self.assertEqual(len(page3["results"]), 2)
        self.assertFalse((await tools.get_journal(limit=0))["success"])
        self.assertFalse((await tools.get_journal(offset=-1))["success"])

        # journal://lessons includes episode thought and moment's why.
        lessons_payload = json.loads(await resources.get_lessons_resource())
        self.assertEqual(lessons_payload["count"], 6)
        texts_by_kind = {entry["kind"]: entry["text"] for entry in lessons_payload["results"]}
        self.assertEqual(texts_by_kind["episode"], "The journey begins after the quest ends.")
        self.assertEqual(texts_by_kind["moment"], "Perspective on fleeting human lives.")

    async def test_get_stats_matches_api_and_overview_and_resource(self):
        s_res = await tools.log_anime_series(
            title="Frieren",
            genres=["Fantasy", "Drama"],
            initial_season_episodes=28,
            initial_season_status="COMPLETED",
            initial_season_rating=10,
            initial_season_notes="Appreciating the time we have.",
            studios=["Madhouse"],
        )
        series_id = s_res["series_id"]
        season_id = s_res["season_id"]

        await tools.add_anime_movie(
            series_id=series_id,
            title="Bonus Film",
            status="WATCHING",
            total_minutes=120,
            progress_minutes=45,
            rating=8,
            studios=["Bones"],
        )
        await tools.add_episode_note(
            season_id=season_id,
            episode_number=1,
            note="Quiet start.",
        )
        await tools.add_favorite_character(
            series_id=series_id,
            name="Himmel",
            why="Kindness.",
        )
        await tools.log_rewatch(
            target_type="season",
            target_id=season_id,
            rating=10,
            notes="Still shines.",
        )
        await moment_tools.add_moment(
            series_id=series_id,
            kind="line",
            text="Mere ten years.",
        )

        api_res = await sync_to_async(APIClient().get)("/api/stats/")
        self.assertEqual(api_res.status_code, 200)
        api_stats = api_res.json()

        tool_stats = await tools.get_stats()
        resource_stats = json.loads(await resources.get_stats_resource())
        self.assertEqual(tool_stats, api_stats)
        self.assertEqual(resource_stats, api_stats)

        overview = await tools.get_journal_overview()
        for key, value in api_stats.items():
            self.assertEqual(overview["stats"][key], value)
        self.assertEqual(overview["stats"]["active_watching_count"], api_stats["activeWatching"])
        self.assertEqual(overview["stats"]["total_completed"], api_stats["totalCompleted"])
        self.assertEqual(overview["stats"]["total_lessons_count"], api_stats["totalLessons"])
        self.assertEqual(overview["stats"]["rewatches_count"], api_stats["rewatchesCount"])
        self.assertEqual(overview["stats"]["favorite_characters_count"], api_stats["charactersCount"])

    async def test_mcp_resources_and_prompts(self):
        stats_data = json.loads(await resources.get_stats_resource())
        self.assertIn("episodesWatched", stats_data)
        self.assertIn("momentCounts", stats_data)
        self.assertIn("scoreSpread", stats_data)

        lessons_str = await resources.get_lessons_resource()
        lessons_data = json.loads(lessons_str)
        self.assertIn("count", lessons_data)
        self.assertIn("results", lessons_data)

        reflect_prompt = prompts.get_reflect_prompt(theme="courage")
        self.assertIn("courage", reflect_prompt)

    async def test_add_genre_and_studio(self):
        genre_res = await tools.add_genre("Cyberpunk")
        self.assertTrue(genre_res["success"])
        self.assertEqual(genre_res["name"], "Cyberpunk")
        self.assertTrue(genre_res["created"])

        # Re-adding should find existing
        genre_dup = await tools.add_genre("Cyberpunk")
        self.assertTrue(genre_dup["success"])
        self.assertFalse(genre_dup["created"])

        studio_res = await tools.add_studio("CloverWorks")
        self.assertTrue(studio_res["success"])
        self.assertEqual(studio_res["name"], "CloverWorks")
        self.assertTrue(studio_res["created"])

        # Re-adding studio
        studio_dup = await tools.add_studio("CloverWorks")
        self.assertTrue(studio_dup["success"])
        self.assertFalse(studio_dup["created"])

    async def test_update_series_season_movie_rewatch_character(self):
        # Create initial series
        s_res = await tools.log_anime_series(title="Original Title", genres=["Action"])
        series_id = s_res["series_id"]
        season_id = s_res["season_id"]

        # Update Series
        up_s = await tools.update_anime_series(
            series_id=series_id,
            title="Updated Title",
            japanese_title="更新タイトル",
            genres=["Action", "Psychological"],
        )
        self.assertTrue(up_s["success"])
        series = await AnimeSeries.objects.aget(pk=series_id)
        self.assertEqual(series.title, "Updated Title")
        self.assertEqual(series.japanese_title, "更新タイトル")
        self.assertEqual(await series.genres.acount(), 2)

        # Update Season
        up_season = await tools.update_anime_season(
            season_id=season_id,
            title="Season 1: Extended",
            total_episodes=24,
            rating=9,
            notes="Updated lesson: Patience and persistence.",
            studios=["MAPPA"],
        )
        self.assertTrue(up_season["success"])
        season = await AnimeSeason.objects.aget(pk=season_id)
        self.assertEqual(season.title, "Season 1: Extended")
        self.assertEqual(season.total_episodes, 24)
        self.assertEqual(season.rating, 9)
        self.assertEqual(season.notes, "Updated lesson: Patience and persistence.")

        # Create & Update Movie
        m_res = await tools.add_anime_movie(series_id=series_id, title="Movie 1")
        movie_id = m_res["movie_id"]
        up_movie = await tools.update_anime_movie(
            movie_id=movie_id,
            title="Movie 1: The Awakening",
            total_minutes=120,
            rating=8,
        )
        self.assertTrue(up_movie["success"])
        movie = await AnimeMovie.objects.aget(pk=movie_id)
        self.assertEqual(movie.title, "Movie 1: The Awakening")
        self.assertEqual(movie.total_minutes, 120)

        # Create & Update Favorite Character
        c_res = await tools.add_favorite_character(series_id=series_id, name="Hero", why="Original why")
        char_id = c_res["character_id"]
        up_char = await tools.update_favorite_character(
            character_id=char_id,
            name="Hero Prime",
            why="Updated lesson on leadership.",
        )
        self.assertTrue(up_char["success"])
        char = await FavoriteCharacter.objects.aget(pk=char_id)
        self.assertEqual(char.name, "Hero Prime")
        self.assertEqual(char.why, "Updated lesson on leadership.")

        # Create & Update Rewatch
        r_res = await tools.log_rewatch(target_type="series", target_id=series_id, rating=8, notes="Pass 1")
        rewatch_id = r_res["rewatch_id"]
        up_rewatch = await tools.update_rewatch(
            rewatch_id=rewatch_id,
            rating=10,
            notes="Pass 2: Found so much deeper symbolism.",
        )
        self.assertTrue(up_rewatch["success"])
        rewatch = await Rewatch.objects.aget(pk=rewatch_id)
        self.assertEqual(rewatch.rating, 10)
        self.assertEqual(rewatch.notes, "Pass 2: Found so much deeper symbolism.")

    async def test_delete_journal_entry_no_longer_accepts_books(self):
        res = await tools.delete_journal_entry("book", 1)
        self.assertFalse(res["success"])
        self.assertIn("Invalid target_type", res["error"])

    async def test_delete_series_with_seasons_and_moments_and_undo(self):
        s_res = await tools.log_anime_series(title="Frieren", initial_season_episodes=28)
        series_id = s_res["series_id"]
        season_id = s_res["season_id"]
        s2_res = await tools.add_anime_season(series_id=series_id, title="Season 2", season_number=2)
        season2_id = s2_res["season_id"]
        moment = await Moment.objects.acreate(
            series_id=series_id,
            season_id=season_id,
            kind=MomentKind.LINE,
            episode_number=1,
            text="Himmel the Hero.",
        )
        moment_id = moment.pk

        del_res = await tools.delete_journal_entry("series", series_id)
        self.assertTrue(del_res["success"], del_res)
        self.assertTrue(del_res["undo_token"])
        self.assertFalse(await AnimeSeries.objects.filter(pk=series_id).aexists())
        self.assertFalse(await AnimeSeason.objects.filter(pk__in=[season_id, season2_id]).aexists())
        self.assertFalse(await Moment.objects.filter(pk=moment_id).aexists())

        undo_res = await tools.undo_delete(del_res["undo_token"])
        self.assertTrue(undo_res["success"], undo_res)
        self.assertTrue(await AnimeSeries.objects.filter(pk=series_id).aexists())
        self.assertTrue(await AnimeSeason.objects.filter(pk=season_id).aexists())
        self.assertTrue(await AnimeSeason.objects.filter(pk=season2_id).aexists())
        restored_moment = await Moment.objects.aget(pk=moment_id)
        self.assertEqual(restored_moment.series_id, series_id)
        self.assertEqual(restored_moment.season_id, season_id)
        self.assertEqual(restored_moment.text, "Himmel the Hero.")

        # Reusing the same token fails cleanly
        again = await tools.undo_delete(del_res["undo_token"])
        self.assertFalse(again["success"])
        self.assertIn("too late", again["error"].lower())

    async def test_delete_moment_and_rank_list_with_undo_and_bad_tokens(self):
        series = await AnimeSeries.objects.acreate(title="Mushishi")
        moment = await Moment.objects.acreate(series=series, kind=MomentKind.SCENE, text="River of light.")
        rl = await RankList.objects.acreate(name="Comfort", kind=RankKind.ANIME)

        m_del = await tools.delete_journal_entry("moment", moment.pk)
        self.assertTrue(m_del["success"], m_del)
        self.assertFalse(await Moment.objects.filter(pk=moment.pk).aexists())
        m_undo = await tools.undo_delete(m_del["undo_token"])
        self.assertTrue(m_undo["success"], m_undo)
        self.assertTrue(await Moment.objects.filter(pk=moment.pk).aexists())

        rl_del = await tools.delete_journal_entry("rank-list", rl.pk)
        self.assertTrue(rl_del["success"], rl_del)
        self.assertFalse(await RankList.objects.filter(pk=rl.pk).aexists())
        rl_undo = await tools.undo_delete(f"  {rl_del['undo_token']}  ")
        self.assertTrue(rl_undo["success"], rl_undo)
        self.assertTrue(await RankList.objects.filter(pk=rl.pk).aexists())

        # Bad and malformed tokens
        bad_uuid = await tools.undo_delete("00000000-0000-0000-0000-000000000000")
        self.assertFalse(bad_uuid["success"])
        self.assertIn("too late", bad_uuid["error"].lower())

        malformed = await tools.undo_delete("not-a-token")
        self.assertFalse(malformed["success"])
        self.assertIn("too late", malformed["error"].lower())

        # Expired token
        m_del2 = await tools.delete_journal_entry("moment", moment.pk)
        await DeletedBatch.objects.aupdate(created_at=timezone.now() - timedelta(hours=2))
        expired = await tools.undo_delete(m_del2["undo_token"])
        self.assertFalse(expired["success"])
        self.assertIn("too late", expired["error"].lower())

        # CannotRestore when parent is gone
        moment2 = await Moment.objects.acreate(series=series, kind=MomentKind.SCENE, text="Mountain path.")
        m2_del = await tools.delete_journal_entry("moment", moment2.pk)
        await tools.delete_journal_entry("series", series.pk)
        conflict = await tools.undo_delete(m2_del["undo_token"])
        self.assertFalse(conflict["success"])
        self.assertIn("can't come back", conflict["error"].lower())

    async def test_mcp_delete_ranked_series_closes_gaps_and_rejects_orphaned_rank_undo(self):
        first = (await tools.log_anime_series(title="Ping Pong"))["series_id"]
        second = (await tools.log_anime_series(title="Mushishi"))["series_id"]
        await moment_tools.place_in_ranking("anime", "series", first)
        await moment_tools.place_in_ranking("anime", "series", second)

        deleted = await tools.delete_journal_entry("series", first)
        self.assertTrue(deleted["success"], deleted)
        ranking_after_delete = await moment_tools.get_ranking("anime")
        self.assertEqual([(e["rank"], e["id"]) for e in ranking_after_delete["entries"]], [(1, second)])

        restored = await tools.undo_delete(deleted["undo_token"])
        self.assertTrue(restored["success"], restored)
        ranking_after_undo = await moment_tools.get_ranking("anime")
        self.assertEqual([(e["rank"], e["id"]) for e in ranking_after_undo["entries"]], [(1, first), (2, second)])

        removed = await moment_tools.remove_from_ranking("anime", "series", first)
        self.assertTrue(removed["undo_token"])
        await tools.delete_journal_entry("series", first)
        orphaned_undo = await tools.undo_delete(removed["undo_token"])
        self.assertFalse(orphaned_undo["success"])
        self.assertIn("can't come back", orphaned_undo["error"].lower())
        ranking_final = await moment_tools.get_ranking("anime")
        self.assertEqual([(e["rank"], e["id"]) for e in ranking_final["entries"]], [(1, second)])

    from unittest.mock import patch

    @patch("animeLog.services.metadata_lookup.requests.get")
    async def test_smart_log_anime_flow(self, mock_get):
        mock_get.return_value.status_code = 200
        mock_get.return_value.json.return_value = {
            "data": [
                {
                    "mal_id": 19,
                    "title": "Monster",
                    "title_japanese": "モンスター",
                    "type": "TV",
                    "episodes": 74,
                    "score": 9.15,
                    "status": "Finished Airing",
                    "synopsis": "Dr. Kenzo Tenma...",
                    "studios": [{"name": "Madhouse"}],
                    "genres": [{"name": "Psychological"}, {"name": "Mystery"}],
                    "images": {"jpg": {"large_image_url": "https://example.com/monster.jpg"}},
                }
            ]
        }
        mock_get.return_value.content = b"GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;"
        mock_get.return_value.headers = {"Content-Type": "image/gif"}

        res = await tools.smart_log_anime(
            query="Monster",
            status="COMPLETED",
            rating=10,
            notes="The true monster lies within human nature and nihilism.",
        )
        self.assertTrue(res["success"])
        series = await AnimeSeries.objects.aget(pk=res["series_id"])
        self.assertEqual(series.title, "Monster")
        season = await AnimeSeason.objects.aget(pk=res["release_id"])
        self.assertEqual(season.total_episodes, 74)
        self.assertEqual(season.progress, 74)
        self.assertEqual(season.rating, 10)

    @patch("animeLog.services.metadata_lookup.requests.get")
    async def test_smart_log_anime_keeps_the_synopsis_out_of_the_note(self, mock_get):
        mock_get.return_value.status_code = 200
        mock_get.return_value.json.return_value = {
            "data": [
                {
                    "mal_id": 20,
                    "title": "Mushishi",
                    "type": "TV",
                    "episodes": 26,
                    "synopsis": "Ginko wanders the land...",
                    "images": {"jpg": {}},
                }
            ]
        }

        res = await tools.smart_log_anime(query="Mushishi", status="PLAN_TO_WATCH")
        self.assertTrue(res["success"], res)
        season = await AnimeSeason.objects.aget(pk=res["release_id"])
        self.assertIsNone(season.notes)

    async def test_log_anime_series_status_rules(self):
        from datetime import date

        # Plan to watch: good (no score, progress 0) vs rejected (score on Plan to watch)
        plan_ok = await tools.log_anime_series(
            title="Orb",
            initial_season_episodes=25,
            initial_season_status="PLAN_TO_WATCH",
        )
        self.assertTrue(plan_ok["success"], plan_ok)
        plan_season = await AnimeSeason.objects.aget(pk=plan_ok["season_id"])
        self.assertEqual(plan_season.status, AnimeStatus.PLAN_TO_WATCH)
        self.assertEqual(plan_season.progress, 0)
        self.assertIsNone(plan_season.rating)
        self.assertIsNone(plan_season.finish_date)

        plan_bad = await tools.log_anime_series(
            title="Bad Plan",
            initial_season_episodes=12,
            initial_season_status="PLAN_TO_WATCH",
            initial_season_rating=8,
        )
        self.assertFalse(plan_bad["success"])
        self.assertIn("plan to watch", plan_bad["error"].lower())
        self.assertFalse(await AnimeSeries.objects.filter(title="Bad Plan").aexists())

        # Watching: good (keeps current episode progress) vs rejected (progress past total)
        watch_ok = await tools.log_anime_series(
            title="Vinland Saga",
            initial_season_episodes=24,
            initial_season_status="WATCHING",
            initial_season_progress=4,
        )
        self.assertTrue(watch_ok["success"], watch_ok)
        self.assertEqual(watch_ok["progress"], 4)
        watch_season = await AnimeSeason.objects.aget(pk=watch_ok["season_id"])
        self.assertEqual((watch_season.status, watch_season.progress), (AnimeStatus.WATCHING, 4))

        watch_bad = await tools.log_anime_series(
            title="Too Far",
            initial_season_episodes=12,
            initial_season_status="WATCHING",
            initial_season_progress=13,
        )
        self.assertFalse(watch_bad["success"])
        self.assertFalse(await AnimeSeries.objects.filter(title="Too Far").aexists())

        # Finished (COMPLETED): good (progress completes to total and finish_date set) vs rejected (bad rating / past total)
        done_ok = await tools.log_anime_series(
            title="Odd Taxi",
            initial_season_episodes=13,
            initial_season_status="COMPLETED",
            initial_season_rating=9,
        )
        self.assertTrue(done_ok["success"], done_ok)
        self.assertEqual(done_ok["progress"], 13)
        done_season = await AnimeSeason.objects.aget(pk=done_ok["season_id"])
        self.assertEqual(done_season.status, AnimeStatus.COMPLETED)
        self.assertEqual(done_season.progress, 13)
        self.assertEqual(done_season.finish_date, date.today())

        done_bad_rating = await tools.log_anime_series(
            title="Bad Score",
            initial_season_episodes=12,
            initial_season_status="COMPLETED",
            initial_season_rating=11,
        )
        self.assertFalse(done_bad_rating["success"])
        self.assertFalse(await AnimeSeries.objects.filter(title="Bad Score").aexists())

        bad_status = await tools.log_anime_series(
            title="Unknown Status",
            initial_season_status="BOGUS",
        )
        self.assertFalse(bad_status["success"])
        self.assertFalse(await AnimeSeries.objects.filter(title="Unknown Status").aexists())

    @patch("animeLog.services.metadata_lookup.requests.get")
    async def test_smart_log_anime_status_rules(self, mock_get):
        from datetime import date
        from django.core.cache import cache

        cache.clear()
        mock_get.return_value.status_code = 200
        mock_get.return_value.content = b"GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;"
        mock_get.return_value.headers = {"Content-Type": "image/gif"}

        def set_jikan_payload(title, media_type="TV", episodes=12, duration=""):
            mock_get.return_value.json.return_value = {
                "data": [
                    {
                        "mal_id": 100,
                        "title": title,
                        "type": media_type,
                        "episodes": episodes,
                        "duration": duration,
                        "score": 8.75,
                        "synopsis": "Synopsis.",
                        "studios": [{"name": "Madhouse"}],
                        "genres": [{"name": "Drama"}],
                        "images": {"jpg": {"large_image_url": ""}},
                    }
                ]
            }

        # Plan to watch: MAL community score is NOT copied as user rating, progress is 0
        set_jikan_payload("Plan Show", episodes=12)
        plan_ok = await tools.smart_log_anime("Plan Show", status="PLAN_TO_WATCH")
        self.assertTrue(plan_ok["success"], plan_ok)
        plan_season = await AnimeSeason.objects.aget(pk=plan_ok["release_id"])
        self.assertEqual((plan_season.status, plan_season.progress), (AnimeStatus.PLAN_TO_WATCH, 0))
        self.assertIsNone(plan_season.rating)

        # Plan to watch with explicit score is rejected and creates nothing
        plan_bad = await tools.smart_log_anime("Plan Show", status="PLAN_TO_WATCH", rating=9)
        self.assertFalse(plan_bad["success"])

        # Watching with explicit episode progress, and rejecting progress > total
        set_jikan_payload("Watch Show", episodes=24)
        watch_ok = await tools.smart_log_anime("Watch Show", status="WATCHING", progress=5)
        self.assertTrue(watch_ok["success"], watch_ok)
        self.assertEqual(watch_ok["progress"], 5)
        watch_bad = await tools.smart_log_anime("Watch Show", status="WATCHING", progress=25)
        self.assertFalse(watch_bad["success"])

        # Finished (COMPLETED) movie completes progress_minutes and sets finish_date, and rejects progress > total
        set_jikan_payload("Film Show", media_type="Movie", episodes=1, duration="1 hr 55 min")
        movie_ok = await tools.smart_log_anime("Film Show", status="COMPLETED", rating=9)
        self.assertTrue(movie_ok["success"], movie_ok)
        self.assertEqual(movie_ok["release_type"], "movie")
        self.assertEqual(movie_ok["progress"], 115)
        movie = await AnimeMovie.objects.aget(pk=movie_ok["release_id"])
        self.assertEqual((movie.status, movie.progress_minutes, movie.finish_date), (AnimeStatus.COMPLETED, 115, date.today()))

        movie_bad = await tools.smart_log_anime("Film Show", status="WATCHING", progress=200)
        self.assertFalse(movie_bad["success"])

    async def test_taste_synthesis_and_markdown_export(self):
        # Create a series with lesson
        s_res = await tools.log_anime_series(
            title="Vinland Saga",
            initial_season_notes="A true warrior needs no sword.",
            genres=["Action", "Drama"],
            studios=["MAPPA"],
        )
        synth = await tools.get_taste_and_lessons_synthesis()
        self.assertIn("taste_profile", synth)
        self.assertGreaterEqual(synth["lessons_count"], 1)

        md = await tools.export_journal_markdown()
        self.assertIn("Vinland Saga", md)
        self.assertIn("A true warrior needs no sword.", md)

    async def test_export_journal_backup_matches_rest_export(self):
        from mcp.server.mcpserver.utilities.func_metadata import func_metadata
        from animeLog.services.importer import import_journal_json

        s_res = await tools.log_anime_series(
            title="Frieren",
            initial_season_episodes=28,
            initial_season_notes="Appreciating the time we have.",
            genres=["Fantasy"],
            studios=["Madhouse"],
        )
        series_id = s_res["series_id"]
        season_id = s_res["season_id"]
        movie_res = await tools.add_anime_movie(series_id=series_id, title="Frieren Movie")
        await tools.add_favorite_character(series_id=series_id, name="Himmel", why="True kindness.")
        await moment_tools.add_moment(series_id=series_id, kind="line", text="It wasn't even a tenth of my life.")
        await moment_tools.place_in_ranking("anime", "series", series_id)
        rl_res = await moment_tools.create_rank_list("anime", "Comfort")
        await moment_tools.add_to_rank_list(rl_res["list"]["id"], "series", series_id)

        # Finished watch session is exported; an open session is excluded.
        await moment_tools.start_watch_session(season_id=season_id, episode_number=1)
        await moment_tools.finish_watch_session(episode_score=9, thought="Quiet beginning.")
        await moment_tools.start_watch_session(movie_id=movie_res["movie_id"])

        backup = await tools.export_journal_backup()
        self.assertEqual(backup["version"], "2.0")
        for key in ("version", "exported_at", "series", "rewatches", "characters", "moments", "rankings", "rank_lists", "sessions"):
            self.assertIn(key, backup)
        self.assertEqual(backup["series"][0]["title"], "Frieren")
        self.assertEqual(backup["moments"][0]["text"], "It wasn't even a tenth of my life.")
        self.assertEqual(backup["rank_lists"][0]["name"], "Comfort")
        self.assertEqual(len(backup["sessions"]), 1)
        self.assertEqual(backup["sessions"][0]["thought"], "Quiet beginning.")

        # Must be cleanly JSON-serializable and pass MCP wire conversion
        serialized = json.dumps(backup)
        wire = func_metadata(tools.export_journal_backup).convert_result(backup)
        self.assertFalse(wire.is_error)
        self.assertEqual(json.loads(wire.content[0].text), json.loads(serialized))

        rest_res = await sync_to_async(APIClient().get)("/api/export/")
        self.assertEqual(rest_res.status_code, 200)
        self.assertEqual(json.loads(serialized), rest_res.json())

        # Round-trip restore into an empty journal
        await AnimeSeries.objects.all().adelete()
        await RankList.objects.all().adelete()
        await Genre.objects.all().adelete()
        restored = await sync_to_async(import_journal_json)(json.loads(serialized))
        imported = restored["imported"]
        self.assertEqual(imported["series"], 1)
        self.assertEqual(imported["moments"], 1)
        self.assertEqual(imported["ranked"], 1)
        self.assertEqual(imported["lists"], 1)
        self.assertEqual(imported["sessions"], 1)
        self.assertEqual(await AnimeSeries.objects.acount(), 1)
        self.assertEqual(await Moment.objects.acount(), 1)
        self.assertEqual(await RankList.objects.acount(), 1)

    def test_new_mcp_prompts_and_resources(self):
        socratic = prompts.get_socratic_reflection_prompt("Frieren")
        self.assertIn("Turning Point", socratic)
        self.assertIn("Real-World Parallel", socratic)
        self.assertIn("log_episode", socratic)
        self.assertIn("amend_episode", socratic)
        self.assertIn("update_anime_season", socratic)
        self.assertIn("update_anime_movie", socratic)
        self.assertIn("log_rewatch", socratic)
        self.assertIn("add_favorite_character", socratic)
        self.assertNotIn("update_anime_progress", socratic)

        self.assertIn("corrects", (tools.update_anime_progress.__doc__ or "").lower())
        self.assertIn("log_episode", tools.update_anime_progress.__doc__ or "")

        rewatch_diff = prompts.get_rewatch_perspective_diff_prompt("Steins;Gate")
        self.assertIn("Perspective Diff", rewatch_diff)
        self.assertIn("log_rewatch", rewatch_diff)

        char_virtue = prompts.get_character_virtue_prompt("Himmel")
        self.assertIn("core virtue", char_virtue)
        self.assertIn("add_favorite_character", char_virtue)


    def test_asgi_streamable_http_handshake(self):
        from config.asgi import application
        from starlette.testclient import TestClient

        with TestClient(application, base_url="http://127.0.0.1:8000") as client:
            response = client.post(
                "/mcp",
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "initialize",
                    "params": {
                        "protocolVersion": "2024-11-05",
                        "capabilities": {},
                        "clientInfo": {"name": "test-agent", "version": "1.0"},
                    },
                },
                headers={"Host": "127.0.0.1:8000"},
            )
            self.assertEqual(response.status_code, 200)
            self.assertIn("mcp-session-id", response.headers)
            self.assertIn("text/event-stream", response.headers.get("content-type", ""))




