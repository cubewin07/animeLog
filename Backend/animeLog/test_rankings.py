from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase

from .models import (
    AnimeSeason,
    AnimeSeries,
    FavoriteCharacter,
    Genre,
    Moment,
    MomentKind,
    RankEntry,
    RankKind,
    RankList,
    RankListItem,
)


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
