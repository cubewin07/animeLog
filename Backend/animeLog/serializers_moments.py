"""Serializers for the moments redesign: moments, watch sessions, rankings, gallery."""

import os

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from .models import (
    CLIENT_TOKEN_SCOPES,
    DEFAULT_EXTENSION_SCOPES,
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    CaptureSource,
    ClientToken,
    ExternalId,
    FavoriteCharacter,
    Folder,
    Genre,
    Image,
    Moment,
    MomentKind,
    RankKind,
    RankList,
    WatchSession,
)
from .services.clips import CLIP_PREFIX, clip_url, is_valid_clip_public_id
from .services.images import image_ref, thumb_url


def character_ref(character):
    portrait = character.cover_image
    return {
        "id": character.pk,
        "name": character.name,
        "image_url": thumb_url(portrait, 240) if portrait else None,
    }


class MomentSerializer(serializers.ModelSerializer):
    kind = serializers.CharField(help_text="SCENE, LINE or CHARACTER (lower case works too)")
    series_title = serializers.CharField(source="series.title", read_only=True)
    characters = serializers.SerializerMethodField()
    images = serializers.SerializerMethodField()
    rank = serializers.SerializerMethodField()
    clip_url = serializers.SerializerMethodField()

    # Write-only inputs. Order of image_ids is the order on the card; image_files append after them.
    character_ids = serializers.ListField(child=serializers.IntegerField(), write_only=True, required=False)
    character_names = serializers.ListField(
        child=serializers.CharField(max_length=100), write_only=True, required=False
    )
    image_ids = serializers.ListField(child=serializers.IntegerField(), write_only=True, required=False)
    image_files = serializers.ListField(
        child=serializers.ImageField(), write_only=True, required=False, max_length=20
    )

    class Meta:
        model = Moment
        fields = [
            "id",
            "uuid",
            "kind",
            "series",
            "series_title",
            "season",
            "movie",
            "episode_number",
            "timestamp_seconds",
            "text",
            "why",
            "characters",
            "images",
            "rank",
            "source",
            "source_meta",
            "client_id",
            "clip_public_id",
            "clip_bytes",
            "clip_duration_seconds",
            "clip_url",
            "created_at",
            "updated_at",
            "character_ids",
            "character_names",
            "image_ids",
            "image_files",
        ]
        read_only_fields = ["id", "uuid", "series_title", "clip_url", "created_at", "updated_at"]
        # client_id duplicates are answered with the existing moment by the view, not a 400.
        extra_kwargs = {"client_id": {"validators": []}}

    def get_clip_url(self, obj):
        return clip_url(obj.clip_public_id)

    def get_characters(self, obj):
        return [character_ref(c) for c in obj.characters.all()]

    def get_images(self, obj):
        links = sorted(obj.image_links.all(), key=lambda link: (link.position, link.id))
        return [image_ref(link.image) for link in links]

    def get_rank(self, obj):
        # Worked out on first use (after any save) and shared by every item in a list.
        ranks = self.context.get("_moment_ranks")
        if ranks is None:
            from .services.rankings import moment_ranks

            ranks = self.context["_moment_ranks"] = moment_ranks()
        return ranks.get(obj.pk)

    def validate_kind(self, value):
        kind = MOMENT_KIND_ALIASES.get(value.lower(), value.upper())
        if kind not in MomentKind.values:
            raise serializers.ValidationError("Kind must be scene, line or character.")
        return kind

    def validate_source(self, value):
        if value not in CaptureSource.values:
            raise serializers.ValidationError("Unknown source.")
        return value

    def validate_clip_public_id(self, value):
        value = (value or "").strip()
        if value and not is_valid_clip_public_id(value):
            raise serializers.ValidationError(f"Clip public_id must live under '{CLIP_PREFIX}'.")
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        image_ids = attrs.get("image_ids")
        if image_ids is not None:
            images = {i.pk: i for i in Image.objects.filter(pk__in=image_ids)}
            missing = [pk for pk in image_ids if pk not in images]
            if missing:
                raise serializers.ValidationError({"image_ids": f"Unknown image ids: {missing}"})
            attrs["_images"] = [images[pk] for pk in dict.fromkeys(image_ids)]

        series = attrs.get("series") or (self.instance.series if self.instance else None)
        character_ids = attrs.get("character_ids") or []
        if series and character_ids:
            wrong = set(character_ids) - set(series.favorite_characters.values_list("pk", flat=True))
            if wrong:
                raise serializers.ValidationError(
                    {"character_ids": f"These characters aren't from {series.title}: {sorted(wrong)}"}
                )
        return attrs

    def _apply(self, instance, validated_data):
        from .services.moments import resolve_characters, save_moment

        images = validated_data.pop("_images", None)
        validated_data.pop("image_ids", None)
        image_files = validated_data.pop("image_files", None)
        character_ids = validated_data.pop("character_ids", None)
        character_names = validated_data.pop("character_names", None)
        previous_kind = instance.kind if instance.pk else None
        for field, value in validated_data.items():
            setattr(instance, field, value)
        try:
            with transaction.atomic():
                # Validate before uploading image_files so invalid payloads never orphan files in storage.
                instance.full_clean()
                characters = None
                if character_ids is not None or character_names is not None:
                    characters = resolve_characters(instance.series, character_ids or [], character_names or [])
                if image_files:
                    folder, _ = Folder.objects.get_or_create(name="Moments", parent=None)
                    uploaded = []
                    for upload in image_files:
                        title = os.path.splitext(os.path.basename(upload.name or ""))[0][:255]
                        uploaded.append(Image.objects.create(file=upload, title=title, folder=folder))
                    if images is not None:
                        images = [*images, *uploaded]
                    elif instance.pk:
                        images = [*instance.ordered_images, *uploaded]
                    else:
                        images = uploaded
                return save_moment(instance, characters=characters, images=images, previous_kind=previous_kind)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.message_dict if hasattr(exc, "message_dict") else exc.messages)

    def create(self, validated_data):
        return self._apply(Moment(), validated_data)

    def update(self, instance, validated_data):
        return self._apply(instance, validated_data)


