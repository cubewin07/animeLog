import hashlib
import secrets
import uuid

from django.contrib.contenttypes.fields import GenericForeignKey, GenericRelation
from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone


class Genre(models.Model):
    name = models.CharField(max_length=50, unique=True)

    class Meta:
        verbose_name = "Genre"
        verbose_name_plural = "Genres"
        ordering = ["name"]

    def __str__(self):
        return self.name


class Studio(models.Model):
    name = models.CharField(max_length=255)

    class Meta:
        verbose_name = "Studio"
        verbose_name_plural = "Studios"
        ordering = ["name"]

    def __str__(self):
        return self.name


class Folder(models.Model):
    name = models.CharField(max_length=100)
    parent = models.ForeignKey(
        "self",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="subfolders",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Folder"
        verbose_name_plural = "Folders"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["parent", "name"],
                name="unique_subfolder_per_parent",
            ),
            models.UniqueConstraint(
                fields=["name"],
                condition=models.Q(parent__isnull=True),
                name="unique_root_folder_name",
            ),
        ]

    def __str__(self):
        return f"{self.parent.name}/{self.name}" if self.parent else self.name


class Image(models.Model):
    file = models.ImageField(upload_to="anime_log/images/")
    title = models.CharField(max_length=255, blank=True)
    alt_text = models.CharField(max_length=255, blank=True, null=True)
    folder = models.ForeignKey(
        Folder,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="images",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Image"
        verbose_name_plural = "Images"
        ordering = ["-created_at"]

    @property
    def url(self):
        return self.file.url if self.file else ""

    def __str__(self):
        return self.title or (self.file.name if self.file else f"Image #{self.id}")

    def delete(self, *args, **kwargs):
        if self.file:
            self.file.delete(save=False)
        super().delete(*args, **kwargs)


class AnimeStatus(models.TextChoices):
    WATCHING = "WATCHING", "Watching"
    COMPLETED = "COMPLETED", "Completed"
    ON_HOLD = "ON_HOLD", "On Hold"
    DROPPED = "DROPPED", "Dropped"
    PLAN_TO_WATCH = "PLAN_TO_WATCH", "Plan to Watch"


class AnimeSeries(models.Model):
    title = models.CharField(max_length=255)
    japanese_title = models.CharField(max_length=255, blank=True, null=True)
    romaji_title = models.CharField(max_length=255, blank=True, null=True)
    cover_image = models.ForeignKey(
        Image,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="anime_series",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    genres = models.ManyToManyField(Genre, blank=True, related_name="anime_series")
    gallery_images = models.ManyToManyField(
        Image,
        blank=True,
        related_name="series_galleries",
        help_text="Images saved straight to the show. Moment and character images join them in the gallery",
    )
    rewatches = GenericRelation("Rewatch", related_query_name="anime_series")
    rank_entries = GenericRelation("RankEntry", related_query_name="anime_series")
    rank_list_items = GenericRelation("RankListItem", related_query_name="anime_series")

    class Meta:
        verbose_name = "Anime Series"
        verbose_name_plural = "Anime Series"
        ordering = ["-created_at"]

    def __str__(self):
        return self.title


class LessonQuerySet(models.QuerySet):
    """Seasons, movies and episode notes: where a lesson can be written."""

    def with_lesson(self):
        field = "note" if self.model._meta.model_name == "episodenote" else "notes"
        return self.exclude(**{f"{field}__isnull": True}).exclude(**{field: ""})


class AnimeSeason(models.Model):
    series = models.ForeignKey(
        AnimeSeries,
        related_name="seasons",
        on_delete=models.CASCADE,
    )
    title = models.CharField(max_length=255)
    season_number = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    cover_image = models.ForeignKey(
        Image,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="anime_seasons",
    )
    status = models.CharField(
        max_length=20,
        choices=AnimeStatus.choices,
        default=AnimeStatus.PLAN_TO_WATCH,
    )
    progress = models.PositiveIntegerField(default=0, help_text="Current episode progress")
    total_episodes = models.PositiveIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1)],
    )
    rating = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1), MaxValueValidator(10)],
        help_text="Rating score (1-10)",
    )
    start_date = models.DateField(null=True, blank=True)
    finish_date = models.DateField(null=True, blank=True)
    notes = models.TextField(null=True, blank=True)
    expectation = models.TextField(
        null=True,
        blank=True,
        help_text="A letter to your future self, written when starting and shown again at the end",
    )
    context = models.TextField(
        null=True,
        blank=True,
        help_text="Your life at the time: who you watched with, where, what was going on",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    studios = models.ManyToManyField(Studio, blank=True, related_name="anime_seasons")
    rewatches = GenericRelation("Rewatch", related_query_name="anime_season")
    lesson_revisions = GenericRelation("LessonRevision", related_query_name="anime_season")
    rank_entries = GenericRelation("RankEntry", related_query_name="anime_season")
    rank_list_items = GenericRelation("RankListItem", related_query_name="anime_season")

    objects = LessonQuerySet.as_manager()

    class Meta:
        verbose_name = "Anime Season"
        verbose_name_plural = "Anime Seasons"
        ordering = ["season_number", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["series", "season_number"],
                name="unique_series_season_number",
            ),
            models.CheckConstraint(
                condition=models.Q(season_number__gte=1),
                name="anime_season_number_positive",
            ),
            models.CheckConstraint(
                condition=models.Q(progress__gte=0),
                name="anime_season_progress_non_negative",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(total_episodes__isnull=True)
                    | models.Q(total_episodes__gte=1, progress__lte=models.F("total_episodes"))
                ),
                name="anime_season_progress_within_total",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}
        if self.season_number is not None and self.season_number < 1:
            errors["season_number"] = "Season number must be at least 1."
        if self.total_episodes is not None and self.total_episodes < 1:
            errors["total_episodes"] = "Total episodes must be at least 1."
        if (
            self.total_episodes is not None
            and self.progress is not None
            and self.progress > self.total_episodes
        ):
            errors["progress"] = (
                f"Progress ({self.progress}) cannot exceed total episodes ({self.total_episodes})."
            )
        if errors:
            raise ValidationError(errors)

    def __str__(self):
        return f"{self.series.title} - {self.title}"


