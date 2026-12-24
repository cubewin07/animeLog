"""Aggregated journal statistics shared by GET /api/stats/ and MCP."""

from django.db.models import Count, Q, Sum
from django.db.models.functions import Coalesce, Length, Trim

from animeLog.models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    AnimeStatus,
    EpisodeNote,
    FavoriteCharacter,
    Genre,
    Moment,
    MomentKind,
    Rewatch,
    Studio,
)


def _count_written_lessons(queryset, field_name="notes"):
    return (
        queryset.annotate(_notes_len=Length(Trim(field_name)))
        .filter(_notes_len__gt=0)
        .count()
    )


def journal_stats() -> dict:
    """Return the aggregated journal counts and breakdowns shown on Me."""
    season_stats = AnimeSeason.objects.annotate(_notes_len=Length(Trim("notes"))).aggregate(
        watching=Count("id", filter=Q(status=AnimeStatus.WATCHING)),
        completed=Count("id", filter=Q(status=AnimeStatus.COMPLETED)),
        lessons=Count("id", filter=Q(notes__isnull=False) & Q(_notes_len__gt=0)),
        episodes=Coalesce(Sum("progress"), 0),
    )
    movie_stats = AnimeMovie.objects.annotate(_notes_len=Length(Trim("notes"))).aggregate(
        watching=Count("id", filter=Q(status=AnimeStatus.WATCHING)),
        completed=Count("id", filter=Q(status=AnimeStatus.COMPLETED)),
        lessons=Count("id", filter=Q(notes__isnull=False) & Q(_notes_len__gt=0)),
        minutes=Coalesce(Sum("progress_minutes"), 0),
    )
    episode_lessons = _count_written_lessons(EpisodeNote.objects.all(), "note")
    rewatch_stats = Rewatch.objects.annotate(_notes_len=Length(Trim("notes"))).aggregate(
        total=Count("id"),
        lessons=Count("id", filter=Q(notes__isnull=False) & Q(_notes_len__gt=0)),
    )
    characters_count = FavoriteCharacter.objects.count()

    moment_by_kind = dict(
        Moment.objects.values_list("kind").annotate(count=Count("id"))
    )
    moment_counts = {
        "scene": moment_by_kind.get(MomentKind.SCENE, 0),
        "line": moment_by_kind.get(MomentKind.LINE, 0),
        "character": moment_by_kind.get(MomentKind.CHARACTER, 0),
    }

    score_spread = [0] * 10
    for model in (AnimeSeason, AnimeMovie):
        for rating, count in (
            model.objects.filter(rating__isnull=False)
            .values_list("rating")
            .annotate(count=Count("id"))
        ):
            if 1 <= rating <= 10:
                score_spread[rating - 1] += count

    progressed_series = AnimeSeries.objects.filter(
        Q(seasons__progress__gt=0) | Q(movies__progress_minutes__gt=0)
    )
    top_genres = list(
        Genre.objects.filter(anime_series__in=progressed_series)
        .annotate(count=Count("anime_series", distinct=True))
        .filter(count__gt=0)
        .order_by("-count", "name")[:5]
        .values("name", "count")
    )

    studio_totals = {}
    for name, count in (
        Studio.objects.filter(anime_seasons__progress__gt=0)
        .annotate(count=Count("anime_seasons", distinct=True))
        .values_list("name", "count")
    ):
        studio_totals[name] = studio_totals.get(name, 0) + count
    for name, count in (
        Studio.objects.filter(anime_movies__progress_minutes__gt=0)
        .annotate(count=Count("anime_movies", distinct=True))
        .values_list("name", "count")
    ):
        studio_totals[name] = studio_totals.get(name, 0) + count
    top_studios = [
        {"name": name, "count": count}
        for name, count in sorted(studio_totals.items(), key=lambda item: (-item[1], item[0]))[:5]
    ]

    episodes_watched = season_stats["episodes"]
    return {
        "activeWatching": season_stats["watching"] + movie_stats["watching"],
        "totalCompleted": season_stats["completed"] + movie_stats["completed"],
        "totalLessons": (
            season_stats["lessons"]
            + movie_stats["lessons"]
            + episode_lessons
            + rewatch_stats["lessons"]
        ),
        "rewatchesCount": rewatch_stats["total"],
        "charactersCount": characters_count,
        "episodesWatched": episodes_watched,
        "minutesWatched": episodes_watched * 24 + movie_stats["minutes"],
        "momentCounts": moment_counts,
        "scoreSpread": score_spread,
        "topGenres": top_genres,
        "topStudios": top_studios,
    }
