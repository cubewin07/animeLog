from datetime import timedelta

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
    WatchSession,
)


class WatchSessionAPITests(APITestCase):
    def setUp(self):
        self.series = AnimeSeries.objects.create(title="Frieren")
        self.season = AnimeSeason.objects.create(
            series=self.series, title="Season 1", season_number=1, total_episodes=3, progress=1,
            status=AnimeStatus.WATCHING,
        )
        self.movie = AnimeMovie.objects.create(series=self.series, title="The Movie", total_minutes=100)

    def start(self, **data):
        return self.client.post("/api/sessions/", {"season": self.season.pk, **data}, format="json")

    def test_start_defaults_to_the_next_episode(self):
        res = self.start()
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["episode_number"], 2)
        self.assertTrue(res.data["is_running"])
        self.assertEqual(res.data["series_title"], "Frieren")
        self.assertEqual(res.data["total_episodes"], 3)

    def test_second_start_is_a_conflict_that_names_the_open_session(self):
        first = self.start().data
        res = self.client.post("/api/sessions/", {"movie": self.movie.pk}, format="json")
        self.assertEqual(res.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(res.data["open_session"]["id"], first["id"])

    def test_start_is_idempotent_on_client_id(self):
        first = self.start(client_id="ext-1")
        again = self.start(client_id="ext-1")
        self.assertEqual(first.status_code, 201)
        self.assertEqual(again.status_code, 200)
        self.assertEqual(again.data["id"], first.data["id"])
        self.assertEqual(WatchSession.objects.count(), 1)

    def test_season_or_movie_is_required(self):
        res = self.client.post("/api/sessions/", {}, format="json")
        self.assertEqual(res.status_code, 400)
        res = self.client.post("/api/sessions/", {"season": self.season.pk, "movie": self.movie.pk}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_finished_season_needs_an_explicit_episode(self):
        self.season.progress = 3
        self.season.save()
        res = self.start()
        self.assertEqual(res.status_code, 400)
        self.assertIn("episode_number", res.data)
        self.assertEqual(self.start(episode_number=2).status_code, 201)

    def test_episode_past_the_total_is_rejected(self):
        res = self.start(episode_number=9)
        self.assertEqual(res.status_code, 400)
        self.assertIn("episode_number", res.data)

    def test_current_returns_the_open_session_or_null(self):
        self.assertIsNone(self.client.get("/api/sessions/current/").data)
        sid = self.start().data["id"]
        self.assertEqual(self.client.get("/api/sessions/current/").data["id"], sid)

    def test_pause_and_resume(self):
        sid = self.start().data["id"]
        WatchSession.objects.filter(pk=sid).update(running_since=timezone.now() - timedelta(seconds=90))
        res = self.client.post(f"/api/sessions/{sid}/pause/")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.data["is_running"])
        self.assertGreaterEqual(res.data["elapsed_seconds"], 90)
        res = self.client.post(f"/api/sessions/{sid}/resume/")
        self.assertTrue(res.data["is_running"])

    def test_finish_moves_progress_and_keeps_the_thought_as_a_note(self):
        sid = self.start().data["id"]
        res = self.client.post(
            f"/api/sessions/{sid}/finish/", {"episode_score": 9, "thought": "Himmel would have."}, format="json"
        )
        self.assertEqual(res.status_code, 200, res.data)
        self.assertIsNotNone(res.data["finished_at"])
        self.assertEqual(res.data["release_progress"], 2)
        self.assertFalse(res.data["completed_release"])
        note = EpisodeNote.objects.get(season=self.season, episode_number=2)
        self.assertEqual((note.note, note.rating), ("Himmel would have.", 9))
        self.assertEqual(res.data["episode_note"], note.pk)
        self.assertTrue(ActivityEvent.objects.filter(kind=ActivityKind.NOTE_WRITTEN).exists())
        self.assertIsNone(self.client.get("/api/sessions/current/").data)

    def test_finishing_the_last_episode_completes_the_season(self):
        sid = self.start(episode_number=3).data["id"]
        res = self.client.post(f"/api/sessions/{sid}/finish/", {}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertTrue(res.data["completed_release"])
        self.assertEqual(res.data["release_status"], AnimeStatus.COMPLETED)
        # No thought and no score: no empty note is written.
        self.assertFalse(EpisodeNote.objects.exists())

    def test_rewatching_an_earlier_episode_leaves_progress_alone(self):
        self.season.progress = 3
        self.season.save()
        sid = self.start(episode_number=1).data["id"]
        res = self.client.post(f"/api/sessions/{sid}/finish/", {"thought": "Still good."}, format="json")
        self.assertEqual(res.data["release_progress"], 3)

    def test_a_new_thought_is_added_below_an_old_note(self):
        EpisodeNote.objects.create(season=self.season, episode_number=2, note="First time.")
        sid = self.start().data["id"]
        self.client.post(f"/api/sessions/{sid}/finish/", {"thought": "Second time."}, format="json")
        self.assertEqual(EpisodeNote.objects.get().note, "First time.\n\nSecond time.")

    def test_finish_twice_is_rejected(self):
        sid = self.start().data["id"]
        self.client.post(f"/api/sessions/{sid}/finish/", {}, format="json")
        res = self.client.post(f"/api/sessions/{sid}/finish/", {}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_finishing_a_movie_completes_it_and_sets_an_empty_rating(self):
        res = self.client.post("/api/sessions/", {"movie": self.movie.pk}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertIsNone(res.data["episode_number"])
        res = self.client.post(f"/api/sessions/{res.data['id']}/finish/", {"episode_score": 8}, format="json")
        self.assertTrue(res.data["completed_release"])
        self.movie.refresh_from_db()
        self.assertEqual((self.movie.progress_minutes, self.movie.rating), (100, 8))

    def test_delete_discards_without_touching_progress(self):
        sid = self.start().data["id"]
        self.assertEqual(self.client.delete(f"/api/sessions/{sid}/").status_code, 204)
        self.season.refresh_from_db()
        self.assertEqual(self.season.progress, 1)
        self.assertEqual(self.start().status_code, 201)

    def test_list_filters_open(self):
        sid = self.start().data["id"]
        self.client.post(f"/api/sessions/{sid}/finish/", {}, format="json")
        self.start()
        self.assertEqual(len(self.client.get("/api/sessions/?open=true").data), 1)
        self.assertEqual(len(self.client.get("/api/sessions/?open=false").data), 1)


class QuickLogAPITests(APITestCase):
    def setUp(self):
        self.series = AnimeSeries.objects.create(title="Frieren")
        self.season = AnimeSeason.objects.create(
            series=self.series,
            title="Season 1",
            season_number=1,
            total_episodes=3,
            progress=1,
            status=AnimeStatus.WATCHING,
        )
        self.movie = AnimeMovie.objects.create(series=self.series, title="The Movie", total_minutes=100)
        self.other_series = AnimeSeries.objects.create(title="Bocchi the Rock!")
        self.other_season = AnimeSeason.objects.create(
            series=self.other_series, title="Season 1", season_number=1, total_episodes=12
        )

    def log(self, **data):
        return self.client.post("/api/sessions/log/", {"season": self.season.pk, **data}, format="json")

    def test_log_moves_progress_and_defaults_to_next_episode(self):
        # O(1): serializer fetch, open-session check, season lock, full_clean() checks/savepoints, insert/update/activity, response fetch.
        with self.assertNumQueries(22):
            res = self.log()
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["episode_number"], 2)
        self.assertIsNotNone(res.data["finished_at"])
        self.assertEqual(res.data["elapsed_seconds"], 0)
        self.assertFalse(res.data["is_running"])
        self.assertEqual(res.data["release_progress"], 2)
        self.assertEqual(res.data["release_status"], AnimeStatus.WATCHING)
        self.assertFalse(res.data["completed_release"])
        self.assertIsNone(res.data["episode_note"])

    def test_log_last_episode_completes_season(self):
        self.log()
        res = self.log()
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(res.data["episode_number"], 3)
        self.assertTrue(res.data["completed_release"])
        self.assertEqual(res.data["release_status"], AnimeStatus.COMPLETED)

    def test_log_is_idempotent_on_client_id(self):
        first = self.log(episode_number=3, client_id="quick-1")
        again = self.log(episode_number=3, client_id="quick-1")
        self.assertEqual(first.status_code, 201)
        self.assertEqual(again.status_code, 200)
        self.assertEqual(again.data["id"], first.data["id"])
        self.assertEqual(WatchSession.objects.count(), 1)

    def test_log_conflicts_with_same_release_open_session_only(self):
        open_res = self.client.post("/api/sessions/", {"season": self.season.pk}, format="json")
        self.assertEqual(open_res.status_code, 201)

        conflict = self.log()
        self.assertEqual(conflict.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(conflict.data["open_session"]["id"], open_res.data["id"])

        other = self.client.post("/api/sessions/log/", {"season": self.other_season.pk}, format="json")
        self.assertEqual(other.status_code, status.HTTP_201_CREATED, other.data)
        self.assertEqual(other.data["release_progress"], 1)

    def test_log_validation_errors(self):
        self.assertEqual(self.client.post("/api/sessions/log/", {}, format="json").status_code, 400)
        self.assertEqual(
            self.client.post(
                "/api/sessions/log/", {"season": self.season.pk, "movie": self.movie.pk}, format="json"
            ).status_code,
            400,
        )
        self.assertEqual(self.log(episode_number=9).status_code, 400)

    def test_log_movie(self):
        res = self.client.post("/api/sessions/log/", {"movie": self.movie.pk}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertIsNone(res.data["episode_number"])
        self.assertTrue(res.data["completed_release"])
        self.assertEqual(res.data["release_progress"], 100)

    def test_amend_creates_replaces_and_keeps_older_notes(self):
        sid = self.log().data["id"]

        res = self.client.patch(f"/api/sessions/{sid}/", {"thought": "Quiet magic."}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        note = EpisodeNote.objects.get(season=self.season, episode_number=2)
        self.assertEqual(note.note, "Quiet magic.")
        self.assertEqual(res.data["episode_note"], note.pk)

        res = self.client.patch(f"/api/sessions/{sid}/", {"thought": "Even quieter."}, format="json")
        self.assertEqual(res.status_code, 200)
        note.refresh_from_db()
        self.assertEqual(note.note, "Even quieter.")
        self.assertEqual(EpisodeNote.objects.count(), 1)

        res = self.client.patch(f"/api/sessions/{sid}/", {"episode_score": 9}, format="json")
        self.assertEqual(res.status_code, 200)
        note.refresh_from_db()
        self.assertEqual((note.note, note.rating), ("Even quieter.", 9))

    def test_amend_appends_to_older_note_and_rejects_open_session(self):
        EpisodeNote.objects.create(season=self.season, episode_number=2, note="First pass.")
        sid = self.log().data["id"]
        res = self.client.patch(
            f"/api/sessions/{sid}/", {"thought": "Second pass.", "episode_score": 10}, format="json"
        )
        self.assertEqual(res.status_code, 200)
        note = EpisodeNote.objects.get(season=self.season, episode_number=2)
        self.assertEqual((note.note, note.rating), ("First pass.\n\nSecond pass.", 10))

        open_id = self.client.post("/api/sessions/", {"season": self.season.pk}, format="json").data["id"]
        self.assertEqual(
            self.client.patch(f"/api/sessions/{open_id}/", {"episode_score": 8}, format="json").status_code, 400
        )

    def test_unlog_reverts_progress_status_and_notes(self):
        self.log()
        last = self.log()
        self.assertEqual(last.data["release_status"], AnimeStatus.COMPLETED)
        sid = last.data["id"]
        self.client.patch(f"/api/sessions/{sid}/", {"thought": "Great finale."}, format="json")

        res = self.client.post(f"/api/sessions/{sid}/unlog/")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data, {"release_progress": 2, "release_status": AnimeStatus.WATCHING})
        self.assertFalse(EpisodeNote.objects.filter(season=self.season, episode_number=3).exists())
        self.assertFalse(WatchSession.objects.filter(pk=sid).exists())

    def test_unlog_strips_appended_thought_and_handles_moved_progress_and_open_session(self):
        EpisodeNote.objects.create(season=self.season, episode_number=2, note="Older.")
        sid2 = self.log().data["id"]
        self.client.patch(f"/api/sessions/{sid2}/", {"thought": "Appended."}, format="json")
        self.log()  # moves progress to 3

        res = self.client.post(f"/api/sessions/{sid2}/unlog/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["release_progress"], 3)
        self.assertEqual(EpisodeNote.objects.get(season=self.season, episode_number=2).note, "Older.")

        open_id = self.client.post("/api/sessions/", {"season": self.other_season.pk}, format="json").data["id"]
        self.assertEqual(self.client.post(f"/api/sessions/{open_id}/unlog/").status_code, 400)