class AnimeMovie(models.Model):
    series = models.ForeignKey(
        AnimeSeries,
        related_name="movies",
        on_delete=models.CASCADE,
    )
    title = models.CharField(max_length=255)
    cover_image = models.ForeignKey(
        Image,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="anime_movies",
    )
    status = models.CharField(
        max_length=20,
        choices=AnimeStatus.choices,
        default=AnimeStatus.PLAN_TO_WATCH,
    )
    progress_minutes = models.PositiveIntegerField(
        default=0,
        help_text="Current progress in minutes",
    )
    total_minutes = models.PositiveIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1)],
    )
    rating = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1), MaxValueValidator(10)],
        help_text="Rating score (1-10)",
    )
    start_date = models.DateField(null=True, blank=True)
    finish_date = models.DateField(null=True, blank=True)
    notes = models.TextField(null=True, blank=True)
    expectation = models.TextField(
        null=True,
        blank=True,
        help_text="A letter to your future self, written when starting and shown again at the end",
    )
    context = models.TextField(
        null=True,
        blank=True,
        help_text="Your life at the time: who you watched with, where, what was going on",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    studios = models.ManyToManyField(Studio, blank=True, related_name="anime_movies")
    rewatches = GenericRelation("Rewatch", related_query_name="anime_movie")
    lesson_revisions = GenericRelation("LessonRevision", related_query_name="anime_movie")
    rank_entries = GenericRelation("RankEntry", related_query_name="anime_movie")
    rank_list_items = GenericRelation("RankListItem", related_query_name="anime_movie")

    objects = LessonQuerySet.as_manager()

    class Meta:
        verbose_name = "Anime Movie"
        verbose_name_plural = "Anime Movies"
        ordering = ["created_at", "id"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(progress_minutes__gte=0),
                name="anime_movie_progress_minutes_non_negative",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(total_minutes__isnull=True)
                    | models.Q(
                        total_minutes__gte=1,
                        progress_minutes__lte=models.F("total_minutes"),
                    )
                ),
                name="anime_movie_progress_within_total",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}
        if self.total_minutes is not None and self.total_minutes < 1:
            errors["total_minutes"] = "Total minutes must be at least 1."
        if (
            self.total_minutes is not None
            and self.progress_minutes is not None
            and self.progress_minutes > self.total_minutes
        ):
            errors["progress_minutes"] = (
                f"Progress minutes ({self.progress_minutes}) cannot exceed total minutes ({self.total_minutes})."
            )
        if errors:
            raise ValidationError(errors)

    def __str__(self):
        return f"{self.series.title} - {self.title} (Movie)"


