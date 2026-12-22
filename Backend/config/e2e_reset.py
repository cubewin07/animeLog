"""Start the end-to-end tests from an empty journal: `python -m config.e2e_reset`.

Deletes Backend/.e2e/ (only that folder) and migrates a new database there.
"""

import os
import shutil
import sys
from pathlib import Path

os.environ["DJANGO_SETTINGS_MODULE"] = "config.e2e_settings"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import django  # noqa: E402

django.setup()

from django.conf import settings  # noqa: E402
from django.core.management import call_command  # noqa: E402

e2e_dir = Path(settings.E2E_DIR)
if e2e_dir.name != ".e2e" and not os.environ.get("ANIMELOG_E2E_DIR"):
    sys.exit(f"Refusing to delete {e2e_dir}: not the .e2e folder.")
shutil.rmtree(e2e_dir, ignore_errors=True)
e2e_dir.mkdir(parents=True)
call_command("migrate", verbosity=0, interactive=False)
print(f"Fresh end-to-end database in {e2e_dir}")
