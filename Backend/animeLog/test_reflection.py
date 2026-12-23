from datetime import date, datetime, timedelta, timezone as dt_timezone
from pathlib import Path

from django.conf import settings
from rest_framework.test import APITestCase

from .models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    EpisodeNote,
    Genre,
    LessonRevision,
    Rewatch,
)
from .management.commands.sync_questions import COPIES
from .services import lessons, questions
from .services.backup import restore_created_at
from .services.export import generate_journal_markdown
from .services.importer import import_journal_json

NOW = datetime(2026, 6, 1, 12, tzinfo=dt_timezone.utc)


class ReflectionTestCase(APITestCase):
    def setUp(self):
        self.series = AnimeSeries.objects.create(title="Frieren")
        self.season = AnimeSeason.objects.create(
            series=self.series,
            title="Season 1",
            season_number=1,
            rating=7,
            total_episodes=5,
            finish_date=date(2024, 3, 10),
            notes="Small kindnesses last.",
        )

    def answer(self, verdict="STILL_TRUE", text="", target=None, days_ago=0, now=NOW):
        revision = LessonRevision.objects.create(content_object=target or self.season, verdict=verdict, text=text)
        LessonRevision.objects.filter(pk=revision.pk).update(created_at=now - timedelta(days=days_ago))
        return revision


class LessonOfTheDayTests(ReflectionTestCase):
    def test_an_old_lesson_comes_back(self):
        lesson = lessons.lesson_of_the_day(NOW)
        self.assertEqual(
            (lesson["target_type"], lesson["target_id"], lesson["text"], lesson["date"]),
            ("season", self.season.pk, "Small kindnesses last.", "2024-03-10"),
        )

    def test_a_new_lesson_waits(self):
        AnimeSeason.objects.update(finish_date=date(2026, 5, 1))
        self.assertIsNone(lessons.lesson_of_the_day(NOW))

    def test_empty_notes_are_not_lessons(self):
        AnimeSeason.objects.update(notes="   ")
        self.assertIsNone(lessons.lesson_of_the_day(NOW))

    def test_answering_ends_the_day_and_rests_the_lesson(self):
        self.answer()
        self.assertIsNone(lessons.lesson_of_the_day(NOW))
        self.assertIsNone(lessons.lesson_of_the_day(NOW + timedelta(days=89)))
        self.assertIsNotNone(lessons.lesson_of_the_day(NOW + timedelta(days=91)))

    def test_the_newest_wording_comes_back_and_the_original_stays(self):
        self.answer("REVISED", "First rewording", days_ago=300)
        self.answer("REVISED", "Second rewording", days_ago=200)
        self.answer("DIFFERENT", "Not so sure", days_ago=100)
        lesson = lessons.lesson_of_the_day(NOW)
        self.assertEqual(lesson["text"], "Second rewording")
        self.assertEqual(lesson["original"], "Small kindnesses last.")

    def test_the_same_lesson_all_day(self):
        for number in range(2, 12):
            AnimeSeason.objects.create(
                series=self.series, title=f"S{number}", season_number=number, notes="x", finish_date=date(2024, 1, 1)
            )
        morning = lessons.lesson_of_the_day(NOW)
        self.assertEqual(morning, lessons.lesson_of_the_day(NOW + timedelta(hours=1)))
        days = {lessons.lesson_of_the_day(NOW + timedelta(days=n))["target_id"] for n in range(30)}
        self.assertGreater(len(days), 3)

    def test_older_loved_and_unanswered_lessons_weigh_more(self):
        base = lessons._weight(365, 6, 0)
        self.assertGreater(lessons._weight(900, 6, 0), base)
        self.assertGreater(lessons._weight(365, 10, 0), base)
        self.assertLess(lessons._weight(365, 6, 1), base)

    def test_movies_and_episode_thoughts_come_back_too(self):
        AnimeSeason.objects.update(notes="")
        note = EpisodeNote.objects.create(season=self.season, episode_number=3, note="The flowers.")
        restore_created_at(note, "2024-02-01T00:00:00+00:00")
        lesson = lessons.lesson_of_the_day(NOW)
        self.assertEqual((lesson["target_type"], lesson["episode_number"]), ("episode", 3))
        note.delete()
        AnimeMovie.objects.create(
            series=self.series, title="Film", notes="Go home sometimes.", finish_date=date(2024, 1, 1)
        )
        self.assertEqual(lessons.lesson_of_the_day(NOW)["release"]["type"], "movie")


