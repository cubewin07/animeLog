"""API views for the moments redesign."""

from django.db.models import Q
from rest_framework import status, viewsets
from rest_framework.response import Response

from .models import Moment
from .serializers_moments import MOMENT_KIND_ALIASES, MomentSerializer


def _int_param(request, name):
    value = request.query_params.get(name)
    return int(value) if value and value.isdigit() else None


class MomentViewSet(viewsets.ModelViewSet):
    """Scenes, lines and character moments.

    Filters: ?kind=scene|line|character &series= &season= &movie= &episode= &character= &q=
    POST with a client_id that already exists returns that moment (200) instead of a duplicate.
    """

    serializer_class = MomentSerializer

    def get_queryset(self):
        queryset = Moment.objects.select_related("series").prefetch_related(
            "characters__cover_image", "image_links__image"
        )
        params = self.request.query_params
        kind = (params.get("kind") or "").lower()
        if kind:
            queryset = queryset.filter(kind=MOMENT_KIND_ALIASES.get(kind, kind.upper()))
        for name, field in (("series", "series_id"), ("season", "season_id"), ("movie", "movie_id")):
            value = _int_param(self.request, name)
            if value is not None:
                queryset = queryset.filter(**{field: value})
        episode = _int_param(self.request, "episode")
        if episode is not None:
            queryset = queryset.filter(episode_number=episode)
        character = _int_param(self.request, "character")
        if character is not None:
            queryset = queryset.filter(characters__id=character)
        q = (params.get("q") or "").strip()
        if q:
            queryset = queryset.filter(
                Q(text__icontains=q) | Q(why__icontains=q) | Q(characters__name__icontains=q)
            )
        return queryset.distinct().order_by("-created_at", "-id")

    def create(self, request, *args, **kwargs):
        client_id = request.data.get("client_id")
        if client_id:
            existing = self.get_queryset().filter(client_id=client_id).first()
            if existing is not None:
                return Response(self.get_serializer(existing).data, status=status.HTTP_200_OK)
        return super().create(request, *args, **kwargs)
