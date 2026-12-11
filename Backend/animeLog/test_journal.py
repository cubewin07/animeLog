from datetime import date, datetime, timezone as dt_timezone

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase

from .models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    EpisodeNote,
    FavoriteCharacter,
    Image,
    Moment,
    MomentKind,
    Rewatch,
)
from .services.journal import journal_feed
from .test_moments import GIF, LOCAL_MEDIA


@LOCAL_MEDIA
class JournalFeedServiceTests(TestCase):
    def setUp(self):
        self.cover = Image.objects.create(file=SimpleUploadedFile("cover.gif", GIF, content_type="image/gif"))
        self.frieren = AnimeSeries.objects.create(
            title="Frieren",
            japanese_title="葬送のフリーレン",
            cover_image=self.cover,
        )
        self.season = AnimeSeason.objects.create(
            series=self.frieren,
            title="Season 1",
            season_number=1,
            rating=10,
            finish_date=date(2025, 3, 10),
            notes="Time feels different when you slow down.",
        )
        self.movie = AnimeMovie.objects.create(
            series=self.frieren,
            title="Epilogue Movie",
            rating=9,
            finish_date=date(2025, 3, 12),
            notes="A quiet coda.",
        )
        self.ep_note = EpisodeNote.objects.create(
            season=self.season,
            episode_number=1,
            note="The funeral changed everything.",
            rating=9,
        )
        EpisodeNote.objects.filter(pk=self.ep_note.pk).update(
            created_at=datetime(2025, 3, 11, 12, 0, tzinfo=dt_timezone.utc)
        )
        self.portrait = Image.objects.create(file=SimpleUploadedFile("himmel.gif", GIF, content_type="image/gif"))
        self.frame_second = Image.objects.create(file=SimpleUploadedFile("frame2.gif", GIF, content_type="image/gif"))
        self.frame_first = Image.objects.create(file=SimpleUploadedFile("frame1.gif", GIF, content_type="image/gif"))
        self.himmel = FavoriteCharacter.objects.create(
            series=self.frieren,
            name="Himmel",
            why="Kindness remembered outlives the hero.",
            cover_image=self.portrait,
        )
        self.line_moment = Moment.objects.create(
            kind=MomentKind.LINE,
            series=self.frieren,
            season=self.season,
            episode_number=2,
            timestamp_seconds=145,
            text="It was a mere ten years.",
            why="Shows how elves measure a human lifetime.",
        )
        self.line_moment.characters.add(self.himmel)
        self.line_moment.image_links.create(image=self.frame_second, position=1)
        self.line_moment.image_links.create(image=self.frame_first, position=0)
        Moment.objects.filter(pk=self.line_moment.pk).update(
            created_at=datetime(2025, 3, 13, 12, 0, tzinfo=dt_timezone.utc)
        )
        self.scene_moment = Moment.objects.create(
            kind=MomentKind.SCENE,
            series=self.frieren,
            movie=self.movie,
            text="Sunrise over Aureole.",
            why="Silence carries the reunion.",
        )
        self.scene_moment.characters.add(self.himmel)
        Moment.objects.filter(pk=self.scene_moment.pk).update(
            created_at=datetime(2025, 3, 14, 12, 0, tzinfo=dt_timezone.utc)
        )
        self.rewatch = Rewatch.objects.create(
            content_object=self.season,
            episode_number=1,
            start_date=date(2025, 4, 1),
            finish_date=date(2025, 4, 2),
            rating=10,
            notes="Hit harder the second time.",
        )

        # Blank or whitespace-only texts must be skipped.
        self.other = AnimeSeries.objects.create(title="Mushishi")
        AnimeSeason.objects.create(series=self.other, title="S1", season_number=1, notes="   ")
        AnimeMovie.objects.create(series=self.other, title="M1", notes=None)
        FavoriteCharacter.objects.create(series=self.other, name="Ginko", why="  ")
        Moment.objects.create(kind=MomentKind.SCENE, series=self.other, text="Mist", why="")
        Rewatch.objects.create(content_object=self.other, notes="  ")

    def test_builds_all_five_kinds_and_skips_blank_texts(self):
        feed = journal_feed()
        self.assertEqual(feed["count"], 7)
        by_id = {entry["id"]: entry for entry in feed["results"]}

        # Rewatch
        rw = by_id[f"rewatch-{self.rewatch.pk}"]
        self.assertEqual(rw["kind"], "rewatch")
        self.assertEqual(rw["date"], "2025-04-02")
        self.assertEqual(rw["rating"], 10)
        self.assertEqual(rw["release"], {"type": "season", "id": self.season.pk, "title": "Season 1"})
        self.assertEqual(rw["episode_number"], 1)
        self.assertEqual(rw["series"]["japanese_title"], "葬送のフリーレン")
        self.assertTrue(rw["series"]["cover_url"])

        # Line moment attaches main character and first frame by display order; scene moment keeps both null
        line = by_id[f"moment-{self.line_moment.pk}"]
        self.assertEqual(
            line["moment"],
            {
                "id": self.line_moment.pk,
                "kind": "LINE",
                "text": "It was a mere ten years.",
                "timestamp_seconds": 145,
                "image_url": self.frame_first.url,
            },
        )
        self.assertEqual(
            line["character"],
            {"id": self.himmel.pk, "name": "Himmel", "image_url": self.portrait.url},
        )
        self.assertEqual(line["episode_number"], 2)

        scene = by_id[f"moment-{self.scene_moment.pk}"]
        self.assertIsNone(scene["character"])
        self.assertIsNone(scene["moment"]["image_url"])
        self.assertEqual(scene["release"], {"type": "movie", "id": self.movie.pk, "title": "Epilogue Movie"})

        # Season/movie lessons, episode note, and character
        lesson_s = by_id[f"lesson-season-{self.season.pk}"]
        self.assertEqual((lesson_s["date"], lesson_s["rating"]), ("2025-03-10", 10))
        lesson_m = by_id[f"lesson-movie-{self.movie.pk}"]
        self.assertEqual((lesson_m["date"], lesson_m["rating"]), ("2025-03-12", 9))
        ep = by_id[f"episode-{self.ep_note.pk}"]
        self.assertEqual((ep["date"], ep["rating"], ep["episode_number"]), ("2025-03-11", 9, 1))
        ch = by_id[f"character-{self.himmel.pk}"]
        self.assertIsNone(ch["date"])
        self.assertIsNone(ch["rating"])
        self.assertEqual(ch["character"], {"id": self.himmel.pk, "name": "Himmel", "image_url": self.portrait.url})

        # Character without portrait returns image_url: None
        fern = FavoriteCharacter.objects.create(series=self.frieren, name="Fern", why="Steadiness.")
        fern_entry = next(e for e in journal_feed(kinds=["character"])["results"] if e["id"] == f"character-{fern.pk}")
        self.assertEqual(fern_entry["character"], {"id": fern.pk, "name": "Fern", "image_url": None})

    def test_ordering_rules_newest_first_null_last_kind_ties_and_id_desc(self):
        same_day = date(2025, 5, 1)
        s_tie = AnimeSeason.objects.create(
            series=self.other, title="Tie", season_number=2, finish_date=same_day, notes="Lesson tie"
        )
        ep_tie = EpisodeNote.objects.create(season=s_tie, episode_number=1, note="Episode tie")
        EpisodeNote.objects.filter(pk=ep_tie.pk).update(
            created_at=datetime(2025, 5, 1, 8, 0, tzinfo=dt_timezone.utc)
        )
        m_tie_low = Moment.objects.create(kind=MomentKind.CHARACTER, series=self.other, text="Walk", why="Moment low")
        Moment.objects.filter(pk=m_tie_low.pk).update(
            created_at=datetime(2025, 5, 1, 8, 0, tzinfo=dt_timezone.utc)
        )
        # Create a higher numeric PK (> 10) to verify numeric descending order rather than string order.
        for i in range(9):
            Moment.objects.create(kind=MomentKind.SCENE, series=self.other, text=f"Filler {i}", why="")
        m_tie_high = Moment.objects.create(kind=MomentKind.SCENE, series=self.other, text="Bell", why="Moment high")
        Moment.objects.filter(pk=m_tie_high.pk).update(
            created_at=datetime(2025, 5, 1, 8, 0, tzinfo=dt_timezone.utc)
        )
        rw_tie = Rewatch.objects.create(content_object=self.other, start_date=same_day, notes="Rewatch tie")
        rw_null = Rewatch.objects.create(content_object=self.other, notes="Undated rewatch")

        ids = [entry["id"] for entry in journal_feed()["results"]]
        # Same-day tie order: episode -> lesson -> moment (high pk before low pk) -> rewatch
        self.assertEqual(
            ids[:5],
            [
                f"episode-{ep_tie.pk}",
                f"lesson-season-{s_tie.pk}",
                f"moment-{m_tie_high.pk}",
                f"moment-{m_tie_low.pk}",
                f"rewatch-{rw_tie.pk}",
            ],
        )
        # Null-date entries come last, ordered by kind (character before rewatch)
        self.assertEqual(ids[-2:], [f"character-{self.himmel.pk}", f"rewatch-{rw_null.pk}"])

    def test_filters_combine_and_paging_is_stable(self):
        # q matches character name even when text doesn't contain it
        by_char = journal_feed(q="himmel")
        self.assertEqual(
            {e["id"] for e in by_char["results"]},
            {f"moment-{self.line_moment.pk}", f"character-{self.himmel.pk}"},
        )

        # kind + q + series_id combined
        filtered = journal_feed(kinds=["lesson", "rewatch"], q="second", series_id=self.frieren.pk)
        self.assertEqual([e["id"] for e in filtered["results"]], [f"rewatch-{self.rewatch.pk}"])

        # paging and stable IDs across calls
        page1 = journal_feed(limit=2, offset=0)
        page2 = journal_feed(limit=2, offset=2)
        self.assertEqual(page1["count"], 7)
        self.assertEqual(page2["count"], 7)
        self.assertEqual(len(page1["results"]), 2)
        self.assertEqual(len(page2["results"]), 2)
        self.assertNotEqual(page1["results"][0]["id"], page2["results"][0]["id"])
        self.assertEqual([e["id"] for e in journal_feed(limit=2, offset=0)["results"]], [e["id"] for e in page1["results"]])

        with self.assertRaises(ValueError):
            journal_feed(kinds=["unknown"])