class EpisodeNote(models.Model):
    season = models.ForeignKey(
        AnimeSeason,
        related_name="episode_notes",
        on_delete=models.CASCADE,
    )
    episode_number = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    episode_title = models.CharField(max_length=255, null=True, blank=True)
    cover_image = models.ForeignKey(
        Image,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="episode_notes",
    )
    note = models.TextField()
    rating = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1), MaxValueValidator(10)],
        help_text="Episode rating score (1-10)",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    rewatches = GenericRelation("Rewatch", related_query_name="episode_note")
    lesson_revisions = GenericRelation("LessonRevision", related_query_name="episode_note")

    objects = LessonQuerySet.as_manager()

    class Meta:
        verbose_name = "Episode Note"
        verbose_name_plural = "Episode Notes"
        ordering = ["episode_number", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["season", "episode_number"],
                name="unique_season_episode_note",
            ),
            models.CheckConstraint(
                condition=models.Q(episode_number__gte=1),
                name="episode_note_number_positive",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}
        if self.episode_number is not None and self.episode_number < 1:
            errors["episode_number"] = "Episode number must be at least 1."
        if (
            self.season_id
            and self.season.total_episodes is not None
            and self.episode_number is not None
            and self.episode_number > self.season.total_episodes
        ):
            errors["episode_number"] = (
                f"Episode number ({self.episode_number}) cannot exceed season total episodes ({self.season.total_episodes})."
            )
        if errors:
            raise ValidationError(errors)

    def __str__(self):
        return f"{self.season.title} - Ep {self.episode_number}"


class Rewatch(models.Model):
    content_type = models.ForeignKey(
        ContentType,
        on_delete=models.CASCADE,
        limit_choices_to=models.Q(
            app_label="animeLog",
            model__in=["animeseries", "animeseason", "animemovie"],
        ),
    )
    object_id = models.PositiveIntegerField()
    content_object = GenericForeignKey("content_type", "object_id")

    episode_number = models.PositiveIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1)],
        help_text="Optional episode number when rewatching a specific episode of a season",
    )
    episode_title = models.CharField(
        max_length=255,
        null=True,
        blank=True,
        help_text="Optional episode title or note for this episode rewatch pass",
    )

    start_date = models.DateField(null=True, blank=True)
    finish_date = models.DateField(null=True, blank=True)
    rating = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1), MaxValueValidator(10)],
        help_text="Rewatch rating score (1-10)",
    )
    notes = models.TextField(null=True, blank=True)
    context = models.TextField(
        null=True,
        blank=True,
        help_text="Your life at the time: who you watched with, where, what was going on",
    )

    class Meta:
        verbose_name = "Rewatch"
        verbose_name_plural = "Rewatches"
        ordering = ["-start_date", "-id"]
        indexes = [
            models.Index(fields=["content_type", "object_id"]),
        ]

    @property
    def target_type(self) -> str:
        if self.episode_number is not None:
            return "episode"
        if self.content_type:
            model_name = self.content_type.model.lower()
            if model_name == "animeseries":
                return "series"
            if model_name == "animeseason":
                return "season"
            if model_name == "animemovie":
                return "movie"
        return ""

    @property
    def release_title(self) -> str:
        obj = self.content_object
        if not obj:
            return ""
        if self.episode_number is not None and isinstance(obj, AnimeSeason):
            ep_str = f"Ep {self.episode_number}"
            if self.episode_title:
                ep_str += f": {self.episode_title}"
            return f"{obj.title} — {ep_str}"
        if isinstance(obj, AnimeSeries):
            return obj.title
        if isinstance(obj, AnimeSeason):
            return obj.title
        if isinstance(obj, AnimeMovie):
            return obj.title
        return str(obj)

    @property
    def series_title(self) -> str:
        obj = self.content_object
        if not obj:
            return ""
        if isinstance(obj, AnimeSeries):
            return obj.title
        if isinstance(obj, (AnimeSeason, AnimeMovie)):
            return obj.series.title if obj.series else ""
        return ""

    def __str__(self):
        return f"Rewatch: {self.release_title}"


