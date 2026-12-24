import json
import os
import stat
import tempfile
from datetime import date
from pathlib import Path

from django.test import override_settings
from rest_framework.test import APITestCase

from .models import AnimeMovie, AnimeSeason, AnimeSeries, ClientToken, Rewatch
from .services.around import LIMIT, around
from .services.export import generate_journal_json, generate_journal_markdown
from .services.importer import import_journal_json
from .services.pulse_days import MAX_DAYS, days_between

TODAY = date(2026, 6, 1)


class ContextTestCase(APITestCase):
    def setUp(self):
        self.series = AnimeSeries.objects.create(title="Frieren")
        self.season = self.season_of(self.series, start=date(2026, 3, 1), finish=date(2026, 3, 20))

    def season_of(self, series, start=None, finish=None, status="COMPLETED", number=1):
        if isinstance(series, str):
            series = AnimeSeries.objects.create(title=series)
        return AnimeSeason.objects.create(
            series=series, title=f"Season {number}", season_number=number, status=status, start_date=start, finish_date=finish
        )


class ContextNoteTests(ContextTestCase):
    def test_every_kind_of_watch_keeps_one(self):
        movie = AnimeMovie.objects.create(series=self.series, title="Film")
        rewatch = Rewatch.objects.create(content_object=self.season)
        for url in (f"/api/seasons/{self.season.pk}/", f"/api/movies/{movie.pk}/", f"/api/rewatches/{rewatch.pk}/"):
            self.assertIsNone(self.client.get(url).data["context"])
            response = self.client.patch(url, {"context": "Rainy week in Da Nang."}, format="json")
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(self.client.get(url).data["context"], "Rainy week in Da Nang.")

    def test_a_backup_brings_it_back(self):
        AnimeSeason.objects.update(context="With Mai, before the exams.")
        AnimeMovie.objects.create(series=self.series, title="Film", context="On the night train.")
        Rewatch.objects.create(content_object=self.season, context="Alone this time.")
        saved = json.loads(json.dumps(generate_journal_json(), default=str))
        markdown = generate_journal_markdown()
        for words in ("With Mai, before the exams.", "On the night train.", "Alone this time."):
            self.assertIn(words, markdown)
        AnimeSeries.objects.all().delete()
        Rewatch.objects.all().delete()
        import_journal_json(saved)
        self.assertEqual(AnimeSeason.objects.get().context, "With Mai, before the exams.")
        self.assertEqual(AnimeMovie.objects.get().context, "On the night train.")
        self.assertEqual(Rewatch.objects.get().context, "Alone this time.")

    def test_search_finds_it(self):
        AnimeSeason.objects.update(notes="Small kindnesses last.", context="Rainy week in Da Nang.")
        notes = self.client.get("/api/search/", {"q": "da nang"}).data["notes"]
        self.assertEqual([n["snippet"] for n in notes], ["Rainy week in Da Nang."])
        notes = self.client.get("/api/search/", {"q": "kindness"}).data["notes"]
        self.assertEqual([n["snippet"] for n in notes], ["Small kindnesses last."])

    def test_then_and_now_tells_the_lives_apart(self):
        AnimeSeason.objects.update(context="With Mai.")
        Rewatch.objects.create(content_object=self.season, context="Alone.")
        passes = self.client.get(f"/api/seasons/{self.season.pk}/then-and-now/").data["passes"]
        self.assertEqual([p["context"] for p in passes], ["With Mai.", "Alone."])


class AroundTests(ContextTestCase):
    def titles(self, watch=None):
        return [w["series"]["title"] for w in around(watch or self.season, TODAY)["watches"]]

    def test_lists_what_overlaps_or_comes_within_a_week(self):
        self.season_of("During", date(2026, 3, 5), date(2026, 3, 8))
        self.season_of("A week before", date(2026, 2, 1), date(2026, 2, 22))
        self.season_of("Eight days before", date(2026, 2, 1), date(2026, 2, 21))
        self.season_of("Right after", None, date(2026, 3, 27))
        self.season_of("Planned", date(2026, 3, 5), None, status="PLAN_TO_WATCH")
        self.season_of("No dates")
        self.assertEqual(self.titles(), ["A week before", "During", "Right after"])

    def test_what_still_runs_reaches_today(self):
        self.season_of("Still going", date(2025, 1, 1), status="WATCHING")
        self.season_of("Dropped long ago", date(2025, 1, 1), status="DROPPED")
        self.assertEqual(self.titles(), ["Still going"])
        watching = AnimeSeason.objects.get(series__title="Still going")
        found = around(watching, TODAY)
        self.assertEqual((found["from"], found["to"], found["ongoing"]), ("2025-01-01", "2026-06-01", True))

    def test_rewatches_count_but_single_episodes_do_not(self):
        other = self.season_of("Mushishi", date(2020, 1, 1), date(2020, 2, 1))
        Rewatch.objects.create(content_object=other, start_date=date(2026, 3, 2), finish_date=date(2026, 3, 9), rating=9)
        Rewatch.objects.create(content_object=other, start_date=date(2026, 3, 3), episode_number=4)
        whole_show = Rewatch.objects.create(content_object=self.series, finish_date=date(2026, 3, 9))
        found = around(self.season, TODAY)["watches"]
        self.assertEqual([(w["series"]["title"], w["is_rewatch"], w["rating"]) for w in found],
                         [("Mushishi", True, 9), ("Frieren", True, None)])
        self.assertIsNone(found[1]["release"])
        # From the rewatch's side, the season is what is near; never the rewatch itself
        self.assertEqual(self.titles(whole_show), ["Frieren", "Mushishi"])
        self.assertEqual(self.client.get(f"/api/rewatches/{whole_show.pk}/around/").data["from"], "2026-03-09")

    def test_a_long_watch_keeps_the_closest(self):
        for n in range(LIMIT + 3):
            self.season_of(f"Show {n}", date(2026, 3, 1), date(2026, 3, 2 + n))
        found = around(self.season, TODAY)
        self.assertEqual((len(found["watches"]), found["more"]), (LIMIT, 3))
        self.assertNotIn("Show 0", [w["series"]["title"] for w in found["watches"]])

    def test_without_dates_there_is_no_time_to_look_at(self):
        response = self.client.get(f"/api/seasons/{self.season_of('Undated').pk}/around/")
        self.assertEqual(response.data, {"from": None, "to": None, "ongoing": False, "watches": [], "more": 0})


