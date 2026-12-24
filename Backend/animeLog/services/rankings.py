"""
Rankings: one all-time order per kind, viewed through slices.

A slice is the all-time order filtered by genre, show or one of your lists.
Moving something inside a slice moves it next to the same neighbour in the
all-time order, so every view stays consistent (decision D2).
"""

from django.contrib.contenttypes.models import ContentType
from django.contrib.contenttypes.prefetch import GenericPrefetch
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Exists, OuterRef

from animeLog.models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    AnimeStatus,
    FavoriteCharacter,
    Moment,
    MOMENT_KIND_FOR_RANK,
    RankEntry,
    RankKind,
    RankList,
    RankListItem,
    validate_rank_target,
)


def _key(obj):
    return (ContentType.objects.get_for_model(obj).pk, obj.pk)


def _entry_key(entry):
    return (entry.content_type_id, entry.object_id)


def series_of(obj):
    """The show an item belongs to: a series is its own show."""
    if isinstance(obj, AnimeSeries):
        return obj
    if isinstance(obj, (AnimeSeason, AnimeMovie, Moment, FavoriteCharacter)):
        return obj.series
    return None


def check_target(kind, obj):
    validate_rank_target(kind, ContentType.objects.get_for_model(obj), obj)


def _target_querysets():
    """How to load each kind of ranked item: its show and the pictures a ranking row shows."""
    return [
        AnimeSeries.objects.select_related("cover_image"),
        AnimeSeason.objects.select_related("series__cover_image", "cover_image"),
        AnimeMovie.objects.select_related("series__cover_image", "cover_image"),
        Moment.objects.select_related("series").prefetch_related("image_links__image"),
        FavoriteCharacter.objects.select_related("series", "cover_image"),
    ]


def all_time(kind):
    """Entries for `kind`, best first, with their items loaded."""
    return list(
        RankEntry.objects.filter(kind=kind)
        .select_related("content_type")
        .prefetch_related(
            # One query per target model, each with its show joined in.
            GenericPrefetch("content_object", _target_querysets())
        )
        .order_by("position", "id")
    )


def _series_ids_for(entries):
    """Map entry key -> series id, without one query per entry."""
    result = {}
    for entry in entries:
        show = series_of(entry.content_object)
        result[_entry_key(entry)] = show.pk if show else None
    return result


def ranked(kind, *, genre=None, series=None, rank_list=None):
    """The all-time order, optionally narrowed to one genre, one show or one list.

    Returns RankEntry objects; their `position` is the all-time position.
    """
    entries = all_time(kind)
    if genre is None and series is None and rank_list is None:
        return entries

    keep = entries
    if genre is not None or series is not None:
        show_by_entry = _series_ids_for(entries)
        if series is not None:
            series_id = getattr(series, "pk", series)
            keep = [e for e in keep if show_by_entry[_entry_key(e)] == series_id]
        if genre is not None:
            genre_id = getattr(genre, "pk", genre)
            in_genre = set(
                AnimeSeries.genres.through.objects.filter(genre_id=genre_id).values_list(
                    "animeseries_id", flat=True
                )
            )
            keep = [e for e in keep if show_by_entry[_entry_key(e)] in in_genre]
    if rank_list is not None:
        members = set(rank_list.items.values_list("content_type_id", "object_id"))
        keep = [e for e in keep if _entry_key(e) in members]
    return keep


def candidates(kind):
    """Everything that could be ranked for `kind`. Anime defaults to whole series (D3)."""
    series_qs, _, _, moment_qs, character_qs = _target_querysets()
    if kind == RankKind.ANIME:
        return series_qs
    if kind == RankKind.CHARACTER:
        return character_qs
    return moment_qs.filter(kind=MOMENT_KIND_FOR_RANK[kind])


def _watched_shows(queryset):
    """Shows you have started: at least one season or movie is past Plan to watch.

    You can't weigh a show you haven't seen against the ones you have, so it stays off
    the "Not ranked yet" shelf until then. A show with no seasons or movies yet has
    nothing that says it's unwatched, and stays.
    """
    seasons = AnimeSeason.objects.filter(series=OuterRef("pk"))
    movies = AnimeMovie.objects.filter(series=OuterRef("pk"))
    started_season = seasons.exclude(status=AnimeStatus.PLAN_TO_WATCH, progress=0)
    started_movie = movies.exclude(status=AnimeStatus.PLAN_TO_WATCH, progress_minutes=0)
    return queryset.filter(
        Exists(started_season) | Exists(started_movie) | (~Exists(seasons) & ~Exists(movies))
    )


def unranked(kind):
    """Candidates that have no place yet ("Not ranked yet"). For anime, only shows you've started."""
    model = candidates(kind).model
    taken = RankEntry.objects.filter(
        kind=kind, content_type=ContentType.objects.get_for_model(model)
    ).values_list("object_id", flat=True)
    queryset = candidates(kind).exclude(pk__in=taken)
    return _watched_shows(queryset) if kind == RankKind.ANIME else queryset


