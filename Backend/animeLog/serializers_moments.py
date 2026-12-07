"""Serializers for the moments redesign: moments, watch sessions, rankings, gallery."""

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import AnimeMovie, AnimeSeason, CaptureSource, Image, Moment, MomentKind, WatchSession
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

    # Write-only inputs. Order of image_ids is the order on the card.
    character_ids = serializers.ListField(child=serializers.IntegerField(), write_only=True, required=False)
    character_names = serializers.ListField(
        child=serializers.CharField(max_length=100), write_only=True, required=False
    )
    image_ids = serializers.ListField(child=serializers.IntegerField(), write_only=True, required=False)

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
            "created_at",
            "updated_at",
            "character_ids",
            "character_names",
            "image_ids",
        ]
        read_only_fields = ["id", "uuid", "series_title", "created_at", "updated_at"]
        # client_id duplicates are answered with the existing moment by the view, not a 400.
        extra_kwargs = {"client_id": {"validators": []}}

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
        character_ids = validated_data.pop("character_ids", None)
        character_names = validated_data.pop("character_names", None)
        previous_kind = instance.kind if instance.pk else None
        for field, value in validated_data.items():
            setattr(instance, field, value)
        characters = None
        if character_ids is not None or character_names is not None:
            characters = resolve_characters(instance.series, character_ids or [], character_names or [])
        try:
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


class FinishSessionSerializer(serializers.Serializer):
    episode_score = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=10)
    thought = serializers.CharField(required=False, allow_blank=True, default="")
    advance_progress = serializers.BooleanField(required=False, default=True)