class LessonApiTests(ReflectionTestCase):
    def post(self, **data):
        return self.client.post(
            "/api/lessons/", {"target_type": "season", "target_id": self.season.pk, **data}, format="json"
        )

    def test_today_then_answer(self):
        self.assertEqual(self.client.get("/api/lessons/today/").data["lesson"]["target_id"], self.season.pk)
        response = self.post(verdict="REVISED", text="  Kindness is a habit. ")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["text"], "Kindness is a habit.")
        self.assertIsNone(self.client.get("/api/lessons/today/").data["lesson"])
        self.season.refresh_from_db()
        self.assertEqual(self.season.notes, "Small kindnesses last.")

    def test_bad_answers(self):
        self.assertEqual(self.post(verdict="REVISED", text=" ").status_code, 400)
        self.assertEqual(self.post(verdict="NOPE").status_code, 400)
        self.assertEqual(self.post(verdict="STILL_TRUE", target_id=999).status_code, 400)
        self.assertEqual(self.post(verdict="STILL_TRUE", target_type="series").status_code, 400)
        self.assertEqual(LessonRevision.objects.count(), 0)

    def test_list_for_one_show(self):
        other = AnimeSeries.objects.create(title="Other")
        elsewhere = AnimeMovie.objects.create(series=other, title="Film", notes="x")
        note = EpisodeNote.objects.create(season=self.season, episode_number=1, note="y")
        self.answer(target=elsewhere)
        self.answer(days_ago=2)
        self.answer(target=note, days_ago=1)
        found = self.client.get("/api/lessons/", {"series": self.series.pk}).data
        found = found["results"] if isinstance(found, dict) else found
        self.assertEqual([r["target_type"] for r in found], ["episode", "season"])
        self.assertEqual(self.client.get("/api/lessons/", {"series": "x"}).status_code, 400)

    def test_deleting_an_answer_can_be_undone(self):
        revision = self.answer("DIFFERENT", "Hm")
        token = self.client.delete(f"/api/lessons/{revision.pk}/").data["undo"]
        self.assertFalse(LessonRevision.objects.exists())
        self.assertEqual(self.client.post(f"/api/undo/{token}/").status_code, 200)
        self.assertEqual(LessonRevision.objects.get().text, "Hm")

    def test_answers_go_and_come_back_with_their_season(self):
        self.answer("DIFFERENT", "Hm")
        token = self.client.delete(f"/api/seasons/{self.season.pk}/").data["undo"]
        self.assertFalse(LessonRevision.objects.exists())
        self.assertEqual(self.client.post(f"/api/undo/{token}/").status_code, 200)
        self.assertEqual(LessonRevision.objects.get().content_object, self.season)


class LetterTests(ReflectionTestCase):
    def test_a_letter_is_saved_on_seasons_and_movies(self):
        movie = AnimeMovie.objects.create(series=self.series, title="Film")
        for url in (f"/api/seasons/{self.season.pk}/", f"/api/movies/{movie.pk}/"):
            response = self.client.patch(url, {"expectation": "I need something quiet."}, format="json")
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(self.client.get(url).data["expectation"], "I need something quiet.")


class BackupTests(ReflectionTestCase):
    def test_letters_and_answers_survive_a_backup(self):
        note = EpisodeNote.objects.create(season=self.season, episode_number=2, note="Rain.")
        AnimeSeason.objects.update(expectation="Show me patience.")
        self.answer("REVISED", "Kindness is a habit.", days_ago=5)
        self.answer("STILL_TRUE", target=note, days_ago=3)
        data = self.client.get("/api/export/").json()
        AnimeSeries.objects.all().delete()
        self.assertFalse(LessonRevision.objects.exists())

        self.assertEqual(import_journal_json(data)["imported"]["lesson_revisions"], 2)
        self.assertEqual(AnimeSeason.objects.get().expectation, "Show me patience.")
        season_answer, note_answer = LessonRevision.objects.order_by("created_at")
        self.assertEqual(season_answer.content_object, AnimeSeason.objects.get())
        self.assertEqual(season_answer.created_at, NOW - timedelta(days=5))
        self.assertEqual(note_answer.content_object, EpisodeNote.objects.get())
        # Importing again adds nothing
        self.assertNotIn("lesson_revisions", import_journal_json(data)["imported"])

    def test_markdown_has_both(self):
        AnimeSeason.objects.update(expectation="Show me patience.")
        self.answer("REVISED", "Kindness is a habit.")
        markdown = generate_journal_markdown()
        self.assertIn("Show me patience.", markdown)
        self.assertIn("2026-06-01: Revised", markdown)
        self.assertIn("Kindness is a habit.", markdown)