class LessonVerdict(models.TextChoices):
    STILL_TRUE = "STILL_TRUE", "Still true"
    DIFFERENT = "DIFFERENT", "I see it differently now"
    REVISED = "REVISED", "Revised"


class LessonRevisionQuerySet(models.QuerySet):
    def for_series(self, series_id):
        return self.filter(
            models.Q(anime_season__series_id=series_id)
            | models.Q(anime_movie__series_id=series_id)
            | models.Q(episode_note__season__series_id=series_id)
        )


class LessonRevision(models.Model):
    """What you thought of an old lesson when it came back. The lesson itself stays as you wrote it."""

    uuid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    content_type = models.ForeignKey(
        ContentType,
        on_delete=models.CASCADE,
        limit_choices_to=models.Q(app_label="animeLog", model__in=["animeseason", "animemovie", "episodenote"]),
    )
    object_id = models.PositiveIntegerField()
    content_object = GenericForeignKey("content_type", "object_id")
    verdict = models.CharField(max_length=16, choices=LessonVerdict.choices)
    text = models.TextField(blank=True, default="", help_text="The new wording, or what changed")
    created_at = models.DateTimeField(auto_now_add=True)

    objects = LessonRevisionQuerySet.as_manager()

    class Meta:
        verbose_name = "Lesson revision"
        verbose_name_plural = "Lesson revisions"
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["content_type", "object_id"])]

    @property
    def target_type(self) -> str:
        return {"animeseason": "season", "animemovie": "movie", "episodenote": "episode"}[self.content_type.model]

    def __str__(self):
        return f"{self.get_verdict_display()}: {self.content_object}"


class FavoriteCharacter(models.Model):
    series = models.ForeignKey(
        AnimeSeries,
        on_delete=models.CASCADE,
        related_name="favorite_characters",
    )
    name = models.CharField(max_length=100)
    why = models.TextField(null=True, blank=True)
    cover_image = models.ForeignKey(
        Image,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="favorite_characters_cover",
    )
    images = models.ManyToManyField(
        Image,
        blank=True,
        related_name="favorite_characters",
    )
    rank_entries = GenericRelation("RankEntry", related_query_name="favorite_character")
    rank_list_items = GenericRelation("RankListItem", related_query_name="favorite_character")

    class Meta:
        verbose_name = "Favorite Character"
        verbose_name_plural = "Favorite Characters"
        ordering = ["name"]

    @property
    def series_title(self):
        return self.series.title if self.series else ""

    def __str__(self):
        return f"{self.name} ({self.series.title})"


class ActivityKind(models.TextChoices):
    EPISODE_PROGRESS = "EPISODE_PROGRESS", "Episode progress"
    MOVIE_PROGRESS = "MOVIE_PROGRESS", "Movie progress"
    # Books were removed (D5). Their past events stay so XP and streaks keep their history.
    BOOK_PROGRESS = "BOOK_PROGRESS", "Book progress (archived)"
    NOTE_WRITTEN = "NOTE_WRITTEN", "Note written"
    CHARACTER_ADDED = "CHARACTER_ADDED", "Character note"
    REWATCH_LOGGED = "REWATCH_LOGGED", "Rewatch logged"
    COMPLETED = "COMPLETED", "Completed"


class ActivityEvent(models.Model):
    kind = models.CharField(max_length=32, choices=ActivityKind.choices)
    target_type = models.CharField(max_length=24)
    target_id = models.PositiveIntegerField()
    title = models.CharField(max_length=255)
    delta = models.IntegerField(default=1)
    backfilled = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        verbose_name = "Activity Event"
        verbose_name_plural = "Activity Events"
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["created_at"]),
            models.Index(fields=["target_type", "target_id"]),
        ]

    def __str__(self):
        return f"{self.get_kind_display()}: {self.title}"


class MomentKind(models.TextChoices):
    SCENE = "SCENE", "Scene"
    LINE = "LINE", "Line"
    CHARACTER = "CHARACTER", "Character moment"


class CaptureSource(models.TextChoices):
    MANUAL = "MANUAL", "Manual"
    EXTENSION = "EXTENSION", "Browser extension"
    MCP = "MCP", "MCP"
    IMPORT = "IMPORT", "Import"


