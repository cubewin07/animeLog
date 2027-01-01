"""ExternalId lookup and linking for streaming providers and MyAnimeList."""

from animeLog.models import ExternalId


def normalize_provider(provider: str | None) -> str:
    return (provider or "").strip().lower()


def normalize_value(value: str | None) -> str:
    return str(value or "").strip()


def lookup(provider: str, value: str) -> ExternalId | None:
    norm_provider = normalize_provider(provider)
    norm_value = normalize_value(value)
    if not norm_provider or not norm_value:
        return None
    return (
        ExternalId.objects.select_related("series", "season", "movie")
        .filter(provider=norm_provider, value=norm_value)
        .first()
    )


def link(*, provider: str, value: str, series, season=None, movie=None) -> ExternalId:
    ext = ExternalId(
        provider=normalize_provider(provider),
        value=normalize_value(value),
        series=series,
        season=season,
        movie=movie,
    )
    ext.full_clean()
    ext.save()
    return ext
