from datetime import timedelta

from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    EpisodeNote,
    ExternalId,
    FavoriteCharacter,
    Genre,
    Image,
    Moment,
    MomentKind,
    RankEntry,
    RankKind,
    RankList,
    Studio,
    WatchSession,
)
from .services import rankings
from .services import sessions as session_service
from .test_moments import GIF, LOCAL_MEDIA


@LOCAL_MEDIA
class BackupRoundTripTests(APITestCase):
    def setUp(self):
        self.image = Image.objects.create(file=SimpleUploadedFile("frame.gif", GIF, content_type="image/gif"))
        frieren = AnimeSeries.objects.create(title="Frieren")
        frieren.genres.add(Genre.objects.create(name="Fantasy"))
        season = AnimeSeason.objects.create(series=frieren, title="Season 1", season_number=1, total_episodes=28)
        season.studios.add(Studio.objects.create(name="Madhouse"))
        EpisodeNote.objects.create(season=season, episode_number=1, note="Time passes.", rating=9)
        movie = AnimeMovie.objects.create(series=AnimeSeries.objects.create(title="Mushishi"), title="Drops of Bells")
        himmel = FavoriteCharacter.objects.create(series=frieren, name="Himmel")
        line = Moment.objects.create(kind=MomentKind.LINE, series=frieren, season=season, episode_number=1, text="Hmm.")
        line.characters.add(himmel)
        line.source_meta = {"site": "anikoto", "url": "https://example.com/watch/1"}
        line.clip_public_id, line.clip_bytes, line.clip_duration_seconds = "anime_log/clips/ep1", 2048, 12.5
        line.save()
        for value, target in (("52991", {}), ("frieren-s1", {"season": season})):
            ExternalId.objects.create(provider="anikoto", value=value, series=frieren, **target)
        line.image_links.create(image=self.image, position=0)
        Moment.objects.create(kind=MomentKind.SCENE, series=frieren, text="The flower field.")
        rankings.place(RankKind.ANIME, movie)
        rankings.place(RankKind.ANIME, frieren)
        rankings.place(RankKind.LINE, line)
        rankings.place(RankKind.CHARACTER, himmel)
        comfort = RankList.objects.create(name="Comfort", kind=RankKind.ANIME)
        rankings.add_to_list(comfort, frieren)
        session, _ = session_service.start(season=season, episode_number=2)
        session_service.finish(session, episode_score=8, thought="Quiet.")
        session_service.start(movie=movie)  # still open: not in the backup
        # Written long ago: a restored journal must not say everything happened today.
        long_ago = timezone.now() - timedelta(days=400)
        for model in (Moment, EpisodeNote, AnimeSeason):
            model.objects.update(created_at=long_ago)

    def export(self):
        res = self.client.get("/api/export/")
        self.assertEqual(res.status_code, 200)
        return res.json()

    def restore(self, data):
        res = self.client.post("/api/import/json/", data, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        return res.data["imported"]

    def snapshot(self):
        return {
            "moments": sorted(
                (str(m.uuid), m.kind, m.text, m.episode_number, [c.name for c in m.characters.all()], [i.pk for i in m.images.all()])
                for m in Moment.objects.all()
            ),
            "anime": [str(e.content_object) for e in RankEntry.objects.filter(kind=RankKind.ANIME).order_by("position")],
            "line": [str(e.content_object.uuid) for e in RankEntry.objects.filter(kind=RankKind.LINE)],
            "character": [e.content_object.name for e in RankEntry.objects.filter(kind=RankKind.CHARACTER)],
            "lists": [(rl.name, [str(i.content_object) for i in rl.items.all()]) for rl in RankList.objects.all()],
            "sessions": [(s.episode_number, s.episode_score, s.thought) for s in WatchSession.objects.filter(finished_at__isnull=False)],
            "notes": [(n.episode_number, n.note, n.rating) for n in EpisodeNote.objects.all()],
            "written": sorted(
                [("moment", str(m.uuid), m.created_at) for m in Moment.objects.all()]
                + [("note", str(n.episode_number), n.created_at) for n in EpisodeNote.objects.all()]
                + [("season", s.title, s.created_at) for s in AnimeSeason.objects.all()]
            ),
            "clips": sorted(
                (m.clip_public_id, m.clip_bytes, m.clip_duration_seconds, str(m.source_meta)) for m in Moment.objects.all()
            ),
            "links": [(e.value, e.series.title, e.season and e.season.title) for e in ExternalId.objects.all()],
            "studios": [s.name for s in AnimeSeason.objects.get(series__title="Frieren").studios.all()],
            "genres": [g.name for g in AnimeSeries.objects.get(title="Frieren").genres.all()],
        }

    def test_export_then_restore_into_an_empty_journal_gives_it_all_back(self):
        data = self.export()
        self.assertEqual(data["version"], "2.0")
        self.assertEqual(len(data["moments"]), 2)
        self.assertEqual(len(data["sessions"]), 1)
        before = self.snapshot()

        AnimeSeries.objects.all().delete()
        RankList.objects.all().delete()
        Genre.objects.all().delete()
        Studio.objects.all().delete()
        self.assertFalse(Moment.objects.exists())

        imported = self.restore(data)
        self.assertEqual(imported["moments"], 2)
        self.assertEqual(imported["ranked"], 4)
        self.assertEqual(imported["lists"], 1)
        self.assertEqual(imported["sessions"], 1)
        self.assertEqual(imported["episode_notes"], 2)  # episode 1, and episode 2 from the finished session
        self.assertNotIn("skipped_images", imported)
        self.assertEqual(self.snapshot(), before)

    def test_restoring_the_same_file_again_adds_nothing(self):
        data = self.export()
        before = self.snapshot()
        imported = self.restore(data)
        for key in ("series", "characters", "episode_notes", "moments", "ranked", "lists", "sessions", "external_ids"):
            self.assertEqual(imported.get(key, 0), 0, key)
        self.assertEqual(self.snapshot(), before)

    def test_a_clip_that_is_not_one_of_ours_is_left_out(self):
        data = self.export()
        for moment in data["moments"]:
            moment["clip"] = {"public_id": "someone-else/video", "bytes": 1}
        AnimeSeries.objects.all().delete()
        self.assertEqual(self.restore(data)["moments"], 2)
        self.assertFalse(Moment.objects.exclude(clip_public_id="").exists())

    def test_missing_images_and_unknown_shows_are_skipped_not_fatal(self):
        data = self.export()
        AnimeSeries.objects.all().delete()
        self.image.delete()
        data["moments"].append({"uuid": "6f1c2a4e-1111-4c4c-9c9c-000000000001", "kind": "SCENE", "series": "Nowhere", "text": "x"})
        data["moments"].append({"uuid": "not-a-uuid", "kind": "SCENE", "series": "Frieren", "text": "x"})
        data["sessions"].append({"uuid": "6f1c2a4e-1111-4c4c-9c9c-000000000002", "target": {"type": "season", "series": "Frieren", "season_number": 1}})
        imported = self.restore(data)
        self.assertEqual(imported["moments"], 2)
        self.assertEqual(imported["skipped_images"], 1)
        self.assertEqual(imported["skipped_moments"], 1)
        self.assertEqual(imported["sessions"], 1)

    def test_an_older_backup_without_the_new_sections_still_restores(self):
        data = self.export()
        for key in ("moments", "rankings", "rank_lists", "sessions"):
            data.pop(key)
        AnimeSeries.objects.all().delete()
        imported = self.restore(data)
        self.assertEqual(imported["series"], 2)
        self.assertEqual(Moment.objects.count(), 0)
