"""How you saw something each time you watched it (issue #11), and its episode scores (issue #13)."""

from datetime import date

from ..models import AnimeSeason

EXCERPT = 160


def _day(value):
    return value.isoformat() if value else None


def then_and_now(release, episode=None) -> dict:
    """The first watch and every rewatch of a season, a movie or one episode, in the order you did them."""
    if episode is not None:
        note = release.episode_notes.filter(episode_number=episode).first()
        first = {
            "rating": note.rating if note else None,
            "notes": (note.note if note else "") or "",
            "context": "",
            "date": _day(note.created_at.date()) if note else None,
        }
    else:
        first = {
            "rating": release.rating,
            "notes": release.notes or "",
            "context": release.context or "",
            "date": _day(release.finish_date or release.start_date),
        }
    rewatches = release.rewatches.filter(episode_number=episode)
    # One with no dates can't be placed, so it goes last
    ordered = sorted(rewatches, key=lambda r: (r.start_date or r.finish_date or date.max, r.pk))
    passes = [{"rewatch": None, **first}] + [
        {
            "rewatch": r.pk,
            "rating": r.rating,
            "notes": r.notes or "",
            "context": r.context or "",
            "date": _day(r.finish_date or r.start_date),
        }
        for r in ordered
    ]
    before = None
    for item in passes:
        item["change"] = item["rating"] - before if before is not None and item["rating"] is not None else None
        before = item["rating"] if item["rating"] is not None else before
    ratings = [p["rating"] for p in passes if p["rating"] is not None]
    return {
        "title": release.title if episode is None else f"{release.title} · Episode {episode}",
        "drift": [ratings[0], ratings[-1]] if len(ratings) > 1 else None,
        "passes": passes,
    }


def episode_curve(season: AnimeSeason) -> dict:
    """Your score for each episode, first time and on rewatches. Episodes without one are left out."""

    def point(number, rating, note):
        text = " ".join((note or "").split())
        return {
            "episode": number,
            "rating": rating,
            "note": text if len(text) <= EXCERPT else text[: EXCERPT - 1].rstrip() + "…",
        }

    first = [
        point(n.episode_number, n.rating, n.note)
        for n in season.episode_notes.order_by("episode_number")
        if n.rating is not None
    ]
    # The second time you scored an episode belongs to the first rewatch line, and so on
    again: list[list[dict]] = []
    seen: dict[int, int] = {}
    for r in season.rewatches.filter(episode_number__isnull=False, rating__isnull=False).order_by("start_date", "id"):
        turn = seen.get(r.episode_number, 0)
        seen[r.episode_number] = turn + 1
        if turn == len(again):
            again.append([])
        again[turn].append(point(r.episode_number, r.rating, r.notes))
    for line in again:
        line.sort(key=lambda p: p["episode"])
    last = max([season.total_episodes or 0, season.progress, *(p["episode"] for line in [first, *again] for p in line)])
    return {"episodes": last, "first": first, "rewatches": again}