class Moment(models.Model):
    """A scene, line or character moment saved from an episode or movie."""

    uuid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    kind = models.CharField(max_length=16, choices=MomentKind.choices)
    series = models.ForeignKey(
        AnimeSeries,
        on_delete=models.CASCADE,
        related_name="moments",
    )
    season = models.ForeignKey(
        AnimeSeason,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="moments",
    )
    movie = models.ForeignKey(
        AnimeMovie,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="moments",
    )
    episode_number = models.PositiveIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1)],
    )
    timestamp_seconds = models.PositiveIntegerField(
        null=True,
        blank=True,
        help_text="Position in the episode or movie, in seconds",
    )
    text = models.TextField(help_text="What happens, the line itself, or what the character did")
    why = models.TextField(blank=True, default="", help_text="Why it matters")
    characters = models.ManyToManyField(
        FavoriteCharacter,
        blank=True,
        related_name="moments",
        help_text="For a line: who said it. For a character moment: who it is about",
    )
    images = models.ManyToManyField(
        Image,
        through="MomentImage",
        blank=True,
        related_name="moments",
    )
    source = models.CharField(
        max_length=16,
        choices=CaptureSource.choices,
        default=CaptureSource.MANUAL,
    )
    source_meta = models.JSONField(default=dict, blank=True)
    client_id = models.CharField(
        max_length=64,
        null=True,
        blank=True,
        unique=True,
        help_text="Idempotency key sent by the extension or another app",
    )
    clip_public_id = models.CharField(
        max_length=255,
        blank=True,
        default="",
        help_text="Cloudinary video public_id under anime_log/clips/",
    )
    clip_bytes = models.PositiveBigIntegerField(null=True, blank=True)
    clip_duration_seconds = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0.0)],
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    rank_entries = GenericRelation("RankEntry", related_query_name="moment")
    rank_list_items = GenericRelation("RankListItem", related_query_name="moment")

    class Meta:
        verbose_name = "Moment"
        verbose_name_plural = "Moments"
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["series", "kind"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(season__isnull=True) | models.Q(movie__isnull=True),
                name="moment_season_or_movie",
            ),
            models.CheckConstraint(
                condition=models.Q(episode_number__isnull=True) | models.Q(episode_number__gte=1),
                name="moment_episode_number_positive",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}
        if not (self.text or "").strip():
            errors["text"] = "Write what happens, the line, or what the character did."
        if self.season_id and self.movie_id:
            errors["movie"] = "A moment belongs to a season or a movie, not both."
        if self.season_id and self.series_id and self.season.series_id != self.series_id:
            errors["season"] = "This season belongs to a different series."
        if self.movie_id and self.series_id and self.movie.series_id != self.series_id:
            errors["movie"] = "This movie belongs to a different series."
        if (
            self.season_id
            and self.episode_number is not None
            and self.season.total_episodes is not None
            and self.episode_number > self.season.total_episodes
        ):
            errors["episode_number"] = (
                f"Episode number ({self.episode_number}) cannot exceed season total episodes ({self.season.total_episodes})."
            )
        if self.clip_public_id:
            from .services.clips import CLIP_PREFIX, is_valid_clip_public_id

            if not is_valid_clip_public_id(self.clip_public_id):
                errors["clip_public_id"] = f"Clip public_id must live under '{CLIP_PREFIX}'."
        if errors:
            raise ValidationError(errors)

    def delete(self, *args, **kwargs):
        clip_id = self.clip_public_id
        result = super().delete(*args, **kwargs)
        if clip_id:
            from .services.clips import destroy_clips_later

            destroy_clips_later([clip_id])
        return result

    @property
    def ordered_images(self):
        return [link.image for link in self.image_links.select_related("image").order_by("position", "id")]

    def __str__(self):
        preview = (self.text or "")[:40]
        return f"{self.get_kind_display()}: {preview}"


class MomentImage(models.Model):
    """Links an image to a moment. The lowest position is shown on the card."""

    moment = models.ForeignKey(Moment, on_delete=models.CASCADE, related_name="image_links")
    image = models.ForeignKey(Image, on_delete=models.CASCADE, related_name="moment_links")
    position = models.PositiveIntegerField(default=0)

    class Meta:
        verbose_name = "Moment image"
        verbose_name_plural = "Moment images"
        ordering = ["position", "id"]
        constraints = [
            models.UniqueConstraint(fields=["moment", "image"], name="unique_moment_image"),
        ]

    def __str__(self):
        return f"{self.moment} #{self.position}"


