"""Remove books (decision D5: AnimeLog becomes anime-only).

Before the table is dropped, every book is written to a JSON backup in
``settings.ANIMELOG_BACKUP_DIR`` (default ``Backend/backups/``). If the backup
can't be written and read back, the migration stops and nothing is deleted.

Book activity events stay in the database, so XP and streaks keep their
history; they are copied into the backup too.
"""

import json
import os
from pathlib import Path

from django.conf import settings
from django.db import migrations, models
from django.utils import timezone


def _iso(value):
    return value.isoformat() if value else None


def backup_dir() -> Path:
    configured = getattr(settings, "ANIMELOG_BACKUP_DIR", None)
    return Path(configured) if configured else Path(settings.BASE_DIR) / "backups"


def book_rows(Book):
    rows = []
    for book in Book.objects.select_related("cover_image").prefetch_related("genres").order_by("id"):
        cover = book.cover_image
        rows.append(
            {
                "id": book.id,
                "title": book.title,
                "author": book.author,
                "status": book.status,
                "rating": book.rating,
                "progress": book.progress,
                "total_pages": book.total_pages,
                "start_date": _iso(book.start_date),
                "finish_date": _iso(book.finish_date),
                "notes": book.notes,
                "created_at": _iso(book.created_at),
                "genres": sorted(g.name for g in book.genres.all()),
                # The image itself is kept: only the link from the book goes away.
                "cover_image": (
                    {"id": cover.id, "file": cover.file.name, "title": cover.title} if cover else None
                ),
            }
        )
    return rows


def activity_rows(ActivityEvent):
    return [
        {
            "id": event.id,
            "kind": event.kind,
            "target_id": event.target_id,
            "title": event.title,
            "delta": event.delta,
            "backfilled": event.backfilled,
            "created_at": _iso(event.created_at),
        }
        for event in ActivityEvent.objects.filter(target_type="book").order_by("created_at", "id")
    ]


def back_up_books(apps, schema_editor):
    Book = apps.get_model("animeLog", "Book")
    ActivityEvent = apps.get_model("animeLog", "ActivityEvent")
    books = book_rows(Book)
    if not books:
        return

    payload = {
        "kind": "animelog-books-backup",
        "version": 1,
        "exported_at": timezone.now().isoformat(),
        "books": books,
        "activity": activity_rows(ActivityEvent),
    }
    folder = backup_dir()
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"books-{timezone.now():%Y%m%d-%H%M%S}.json"
    partial = path.with_suffix(".json.partial")
    with open(partial, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(partial, path)

    # Read it back before anything is deleted.
    with open(path, encoding="utf-8") as fh:
        saved = json.load(fh)
    if [b["id"] for b in saved["books"]] != [b["id"] for b in books]:
        raise RuntimeError(f"Book backup at {path} doesn't match the database; nothing was deleted.")
    print(f"\n  Backed up {len(books)} book(s) to {path}")


class Migration(migrations.Migration):

    dependencies = [
        ("animeLog", "0013_rankings"),
    ]

    operations = [
        migrations.RunPython(back_up_books, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="activityevent",
            name="kind",
            field=models.CharField(
                choices=[
                    ("EPISODE_PROGRESS", "Episode progress"),
                    ("MOVIE_PROGRESS", "Movie progress"),
                    ("BOOK_PROGRESS", "Book progress (archived)"),
                    ("NOTE_WRITTEN", "Note written"),
                    ("CHARACTER_ADDED", "Character note"),
                    ("REWATCH_LOGGED", "Rewatch logged"),
                    ("COMPLETED", "Completed"),
                ],
                max_length=32,
            ),
        ),
        migrations.DeleteModel(
            name="Book",
        ),
    ]
