"""The real URLs plus what only the end-to-end tests get (config.e2e_settings):
their local image folder, and POST /api/e2e/reset/ to empty the journal between tests."""

import shutil

from django.conf import settings
from django.conf.urls.static import static
from django.core.management import call_command
from django.http import JsonResponse
from django.urls import path
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from .urls import urlpatterns as base_urlpatterns


@csrf_exempt
@require_POST
def reset(request):
    """Empty every table and the uploaded images. Only routed under e2e settings."""
    call_command("flush", interactive=False, verbosity=0)
    shutil.rmtree(settings.MEDIA_ROOT, ignore_errors=True)
    return JsonResponse({"reset": True})


urlpatterns = [
    path("api/e2e/reset/", reset),
    *base_urlpatterns,
    *static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT),
]
