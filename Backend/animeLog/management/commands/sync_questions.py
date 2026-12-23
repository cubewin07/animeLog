from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand

from animeLog.services.questions import with_questions

COPIES = [
    "skills/animelog-journal/references/socratic-prompts.md",
    ".grok/skills/animelog-journal/references/socratic-prompts.md",
]


class Command(BaseCommand):
    help = "Copy the writing questions into the animelog-journal skill."

    def handle(self, *args, **options):
        for name in COPIES:
            path = Path(settings.BASE_DIR).parent / name
            if path.exists():
                path.write_text(with_questions(path.read_text(encoding="utf-8")), encoding="utf-8")
                self.stdout.write(f"updated {name}")