class WatchSession(models.Model):
    """One sitting with an episode (or a movie): the clock you watch along with.

    `elapsed_seconds` is time already banked; while the clock runs, `running_since`
    marks when it last started. Paused means `running_since` is empty.
    """

    uuid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    season = models.ForeignKey(
        AnimeSeason,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="watch_sessions",
    )
    movie = models.ForeignKey(
        AnimeMovie,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="watch_sessions",
    )
    episode_number = models.PositiveIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1)],
    )
    started_at = models.DateTimeField(default=timezone.now)
    running_since = models.DateTimeField(null=True, blank=True, default=timezone.now)
    elapsed_seconds = models.PositiveIntegerField(default=0)
    finished_at = models.DateTimeField(null=True, blank=True)
    episode_score = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1), MaxValueValidator(10)],
        help_text="Score for this episode (1-10), asked when you finish",
    )
    thought = models.TextField(blank=True, default="", help_text="One thought after the episode")
    progress_before = models.PositiveIntegerField(
        null=True,
        blank=True,
        help_text="Release progress (episodes or minutes) before this session moved it, so unlog can restore it",
    )
    source = models.CharField(
        max_length=16,
        choices=CaptureSource.choices,
        default=CaptureSource.MANUAL,
    )
    client_id = models.CharField(max_length=64, null=True, blank=True, unique=True)

    class Meta:
        verbose_name = "Watch session"
        verbose_name_plural = "Watch sessions"
        ordering = ["-started_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(season__isnull=False, movie__isnull=True)
                    | models.Q(season__isnull=True, movie__isnull=False)
                ),
                name="watch_session_season_xor_movie",
            ),
            models.CheckConstraint(
                condition=models.Q(season__isnull=True) | models.Q(episode_number__isnull=False, episode_number__gte=1),
                name="watch_session_season_needs_episode",
            ),
            models.CheckConstraint(
                condition=models.Q(finished_at__isnull=True) | models.Q(finished_at__gte=models.F("started_at")),
                name="watch_session_finish_after_start",
            ),
            models.UniqueConstraint(
                models.Value(1),
                condition=models.Q(finished_at__isnull=True),
                name="one_open_watch_session",
                violation_error_message="Another episode is already running. Finish it first.",
            ),
        ]

    @property
    def is_open(self):
        return self.finished_at is None

    @property
    def is_running(self):
        return self.is_open and self.running_since is not None

    def elapsed(self, now=None):
        """Seconds watched so far, counting the current run if the clock is going."""
        total = self.elapsed_seconds
        if self.is_running:
            now = now or timezone.now()
            total += max(0, int((now - self.running_since).total_seconds()))
        return total

    def pause(self, now=None):
        if self.is_running:
            self.elapsed_seconds = self.elapsed(now)
            self.running_since = None

    def resume(self, now=None):
        if self.is_open and self.running_since is None:
            self.running_since = now or timezone.now()

    def clean(self):
        super().clean()
        errors = {}
        if bool(self.season_id) == bool(self.movie_id):
            errors["season"] = "Pick a season episode or a movie."
        if self.season_id and self.episode_number is None:
            errors["episode_number"] = "Which episode are you watching?"
        if (
            self.season_id
            and self.episode_number is not None
            and self.season.total_episodes is not None
            and self.episode_number > self.season.total_episodes
        ):
            errors["episode_number"] = (
                f"Episode number ({self.episode_number}) cannot exceed season total episodes ({self.season.total_episodes})."
            )
        if errors:
            raise ValidationError(errors)

    def __str__(self):
        target = self.movie.title if self.movie_id else f"{self.season} ep {self.episode_number}"
        return f"Watching {target}"


class RankKind(models.TextChoices):
    ANIME = "ANIME", "Anime"
    SCENE = "SCENE", "Scenes"
    LINE = "LINE", "Lines"
    CHARACTER_MOMENT = "CHARACTER_MOMENT", "Character moments"
    CHARACTER = "CHARACTER", "Characters"


