from django.contrib import admin
from django.contrib.contenttypes.admin import GenericTabularInline
from django.utils import timezone
from django.utils.html import format_html

from .models import (
    ActivityEvent,
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    ClientToken,
    EpisodeNote,
    ExternalId,
    FavoriteCharacter,
    Folder,
    Genre,
    Image,
    LessonRevision,
    Moment,
    MomentImage,
    RankEntry,
    RankList,
    RankListItem,
    Rewatch,
    Studio,
    WatchSession,
)


@admin.register(Folder)
class FolderAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "parent", "created_at")
    search_fields = ("name",)
    list_filter = ("parent",)


@admin.register(Image)
class ImageAdmin(admin.ModelAdmin):
    list_display = ("id", "thumbnail", "title", "folder", "created_at")
    list_filter = ("folder",)
    search_fields = ("title", "alt_text")
    readonly_fields = ("thumbnail_preview",)

    def thumbnail(self, obj):
        if obj.file:
            return format_html(
                '<img src="{}" style="height: 40px; width: 40px; border-radius: 4px; object-fit: cover;" />',
                obj.file.url,
            )
        return "-"

    thumbnail.short_description = "Preview"

    def thumbnail_preview(self, obj):
        if obj.file:
            return format_html(
                '<img src="{}" style="max-height: 250px; border-radius: 6px;" />',
                obj.file.url,
            )
        return "-"

    thumbnail_preview.short_description = "Image Preview"


class AnimeSeasonInline(admin.TabularInline):
    model = AnimeSeason
    extra = 1
    show_change_link = True


class AnimeMovieInline(admin.TabularInline):
    model = AnimeMovie
    extra = 1
    show_change_link = True


class FavoriteCharacterInline(admin.TabularInline):
    model = FavoriteCharacter
    extra = 1
    filter_horizontal = ("images",)


class EpisodeNoteInline(admin.TabularInline):
    model = EpisodeNote
    extra = 1


class RewatchInline(GenericTabularInline):
    model = Rewatch
    extra = 1


@admin.register(Genre)
class GenreAdmin(admin.ModelAdmin):
    list_display = ("id", "name")
    search_fields = ("name",)


@admin.register(Studio)
class StudioAdmin(admin.ModelAdmin):
    list_display = ("id", "name")
    search_fields = ("name",)


@admin.register(AnimeSeries)
class AnimeSeriesAdmin(admin.ModelAdmin):
    list_display = ("id", "title", "romaji_title", "japanese_title", "cover_image", "created_at")
    search_fields = ("title", "romaji_title", "japanese_title")
    filter_horizontal = ("genres", "gallery_images")
    inlines = [AnimeSeasonInline, AnimeMovieInline, FavoriteCharacterInline, RewatchInline]


@admin.register(AnimeSeason)
class AnimeSeasonAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "series",
        "season_number",
        "title",
        "cover_image",
        "status",
        "progress",
        "total_episodes",
        "rating",
        "start_date",
        "finish_date",
    )
    list_filter = ("status", "rating", "series", "studios")
    search_fields = ("title", "series__title", "notes")
    filter_horizontal = ("studios",)
    inlines = [EpisodeNoteInline, RewatchInline]


@admin.register(AnimeMovie)
class AnimeMovieAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "series",
        "title",
        "cover_image",
        "status",
        "progress_minutes",
        "total_minutes",
        "rating",
        "start_date",
        "finish_date",
    )
    list_filter = ("status", "rating", "series", "studios")
    search_fields = ("title", "series__title", "notes")
    filter_horizontal = ("studios",)
    inlines = [RewatchInline]


@admin.register(EpisodeNote)
class EpisodeNoteAdmin(admin.ModelAdmin):
    list_display = ("id", "season", "episode_number", "episode_title", "cover_image", "rating")
    search_fields = ("season__title", "season__series__title", "episode_title", "note")
    list_filter = ("rating", "season__series")


@admin.register(Rewatch)
class RewatchAdmin(admin.ModelAdmin):
    list_display = ("id", "target_type", "release_title", "episode_number", "series_title", "rating", "start_date", "finish_date")
    list_filter = ("rating", "content_type")
    search_fields = ("notes", "episode_title")


