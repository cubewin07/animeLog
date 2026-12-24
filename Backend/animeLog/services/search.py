"""
Top-bar search: shows, characters, moments and notes in one call.

Plain icontains queries, which is plenty at this size (DESIGN: search).
"""

from django.db.models import Q

from animeLog.models import AnimeMovie, AnimeSeason, AnimeSeries, EpisodeNote, FavoriteCharacter, Moment
from animeLog.services.images import thumb_url

LIMITS = {"shows": 5, "characters": 5, "moments": 6, "notes": 4}


def snippet(text, q, radius=60):
    """A short piece of `text` around the first match, with … where it was cut."""
    text = " ".join((text or "").split())
    at = text.lower().find(q.lower())
    if at < 0:
        return text[: radius * 2] + ("…" if len(text) > radius * 2 else "")
    start = max(0, at - radius)
    end = min(len(text), at + len(q) + radius)
    return ("…" if start else "") + text[start:end] + ("…" if end < len(text) else "")


def _cover(*images):
    image = next((i for i in images if i is not None), None)
    return thumb_url(image, 240) if image else None


def _series(show):
    return {"id": show.pk, "title": show.title}


def search(q):
    q = (q or "").strip()
    if not q:
        return {"q": q, "shows": [], "characters": [], "moments": [], "notes": []}

    shows = (
        AnimeSeries.objects.select_related("cover_image")
        .filter(Q(title__icontains=q) | Q(japanese_title__icontains=q) | Q(romaji_title__icontains=q))
        .order_by("title")[: LIMITS["shows"]]
    )
    characters = (
        FavoriteCharacter.objects.select_related("series", "cover_image")
        .filter(name__icontains=q)
        .order_by("name")[: LIMITS["characters"]]
    )
    moments = (
        Moment.objects.select_related("series__cover_image")
        .prefetch_related("image_links__image")
        .filter(Q(text__icontains=q) | Q(why__icontains=q) | Q(characters__name__icontains=q))
        .distinct()
        .order_by("-created_at", "-id")[: LIMITS["moments"]]
    )

    notes = []
    for note in (
        EpisodeNote.objects.select_related("cover_image", "season__cover_image", "season__series__cover_image")
        .filter(note__icontains=q)
        .order_by("-created_at", "-id")[: LIMITS["notes"]]
    ):
        season = note.season
        notes.append(
            {
                "type": "episode",
                "id": note.pk,
                "series": _series(season.series),
                "title": f"{season.title} · Ep {note.episode_number}",
                "snippet": snippet(note.note, q),
                "image_url": _cover(note.cover_image, season.cover_image, season.series.cover_image),
                "created_at": note.created_at,
            }
        )
    for model, kind in ((AnimeSeason, "season"), (AnimeMovie, "movie")):
        for release in (
            model.objects.select_related("cover_image", "series__cover_image")
            .filter(Q(notes__icontains=q) | Q(context__icontains=q))
            .order_by("-created_at", "-id")[: LIMITS["notes"]]
        ):
            notes.append(
                {
                    "type": kind,
                    "id": release.pk,
                    "series": _series(release.series),
                    "title": release.title,
                    "snippet": snippet(
                        release.notes if q.casefold() in (release.notes or "").casefold() else release.context, q
                    ),
                    "image_url": _cover(release.cover_image, release.series.cover_image),
                    "created_at": release.created_at,
                }
            )
    notes.sort(key=lambda n: n["created_at"], reverse=True)

    def moment_image(moment):
        links = sorted(moment.image_links.all(), key=lambda link: (link.position, link.id))
        return _cover(links[0].image if links else None, moment.series.cover_image)

    return {
        "q": q,
        "shows": [
            {
                "id": show.pk,
                "title": show.title,
                "subtitle": show.japanese_title or show.romaji_title or "",
                "image_url": _cover(show.cover_image),
            }
            for show in shows
        ],
        "characters": [
            {
                "id": person.pk,
                "name": person.name,
                "series": _series(person.series),
                "image_url": _cover(person.cover_image),
            }
            for person in characters
        ],
        "moments": [
            {
                "id": moment.pk,
                "kind": moment.kind,
                "text": moment.text,
                "series": _series(moment.series),
                "episode_number": moment.episode_number,
                "image_url": moment_image(moment),
            }
            for moment in moments
        ],
        "notes": [{k: v for k, v in n.items() if k != "created_at"} for n in notes[: LIMITS["notes"]]],
    }
