"""Migration 0014 backs up books to JSON before it drops them (D5)."""

import json
import shutil
import tempfile
from pathlib import Path

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase, override_settings

BEFORE = [("animeLog", "0013_rankings")]
AFTER = [("animeLog", "0014_remove_books")]


class RemoveBooksMigrationTests(TransactionTestCase):
    def setUp(self):
        self.folder = Path(tempfile.mkdtemp())
        executor = MigrationExecutor(connection)
        executor.migrate(BEFORE)
        self.old = executor.loader.project_state(BEFORE).apps

    def tearDown(self):
        # Books left behind by a failed run must not be backed up outside the temp folder.
        executor = MigrationExecutor(connection)
        executor.loader.build_graph()
        with override_settings(ANIMELOG_BACKUP_DIR=str(self.folder / "teardown")):
            executor.migrate(executor.loader.graph.leaf_nodes())
        shutil.rmtree(self.folder, ignore_errors=True)

    def migrate_forward(self, backup_dir):
        executor = MigrationExecutor(connection)
        executor.loader.build_graph()
        with override_settings(ANIMELOG_BACKUP_DIR=str(backup_dir)):
            executor.migrate(AFTER)

    def make_book(self):
        Genre = self.old.get_model("animeLog", "Genre")
        Image = self.old.get_model("animeLog", "Image")
        Book = self.old.get_model("animeLog", "Book")
        ActivityEvent = self.old.get_model("animeLog", "ActivityEvent")
        cover = Image.objects.create(file="anime_log/images/meditations.jpg", title="Meditations")
        book = Book.objects.create(
            title="Meditations",
            author="Marcus Aurelius",
            status="COMPLETED",
            rating=9,
            progress=254,
            total_pages=254,
            notes="Focus on what is within your control.",
            cover_image=cover,
        )
        book.genres.add(Genre.objects.create(name="Philosophy"))
        ActivityEvent.objects.create(
            kind="BOOK_PROGRESS", target_type="book", target_id=book.id, title=book.title, delta=254
        )
        return book, cover

    def test_books_are_written_to_json_before_the_table_goes(self):
        book, cover = self.make_book()

        self.migrate_forward(self.folder)

        [backup] = list(self.folder.glob("books-*.json"))
        data = json.loads(backup.read_text(encoding="utf-8"))
        self.assertEqual(data["kind"], "animelog-books-backup")
        [saved] = data["books"]
        self.assertEqual(saved["id"], book.id)
        self.assertEqual(saved["title"], "Meditations")
        self.assertEqual(saved["author"], "Marcus Aurelius")
        self.assertEqual(saved["notes"], "Focus on what is within your control.")
        self.assertEqual(saved["genres"], ["Philosophy"])
        self.assertEqual(saved["cover_image"]["id"], cover.id)
        self.assertEqual([e["delta"] for e in data["activity"]], [254])

        self.assertNotIn("animeLog_book", connection.introspection.table_names())
        with connection.cursor() as cursor:
            # The cover image and the activity history (for XP) are kept.
            cursor.execute('SELECT COUNT(*) FROM "animeLog_image" WHERE id = %s', [cover.id])
            self.assertEqual(cursor.fetchone()[0], 1)
            cursor.execute('SELECT COUNT(*) FROM "animeLog_activityevent" WHERE target_type = %s', ["book"])
            self.assertEqual(cursor.fetchone()[0], 1)

    def test_no_file_when_there_are_no_books(self):
        self.migrate_forward(self.folder)
        self.assertEqual(list(self.folder.iterdir()), [])

    def test_nothing_is_deleted_when_the_backup_cannot_be_written(self):
        self.make_book()
        blocked = self.folder / "not-a-folder"
        blocked.write_text("a file where the backup folder should be")

        with self.assertRaises(OSError):
            self.migrate_forward(blocked)

        self.assertIn("animeLog_book", connection.introspection.table_names())
        self.assertEqual(self.old.get_model("animeLog", "Book").objects.count(), 1)
