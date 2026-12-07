"""API views for the moments redesign."""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from .models import Moment, WatchSession
from .serializers_moments import (
    MOMENT_KIND_ALIASES,
    FinishSessionSerializer,
    MomentSerializer,
    StartSessionSerializer,
    WatchSessionSerializer,
)
from .services import sessions as session_service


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


def _drf_error(exc):
    if hasattr(exc, "message_dict"):
        return serializers.ValidationError(exc.message_dict)
    return serializers.ValidationError({"detail": exc.messages})


class WatchSessionViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """The episode clock.

    POST /sessions/ starts one (409 with `open_session` if another is still open).
    GET /sessions/current/ returns the open session or null.
    POST /sessions/{id}/pause/, /resume/, /finish/. DELETE discards a session.
    Filters on the list: ?season= &movie= &open=true|false
    """

    serializer_class = WatchSessionSerializer

    def get_queryset(self):
        queryset = WatchSession.objects.select_related(
            "season__series__cover_image",
            "season__cover_image",
            "movie__series__cover_image",
            "movie__cover_image",
        )
        for name, field in (("season", "season_id"), ("movie", "movie_id")):
            value = _int_param(self.request, name)
            if value is not None:
                queryset = queryset.filter(**{field: value})
        is_open = (self.request.query_params.get("open") or "").lower()
        if is_open in ("true", "1"):
            queryset = queryset.filter(finished_at__isnull=True)
        elif is_open in ("false", "0"):
            queryset = queryset.filter(finished_at__isnull=False)
        return queryset

    def _respond(self, session, status_code=status.HTTP_200_OK, **extra):
        session = self.get_queryset().get(pk=session.pk)
        return Response({**self.get_serializer(session).data, **extra}, status=status_code)

    def create(self, request, *args, **kwargs):
        start = StartSessionSerializer(data=request.data)
        start.is_valid(raise_exception=True)
        try:
            session, created = session_service.start(**start.validated_data)
        except session_service.SessionConflict as conflict:
            open_session = conflict.open_session
            return Response(
                {
                    "detail": str(conflict),
                    "open_session": self.get_serializer(open_session).data if open_session else None,
                },
                status=status.HTTP_409_CONFLICT,
            )
        except DjangoValidationError as exc:
            raise _drf_error(exc)
        return self._respond(session, status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    @action(detail=False, methods=["get"])
    def current(self, request):
        session = self.get_queryset().filter(finished_at__isnull=True).first()
        return Response(self.get_serializer(session).data if session else None)

    def _open_session(self):
        session = self.get_object()
        if not session.is_open:
            raise serializers.ValidationError({"detail": "This session is already finished."})
        return session

    @action(detail=True, methods=["post"])
    def pause(self, request, pk=None):
        return self._respond(session_service.pause(self._open_session()))

    @action(detail=True, methods=["post"])
    def resume(self, request, pk=None):
        return self._respond(session_service.resume(self._open_session()))

    @action(detail=True, methods=["post"])
    def finish(self, request, pk=None):
        session = self._open_session()
        finish = FinishSessionSerializer(data=request.data)
        finish.is_valid(raise_exception=True)
        try:
            session, release, completed_now, episode_note = session_service.finish(session, **finish.validated_data)
        except DjangoValidationError as exc:
            raise _drf_error(exc)
        progress = release.progress if session.season_id else release.progress_minutes
        return self._respond(
            session,
            release_progress=progress,
            release_status=release.status,
            completed_release=completed_now,
            episode_note=episode_note.pk if episode_note else None,
        )