MOMENT_KIND_ALIASES = {
    "scene": MomentKind.SCENE,
    "line": MomentKind.LINE,
    "character": MomentKind.CHARACTER,
    "char": MomentKind.CHARACTER,
}


class WatchSessionSerializer(serializers.ModelSerializer):
    """A watch session as the app sees it. Elapsed time is worked out at read time."""

    series = serializers.SerializerMethodField()
    series_title = serializers.SerializerMethodField()
    release_title = serializers.SerializerMethodField()
    cover_url = serializers.SerializerMethodField()
    total_episodes = serializers.SerializerMethodField()
    elapsed_seconds = serializers.SerializerMethodField()
    is_running = serializers.BooleanField(read_only=True)

    class Meta:
        model = WatchSession
        fields = [
            "id",
            "uuid",
            "season",
            "movie",
            "series",
            "series_title",
            "release_title",
            "cover_url",
            "episode_number",
            "total_episodes",
            "started_at",
            "running_since",
            "elapsed_seconds",
            "is_running",
            "finished_at",
            "episode_score",
            "thought",
            "source",
            "client_id",
        ]
        read_only_fields = fields

    def _release(self, obj):
        return obj.season if obj.season_id else obj.movie

    def get_series(self, obj):
        return self._release(obj).series_id

    def get_series_title(self, obj):
        return self._release(obj).series.title

    def get_release_title(self, obj):
        return self._release(obj).title

    def get_cover_url(self, obj):
        release = self._release(obj)
        image = release.cover_image or release.series.cover_image
        return thumb_url(image) if image else None

    def get_total_episodes(self, obj):
        return obj.season.total_episodes if obj.season_id else None

    def get_elapsed_seconds(self, obj):
        return obj.elapsed()