class WorkDaysTests(APITestCase):
    """Against a stand-in for the `pulse` command, never the one installed here."""

    def pulse(self, body):
        folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        script = folder / "pulse"
        script.write_text(f"#!/bin/sh\necho \"$3 TZ=[$TZ]\" >> '{folder}/asked'\n{body}\n")
        script.chmod(script.stat().st_mode | stat.S_IXUSR)
        self.enterContext(override_settings(PULSE_COMMAND=str(script)))
        return folder / "asked"

    def day(self, **changes):
        none = {"pass": 0, "fail": 0}
        return json.dumps({
            "summary_v": 1, "commits": 0, "tests": none, "repos": {}, "focus": {"sessions": 0, "min": 0},
            "presence": {"active_min": 0, "idle_min": 0, "away_min": 0, "untracked_min": 1440}, "new_field": 1, **changes,
        })

    def test_adds_up_the_recorded_days(self):
        def work(commits, tests=0):
            runs = {"pass": tests, "fail": 0}
            return {"commits": commits, "pushes": 0, "tests": runs, "builds": {"pass": 0, "fail": 0}}

        presence = {"active_min": 60, "idle_min": 0, "away_min": 0, "untracked_min": 0}
        first = self.day(commits=3, repos={"me/a": work(1), "me/b": work(2)}, focus={"min": 50}, presence=presence)
        second = self.day(commits=1, repos={"me/a": work(1), "me/c": work(0, tests=9), "me/d": work(0, tests=1)})
        asked = self.pulse(f"case $3 in 2026-03-01) echo '{first}';; 2026-03-02) echo '{second}';; *) echo '{self.day()}';; esac")
        found = self.client.get("/api/work-days/", {"start": "2026-02-27", "end": "2026-03-03"}).data["work"]
        self.assertEqual(found, {"days": 2, "commits": 4, "focus_min": 50, "active_min": 60, "projects": ["me/a", "me/b", "me/c"]})
        lines = sorted(asked.read_text().splitlines())
        self.assertEqual(len(lines), 5)
        # Django's own time zone would cut the days in the wrong place
        self.assertEqual(os.environ.get("TZ"), "UTC")
        self.assertTrue(all(line.endswith("TZ=[]") for line in lines), lines)

    def test_stays_quiet_without_a_history(self):
        span = (date(2026, 3, 1), date(2026, 3, 9))
        for body in ("echo 'pulse: unknown command \"query\"' >&2; exit 2", "echo '{\"summary_v\": 2}'", "echo oops", f"echo '{self.day()}'"):
            with self.subTest(body=body):
                asked = self.pulse(body)
                self.assertIsNone(days_between(*span))
        # An answer that cannot be read is asked for once, not for every day
        asked = self.pulse("exit 2")
        days_between(*span)
        self.assertEqual(len(asked.read_text().splitlines()), 1)
        with override_settings(PULSE_COMMAND="/nowhere/pulse"):
            self.assertIsNone(days_between(*span))

    def test_a_very_long_watch_counts_its_last_year(self):
        asked = self.pulse(f"echo '{self.day(commits=1)}'")
        self.assertEqual(days_between(date(2020, 1, 1), date(2026, 3, 1))["days"], MAX_DAYS)
        self.assertEqual(min(asked.read_text().splitlines())[:10], "2025-03-01")

    def test_checks_the_range_and_keeps_client_tokens_out(self):
        self.pulse("exit 2")
        self.assertEqual(self.client.get("/api/work-days/", {"start": "soon"}).status_code, 400)
        span = {"start": "2026-03-02", "end": "2026-03-01"}
        self.assertEqual(self.client.get("/api/work-days/", span).data, {"work": None})
        _, key = ClientToken.create_token(name="Extension", scopes=["read"])
        response = self.client.get("/api/work-days/", span, HTTP_AUTHORIZATION=f"Token {key}")
        self.assertEqual(response.status_code, 403)