# Which models each ranking may hold. Moments must also match the kind (MOMENT_KIND_FOR_RANK).
RANK_TARGET_MODELS = {
    RankKind.ANIME: {"animeseries", "animeseason", "animemovie"},
    RankKind.SCENE: {"moment"},
    RankKind.LINE: {"moment"},
    RankKind.CHARACTER_MOMENT: {"moment"},
    RankKind.CHARACTER: {"favoritecharacter"},
}
MOMENT_KIND_FOR_RANK = {
    RankKind.SCENE: MomentKind.SCENE,
    RankKind.LINE: MomentKind.LINE,
    RankKind.CHARACTER_MOMENT: MomentKind.CHARACTER,
}
RANK_TARGET_LIMIT = models.Q(
    app_label="animeLog",
    model__in=["animeseries", "animeseason", "animemovie", "moment", "favoritecharacter"],
)


def validate_rank_target(kind, content_type, obj):
    """Raise ValidationError unless `obj` may sit in a `kind` ranking."""
    allowed = RANK_TARGET_MODELS.get(kind, set())
    if content_type is None or content_type.model not in allowed:
        raise ValidationError(f"{RankKind(kind).label} rankings can't hold this item.")
    expected = MOMENT_KIND_FOR_RANK.get(kind)
    if expected and obj is not None and obj.kind != expected:
        raise ValidationError(f"Only {MomentKind(expected).label.lower()}s go in this ranking.")


class RankEntry(models.Model):
    """One item's place in the all-time order for its kind.

    There is exactly one order per kind. Genre, show and custom-list views are
    filters over it, so they can never contradict each other. Use
    animeLog.services.rankings to change positions.
    """

    kind = models.CharField(max_length=20, choices=RankKind.choices)
    content_type = models.ForeignKey(
        ContentType,
        on_delete=models.CASCADE,
        limit_choices_to=RANK_TARGET_LIMIT,
    )
    object_id = models.PositiveIntegerField()
    content_object = GenericForeignKey("content_type", "object_id")
    position = models.PositiveIntegerField(help_text="0 is the top of the all-time order")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Rank entry"
        verbose_name_plural = "Rank entries"
        ordering = ["kind", "position", "id"]
        indexes = [models.Index(fields=["kind", "position"])]
        constraints = [
            models.UniqueConstraint(
                fields=["kind", "content_type", "object_id"],
                name="unique_rank_entry_per_kind",
            ),
        ]

    def clean(self):
        super().clean()
        validate_rank_target(
            self.kind,
            self.content_type if self.content_type_id else None,
            self.content_object,
        )

    def __str__(self):
        return f"#{self.position + 1} {self.get_kind_display()}: {self.content_object}"


class RankList(models.Model):
    """A list you make yourself ("Comfort shows", "Leaders"). Shown in all-time order."""

    uuid = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    name = models.CharField(max_length=100)
    kind = models.CharField(max_length=20, choices=RankKind.choices)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Rank list"
        verbose_name_plural = "Rank lists"
        ordering = ["kind", "name"]
        constraints = [
            models.UniqueConstraint(fields=["kind", "name"], name="unique_rank_list_name_per_kind"),
        ]

    def __str__(self):
        return f"{self.name} ({self.get_kind_display()})"


class RankListItem(models.Model):
    """Membership in a RankList. The order always comes from RankEntry."""

    rank_list = models.ForeignKey(RankList, on_delete=models.CASCADE, related_name="items")
    content_type = models.ForeignKey(
        ContentType,
        on_delete=models.CASCADE,
        limit_choices_to=RANK_TARGET_LIMIT,
    )
    object_id = models.PositiveIntegerField()
    content_object = GenericForeignKey("content_type", "object_id")
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Rank list item"
        verbose_name_plural = "Rank list items"
        ordering = ["added_at", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["rank_list", "content_type", "object_id"],
                name="unique_rank_list_item",
            ),
        ]

    def clean(self):
        super().clean()
        if self.rank_list_id:
            validate_rank_target(
                self.rank_list.kind,
                self.content_type if self.content_type_id else None,
                self.content_object,
            )

    def __str__(self):
        return f"{self.content_object} in {self.rank_list}"