class StartSessionSerializer(serializers.Serializer):
    season = serializers.PrimaryKeyRelatedField(queryset=AnimeSeason.objects.select_related("series"), required=False, allow_null=True)
    movie = serializers.PrimaryKeyRelatedField(queryset=AnimeMovie.objects.select_related("series"), required=False, allow_null=True)
    episode_number = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    source = serializers.ChoiceField(choices=CaptureSource.choices, default=CaptureSource.MANUAL)
    client_id = serializers.CharField(max_length=64, required=False, allow_null=True, allow_blank=True)

    def validate(self, attrs):
        season, movie = attrs.get("season"), attrs.get("movie")
        if bool(season) == bool(movie):
            raise serializers.ValidationError({"season": "Pick a season episode or a movie."})
        if season is not None and attrs.get("episode_number") is None:
            # Default to the next episode after current progress.
            next_episode = season.progress + 1
            if season.total_episodes is not None and next_episode > season.total_episodes:
                raise serializers.ValidationError({"episode_number": "This season is already finished. Which episode?"})
            attrs["episode_number"] = next_episode
        return attrs


class LogSessionSerializer(serializers.Serializer):
    season = serializers.PrimaryKeyRelatedField(queryset=AnimeSeason.objects.select_related("series"), required=False, allow_null=True)
    movie = serializers.PrimaryKeyRelatedField(queryset=AnimeMovie.objects.select_related("series"), required=False, allow_null=True)
    episode_number = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    source = serializers.ChoiceField(choices=CaptureSource.choices, default=CaptureSource.MANUAL)
    client_id = serializers.CharField(max_length=64, required=False, allow_null=True, allow_blank=True)

    def validate(self, attrs):
        season, movie = attrs.get("season"), attrs.get("movie")
        if bool(season) == bool(movie):
            raise serializers.ValidationError({"season": "Pick a season episode or a movie."})
        return attrs


class FinishSessionSerializer(serializers.Serializer):
    episode_score = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=10)
    thought = serializers.CharField(required=False, allow_blank=True, default="")
    advance_progress = serializers.BooleanField(required=False, default=True)


class AmendSessionSerializer(serializers.Serializer):
    episode_score = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=10)
    thought = serializers.CharField(required=False, allow_blank=True, allow_null=True)


# --- Rankings -------------------------------------------------------------

RANK_KIND_SLUGS = {
    "anime": RankKind.ANIME,
    "scene": RankKind.SCENE,
    "scenes": RankKind.SCENE,
    "line": RankKind.LINE,
    "lines": RankKind.LINE,
    "character-moment": RankKind.CHARACTER_MOMENT,
    "character-moments": RankKind.CHARACTER_MOMENT,
    "character_moment": RankKind.CHARACTER_MOMENT,
    "character": RankKind.CHARACTER,
    "characters": RankKind.CHARACTER,
}
SLUG_FOR_RANK_KIND = {
    RankKind.ANIME: "anime",
    RankKind.SCENE: "scene",
    RankKind.LINE: "line",
    RankKind.CHARACTER_MOMENT: "character-moment",
    RankKind.CHARACTER: "character",
}


def rank_kind_from(value):
    """Accept a URL slug ("character-moment") or the stored value ("CHARACTER_MOMENT")."""
    value = (value or "").strip()
    kind = RANK_KIND_SLUGS.get(value.lower())
    if kind is None and value.upper() in RankKind.values:
        kind = RankKind(value.upper())
    return kind


TARGET_MODELS = {
    "series": AnimeSeries,
    "season": AnimeSeason,
    "movie": AnimeMovie,
    "moment": Moment,
    "character": FavoriteCharacter,
}
TARGET_TYPE_FOR_MODEL = {model: name for name, model in TARGET_MODELS.items()}


def _sorted_images(moment):
    return [link.image for link in sorted(moment.image_links.all(), key=lambda link: (link.position, link.id))]


