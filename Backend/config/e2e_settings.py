"""Settings for the end-to-end tests in Frontend/e2e.

A throwaway database and local image files in Backend/.e2e/ (gitignored),
recreated on every run. Never your db.sqlite3, never Cloudinary.
"""

import os
from pathlib import Path

E2E_DIR = Path(os.environ.get("ANIMELOG_E2E_DIR") or Path(__file__).resolve().parent.parent / ".e2e")

# settings.py requires these. Dummies are set first, so .env can't supply real keys here.
for name, value in {
    "SECRET_KEY": "e2e-only-not-a-secret",
    "CLOUDINARY_CLOUD_NAME": "e2e-dummy",
    "CLOUDINARY_API_KEY": "000000000000000",
    "CLOUDINARY_API_SECRET": "e2e-dummy-secret",
}.items():
    os.environ[name] = value

from .settings import *  # noqa: E402,F401,F403

DEBUG = True
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": E2E_DIR / "db.sqlite3"}}
STORAGES = {
    **STORAGES,  # noqa: F405
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
}
MEDIA_ROOT = E2E_DIR / "media"
# Under /api/ so the Vite dev proxy forwards it.
MEDIA_URL = "/api/e2e-media/"
ROOT_URLCONF = "config.e2e_urls"
ANIMELOG_BACKUP_DIR = E2E_DIR / "backups"
# Made-up working days, never your own.
PULSE_COMMAND = str(Path(__file__).resolve().parent / "e2e_pulse.py")

# Keep the test output readable: requests are only logged when they fail.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "loggers": {"django.server": {"handlers": ["console"], "level": "WARNING", "propagate": False}},
}
