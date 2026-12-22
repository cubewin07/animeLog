"""
The gallery: every saved image, with where it came from.

Images live in several places: a show's own gallery, its moments, its
characters (portrait and gallery), and the covers of the show, its seasons,
movies and episode notes. The gallery reads all of them in a fixed number of
queries and lists each image once, under its most specific owner (a moment
before a character before the show).
"""

import os

from django.db import transaction
from django.db.models import Q

from animeLog.models import (
    AnimeMovie,
    AnimeSeason,
    AnimeSeries,
    EpisodeNote,
    FavoriteCharacter,
    Image,
    MomentImage,
    MomentKind,
)
from animeLog.services.images import image_ref

SOURCES = ("series", "scene", "line", "character")
SOURCE_FOR_MOMENT_KIND = {
    MomentKind.SCENE: "scene",
    MomentKind.LINE: "line",
    MomentKind.CHARACTER: "character",
}


def _series_ref(series):
    return {"id": series.pk, "title": series.title}


def _item(image, source, series, *, moment=None, character=None, role=None):
    return {
        "image": image,
        "source": source,
        "role": role,
        "series": series,
        "moment": moment,
        "character": character,
    }


def _collect(series=None, character=None):
    """Yield gallery items, most specific owner first. Filters by show or by character."""
    series_id = getattr(series, "pk", series)

    # 1. Moment images.
    links = MomentImage.objects.select_related("image", "moment__series")
    if character is not None:
        links = links.filter(moment__characters=character)
    elif series_id is not None:
        links = links.filter(moment__series_id=series_id)
    for link in links:
        moment = link.moment
        yield _item(
            link.image,
            SOURCE_FOR_MOMENT_KIND[moment.kind],
            moment.series,
            moment={"id": moment.pk, "kind": moment.kind, "episode_number": moment.episode_number},
        )

    # 2. Character portraits and galleries.
    characters = FavoriteCharacter.objects.select_related("series", "cover_image").prefetch_related("images")
    if character is not None:
        characters = characters.filter(pk=character.pk)
    elif series_id is not None:
        characters = characters.filter(series_id=series_id)
    else:
        characters = characters.filter(Q(cover_image__isnull=False) | Q(images__isnull=False)).distinct()
    for person in characters:
        ref = {"id": person.pk, "name": person.name}
        if person.cover_image_id:
            yield _item(person.cover_image, "character", person.series, character=ref, role="portrait")
        for image in person.images.all():
            yield _item(image, "character", person.series, character=ref)

    if character is not None:
        return

    # 3. The show's own gallery.
    gallery_links = AnimeSeries.gallery_images.through.objects.select_related("image", "animeseries")
    if series_id is not None:
        gallery_links = gallery_links.filter(animeseries_id=series_id)
    for link in gallery_links:
        yield _item(link.image, "series", link.animeseries)

    # 4. Covers already in the journal.
    shows = AnimeSeries.objects.select_related("cover_image").filter(cover_image__isnull=False)
    seasons = AnimeSeason.objects.select_related("cover_image", "series").filter(cover_image__isnull=False)
    movies = AnimeMovie.objects.select_related("cover_image", "series").filter(cover_image__isnull=False)
    notes = EpisodeNote.objects.select_related("cover_image", "season__series").filter(cover_image__isnull=False)
    if series_id is not None:
        shows = shows.filter(pk=series_id)
        seasons = seasons.filter(series_id=series_id)
        movies = movies.filter(series_id=series_id)
        notes = notes.filter(season__series_id=series_id)
    for show in shows:
        yield _item(show.cover_image, "series", show, role="cover")
    for release in (*seasons, *movies):
        yield _item(release.cover_image, "series", release.series, role="cover")
    for note in notes:
        yield _item(note.cover_image, "series", note.season.series, role="episode")


def gallery(*, series=None, character=None, source=None):
    """Returns (items, counts). Items are newest first; counts are per source before `source` filters."""
    seen = {}
    for item in _collect(series=series, character=character):
        seen.setdefault(item["image"].pk, item)
    items = sorted(seen.values(), key=lambda i: (i["image"].created_at, i["image"].pk), reverse=True)
    counts = {"all": len(items), **{name: 0 for name in SOURCES}}
    for item in items:
        counts[item["source"]] += 1
    if source:
        items = [i for i in items if i["source"] == source]
    return items, counts


def item_data(item, width=480):
    """The JSON shape of one gallery item."""
    return {
        **image_ref(item["image"], width),
        "created_at": item["image"].created_at,
        "source": item["source"],
        "role": item["role"],
        "series": _series_ref(item["series"]) if item["series"] else None,
        "moment": item["moment"],
        "character": item["character"],
    }


@transaction.atomic
def add_images(files, *, series, character=None):
    """Save uploaded files to a show's gallery, or to one of its characters."""
    images = []
    for upload in files:
        title = os.path.splitext(os.path.basename(upload.name or ""))[0][:255]
        image = Image.objects.create(file=upload, title=title)
        images.append(image)
    if character is not None:
        character.images.add(*images)
    else:
        series.gallery_images.add(*images)
    return images
