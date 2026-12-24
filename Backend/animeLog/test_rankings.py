from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase

from .models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    AnimeStatus,
    FavoriteCharacter,
    Genre,
    Moment,
    MomentKind,
    RankEntry,
    RankKind,
    RankList,
    RankListItem,
)
from .services import rankings


def ct(obj):
    return ContentType.objects.get_for_model(obj)


class RankingFixtureMixin:
    @classmethod
    def setUpTestData(cls):
        cls.drama = Genre.objects.create(name="Drama")
        cls.action = Genre.objects.create(name="Action")
        cls.fantasy = Genre.objects.create(name="Fantasy")

        def show(title, *genres):
            s = AnimeSeries.objects.create(title=title)
            s.genres.set(genres)
            return s

        cls.sg = show("Steins;Gate", cls.drama)
        cls.vs = show("Vinland Saga", cls.drama, cls.action)
        cls.frieren = show("Frieren", cls.fantasy, cls.drama)
        cls.aot = show("Attack on Titan", cls.action)
        cls.ds = show("Demon Slayer", cls.action, cls.fantasy)

        cls.himmel = FavoriteCharacter.objects.create(series=cls.frieren, name="Himmel")
        cls.fern = FavoriteCharacter.objects.create(series=cls.frieren, name="Fern")
        cls.okabe = FavoriteCharacter.objects.create(series=cls.sg, name="Rintaro Okabe")
        cls.erwin = FavoriteCharacter.objects.create(series=cls.aot, name="Erwin Smith")

        cls.funeral = Moment.objects.create(kind=MomentKind.SCENE, series=cls.frieren, text="Funeral")
        cls.no_enemies = Moment.objects.create(kind=MomentKind.LINE, series=cls.vs, text="You have no enemies.")


class RankModelTests(RankingFixtureMixin, TestCase):
    def test_one_entry_per_item_per_kind(self):
        RankEntry.objects.create(kind=RankKind.ANIME, content_type=ct(self.sg), object_id=self.sg.pk, position=0)
        with self.assertRaises(IntegrityError), transaction.atomic():
            RankEntry.objects.create(kind=RankKind.ANIME, content_type=ct(self.sg), object_id=self.sg.pk, position=1)

    def test_target_must_fit_the_kind(self):
        entry = RankEntry(kind=RankKind.CHARACTER, content_type=ct(self.sg), object_id=self.sg.pk, position=0)
        with self.assertRaises(ValidationError):
            entry.full_clean()

    def test_moment_must_match_the_kind(self):
        entry = RankEntry(kind=RankKind.LINE, content_type=ct(self.funeral), object_id=self.funeral.pk, position=0)
        with self.assertRaises(ValidationError) as ctx:
            entry.full_clean()
        self.assertIn("lines", str(ctx.exception))

    def test_seasons_can_be_ranked_as_anime(self):
        season = AnimeSeason.objects.create(series=self.aot, title="Final Season", season_number=4)
        entry = RankEntry(kind=RankKind.ANIME, content_type=ct(season), object_id=season.pk, position=0)
        entry.full_clean()

    def test_deleting_an_item_removes_its_entries_and_list_items(self):
        RankEntry.objects.create(kind=RankKind.CHARACTER, content_type=ct(self.fern), object_id=self.fern.pk, position=0)
        leaders = RankList.objects.create(name="Leaders", kind=RankKind.CHARACTER)
        RankListItem.objects.create(rank_list=leaders, content_type=ct(self.fern), object_id=self.fern.pk)
        self.fern.delete()
        self.assertFalse(RankEntry.objects.filter(kind=RankKind.CHARACTER).exists())
        self.assertFalse(leaders.items.exists())

    def test_list_names_are_unique_per_kind(self):
        RankList.objects.create(name="Leaders", kind=RankKind.CHARACTER)
        RankList.objects.create(name="Leaders", kind=RankKind.CHARACTER_MOMENT)
        with self.assertRaises(IntegrityError), transaction.atomic():
            RankList.objects.create(name="Leaders", kind=RankKind.CHARACTER)

    def test_list_item_must_fit_the_list_kind(self):
        comfort = RankList.objects.create(name="Comfort shows", kind=RankKind.ANIME)
        item = RankListItem(rank_list=comfort, content_type=ct(self.himmel), object_id=self.himmel.pk)
        with self.assertRaises(ValidationError):
            item.full_clean()



def names(entries):
    return [str(getattr(e.content_object, "title", None) or e.content_object.name) for e in entries]


