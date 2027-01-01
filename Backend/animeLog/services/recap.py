"""
Yearly recap service (`GET /api/recap/<year>/`).

Date attribution rules:
- Episodes and minutes: uses the same source and calculation as `/api/stats/`
  (`AnimeSeason.progress` and `episodes * 24 + sum(AnimeMovie.progress_minutes)`).
  Each season/movie is attributed to the year of its `finish_date` when set,
  otherwise its `start_date`, otherwise `created_at`.
- Moments and Character of the year: `Moment.created_at` within the calendar year
  (UTC bounds `[year-01-01, (year+1)-01-01)`).
- Show of the year: `AnimeSeason` and `AnimeMovie` with `status=COMPLETED` and
  `finish_date` within the calendar year.
"""

from datetime import date, datetime, timezone as dt_timezone

from django.db.models import Prefetch, Q, Sum
from django.db.models.functions import Coalesce

from animeLog.models import (
    AnimeMovie,
    AnimeSeason,
    AnimeStatus,
    FavoriteCharacter,
    Moment,
    MomentImage,
    MomentKind,
    RankEntry,
    RankKind,
)
from animeLog.services.images import thumb_url
from animeLog.services.journal import _character_ref, _series_ref

MIN_RECAP_YEAR = 1970

_RANK_KIND_FOR_MOMENT = {
    MomentKind.SCENE: RankKind.SCENE,
    MomentKind.LINE: RankKind.LINE,
    MomentKind.CHARACTER: RankKind.CHARACTER_MOMENT,
}


def _year_bounds(year: int):
    max_year = date.today().year + 1
    if year < MIN_RECAP_YEAR or year > max_year:
        raise ValueError(f"Year must be between {MIN_RECAP_YEAR} and {max_year}.")
    start_d = date(year, 1, 1)
    end_d = date(year + 1, 1, 1)
    end_inclusive = date(year, 12, 31)
    start_dt = datetime(year, 1, 1, tzinfo=dt_timezone.utc)
    end_dt = datetime(year + 1, 1, 1, tzinfo=dt_timezone.utc)
    return start_d, end_inclusive, start_dt, end_dt, end_d


def _release_year_q(start_d, end_inclusive, start_dt, end_dt):
    return (
        Q(finish_date__range=(start_d, end_inclusive))
        | Q(finish_date__isnull=True, start_date__range=(start_d, end_inclusive))
        | Q(finish_date__isnull=True, start_date__isnull=True, created_at__gte=start_dt, created_at__lt=end_dt)
    )


def _moment_image(moment):
    links = sorted(moment.image_links.all(), key=lambda link: (link.position, link.id))
    return links[0].image if links else None


def _serialize_moment(moment):
    if moment is None:
        return None
    image = _moment_image(moment)
    chars = list(moment.characters.all())
    return {
        "id": moment.pk,
        "kind": moment.kind,
        "text": moment.text,
        "why": moment.why or "",
        "episode_number": moment.episode_number,
        "image_url": thumb_url(image) if image else None,
        "character": _character_ref(chars[0]) if chars else None,
        "series": _series_ref(moment.series),
    }


def _pick_moment(moments, moment_kind, rank_positions):
    candidates = [m for m in moments if m.kind == moment_kind]
    if not candidates:
        return None
    rank_kind = _RANK_KIND_FOR_MOMENT[moment_kind]

    def sort_key(moment):
        rank = rank_positions.get((rank_kind, "moment", moment.pk))
        has_why_and_image = bool((moment.why or "").strip()) and _moment_image(moment) is not None
        return (
            rank is None,
            rank if rank is not None else 0,
            not has_why_and_image,
            -moment.created_at.timestamp(),
            -moment.pk,
        )

    return _serialize_moment(min(candidates, key=sort_key))


def _pick_character(moments, rank_positions):
    counts = {}
    latest = {}
    chars_by_id = {}
    for moment in moments:
        stamp = (moment.created_at.timestamp(), moment.pk)
        for char in moment.characters.all():
            chars_by_id[char.pk] = char
            counts[char.pk] = counts.get(char.pk, 0) + 1
            if char.pk not in latest or stamp > latest[char.pk]:
                latest[char.pk] = stamp

    if not chars_by_id:
        return None

    def sort_key(char):
        rank = rank_positions.get((RankKind.CHARACTER, "favoritecharacter", char.pk))
        ts, m_pk = latest[char.pk]
        return (
            rank is None,
            rank if rank is not None else 0,
            -counts[char.pk],
            -ts,
            -m_pk,
            -char.pk,
        )

    winner = min(chars_by_id.values(), key=sort_key)
    return {
        "id": winner.pk,
        "name": winner.name,
        "why": winner.why or "",
        "image_url": thumb_url(winner.cover_image, 240) if winner.cover_image_id else None,
        "moment_count": counts[winner.pk],
        "series": _series_ref(winner.series),
    }


