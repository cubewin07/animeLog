from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase

from animeLog.mcp import moment_tools, tools
from animeLog.mcp.server import mcp_server
from animeLog.models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    AnimeStatus,
    CaptureSource,
    EpisodeNote,
    FavoriteCharacter,
    Genre,
    Image,
    Moment,
    RankKind,
)
from animeLog.services import rankings
from animeLog.test_moments import GIF, LOCAL_MEDIA


class MomentMCPToolTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.show = AnimeSeries.objects.create(title="Steins;Gate")
        cls.season = AnimeSeason.objects.create(
            series=cls.show, title="Season 1", season_number=1, total_episodes=2, progress=1,
            status=AnimeStatus.WATCHING,
        )
        cls.okabe = FavoriteCharacter.objects.create(series=cls.show, name="Rintaro Okabe")
        cls.other = AnimeSeries.objects.create(title="Frieren")
        cls.other.genres.add(Genre.objects.create(name="Fantasy"))

    async def test_add_moment_matches_and_creates_characters(self):
        res = await moment_tools.add_moment(
            series_id=self.show.pk, kind="line", text="El Psy Kongroo.", characters=["Okabe", "Mayuri"],
            season_id=self.season.pk, episode_number=1, client_id="mcp-1",
        )
        self.assertTrue(res["success"], res)
        self.assertEqual(sorted(res["moment"]["characters"]), ["Mayuri", "Rintaro Okabe"])
        moment = await Moment.objects.aget(pk=res["moment"]["id"])
        self.assertEqual((moment.kind, moment.source), ("LINE", CaptureSource.MCP))
        again = await moment_tools.add_moment(series_id=self.show.pk, kind="line", text="x", client_id="mcp-1")
        self.assertEqual((again["created"], again["moment"]["id"]), (False, moment.pk))

    async def test_add_moment_reports_rule_errors(self):
        res = await moment_tools.add_moment(
            series_id=self.show.pk, kind="scene", text="  ", characters=["ShouldNotExist"]
        )
        self.assertFalse(res["success"])
        self.assertFalse(await FavoriteCharacter.objects.filter(name="ShouldNotExist").aexists())
        res = await moment_tools.add_moment(series_id=self.show.pk, kind="scene", text="Hi", image_ids=[999])
        self.assertIn("999", res["error"])
        bad_season = await moment_tools.add_moment(series_id=self.show.pk, kind="scene", text="Hi", season_id=999999)
        self.assertFalse(bad_season["success"])
        bad_movie = await moment_tools.add_moment(series_id=self.show.pk, kind="scene", text="Hi", movie_id=999999)
        self.assertFalse(bad_movie["success"])
        both = await moment_tools.add_moment(
            series_id=self.show.pk, kind="scene", text="Hi", season_id=self.season.pk, movie_id=1
        )
        self.assertFalse(both["success"])

    async def test_list_moments(self):
        await moment_tools.add_moment(series_id=self.show.pk, kind="scene", text="The microwave.")
        await moment_tools.add_moment(series_id=self.show.pk, kind="line", text="Tuturu!")
        res = await moment_tools.list_moments(series_id=self.show.pk, kind="scene")
        self.assertEqual([m["text"] for m in res["moments"]], ["The microwave."])
        res = await moment_tools.list_moments(query="tuturu")
        self.assertEqual(len(res["moments"]), 1)

    @LOCAL_MEDIA
    async def test_update_moment(self):
        img_a = await Image.objects.acreate(file=SimpleUploadedFile("a.gif", GIF, content_type="image/gif"))
        img_b = await Image.objects.acreate(file=SimpleUploadedFile("b.gif", GIF, content_type="image/gif"))
        created = await moment_tools.add_moment(
            series_id=self.show.pk,
            kind="line",
            text="El Psy Kongroo.",
            season_id=self.season.pk,
            episode_number=1,
            why="Signature phrase.",
            characters=["Okabe"],
            image_ids=[img_a.pk, img_b.pk],
        )
        moment_id = created["moment"]["id"]

        # Partial update leaves untouched fields unchanged
        partial = await moment_tools.update_moment(
            moment_id=moment_id,
            why="Updated meaning.",
            timestamp_seconds=95,
        )
        self.assertTrue(partial["success"], partial)
        self.assertEqual(partial["moment"]["text"], "El Psy Kongroo.")
        self.assertEqual(partial["moment"]["why"], "Updated meaning.")
        self.assertEqual(partial["moment"]["episode_number"], 1)
        self.assertEqual(partial["moment"]["timestamp_seconds"], 95)
        self.assertEqual(partial["moment"]["characters"], ["Rintaro Okabe"])
        self.assertEqual(partial["moment"]["image_ids"], [img_a.pk, img_b.pk])

        # Reordering images, clearing images, and replacing characters
        reordered = await moment_tools.update_moment(
            moment_id=moment_id,
            characters=["Okabe", "Kurisu"],
            image_ids=[img_b.pk, img_a.pk],
        )
        self.assertTrue(reordered["success"], reordered)
        self.assertEqual(sorted(reordered["moment"]["characters"]), ["Kurisu", "Rintaro Okabe"])
        self.assertEqual(reordered["moment"]["image_ids"], [img_b.pk, img_a.pk])

        cleared = await moment_tools.update_moment(moment_id=moment_id, image_ids=[])
        self.assertTrue(cleared["success"], cleared)
        self.assertEqual(cleared["moment"]["image_ids"], [])

        # Kind change unranks from old ranking and removes old rank-list memberships
        line_list = (await moment_tools.create_rank_list("line", "Best lines"))["list"]
        await moment_tools.add_to_rank_list(line_list["id"], "moment", moment_id)
        await moment_tools.place_in_ranking("line", "moment", moment_id)
        ranked_before = await moment_tools.get_ranking("line")
        self.assertEqual(len(ranked_before["entries"]), 1)

        changed_kind = await moment_tools.update_moment(moment_id=moment_id, kind="scene")
        self.assertTrue(changed_kind["success"], changed_kind)
        self.assertEqual(changed_kind["moment"]["kind"], "SCENE")
        ranked_after = await moment_tools.get_ranking("line")
        self.assertEqual(ranked_after["entries"], [])
        lists_after = await moment_tools.list_rank_lists(kind="line")
        self.assertEqual(lists_after["lists"][0]["item_count"], 0)
        list_slice_after = await moment_tools.get_ranking("line", list_name="Best lines")
        self.assertEqual(list_slice_after["entries"], [])
        self.assertEqual(list_slice_after["unranked"], [])

        # Validation & error cases
        self.assertFalse((await moment_tools.update_moment(moment_id=999999, text="x"))["success"])
        self.assertFalse((await moment_tools.update_moment(moment_id=moment_id, text="   "))["success"])
        self.assertFalse((await moment_tools.update_moment(moment_id=moment_id, kind="quote"))["success"])
        self.assertFalse((await moment_tools.update_moment(moment_id=moment_id, episode_number=99))["success"])
        missing_img = await moment_tools.update_moment(moment_id=moment_id, image_ids=[999])
        self.assertFalse(missing_img["success"])
        self.assertIn("999", missing_img["error"])

        # Switching release (season <-> movie) and clearing characters
        movie = await AnimeMovie.objects.acreate(series=self.show, title="Load Region of Déjà Vu")
        other_season = await AnimeSeason.objects.acreate(series=self.other, title="Season 1", season_number=1)
        to_movie = await moment_tools.update_moment(moment_id=moment_id, movie_id=movie.pk, characters=[])
        self.assertTrue(to_movie["success"], to_movie)
        self.assertIsNone(to_movie["moment"]["season_id"])
        self.assertEqual(to_movie["moment"]["movie_id"], movie.pk)
        self.assertEqual(to_movie["moment"]["characters"], [])
        to_season = await moment_tools.update_moment(moment_id=moment_id, season_id=self.season.pk)
        self.assertTrue(to_season["success"], to_season)
        self.assertEqual(to_season["moment"]["season_id"], self.season.pk)
        self.assertIsNone(to_season["moment"]["movie_id"])
        self.assertFalse((await moment_tools.update_moment(moment_id=moment_id, season_id=self.season.pk, movie_id=movie.pk))["success"])
        self.assertFalse((await moment_tools.update_moment(moment_id=moment_id, season_id=999999))["success"])
        self.assertFalse((await moment_tools.update_moment(moment_id=moment_id, movie_id=999999))["success"])
        self.assertFalse((await moment_tools.update_moment(moment_id=moment_id, season_id=other_season.pk))["success"])

    async def test_session_flow(self):
        res = await moment_tools.start_watch_session(season_id=self.season.pk)
        self.assertTrue(res["success"], res)
        self.assertEqual(res["session"]["episode_number"], 2)
        clash = await moment_tools.start_watch_session(season_id=self.season.pk)
        self.assertFalse(clash["success"])
        self.assertEqual(clash["open_session"]["id"], res["session"]["id"])
        current = await moment_tools.get_current_watch_session()
        self.assertEqual(current["session"]["id"], res["session"]["id"])
        done = await moment_tools.finish_watch_session(episode_score=10, thought="The best finale.")
        self.assertTrue(done["success"], done)
        self.assertTrue(done["completed_release"])
        note = await EpisodeNote.objects.aget(season=self.season, episode_number=2)
        self.assertEqual(note.rating, 10)
        self.assertIsNone((await moment_tools.get_current_watch_session())["session"])
        self.assertFalse((await moment_tools.finish_watch_session())["success"])

    async def test_log_episode(self):
        # Open session on another show does not block logging self.season.
        other_season = await AnimeSeason.objects.acreate(
            series=self.other, title="Season 1", season_number=1, total_episodes=28
        )
        await moment_tools.start_watch_session(season_id=other_season.pk)

        res = await moment_tools.log_episode(season_id=self.season.pk, client_id="mcp-log-1")
        self.assertTrue(res["success"], res)
        self.assertTrue(res["created"])
        self.assertEqual(res["session"]["episode_number"], 2)
        self.assertEqual(res["session"]["elapsed_seconds"], 0)
        self.assertEqual(res["release_progress"], 2)
        self.assertEqual(res["release_status"], AnimeStatus.COMPLETED)
        self.assertTrue(res["completed_release"])

        again = await moment_tools.log_episode(season_id=self.season.pk, client_id="mcp-log-1")
        self.assertTrue(again["success"])
        self.assertFalse(again["created"])
        self.assertEqual(again["session"]["id"], res["session"]["id"])

        # Open session on the same season returns conflict.
        clash = await moment_tools.log_episode(season_id=other_season.pk)
        self.assertFalse(clash["success"])
        self.assertIn("open_session", clash)

        # Validation and missing-target errors.
        self.assertFalse((await moment_tools.log_episode())["success"])
        self.assertFalse((await moment_tools.log_episode(season_id=999999))["success"])

    async def test_amend_episode(self):
        logged = await moment_tools.log_episode(season_id=self.season.pk, client_id="mcp-amend-1")
        sid = logged["session"]["id"]

        # Amend thought only -> creates EpisodeNote, leaves score None.
        res_thought = await moment_tools.amend_episode(sid, thought="Quiet magic.")
        self.assertTrue(res_thought["success"], res_thought)
        self.assertEqual(res_thought["episode_note_change"], "created")
        self.assertIsNone(res_thought["session"]["episode_score"])
        self.assertEqual(res_thought["session"]["thought"], "Quiet magic.")
        note = await EpisodeNote.objects.aget(pk=res_thought["episode_note_id"])
        self.assertEqual((note.note, note.rating), ("Quiet magic.", None))

        # Amend score only -> updates EpisodeNote, leaves thought untouched.
        res_score = await moment_tools.amend_episode(sid, episode_score=9)
        self.assertTrue(res_score["success"], res_score)
        self.assertEqual(res_score["episode_note_change"], "updated")
        self.assertEqual(res_score["session"]["episode_score"], 9)
        self.assertEqual(res_score["session"]["thought"], "Quiet magic.")
        await note.arefresh_from_db()
        self.assertEqual((note.note, note.rating), ("Quiet magic.", 9))

        # Clear score -> clears score, preserves thought.
        res_clear_score = await moment_tools.amend_episode(sid, clear_episode_score=True)
        self.assertTrue(res_clear_score["success"], res_clear_score)
        self.assertEqual(res_clear_score["episode_note_change"], "updated")
        self.assertIsNone(res_clear_score["session"]["episode_score"])
        await note.arefresh_from_db()
        self.assertEqual((note.note, note.rating), ("Quiet magic.", None))

        # Both episode_score and clear_episode_score fails cleanly.
        both = await moment_tools.amend_episode(sid, episode_score=8, clear_episode_score=True)
        self.assertFalse(both["success"])

        # Clear thought -> deletes EpisodeNote when no older text remains.
        res_clear_thought = await moment_tools.amend_episode(sid, thought="")
        self.assertTrue(res_clear_thought["success"], res_clear_thought)
        self.assertEqual(res_clear_thought["episode_note_change"], "deleted")
        self.assertIsNone(res_clear_thought["episode_note_id"])
        self.assertEqual(res_clear_thought["session"]["thought"], "")
        self.assertFalse(await EpisodeNote.objects.filter(pk=note.pk).aexists())

        # Out-of-range score, unknown ID, and open session fail cleanly.
        self.assertFalse((await moment_tools.amend_episode(sid, episode_score=11))["success"])
        self.assertFalse((await moment_tools.amend_episode(999999, thought="x"))["success"])
        other_season = await AnimeSeason.objects.acreate(
            series=self.other, title="Season 1", season_number=1, total_episodes=28
        )
        open_sid = (await moment_tools.start_watch_session(season_id=other_season.pk))["session"]["id"]
        self.assertFalse((await moment_tools.amend_episode(open_sid, thought="Early"))["success"])

    async def test_unlog_episode(self):
        logged = await moment_tools.log_episode(season_id=self.season.pk)
        self.assertEqual(logged["release_progress"], 2)
        self.assertEqual(logged["release_status"], AnimeStatus.COMPLETED)
        sid = logged["session"]["id"]

        await moment_tools.amend_episode(sid, thought="Memorable finale.", episode_score=10)
        self.assertTrue(await EpisodeNote.objects.filter(season=self.season, episode_number=2).aexists())

        unlogged = await moment_tools.unlog_episode(sid)
        self.assertTrue(unlogged["success"], unlogged)
        self.assertEqual(unlogged["release_type"], "season")
        self.assertEqual(unlogged["release_id"], self.season.pk)
        self.assertEqual(unlogged["release_progress"], 1)
        self.assertEqual(unlogged["release_status"], AnimeStatus.WATCHING)
        self.assertFalse(await EpisodeNote.objects.filter(season=self.season, episode_number=2).aexists())

        # Unlogging twice fails cleanly.
        again = await moment_tools.unlog_episode(sid)
        self.assertFalse(again["success"])

        # Unknown id and open session fail cleanly.
        self.assertFalse((await moment_tools.unlog_episode(999999))["success"])
        other_season = await AnimeSeason.objects.acreate(
            series=self.other, title="Season 1", season_number=1, total_episodes=28
        )
        open_sid = (await moment_tools.start_watch_session(season_id=other_season.pk))["session"]["id"]
        open_res = await moment_tools.unlog_episode(open_sid)
        self.assertFalse(open_res["success"])
        self.assertIn("finished", open_res["error"].lower())

    async def test_get_recap(self):
        from datetime import date, datetime, timezone

        self.season.status = AnimeStatus.COMPLETED
        self.season.progress = 2
        self.season.rating = 10
        self.season.finish_date = date(2026, 5, 1)
        await self.season.asave(update_fields=["status", "progress", "rating", "finish_date"])
        added = await moment_tools.add_moment(
            series_id=self.show.pk,
            kind="line",
            text="El Psy Kongroo.",
            why="Signature.",
            characters=["Okabe"],
            season_id=self.season.pk,
        )
        # The recap goes by when a moment was saved, which must not depend on today's year
        await Moment.objects.filter(pk=added["moment"]["id"]).aupdate(
            created_at=datetime(2026, 5, 1, tzinfo=timezone.utc)
        )

        res = await moment_tools.get_recap(2026)
        self.assertTrue(res["success"], res)
        self.assertEqual(res["year"], 2026)
        self.assertEqual(res["episodes"], 2)
        self.assertEqual(res["minutes"], 48)
        self.assertTrue(res["thin"])
        self.assertEqual(res["line"]["text"], "El Psy Kongroo.")
        self.assertEqual(res["character"]["name"], "Rintaro Okabe")
        self.assertEqual(res["show"]["title"], "Steins;Gate")

        empty = await moment_tools.get_recap(2020)
        self.assertTrue(empty["success"])
        self.assertEqual(empty["episodes"], 0)
        self.assertIsNone(empty["show"])

        invalid = await moment_tools.get_recap(1969)
        self.assertFalse(invalid["success"])

    async def test_rankings(self):
        first = await moment_tools.place_in_ranking("anime", "series", self.show.pk)
        self.assertEqual(first["rank"], 1)
        top = await moment_tools.place_in_ranking("anime", "series", self.other.pk, rank=1)
        self.assertEqual(top["rank"], 1)
        res = await moment_tools.get_ranking("anime")
        self.assertEqual([e["title"] for e in res["entries"]], ["Frieren", "Steins;Gate"])
        res = await moment_tools.get_ranking("anime", genre=" fantasy ")
        self.assertEqual([e["title"] for e in res["entries"]], ["Frieren"])
        removed = await moment_tools.remove_from_ranking("anime", " series ", self.other.pk)
        self.assertTrue(removed["success"])
        self.assertTrue(removed["undo_token"])
        res = await moment_tools.get_ranking("anime")
        self.assertEqual([(e["rank"], e["title"]) for e in res["entries"]], [(1, "Steins;Gate")])

        restored = await tools.undo_delete(removed["undo_token"])
        self.assertTrue(restored["success"], restored)
        res = await moment_tools.get_ranking("anime")
        self.assertEqual([(e["rank"], e["title"]) for e in res["entries"]], [(1, "Frieren"), (2, "Steins;Gate")])

        unranked_remove = await moment_tools.remove_from_ranking("anime", "season", self.season.pk)
        self.assertTrue(unranked_remove["success"])
        self.assertIsNone(unranked_remove["undo_token"])
        self.assertIn("not in", unranked_remove["message"])

    async def test_ranking_errors(self):
        self.assertFalse((await moment_tools.get_ranking("books"))["success"])
        res = await moment_tools.place_in_ranking("character", "series", self.show.pk)
        self.assertFalse(res["success"])
        res = await moment_tools.place_in_ranking("character", "character", 999)
        self.assertIn("999", res["error"])

    async def test_rank_list_tools(self):
        created = await moment_tools.create_rank_list("anime", "Comfort")
        self.assertTrue(created["success"], created)
        list_id = created["list"]["id"]
        self.assertEqual(created["list"], {"id": list_id, "name": "Comfort", "kind": "anime", "item_count": 0})

        # Duplicate name in same kind (case-insensitive) fails cleanly
        dup = await moment_tools.create_rank_list("anime", "comfort")
        self.assertFalse(dup["success"])
        self.assertIn("already have a list", dup["error"])

        # Same name in different kind succeeds
        other_kind = await moment_tools.create_rank_list("line", "Comfort")
        self.assertTrue(other_kind["success"], other_kind)
        self.assertEqual(other_kind["list"]["kind"], "line")

        # Empty name or invalid kind fail cleanly
        self.assertFalse((await moment_tools.create_rank_list("anime", "   "))["success"])
        self.assertFalse((await moment_tools.create_rank_list("books", "X"))["success"])

        # Add item, verify count, idempotent re-add, reject wrong target type
        added = await moment_tools.add_to_rank_list(list_id, "series", self.show.pk)
        self.assertTrue(added["success"], added)
        self.assertEqual(added["list"]["item_count"], 1)
        self.assertEqual(added["item"]["title"], "Steins;Gate")

        added_again = await moment_tools.add_to_rank_list(list_id, "series", self.show.pk)
        self.assertTrue(added_again["success"])
        self.assertEqual(added_again["list"]["item_count"], 1)

        wrong_target = await moment_tools.add_to_rank_list(list_id, "character", self.okabe.pk)
        self.assertFalse(wrong_target["success"])
        self.assertFalse((await moment_tools.add_to_rank_list(999999, "series", self.show.pk))["success"])
        self.assertFalse((await moment_tools.add_to_rank_list(list_id, "series", 999999))["success"])

        # List all and filter by kind
        all_lists = await moment_tools.list_rank_lists()
        self.assertTrue(all_lists["success"])
        self.assertEqual(len(all_lists["lists"]), 2)
        anime_lists = await moment_tools.list_rank_lists(kind="anime")
        self.assertEqual(anime_lists["lists"], [{"id": list_id, "name": "Comfort", "kind": "anime", "item_count": 1}])
        self.assertFalse((await moment_tools.list_rank_lists(kind="books"))["success"])

        # get_ranking filtered by list_id (and error checks)
        by_list_id = await moment_tools.get_ranking("anime", list_id=list_id)
        self.assertTrue(by_list_id["success"], by_list_id)
        self.assertEqual([u["title"] for u in by_list_id["unranked"]], ["Steins;Gate"])
        self.assertFalse((await moment_tools.get_ranking("anime", list_id=other_kind["list"]["id"]))["success"])
        self.assertFalse((await moment_tools.get_ranking("anime", list_id=999999))["success"])
        self.assertFalse((await moment_tools.get_ranking("anime", list_id=list_id, list_name="Comfort"))["success"])

        # Rename
        await moment_tools.create_rank_list("anime", "All-time")
        dup_rename = await moment_tools.rename_rank_list(list_id, "all-time")
        self.assertFalse(dup_rename["success"])
        case_rename = await moment_tools.rename_rank_list(list_id, "comfort")
        self.assertTrue(case_rename["success"], case_rename)
        renamed = await moment_tools.rename_rank_list(list_id, "Cozy Favorites")
        self.assertTrue(renamed["success"], renamed)
        self.assertEqual(renamed["list"]["name"], "Cozy Favorites")
        self.assertFalse((await moment_tools.rename_rank_list(list_id, "   "))["success"])
        self.assertFalse((await moment_tools.rename_rank_list(999999, "Nope"))["success"])

        # Remove item with undo, and removing absent item returns undo_token: None
        removed = await moment_tools.remove_from_rank_list(list_id, "series", self.show.pk)
        self.assertTrue(removed["success"], removed)
        self.assertEqual(removed["list"]["item_count"], 0)
        self.assertTrue(removed["undo_token"])

        absent_remove = await moment_tools.remove_from_rank_list(list_id, "series", self.other.pk)
        self.assertTrue(absent_remove["success"])
        self.assertIsNone(absent_remove["undo_token"])

        restored = await tools.undo_delete(removed["undo_token"])
        self.assertTrue(restored["success"], restored)
        after_undo = await moment_tools.list_rank_lists(kind="anime")
        by_id = {rl["id"]: rl for rl in after_undo["lists"]}
        self.assertEqual(by_id[list_id]["item_count"], 1)

    def test_tools_are_registered(self):
        names = {tool.name for tool in mcp_server._tool_manager.list_tools()}
        expected = {
            "add_moment",
            "update_moment",
            "list_moments",
            "start_watch_session",
            "get_current_watch_session",
            "finish_watch_session",
            "log_episode",
            "amend_episode",
            "unlog_episode",
            "get_ranking",
            "place_in_ranking",
            "remove_from_ranking",
            "list_rank_lists",
            "create_rank_list",
            "rename_rank_list",
            "add_to_rank_list",
            "remove_from_rank_list",
            "get_recap",
            "get_journal",
            "get_stats",
            "delete_journal_entry",
            "undo_delete",
            "export_journal_backup",
        }
        self.assertTrue(expected <= names, expected - names)
        self.assertEqual(len(names), 45)
