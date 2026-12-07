"""
Saving moments: characters by id or by name, ordered images, and keeping
rankings honest when a moment changes kind.
"""

from django.db import transaction

from animeLog.models import FavoriteCharacter, MomentImage, MomentKind, RankKind
from animeLog.services import rankings

RANK_KIND_FOR_MOMENT = {
    MomentKind.SCENE: RankKind.SCENE,
    MomentKind.LINE: RankKind.LINE,
    MomentKind.CHARACTER: RankKind.CHARACTER_MOMENT,
}


def resolve_characters(series, character_ids=(), character_names=()):
    """Characters for a moment. Unknown names become new characters of that show."""
    found = list(FavoriteCharacter.objects.filter(series=series, pk__in=list(character_ids)))
    for raw in character_names:
        name = (raw or "").strip()
        if not name:
            continue
        existing = FavoriteCharacter.objects.filter(series=series, name__iexact=name).first()
        if existing is None:
            # Also match "Okabe" to "Rintaro Okabe": a single typed word that is one of the name's words.
            existing = next(
                (
                    c
                    for c in FavoriteCharacter.objects.filter(series=series, name__icontains=name)
                    if name.lower() in c.name.lower().split()
                ),
                None,
            )
        if existing is None:
            existing = FavoriteCharacter.objects.create(series=series, name=name)
        found.append(existing)
    return list(dict.fromkeys(found))


def set_images(moment, images):
    """Make `images` (in order) the moment's images. The first one is shown on the card."""
    keep_ids = [image.pk for image in images]
    moment.image_links.exclude(image_id__in=keep_ids).delete()
    links = {link.image_id: link for link in moment.image_links.all()}
    for position, image in enumerate(images):
        link = links.get(image.pk)
        if link is None:
            MomentImage.objects.create(moment=moment, image=image, position=position)
        elif link.position != position:
            link.position = position
            link.save(update_fields=["position"])


@transaction.atomic
def save_moment(moment, *, characters=None, images=None, previous_kind=None):
    """Save a moment plus its links. Pass None to leave characters or images unchanged."""
    moment.full_clean()
    moment.save()
    if characters is not None:
        moment.characters.set(characters)
    if images is not None:
        set_images(moment, images)
    if previous_kind and previous_kind != moment.kind:
        # A scene can't stay in the Lines ranking; it waits under "Not ranked yet" instead.
        rankings.remove(RANK_KIND_FOR_MOMENT[previous_kind], moment)
    return moment
