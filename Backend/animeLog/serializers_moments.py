"""Serializers for the moments redesign: moments, watch sessions, rankings, gallery."""

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import CaptureSource, Image, Moment, MomentKind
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