def _pick_show(finished_seasons, finished_movies, rank_positions):
    by_series = {}
    for release_type, release in (
        *[("season", s) for s in finished_seasons],
        *[("movie", m) for m in finished_movies],
    ):
        entry = by_series.setdefault(release.series_id, {"series": release.series, "releases": []})
        entry["releases"].append((release_type, release))

    if not by_series:
        return None

    def release_rank(release_type, release):
        model_name = "animeseason" if release_type == "season" else "animemovie"
        return rank_positions.get((RankKind.ANIME, model_name, release.pk))

    def release_key(item):
        rtype, rel = item
        r_rank = release_rank(rtype, rel)
        return (
            r_rank is None,
            r_rank if r_rank is not None else 0,
            rel.rating is None,
            -(rel.rating or 0),
            -rel.finish_date.toordinal(),
            -rel.pk,
        )

    candidates = []
    for bucket in by_series.values():
        series = bucket["series"]
        best_rtype, best_rel = min(bucket["releases"], key=release_key)
        ranks = [
            rank_positions.get((RankKind.ANIME, "animeseries", series.pk)),
            *(release_rank(rtype, rel) for rtype, rel in bucket["releases"]),
        ]
        non_null_ranks = [r for r in ranks if r is not None]
        best_rank = min(non_null_ranks) if non_null_ranks else None
        candidates.append((series, best_rank, best_rtype, best_rel))

    def show_key(item):
        series, best_rank, _, best_rel = item
        return (
            best_rank is None,
            best_rank if best_rank is not None else 0,
            best_rel.rating is None,
            -(best_rel.rating or 0),
            -best_rel.finish_date.toordinal(),
            -series.pk,
        )

    series, _, best_rtype, best_rel = min(candidates, key=show_key)
    return {
        "id": series.pk,
        "title": series.title,
        "japanese_title": series.japanese_title or None,
        "cover_url": thumb_url(series.cover_image) if series.cover_image_id else None,
        "score": best_rel.rating,
        "finished_release": {
            "type": best_rtype,
            "id": best_rel.pk,
            "title": best_rel.title,
            "finish_date": best_rel.finish_date.isoformat(),
        },
    }


def recap_for_year(year: int) -> dict:
    """Build the yearly recap summary for `year` in a constant number of queries."""
    start_d, end_inclusive, start_dt, end_dt, end_d = _year_bounds(year)
    year_q = _release_year_q(start_d, end_inclusive, start_dt, end_dt)

    episodes = AnimeSeason.objects.filter(year_q).aggregate(total=Coalesce(Sum("progress"), 0))["total"]
    movie_minutes = AnimeMovie.objects.filter(year_q).aggregate(total=Coalesce(Sum("progress_minutes"), 0))["total"]
    minutes = episodes * 24 + movie_minutes

    year_moments = list(
        Moment.objects.filter(created_at__gte=start_dt, created_at__lt=end_dt)
        .select_related("series__cover_image")
        .prefetch_related(
            Prefetch("characters", queryset=FavoriteCharacter.objects.select_related("cover_image", "series__cover_image")),
            Prefetch("image_links", queryset=MomentImage.objects.select_related("image").order_by("position", "id")),
        )
    )

    finished_seasons = list(
        AnimeSeason.objects.filter(status=AnimeStatus.COMPLETED, finish_date__range=(start_d, end_inclusive))
        .select_related("series__cover_image")
    )
    finished_movies = list(
        AnimeMovie.objects.filter(status=AnimeStatus.COMPLETED, finish_date__range=(start_d, end_inclusive))
        .select_related("series__cover_image")
    )

    rank_positions = {
        (kind, model_name, object_id): position
        for kind, model_name, object_id, position in RankEntry.objects.values_list(
            "kind", "content_type__model", "object_id", "position"
        )
    }

    moment_counts = {
        MomentKind.SCENE: sum(1 for m in year_moments if m.kind == MomentKind.SCENE),
        MomentKind.LINE: sum(1 for m in year_moments if m.kind == MomentKind.LINE),
        MomentKind.CHARACTER: sum(1 for m in year_moments if m.kind == MomentKind.CHARACTER),
    }

    return {
        "year": year,
        "episodes": episodes,
        "minutes": minutes,
        "moment_counts": moment_counts,
        "thin": episodes < 10,
        "line": _pick_moment(year_moments, MomentKind.LINE, rank_positions),
        "scene": _pick_moment(year_moments, MomentKind.SCENE, rank_positions),
        "character_moment": _pick_moment(year_moments, MomentKind.CHARACTER, rank_positions),
        "character": _pick_character(year_moments, rank_positions),
        "show": _pick_show(finished_seasons, finished_movies, rank_positions),
    }