class RankingServiceTests(RankingFixtureMixin, TestCase):
    def rank_shows(self, *shows):
        for show in shows:
            rankings.place(RankKind.ANIME, show)

    def test_place_appends_by_default(self):
        self.rank_shows(self.sg, self.vs, self.frieren)
        self.assertEqual(names(rankings.ranked(RankKind.ANIME)), ["Steins;Gate", "Vinland Saga", "Frieren"])
        self.assertEqual(
            [e.position for e in rankings.ranked(RankKind.ANIME)], [0, 1, 2]
        )

    def test_place_before_and_after(self):
        self.rank_shows(self.sg, self.vs)
        rankings.place(RankKind.ANIME, self.frieren, before=self.vs)
        rankings.place(RankKind.ANIME, self.aot, after=self.sg)
        self.assertEqual(
            names(rankings.ranked(RankKind.ANIME)), ["Steins;Gate", "Attack on Titan", "Frieren", "Vinland Saga"]
        )

    def test_placing_a_ranked_item_moves_it(self):
        self.rank_shows(self.sg, self.vs, self.frieren)
        rankings.place(RankKind.ANIME, self.frieren, before=self.sg)
        self.assertEqual(names(rankings.ranked(RankKind.ANIME)), ["Frieren", "Steins;Gate", "Vinland Saga"])
        self.assertEqual(RankEntry.objects.filter(kind=RankKind.ANIME).count(), 3)

    def test_anchor_must_be_ranked(self):
        self.rank_shows(self.sg)
        with self.assertRaises(ValidationError):
            rankings.place(RankKind.ANIME, self.vs, before=self.ds)

    def test_genre_view_follows_all_time(self):
        self.rank_shows(self.sg, self.vs, self.frieren, self.aot, self.ds)
        drama = names(rankings.ranked(RankKind.ANIME, genre=self.drama))
        action = names(rankings.ranked(RankKind.ANIME, genre=self.action))
        self.assertEqual(drama, ["Steins;Gate", "Vinland Saga", "Frieren"])
        self.assertEqual(action, ["Vinland Saga", "Attack on Titan", "Demon Slayer"])

    def test_moving_inside_a_genre_moves_next_to_the_same_neighbour(self):
        # All-time: SG, VS, Frieren, AoT, DS. Action slice: VS, AoT, DS.
        self.rank_shows(self.sg, self.vs, self.frieren, self.aot, self.ds)
        rankings.move_in_slice(RankKind.ANIME, self.ds, -1, genre=self.action)
        self.assertEqual(
            names(rankings.ranked(RankKind.ANIME)),
            ["Steins;Gate", "Vinland Saga", "Frieren", "Demon Slayer", "Attack on Titan"],
        )
        rankings.move_in_slice(RankKind.ANIME, self.vs, 1, genre=self.action)
        self.assertEqual(
            names(rankings.ranked(RankKind.ANIME, genre=self.action)),
            ["Demon Slayer", "Vinland Saga", "Attack on Titan"],
        )
        # Drama order is untouched by Action moves.
        self.assertEqual(
            names(rankings.ranked(RankKind.ANIME, genre=self.drama)), ["Steins;Gate", "Frieren", "Vinland Saga"]
        )

    def test_move_past_the_edge_does_nothing(self):
        self.rank_shows(self.sg, self.vs)
        rankings.move_in_slice(RankKind.ANIME, self.sg, -1)
        self.assertEqual(names(rankings.ranked(RankKind.ANIME)), ["Steins;Gate", "Vinland Saga"])

    def test_place_in_slice_slots(self):
        self.rank_shows(self.sg, self.vs, self.aot)
        # Drama slice is SG, VS. Slot 1 is between them.
        rankings.place_in_slice(RankKind.ANIME, self.frieren, 1, genre=self.drama)
        self.assertEqual(
            names(rankings.ranked(RankKind.ANIME)), ["Steins;Gate", "Frieren", "Vinland Saga", "Attack on Titan"]
        )
        # Last slot of a slice goes right after its last item, not to the bottom of all-time.
        rankings.place_in_slice(RankKind.ANIME, self.ds, 9, genre=self.fantasy)
        self.assertEqual(
            names(rankings.ranked(RankKind.ANIME)),
            ["Steins;Gate", "Frieren", "Demon Slayer", "Vinland Saga", "Attack on Titan"],
        )

    def test_characters_by_show(self):
        for c in (self.himmel, self.okabe, self.fern, self.erwin):
            rankings.place(RankKind.CHARACTER, c)
        self.assertEqual(names(rankings.ranked(RankKind.CHARACTER, series=self.frieren)), ["Himmel", "Fern"])
        rankings.move_in_slice(RankKind.CHARACTER, self.fern, -1, series=self.frieren)
        self.assertEqual(
            names(rankings.ranked(RankKind.CHARACTER)), ["Fern", "Himmel", "Rintaro Okabe", "Erwin Smith"]
        )
        self.assertEqual(rankings.position_of(RankKind.CHARACTER, self.fern), 1)

    def test_custom_list_uses_all_time_order(self):
        for c in (self.himmel, self.okabe, self.erwin):
            rankings.place(RankKind.CHARACTER, c)
        leaders = RankList.objects.create(name="Leaders", kind=RankKind.CHARACTER)
        rankings.add_to_list(leaders, self.erwin)
        rankings.add_to_list(leaders, self.himmel)
        rankings.add_to_list(leaders, self.himmel)  # adding twice is harmless
        self.assertEqual(names(rankings.ranked(RankKind.CHARACTER, rank_list=leaders)), ["Himmel", "Erwin Smith"])
        rankings.remove_from_list(leaders, self.himmel)
        self.assertEqual(names(rankings.ranked(RankKind.CHARACTER, rank_list=leaders)), ["Erwin Smith"])

    def test_list_rejects_wrong_kind(self):
        comfort = RankList.objects.create(name="Comfort shows", kind=RankKind.ANIME)
        with self.assertRaises(ValidationError):
            rankings.add_to_list(comfort, self.himmel)

    def test_unranked_and_remove(self):
        self.rank_shows(self.sg, self.vs, self.frieren)
        self.assertEqual(set(rankings.unranked(RankKind.ANIME)), {self.aot, self.ds})
        rankings.remove(RankKind.ANIME, self.vs)
        self.assertEqual(names(rankings.ranked(RankKind.ANIME)), ["Steins;Gate", "Frieren"])
        self.assertEqual([e.position for e in rankings.ranked(RankKind.ANIME)], [0, 1])
        self.assertIsNone(rankings.position_of(RankKind.ANIME, self.vs))

    def test_shows_you_have_not_started_stay_off_the_unranked_shelf(self):
        def show(title, **season):
            series = AnimeSeries.objects.create(title=title)
            AnimeSeason.objects.create(series=series, title="Season 1", season_number=1, **season)
            return series

        planned = show("Planned", status=AnimeStatus.PLAN_TO_WATCH, total_episodes=12)
        watching = show("Watching", status=AnimeStatus.WATCHING, progress=3, total_episodes=12)
        dropped = show("Dropped", status=AnimeStatus.DROPPED, progress=0, total_episodes=12)
        # One season seen, the next only planned: you've started the show.
        sequel = show("Sequel", status=AnimeStatus.COMPLETED, progress=12, total_episodes=12)
        AnimeSeason.objects.create(series=sequel, title="Season 2", season_number=2)
        film = AnimeSeries.objects.create(title="Film")
        AnimeMovie.objects.create(series=film, title="Film", status=AnimeStatus.COMPLETED)
        planned_film = AnimeSeries.objects.create(title="Planned film")
        AnimeMovie.objects.create(series=planned_film, title="Planned film")

        waiting = set(rankings.unranked(RankKind.ANIME))
        self.assertLessEqual({watching, dropped, sequel, film}, waiting)
        self.assertNotIn(planned, waiting)
        self.assertNotIn(planned_film, waiting)
        self.assertNotIn(planned, rankings.unranked_in(RankKind.ANIME))

        # Start it and it turns up; it can still be placed by hand before that.
        AnimeSeason.objects.filter(series=planned).update(progress=1, status=AnimeStatus.WATCHING)
        self.assertIn(planned, set(rankings.unranked(RankKind.ANIME)))
        rankings.place(RankKind.ANIME, planned_film)
        self.assertIsNotNone(rankings.position_of(RankKind.ANIME, planned_film))

    def test_moment_rankings_keep_kinds_apart(self):
        rankings.place(RankKind.SCENE, self.funeral)
        rankings.place(RankKind.LINE, self.no_enemies)
        with self.assertRaises(ValidationError):
            rankings.place(RankKind.SCENE, self.no_enemies)
        self.assertEqual(list(rankings.unranked(RankKind.LINE)), [])

    def test_ranked_view_queries_stay_flat(self):
        for c in (self.himmel, self.okabe, self.fern, self.erwin):
            rankings.place(RankKind.CHARACTER, c)
        # entries + one prefetch query for characters (with their show joined) + genre lookup
        with self.assertNumQueries(3):
            rankings.ranked(RankKind.CHARACTER, genre=self.drama)


class NewModelAdminTests(TestCase):
    """The admin is still the data-entry UI, so every new page must open."""

    @classmethod
    def setUpTestData(cls):
        from django.contrib.auth import get_user_model

        cls.admin_user = get_user_model().objects.create_superuser("admin", "admin@example.com", "pw")

    def test_changelists_and_add_pages_render(self):
        self.client.force_login(self.admin_user)
        for model in ("moment", "watchsession", "rankentry", "ranklist"):
            for page in ("", "add/"):
                url = f"/admin/animeLog/{model}/{page}"
                with self.subTest(url=url):
                    self.assertEqual(self.client.get(url).status_code, 200)