def unranked_in(kind, *, genre=None, series=None, rank_list=None):
    """Unranked candidates inside a slice: what the "Not ranked yet" tray shows there."""
    if rank_list is not None:
        items = list(
            rank_list.items.select_related("content_type").prefetch_related(
                GenericPrefetch("content_object", _target_querysets())
            )
        )
        taken = set(
            RankEntry.objects.filter(kind=kind).values_list("content_type_id", "object_id")
        )
        objects = [i.content_object for i in items if (i.content_type_id, i.object_id) not in taken]
        if genre is not None or series is not None:
            series_id = getattr(series, "pk", series)
            genre_id = getattr(genre, "pk", genre)
            in_genre = (
                set(AnimeSeries.genres.through.objects.filter(genre_id=genre_id).values_list("animeseries_id", flat=True))
                if genre is not None
                else None
            )
            kept = []
            for obj in objects:
                show = series_of(obj)
                show_id = show.pk if show else None
                if series is not None and show_id != series_id:
                    continue
                if in_genre is not None and show_id not in in_genre:
                    continue
                kept.append(obj)
            objects = kept
        return [o for o in objects if o is not None]

    queryset = unranked(kind)
    show_field = "pk" if kind == RankKind.ANIME else "series_id"
    genre_field = "genres" if kind == RankKind.ANIME else "series__genres"
    if series is not None:
        queryset = queryset.filter(**{show_field: getattr(series, "pk", series)})
    if genre is not None:
        queryset = queryset.filter(**{genre_field: getattr(genre, "pk", genre)}).distinct()
    return list(queryset)


def position_of(kind, obj):
    """1-based all-time rank, or None when unranked."""
    ct_id, pk = _key(obj)
    ids = list(
        RankEntry.objects.filter(kind=kind).order_by("position", "id").values_list("content_type_id", "object_id")
    )
    try:
        return ids.index((ct_id, pk)) + 1
    except ValueError:
        return None


def _renumber(entries):
    changed = []
    for index, entry in enumerate(entries):
        if entry.position != index:
            entry.position = index
            changed.append(entry)
    if changed:
        RankEntry.objects.bulk_update(changed, ["position"])


@transaction.atomic
def place(kind, obj, *, before=None, after=None):
    """Insert `obj` into the all-time order, or move it if it's already there.

    `before` / `after` name a ranked item to sit next to; with neither, `obj`
    goes to the bottom. Returns the item's RankEntry.
    """
    if before is not None and after is not None:
        raise ValidationError("Give either before or after, not both.")
    check_target(kind, obj)
    anchor = before if before is not None else after
    if anchor is not None and _key(anchor) == _key(obj):
        raise ValidationError("An item can't be placed next to itself.")

    # select_for_update locks the rows on databases that support it; SQLite
    # serialises writes anyway, so it is harmless there.
    order = list(RankEntry.objects.select_for_update().filter(kind=kind).order_by("position", "id"))
    obj_key = _key(obj)
    entry = next((e for e in order if _entry_key(e) == obj_key), None)
    if entry is not None:
        order.remove(entry)
    else:
        ct_id, pk = obj_key
        entry = RankEntry(kind=kind, content_type_id=ct_id, object_id=pk, position=len(order))

    if anchor is None:
        index = len(order)
    else:
        anchor_key = _key(anchor)
        anchor_index = next((i for i, e in enumerate(order) if _entry_key(e) == anchor_key), None)
        if anchor_index is None:
            raise ValidationError("The item to place next to isn't ranked yet.")
        index = anchor_index if before is not None else anchor_index + 1

    order.insert(index, entry)
    if entry.pk is None:
        # Park the new entry at its final slot before renumbering the rest.
        entry.position = index
        entry.save()
    _renumber(order)
    return entry


def place_in_slice(kind, obj, index, *, genre=None, series=None, rank_list=None):
    """Drop `obj` into slot `index` of a slice (0 = top), as the "Place here" slots do."""
    view = [e for e in ranked(kind, genre=genre, series=series, rank_list=rank_list) if _entry_key(e) != _key(obj)]
    if not view:
        return place(kind, obj)
    if index < len(view):
        return place(kind, obj, before=view[index].content_object)
    return place(kind, obj, after=view[-1].content_object)


def move_in_slice(kind, obj, step, *, genre=None, series=None, rank_list=None):
    """Move `obj` up (step=-1) or down (step=1) within a slice: the ↑/↓ buttons."""
    view = ranked(kind, genre=genre, series=series, rank_list=rank_list)
    keys = [_entry_key(e) for e in view]
    try:
        i = keys.index(_key(obj))
    except ValueError:
        raise ValidationError("This item isn't in that view.")
    j = i + step
    if j < 0 or j >= len(view):
        return view[i]
    neighbour = view[j].content_object
    return place(kind, obj, before=neighbour) if step < 0 else place(kind, obj, after=neighbour)


def entries_for(kind, obj):
    """`obj`'s entry in the `kind` ranking, as a queryset (empty when it isn't ranked)."""
    ct_id, pk = _key(obj)
    return RankEntry.objects.filter(kind=kind, content_type_id=ct_id, object_id=pk)


def close_gaps(kind):
    """Number the `kind` ranking 0, 1, 2… again after something left it."""
    _renumber(list(RankEntry.objects.select_for_update().filter(kind=kind).order_by("position", "id")))


@transaction.atomic
def remove(kind, obj):
    """Take `obj` out of the ranking; the rest close the gap."""
    entries_for(kind, obj).delete()
    close_gaps(kind)


def add_to_list(rank_list: RankList, obj):
    check_target(rank_list.kind, obj)
    ct_id, pk = _key(obj)
    item, _ = RankListItem.objects.get_or_create(rank_list=rank_list, content_type_id=ct_id, object_id=pk)
    return item


def list_items_for(rank_list: RankList, obj):
    ct_id, pk = _key(obj)
    return rank_list.items.filter(content_type_id=ct_id, object_id=pk)


def remove_from_list(rank_list: RankList, obj):
    list_items_for(rank_list, obj).delete()


def moment_ranks():
    """{moment id: all-time rank} across the scene, line and character-moment rankings, in one query."""
    ct = ContentType.objects.get_for_model(Moment)
    ranks, counters = {}, {}
    rows = RankEntry.objects.filter(content_type=ct).order_by("kind", "position", "id").values_list("kind", "object_id")
    for kind, object_id in rows:
        counters[kind] = counters.get(kind, 0) + 1
        ranks[object_id] = counters[kind]
    return ranks