@admin.register(LessonRevision)
class LessonRevisionAdmin(admin.ModelAdmin):
    list_display = ("id", "target_type", "verdict", "text", "created_at")
    list_filter = ("verdict",)
    search_fields = ("text",)


@admin.register(FavoriteCharacter)
class FavoriteCharacterAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "series", "cover_image")
    search_fields = ("name", "series__title", "why")
    list_filter = ("series",)
    filter_horizontal = ("images",)
    raw_id_fields = ("cover_image",)


@admin.register(ActivityEvent)
class ActivityEventAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "kind",
        "target_type",
        "target_id",
        "title",
        "delta",
        "backfilled",
        "created_at",
    )
    list_filter = ("kind", "target_type", "backfilled")
    search_fields = ("title",)


class MomentImageInline(admin.TabularInline):
    model = MomentImage
    extra = 1
    raw_id_fields = ("image",)
    ordering = ("position", "id")


@admin.register(Moment)
class MomentAdmin(admin.ModelAdmin):
    list_display = ("id", "kind", "short_text", "series", "season", "episode_number", "timestamp_seconds", "source", "created_at")
    list_filter = ("kind", "source", "series")
    search_fields = ("text", "why", "series__title", "characters__name")
    filter_horizontal = ("characters",)
    raw_id_fields = ("season", "movie")
    readonly_fields = ("uuid", "created_at", "updated_at")
    inlines = [MomentImageInline]

    @admin.display(description="Text")
    def short_text(self, obj):
        return (obj.text or "")[:60]


@admin.register(WatchSession)
class WatchSessionAdmin(admin.ModelAdmin):
    list_display = ("id", "__str__", "started_at", "running", "elapsed_now", "finished_at", "episode_score", "source")
    list_filter = ("source",)
    raw_id_fields = ("season", "movie")
    readonly_fields = ("uuid",)

    @admin.display(boolean=True, description="Clock running")
    def running(self, obj):
        return obj.is_running

    @admin.display(description="Elapsed (s)")
    def elapsed_now(self, obj):
        return obj.elapsed()


@admin.register(RankEntry)
class RankEntryAdmin(admin.ModelAdmin):
    """Read-mostly: change order through the ranking service, not by editing positions."""

    list_display = ("kind", "rank", "content_object", "content_type")
    list_filter = ("kind",)
    ordering = ("kind", "position", "id")

    @admin.display(description="#", ordering="position")
    def rank(self, obj):
        return obj.position + 1


class RankListItemInline(admin.TabularInline):
    model = RankListItem
    extra = 1


@admin.register(RankList)
class RankListAdmin(admin.ModelAdmin):
    list_display = ("name", "kind", "item_count", "created_at")
    list_filter = ("kind",)
    search_fields = ("name",)
    readonly_fields = ("uuid",)
    inlines = [RankListItemInline]

    @admin.display(description="Items")
    def item_count(self, obj):
        return obj.items.count()


@admin.register(ClientToken)
class ClientTokenAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "prefix", "scopes", "is_active", "last_used_at", "revoked_at", "created_at")
    list_filter = ("revoked_at",)
    search_fields = ("name", "prefix")
    readonly_fields = ("key_hash", "prefix", "created_at", "last_used_at")
    actions = ("revoke_selected",)

    def has_add_permission(self, request):
        return False

    @admin.display(boolean=True, description="Active")
    def is_active(self, obj):
        return obj.is_active

    @admin.action(description="Revoke selected client tokens")
    def revoke_selected(self, request, queryset):
        queryset.filter(revoked_at__isnull=True).update(revoked_at=timezone.now())


@admin.register(ExternalId)
class ExternalIdAdmin(admin.ModelAdmin):
    list_display = ("id", "provider", "value", "series", "season", "movie", "created_at")
    list_filter = ("provider",)
    search_fields = ("value", "series__title")
    raw_id_fields = ("series", "season", "movie")
    readonly_fields = ("created_at",)