def rank_target_ref(obj):
    """How a ranked (or rankable) item is shown in a ranking row."""
    if obj is None:
        return None
    kind = TARGET_TYPE_FOR_MODEL[type(obj)]
    ref = {"type": kind, "id": obj.pk, "series": None, "title": "", "subtitle": "", "image_url": None}
    if isinstance(obj, AnimeSeries):
        ref.update(series=obj.pk, title=obj.title, image_url=thumb_url(obj.cover_image) if obj.cover_image_id else None)
    elif isinstance(obj, (AnimeSeason, AnimeMovie)):
        image = obj.cover_image or obj.series.cover_image
        ref.update(series=obj.series_id, title=obj.series.title, subtitle=obj.title, image_url=thumb_url(image) if image else None)
    elif isinstance(obj, Moment):
        images = _sorted_images(obj)
        where = obj.series.title
        if obj.episode_number:
            where += f" · Ep {obj.episode_number}"
        ref.update(
            series=obj.series_id,
            title=obj.text,
            subtitle=where,
            image_url=thumb_url(images[0]) if images else None,
            moment_kind=obj.kind,
        )
    elif isinstance(obj, FavoriteCharacter):
        ref.update(
            series=obj.series_id,
            title=obj.name,
            subtitle=obj.series.title if obj.series_id else "",
            image_url=thumb_url(obj.cover_image, 240) if obj.cover_image_id else None,
        )
    return ref


class RankTargetField(serializers.Field):
    """A ranked item given as {"type": "series|season|movie|moment|character", "id": 12}."""

    default_error_messages = {
        "invalid": 'Give the item as {"type": ..., "id": ...}.',
        "unknown_type": "Unknown item type {type}. Use one of: series, season, movie, moment, character.",
        "missing": "No {type} with id {id}.",
    }

    def to_internal_value(self, data):
        if not isinstance(data, dict) or "type" not in data or "id" not in data:
            self.fail("invalid")
        kind = str(data["type"]).lower()
        model = TARGET_MODELS.get(kind)
        if model is None:
            self.fail("unknown_type", type=kind)
        try:
            return model.objects.get(pk=int(data["id"]))
        except (TypeError, ValueError):
            self.fail("invalid")
        except model.DoesNotExist:
            self.fail("missing", type=kind, id=data["id"])

    def to_representation(self, value):
        return rank_target_ref(value)


class RankSliceSerializer(serializers.Serializer):
    """Which view of a ranking: all-time, one genre, one show or one of your lists."""

    genre = serializers.PrimaryKeyRelatedField(queryset=Genre.objects.all(), required=False, allow_null=True)
    series = serializers.PrimaryKeyRelatedField(queryset=AnimeSeries.objects.all(), required=False, allow_null=True)
    list = serializers.PrimaryKeyRelatedField(queryset=RankList.objects.all(), required=False, allow_null=True)

    def validate(self, attrs):
        rank_list = attrs.get("list")
        kind = self.context.get("kind")
        if rank_list is not None and kind and rank_list.kind != kind:
            raise serializers.ValidationError({"list": "That list belongs to a different ranking."})
        return attrs

    def slice_kwargs(self):
        data = self.validated_data
        return {"genre": data.get("genre"), "series": data.get("series"), "rank_list": data.get("list")}


class PlaceSerializer(RankSliceSerializer):
    target = RankTargetField()
    before = RankTargetField(required=False, allow_null=True)
    after = RankTargetField(required=False, allow_null=True)
    index = serializers.IntegerField(required=False, allow_null=True, min_value=0)

    def validate(self, attrs):
        attrs = super().validate(attrs)
        anchors = [name for name in ("before", "after", "index") if attrs.get(name) is not None]
        if len(anchors) > 1:
            raise serializers.ValidationError("Give one of before, after or index.")
        return attrs


class MoveSerializer(RankSliceSerializer):
    target = RankTargetField()
    step = serializers.IntegerField(help_text="-1 moves up, 1 moves down")

    def validate_step(self, value):
        if value not in (-1, 1):
            raise serializers.ValidationError("Step is -1 (up) or 1 (down).")
        return value


class TargetSerializer(serializers.Serializer):
    target = RankTargetField()