class DeletedBatch(models.Model):
    """What one delete removed, kept for a while so *Undo* can put it back.

    `payload` holds every row the delete removed (cascades included), serialized
    as JSON. `nulled` lists the rows whose foreign key the delete set to NULL, as
    [model label, pk, attname, old value]. Use animeLog.services.undo.
    """

    token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    label = models.CharField(max_length=255)
    payload = models.TextField()
    nulled = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "Deleted batch"
        verbose_name_plural = "Deleted batches"
        ordering = ["-created_at"]

    def __str__(self):
        return f"Deleted {self.label}"


CLIENT_TOKEN_SCOPES = (
    "read",
    "moments:write",
    "sessions:write",
    "external-ids:write",
    "mcp",
)

DEFAULT_EXTENSION_SCOPES = [
    "read",
    "moments:write",
    "sessions:write",
    "external-ids:write",
]


class ClientToken(models.Model):
    """Scoped personal API token for the browser extension, MCP, or other clients.

    Only the SHA-256 hash is stored; the raw token is returned once at creation.
    """

    name = models.CharField(max_length=120)
    key_hash = models.CharField(max_length=64, unique=True)
    prefix = models.CharField(max_length=12, db_index=True)
    scopes = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "Client token"
        verbose_name_plural = "Client tokens"
        ordering = ["-created_at", "-id"]

    @staticmethod
    def hash_key(raw_key: str) -> str:
        return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()

    @staticmethod
    def generate_key() -> str:
        return f"al_{secrets.token_urlsafe(32)}"

    @classmethod
    def create_token(cls, name: str, scopes=None):
        raw_key = cls.generate_key()
        token = cls(
            name=(name or "").strip(),
            key_hash=cls.hash_key(raw_key),
            prefix=raw_key[:8],
            scopes=list(dict.fromkeys(scopes if scopes is not None else DEFAULT_EXTENSION_SCOPES)),
        )
        token.full_clean()
        token.save()
        return token, raw_key

    @property
    def is_active(self) -> bool:
        return self.revoked_at is None

    def has_scope(self, scope: str) -> bool:
        return scope in (self.scopes or [])

    def clean(self):
        super().clean()
        errors = {}
        if not (self.name or "").strip():
            errors["name"] = "Give this token a name."
        if not isinstance(self.scopes, list):
            errors["scopes"] = "Scopes must be a list."
        else:
            invalid = [s for s in self.scopes if not isinstance(s, str) or s not in CLIENT_TOKEN_SCOPES]
            if invalid:
                errors["scopes"] = f"Unknown scopes: {', '.join(map(str, invalid))}."
        if errors:
            raise ValidationError(errors)

    def __str__(self):
        state = "revoked" if self.revoked_at else "active"
        return f"{self.name} ({self.prefix}…, {state})"


class ExternalId(models.Model):
    """Maps an external provider's show/season id (e.g. myanimelist, anikoto) to AnimeLog."""

    provider = models.CharField(max_length=64)
    value = models.CharField(max_length=255)
    series = models.ForeignKey(
        AnimeSeries,
        on_delete=models.CASCADE,
        related_name="external_ids",
    )
    season = models.ForeignKey(
        AnimeSeason,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="external_ids",
    )
    movie = models.ForeignKey(
        AnimeMovie,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="external_ids",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "External ID"
        verbose_name_plural = "External IDs"
        ordering = ["provider", "value"]
        constraints = [
            models.UniqueConstraint(
                fields=["provider", "value"],
                name="unique_external_id_provider_value",
            ),
            models.CheckConstraint(
                condition=models.Q(season__isnull=True) | models.Q(movie__isnull=True),
                name="external_id_season_or_movie",
            ),
        ]

    def clean(self):
        super().clean()
        self.provider = (self.provider or "").strip().lower()
        self.value = (self.value or "").strip()
        errors = {}
        if not self.provider:
            errors["provider"] = "Provider is required."
        if not self.value:
            errors["value"] = "External id value is required."
        if self.season_id and self.movie_id:
            errors["movie"] = "An external id can point to a season or a movie, not both."
        if self.season_id and self.series_id and self.season.series_id != self.series_id:
            errors["season"] = "This season belongs to a different series."
        if self.movie_id and self.series_id and self.movie.series_id != self.series_id:
            errors["movie"] = "This movie belongs to a different series."
        if errors:
            raise ValidationError(errors)

    def __str__(self):
        target = self.season or self.movie or self.series
        return f"{self.provider}:{self.value} -> {target}"
