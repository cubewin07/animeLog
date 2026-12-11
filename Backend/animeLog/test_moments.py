from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, transaction
from django.test import TestCase, override_settings

from .models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    FavoriteCharacter,
    Image,
    Moment,
    MomentImage,
    MomentKind,
)

# Smallest valid GIF, so ImageField accepts it without Pillow writing a real file.
GIF = (
    b"GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00"
    b"\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;"
)

LOCAL_MEDIA = override_settings(
    STORAGES={
        "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    }
)


def make_image(name="shot.gif"):
    return Image.objects.create(file=SimpleUploadedFile(name, GIF, content_type="image/gif"))


class MomentFixtureMixin:
    @classmethod
    def setUpTestData(cls):
        cls.series = AnimeSeries.objects.create(title="Frieren: Beyond Journey's End")
        cls.season = AnimeSeason.objects.create(
            series=cls.series, title="Season 1", season_number=1, total_episodes=28
        )
        cls.other_series = AnimeSeries.objects.create(title="Steins;Gate")
        cls.other_season = AnimeSeason.objects.create(
            series=cls.other_series, title="Season 1", season_number=1, total_episodes=24
        )
        cls.movie = AnimeMovie.objects.create(series=cls.series, title="Frieren: The Movie")
        cls.himmel = FavoriteCharacter.objects.create(series=cls.series, name="Himmel")


class MomentModelTests(MomentFixtureMixin, TestCase):
    def test_line_with_speaker(self):
        moment = Moment.objects.create(
            kind=MomentKind.LINE,
            series=self.series,
            season=self.season,
            episode_number=1,
            timestamp_seconds=18 * 60 + 40,
            text="I should have tried to know him better.",
        )
        moment.characters.add(self.himmel)
        moment.full_clean()
        self.assertEqual(list(self.himmel.moments.all()), [moment])
        self.assertIsNotNone(moment.uuid)
        self.assertEqual(moment.source, "MANUAL")

    def test_text_is_required(self):
        moment = Moment(kind=MomentKind.SCENE, series=self.series, text="   ")
        with self.assertRaises(ValidationError) as ctx:
            moment.full_clean()
        self.assertIn("text", ctx.exception.message_dict)

    def test_season_must_belong_to_series(self):
        moment = Moment(
            kind=MomentKind.SCENE, series=self.series, season=self.other_season, text="Wrong show"
        )
        with self.assertRaises(ValidationError) as ctx:
            moment.full_clean()
        self.assertIn("season", ctx.exception.message_dict)

    def test_episode_cannot_exceed_season_total(self):
        moment = Moment(
            kind=MomentKind.SCENE, series=self.series, season=self.season, episode_number=29, text="x"
        )
        with self.assertRaises(ValidationError) as ctx:
            moment.full_clean()
        self.assertIn("episode_number", ctx.exception.message_dict)

    def test_season_and_movie_are_exclusive_in_the_database(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Moment.objects.create(
                kind=MomentKind.SCENE,
                series=self.series,
                season=self.season,
                movie=self.movie,
                text="Both at once",
            )

    def test_client_id_is_unique(self):
        Moment.objects.create(kind=MomentKind.SCENE, series=self.series, text="a", client_id="ext-1")
        with self.assertRaises(IntegrityError), transaction.atomic():
            Moment.objects.create(kind=MomentKind.SCENE, series=self.series, text="b", client_id="ext-1")

    def test_deleting_a_season_keeps_the_moment(self):
        season = AnimeSeason.objects.create(series=self.series, title="Season 2", season_number=2)
        moment = Moment.objects.create(
            kind=MomentKind.SCENE, series=self.series, season=season, episode_number=3, text="Kept"
        )
        season.delete()
        moment.refresh_from_db()
        self.assertIsNone(moment.season)
        self.assertEqual(moment.episode_number, 3)

    def test_deleting_a_series_deletes_its_moments(self):
        Moment.objects.create(kind=MomentKind.SCENE, series=self.other_series, text="Gone")
        self.other_series.delete()
        self.assertFalse(Moment.objects.filter(text="Gone").exists())


@LOCAL_MEDIA
class MomentImageTests(MomentFixtureMixin, TestCase):
    def test_images_keep_their_order(self):
        moment = Moment.objects.create(kind=MomentKind.SCENE, series=self.series, text="Funeral")
        first, second, third = make_image("a.gif"), make_image("b.gif"), make_image("c.gif")
        MomentImage.objects.create(moment=moment, image=second, position=1)
        MomentImage.objects.create(moment=moment, image=third, position=2)
        MomentImage.objects.create(moment=moment, image=first, position=0)
        self.assertEqual(moment.ordered_images, [first, second, third])
        self.assertEqual(set(moment.images.all()), {first, second, third})

    def test_same_image_only_once_per_moment(self):
        moment = Moment.objects.create(kind=MomentKind.SCENE, series=self.series, text="Funeral")
        image = make_image()
        MomentImage.objects.create(moment=moment, image=image, position=0)
        with self.assertRaises(IntegrityError), transaction.atomic():
            MomentImage.objects.create(moment=moment, image=image, position=1)


@LOCAL_MEDIA
class SeriesGalleryTests(MomentFixtureMixin, TestCase):
    def test_images_can_be_saved_to_a_series(self):
        a, b = make_image("a.gif"), make_image("b.gif")
        self.series.gallery_images.add(a, b)
        self.assertEqual(set(self.series.gallery_images.all()), {a, b})
        self.assertEqual(list(a.series_galleries.all()), [self.series])

    def test_cover_can_be_a_gallery_image(self):
        image = make_image()
        self.series.gallery_images.add(image)
        self.series.cover_image = image
        self.series.save()
        self.series.refresh_from_db()
        self.assertEqual(self.series.cover_image, image)

    def test_character_portrait_is_one_of_their_images(self):
        portrait = make_image("p.gif")
        self.himmel.images.add(portrait)
        self.himmel.cover_image = portrait
        self.himmel.save()
        self.assertIn(self.himmel.cover_image, self.himmel.images.all())