class RankListSerializer(serializers.ModelSerializer):
    kind = serializers.CharField(help_text="anime, scene, line, character-moment or character")
    kind_slug = serializers.SerializerMethodField()
    item_count = serializers.SerializerMethodField()

    class Meta:
        model = RankList
        fields = ["id", "uuid", "name", "kind", "kind_slug", "item_count", "created_at"]
        read_only_fields = ["id", "uuid", "kind_slug", "item_count", "created_at"]

    def validate_kind(self, value):
        kind = rank_kind_from(value)
        if kind is None:
            raise serializers.ValidationError("Use anime, scene, line, character-moment or character.")
        if self.instance is not None and kind != self.instance.kind and self.instance.items.exists():
            raise serializers.ValidationError("A list with items can't change kind.")
        return kind

    def validate(self, attrs):
        name = attrs.get("name", getattr(self.instance, "name", None))
        kind = attrs.get("kind", getattr(self.instance, "kind", None))
        clash = RankList.objects.filter(kind=kind, name__iexact=(name or "").strip())
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError({"name": "You already have a list with that name."})
        return attrs

    def get_kind_slug(self, obj):
        return SLUG_FOR_RANK_KIND[obj.kind]

    def get_item_count(self, obj):
        count = getattr(obj, "item_count", None)
        return count if count is not None else obj.items.count()


# --- Gallery --------------------------------------------------------------


class GalleryUploadSerializer(serializers.Serializer):
    """+ Add images: files, the show they're from, and optionally one of its characters."""

    files = serializers.ListField(child=serializers.ImageField(), allow_empty=False, max_length=50)
    series = serializers.PrimaryKeyRelatedField(queryset=AnimeSeries.objects.all(), required=False)
    character = serializers.PrimaryKeyRelatedField(
        queryset=FavoriteCharacter.objects.select_related("series"), required=False, allow_null=True
    )

    def validate(self, attrs):
        series = attrs.get("series") or self.context.get("series")
        character = attrs.get("character")
        if series is None and character is not None:
            series = character.series
        if series is None:
            raise serializers.ValidationError({"series": "Which show are they from?"})
        if character is not None and character.series_id != series.pk:
            raise serializers.ValidationError({"character": "That character is from another show."})
        attrs["series"] = series
        return attrs


class ExternalIdSerializer(serializers.ModelSerializer):
    series_title = serializers.CharField(source="series.title", read_only=True)
    season_title = serializers.SerializerMethodField()
    movie_title = serializers.SerializerMethodField()

    class Meta:
        model = ExternalId
        fields = [
            "id",
            "provider",
            "value",
            "series",
            "series_title",
            "season",
            "season_title",
            "movie",
            "movie_title",
            "created_at",
        ]
        read_only_fields = ["id", "series_title", "season_title", "movie_title", "created_at"]

    def get_season_title(self, obj):
        return str(obj.season) if obj.season_id else None

    def get_movie_title(self, obj):
        return obj.movie.title if obj.movie_id else None

    def validate_provider(self, value):
        cleaned = (value or "").strip().lower()
        if not cleaned:
            raise serializers.ValidationError("Provider is required.")
        return cleaned

    def validate_value(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("External id value is required.")
        return cleaned

    def validate(self, attrs):
        attrs = super().validate(attrs)
        series = attrs.get("series") or (self.instance.series if self.instance else None)
        season = attrs["season"] if "season" in attrs else (self.instance.season if self.instance else None)
        movie = attrs["movie"] if "movie" in attrs else (self.instance.movie if self.instance else None)
        if season is not None and movie is not None:
            raise serializers.ValidationError({"movie": "An external id can point to a season or a movie, not both."})
        if season is not None and series is not None and season.series_id != series.pk:
            raise serializers.ValidationError({"season": "This season belongs to a different series."})
        if movie is not None and series is not None and movie.series_id != series.pk:
            raise serializers.ValidationError({"movie": "This movie belongs to a different series."})
        return attrs


class ClientTokenSerializer(serializers.ModelSerializer):
    is_active = serializers.BooleanField(read_only=True)

    class Meta:
        model = ClientToken
        fields = [
            "id",
            "name",
            "prefix",
            "scopes",
            "is_active",
            "created_at",
            "last_used_at",
            "revoked_at",
        ]
        read_only_fields = fields


class ClientTokenCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120)
    scopes = serializers.ListField(
        child=serializers.ChoiceField(choices=CLIENT_TOKEN_SCOPES),
        required=False,
        default=lambda: list(DEFAULT_EXTENSION_SCOPES),
    )

    def validate_name(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Give this token a name.")
        return cleaned