class ThenAndNowTests(ReflectionTestCase):
    def rewatch(self, target=None, **fields):
        return Rewatch.objects.create(content_object=target or self.season, **fields)

    def test_every_pass_in_order_with_its_change(self):
        undated = self.rewatch(rating=9, notes="Still here")
        second = self.rewatch(rating=None, finish_date=date(2025, 1, 1))
        third = self.rewatch(rating=10, start_date=date(2026, 1, 1))
        self.rewatch(rating=1, episode_number=2)
        data = self.client.get(f"/api/seasons/{self.season.pk}/then-and-now/").data
        self.assertEqual([p["rewatch"] for p in data["passes"]], [None, second.pk, third.pk, undated.pk])
        self.assertEqual([p["change"] for p in data["passes"]], [None, None, 3, -1])
        self.assertEqual(data["drift"], [7, 9])
        self.assertEqual(data["passes"][0]["notes"], "Small kindnesses last.")

    def test_one_episode_and_a_movie(self):
        EpisodeNote.objects.create(season=self.season, episode_number=2, note="Rain.", rating=6)
        self.rewatch(rating=8, episode_number=2)
        data = self.client.get(f"/api/seasons/{self.season.pk}/then-and-now/", {"episode": 2}).data
        self.assertEqual((data["drift"], data["passes"][0]["notes"]), ([6, 8], "Rain."))
        movie = AnimeMovie.objects.create(series=self.series, title="Film", rating=8)
        url = f"/api/movies/{movie.pk}/then-and-now/"
        self.assertIsNone(self.client.get(url).data["drift"])
        self.assertEqual(self.client.get(url, {"episode": 1}).status_code, 400)
        self.assertEqual(
            self.client.get(f"/api/seasons/{self.season.pk}/then-and-now/", {"episode": "x"}).status_code, 400
        )


class EpisodeCurveTests(ReflectionTestCase):
    def test_scores_only_with_rewatches_on_their_own_lines(self):
        for number, rating, note in ((1, 6, "Slow"), (2, None, "No score"), (4, 9, "word " * 60)):
            EpisodeNote.objects.create(season=self.season, episode_number=number, rating=rating, note=note)
        for number, rating, year in ((4, 10, 2025), (1, 8, 2025), (1, 9, 2026)):
            Rewatch.objects.create(
                content_object=self.season, episode_number=number, rating=rating, start_date=date(year, 1, 1)
            )
        Rewatch.objects.create(content_object=self.season, rating=10)
        data = self.client.get(f"/api/seasons/{self.season.pk}/curve/").data
        self.assertEqual(data["episodes"], 5)
        self.assertEqual([(p["episode"], p["rating"]) for p in data["first"]], [(1, 6), (4, 9)])
        self.assertLessEqual(len(data["first"][1]["note"]), 160)
        lines = [[(p["episode"], p["rating"]) for p in line] for line in data["rewatches"]]
        self.assertEqual(lines, [[(1, 8), (4, 10)], [(1, 9)]])


class QuestionTests(ReflectionTestCase):
    def test_the_most_specific_come_first(self):
        self.series.genres.add(Genre.objects.create(name="Fantasy"))
        found = self.client.get("/api/questions/", {"for": "lesson", "series": self.series.pk}).data["questions"]
        self.assertIn("ten years", found[0])
        self.assertIn("taking for granted", found[1])
        self.assertTrue(any("what Frieren taught you" in q for q in found))
        self.assertFalse(any("Thors" in q for q in found))

    def test_no_placeholders_are_left(self):
        for kind in questions.KINDS:
            for extra in ({}, {"title": "Mushishi", "character": "Ginko", "episode": 4}):
                found = questions.questions_for(kind, **extra)
                self.assertTrue(found, kind)
                self.assertFalse([q for q in found if "{" in q or "None" in q])

    def test_a_character_question_needs_that_character(self):
        about = lambda name: [q for q in questions.questions_for("character", title="Steins;Gate", character=name) if "timeline" in q]
        self.assertTrue(about("Okabe Rintarou"))
        self.assertFalse(about("Kurisu"))

    def test_bad_requests(self):
        self.assertEqual(self.client.get("/api/questions/", {"for": "nope"}).status_code, 400)
        self.assertEqual(self.client.get("/api/questions/", {"for": "lesson", "series": 999}).status_code, 404)

    def test_the_skill_has_the_same_questions(self):
        for name in COPIES:
            document = (Path(settings.BASE_DIR).parent / name).read_text(encoding="utf-8")
            self.assertEqual(document, questions.with_questions(document), "Run manage.py sync_questions")
