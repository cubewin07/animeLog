"""API views for the moments redesign."""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.http import Http404
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.views import APIView

from .auth import SessionOnlyPermission
from .models import (
    AnimeSeries,
    ClientToken,
    ExternalId,
    FavoriteCharacter,
    Moment,
    MomentKind,
    RankEntry,
    RankKind,
    RankList,
    WatchSession,
)
from .serializers_moments import (
    MOMENT_KIND_ALIASES,
    SLUG_FOR_RANK_KIND,
    AmendSessionSerializer,
    ClientTokenCreateSerializer,
    ClientTokenSerializer,
    ExternalIdSerializer,
    FinishSessionSerializer,
    GalleryUploadSerializer,
    LogSessionSerializer,
    MomentSerializer,
    MoveSerializer,
    PlaceSerializer,
    RankListSerializer,
    RankSliceSerializer,
    StartSessionSerializer,
    TargetSerializer,
    WatchSessionSerializer,
    rank_kind_from,
    rank_target_ref,
)
from .services import clips as clip_service
from .services import external_ids as external_id_service
from .services import gallery as gallery_service
from .services import undo
from .views_undo import UndoableDestroyMixin
from .services import rankings
from .services.search import search
from .services.moments import character_moments
from .services.rankings import moment_ranks
from .services import sessions as session_service


def _int_param(request, name):
    value = request.query_params.get(name)
    return int(value) if value and value.isdigit() else None


class MomentViewSet(UndoableDestroyMixin, viewsets.ModelViewSet):
    """Scenes, lines and character moments.

    Filters: ?kind=scene|line|character &series= &season= &movie= &episode= &character= &q=
    POST with a client_id that already exists returns that moment (200) instead of a duplicate.
    """

    serializer_class = MomentSerializer
    scope_write = "moments:write"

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
        if not client_id:
            return super().create(request, *args, **kwargs)
        existing = self._sent_before(client_id)
        if existing is not None:
            return existing
        try:
            with transaction.atomic():
                return super().create(request, *args, **kwargs)
        except (IntegrityError, serializers.ValidationError):
            # The same moment, sent twice at once: the other request got there first.
            existing = self._sent_before(client_id)
            if existing is None:
                raise
            return existing

    def _sent_before(self, client_id):
        moment = self.get_queryset().filter(client_id=client_id).first()
        return None if moment is None else Response(self.get_serializer(moment).data, status=status.HTTP_200_OK)

    @action(detail=False, methods=["post"], url_path="clip-upload")
    def clip_upload(self, request):
        try:
            payload = clip_service.sign_clip_upload()
        except RuntimeError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response(payload, status=status.HTTP_200_OK)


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
    """The episode clock and quick log.

    POST /sessions/ starts one (409 with `open_session` if another is still open).
    POST /sessions/log/ records an already-finished episode without clock time.
    GET /sessions/current/ returns the open session or null.
    POST /sessions/{id}/pause/, /resume/, /finish/, /unlog/.
    PATCH /sessions/{id}/ amends score and thought on a finished session.
    DELETE discards a session.
    Filters on the list: ?season= &movie= &open=true|false
    """

    serializer_class = WatchSessionSerializer
    scope_write = "sessions:write"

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

    def _completion_response(self, session, release, completed_now, episode_note, status_code=status.HTTP_200_OK):
        progress = release.progress if session.season_id else release.progress_minutes
        return self._respond(
            session,
            status_code=status_code,
            release_progress=progress,
            release_status=release.status,
            completed_release=completed_now,
            episode_note=episode_note.pk if episode_note else None,
        )

    def _conflict_response(self, conflict):
        open_session = conflict.open_session
        return Response(
            {
                "detail": str(conflict),
                "open_session": self.get_serializer(open_session).data if open_session else None,
            },
            status=status.HTTP_409_CONFLICT,
        )

    def create(self, request, *args, **kwargs):
        start = StartSessionSerializer(data=request.data)
        start.is_valid(raise_exception=True)
        try:
            session, created = session_service.start(**start.validated_data)
        except session_service.SessionConflict as conflict:
            return self._conflict_response(conflict)
        except DjangoValidationError as exc:
            raise _drf_error(exc)
        return self._respond(session, status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    @action(detail=False, methods=["post"])
    def log(self, request):
        payload = LogSessionSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        try:
            session, release, completed_now, episode_note, created = session_service.log(**payload.validated_data)
        except session_service.SessionConflict as conflict:
            return self._conflict_response(conflict)
        except DjangoValidationError as exc:
            raise _drf_error(exc)
        return self._completion_response(
            session,
            release,
            completed_now,
            episode_note,
            status_code=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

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
        return self._completion_response(session, release, completed_now, episode_note)

    def partial_update(self, request, *args, **kwargs):
        session = self.get_object()
        payload = AmendSessionSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        try:
            session, episode_note = session_service.amend(session, **payload.validated_data)
        except DjangoValidationError as exc:
            raise _drf_error(exc)
        return self._respond(session, episode_note=episode_note.pk if episode_note else None)

    @action(detail=True, methods=["post"])
    def unlog(self, request, pk=None):
        session = self.get_object()
        is_season = bool(session.season_id)
        try:
            release = session_service.unlog(session)
        except DjangoValidationError as exc:
            raise _drf_error(exc)
        progress = release.progress if is_season else release.progress_minutes
        return Response({"release_progress": progress, "release_status": release.status})


class RankingViewSet(viewsets.ViewSet):
    """One all-time order per kind, seen through slices.

    GET  /rankings/                      every kind with its counts
    GET  /rankings/{kind}/?genre=&series=&list=
    POST /rankings/{kind}/place/   {target, before|after|index, genre|series|list}
    POST /rankings/{kind}/move/    {target, step: -1|1, genre|series|list}
    POST /rankings/{kind}/remove/  {target}
    Kinds: anime, scene, line, character-moment, character. Each POST returns the updated view.
    Items are {"type": "series|season|movie|moment|character", "id": n}.
    """

    lookup_field = "kind"
    lookup_value_regex = "[A-Za-z_-]+"

    def _kind(self, value):
        kind = rank_kind_from(value)
        if kind is None:
            raise Http404("Unknown ranking.")
        return kind

    def _view(self, kind, slice_kwargs):
        entries = rankings.ranked(kind, **slice_kwargs)
        rank_list = slice_kwargs.get("rank_list")
        return {
            "kind": kind,
            "slug": SLUG_FOR_RANK_KIND[kind],
            "label": RankKind(kind).label,
            "slice": {
                "genre": getattr(slice_kwargs.get("genre"), "pk", None),
                "series": getattr(slice_kwargs.get("series"), "pk", None),
                "list": rank_list.pk if rank_list else None,
            },
            "entries": [
                {"rank": entry.position + 1, "target": rank_target_ref(entry.content_object)}
                for entry in entries
                if entry.content_object is not None
            ],
            "unranked": [rank_target_ref(obj) for obj in rankings.unranked_in(kind, **slice_kwargs)],
            "lists": [{"id": rl.pk, "name": rl.name} for rl in RankList.objects.filter(kind=kind)],
        }

    def _slice(self, kind, data):
        slice_ = RankSliceSerializer(data=data, context={"kind": kind})
        slice_.is_valid(raise_exception=True)
        return slice_.slice_kwargs()

    def list(self, request):
        result = []
        for kind in RankKind:
            result.append(
                {
                    "kind": kind.value,
                    "slug": SLUG_FOR_RANK_KIND[kind],
                    "label": kind.label,
                    "ranked": RankEntry.objects.filter(kind=kind).count(),
                    "unranked": rankings.unranked(kind).count(),
                }
            )
        return Response(result)

    def retrieve(self, request, kind=None):
        kind = self._kind(kind)
        params = {k: v for k, v in request.query_params.items() if k in ("genre", "series", "list") and v}
        return Response(self._view(kind, self._slice(kind, params)))

    def _run(self, request, kind, serializer_class, change):
        kind = self._kind(kind)
        payload = serializer_class(data=request.data, context={"kind": kind})
        payload.is_valid(raise_exception=True)
        slice_kwargs = payload.slice_kwargs() if hasattr(payload, "slice_kwargs") else {}
        try:
            with transaction.atomic():
                token = change(kind, payload.validated_data, slice_kwargs)
        except DjangoValidationError as exc:
            raise _drf_error(exc)
        view = self._view(kind, slice_kwargs)
        if token:
            view["undo"] = token
        return Response(view)

    @action(detail=True, methods=["post"])
    def place(self, request, kind=None):
        def change(kind, data, slice_kwargs):
            target = data["target"]
            if data.get("index") is not None:
                rankings.check_target(kind, target)
                rankings.place_in_slice(kind, target, data["index"], **slice_kwargs)
            else:
                rankings.place(kind, target, before=data.get("before"), after=data.get("after"))
            rank_list = slice_kwargs.get("rank_list")
            if rank_list is not None:
                # Placing inside a list view also puts the item on that list.
                rankings.add_to_list(rank_list, target)

        return self._run(request, kind, PlaceSerializer, change)

    @action(detail=True, methods=["post"])
    def move(self, request, kind=None):
        def change(kind, data, slice_kwargs):
            rankings.move_in_slice(kind, data["target"], data["step"], **slice_kwargs)

        return self._run(request, kind, MoveSerializer, change)

    @action(detail=True, methods=["post"])
    def remove(self, request, kind=None):
        def change(kind, data, slice_kwargs):
            # Same as rankings.remove, but kept for Undo.
            entries = rankings.entries_for(kind, data["target"])
            token = undo.delete_with_undo(entries, label=f"{kind} rank: {data['target']}") if entries.exists() else None
            rankings.close_gaps(kind)
            return token

        return self._run(request, kind, TargetSerializer, change)


class RankListViewSet(UndoableDestroyMixin, viewsets.ModelViewSet):
    """Lists you make yourself. Filter with ?kind=. Items: POST/DELETE /rank-lists/{id}/items/ {target}."""

    serializer_class = RankListSerializer

    def get_queryset(self):
        queryset = RankList.objects.annotate(item_count=Count("items"))
        kind = rank_kind_from(self.request.query_params.get("kind"))
        if kind is not None:
            queryset = queryset.filter(kind=kind)
        return queryset

    @action(detail=True, methods=["post", "delete"])
    def items(self, request, pk=None):
        rank_list = self.get_object()
        data = request.data if request.data else {
            "target": {"type": request.query_params.get("type"), "id": request.query_params.get("id")}
        }
        payload = TargetSerializer(data=data)
        payload.is_valid(raise_exception=True)
        target = payload.validated_data["target"]
        if request.method == "POST":
            try:
                rankings.add_to_list(rank_list, target)
            except DjangoValidationError as exc:
                raise _drf_error(exc)
            token = None
        else:
            items = rankings.list_items_for(rank_list, target)
            token = undo.delete_with_undo(items, label=f"{target} from {rank_list}") if items.exists() else None
        data = self.get_serializer(self.get_queryset().get(pk=rank_list.pk)).data
        return Response({**data, "undo": token} if token else data)


# --- Gallery ----------------------------------------------------------------


def _gallery_response(request, *, series=None, character=None):
    source = (request.query_params.get("source") or "").lower() or None
    if source and source not in gallery_service.SOURCES:
        raise serializers.ValidationError({"source": f"Use one of: {', '.join(gallery_service.SOURCES)}."})
    items, counts = gallery_service.gallery(series=series, character=character, source=source)
    limit = _int_param(request, "limit")
    if limit is not None:
        items = items[:limit]
    return Response({"counts": counts, "results": [gallery_service.item_data(i) for i in items]})


def _upload(request, *, series=None):
    upload = GalleryUploadSerializer(data=request.data, context={"series": series})
    upload.is_valid(raise_exception=True)
    data = upload.validated_data
    images = gallery_service.add_images(data["files"], series=data["series"], character=data.get("character"))
    items, _ = gallery_service.gallery(series=data["series"])
    by_image = {item["image"].pk: item for item in items}
    return Response(
        {"results": [gallery_service.item_data(by_image[image.pk]) for image in images if image.pk in by_image]},
        status=status.HTTP_201_CREATED,
    )


class GalleryView(APIView):
    """GET /gallery/?series=&source=series|scene|line|character&limit=
    POST /gallery/ multipart: files (repeat the field), series, optional character."""

    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        series_id = _int_param(request, "series")
        series = None
        if series_id is not None:
            series = AnimeSeries.objects.filter(pk=series_id).first()
            if series is None:
                raise Http404("No such show.")
        return _gallery_response(request, series=series)

    def post(self, request):
        return _upload(request)


class SeriesGalleryActions:
    """Mixed into SeriesViewSet: /series/{id}/gallery/ and /series/{id}/images/."""

    @action(detail=True, methods=["get"])
    def gallery(self, request, pk=None):
        return _gallery_response(request, series=self.get_object())

    @action(detail=True, methods=["post"], parser_classes=[MultiPartParser, FormParser])
    def images(self, request, pk=None):
        return _upload(request, series=self.get_object())


class CharacterPageActions:
    """Mixed into FavoriteCharacterViewSet: the overview on retrieve, plus /moments/ and /gallery/."""

    def retrieve(self, request, *args, **kwargs):
        character = self.get_object()
        data = dict(self.get_serializer(character).data)
        moments = list(
            character_moments(character).select_related("series").prefetch_related(
                "characters__cover_image", "image_links__image"
            )
        )
        ranks = moment_ranks()
        preview, gallery_counts = gallery_service.gallery(character=character)
        by_kind = {kind: sum(1 for m in moments if m.kind == kind) for kind in MomentKind.values}
        best = sorted(moments, key=lambda m: (ranks.get(m.pk) is None, ranks.get(m.pk) or 0, -m.created_at.timestamp()))
        context = {**self.get_serializer_context(), "_moment_ranks": ranks}
        data.update(
            rank=rankings.position_of(RankKind.CHARACTER, character),
            counts={
                "moments": len(moments),
                "scenes": by_kind[MomentKind.SCENE],
                "lines": by_kind[MomentKind.LINE],
                "character_moments": by_kind[MomentKind.CHARACTER],
                "images": gallery_counts["all"],
            },
            best_moments=MomentSerializer(best[:3], many=True, context=context).data,
            gallery_preview=[gallery_service.item_data(i) for i in preview[:5]],
        )
        return Response(data)

    @action(detail=True, methods=["get"])
    def moments(self, request, pk=None):
        character = self.get_object()
        queryset = character_moments(character).select_related("series").prefetch_related(
            "characters__cover_image", "image_links__image"
        )
        kind = (request.query_params.get("kind") or "").lower()
        if kind:
            queryset = queryset.filter(kind=MOMENT_KIND_ALIASES.get(kind, kind.upper()))
        queryset = queryset.order_by("-created_at", "-id")
        return Response(MomentSerializer(queryset, many=True, context=self.get_serializer_context()).data)

    @action(detail=True, methods=["get"])
    def gallery(self, request, pk=None):
        return _gallery_response(request, character=self.get_object())


class SearchView(APIView):
    """GET /search/?q= : up to 5 shows, 5 characters, 6 moments and 4 notes, each with a picture."""

    def get(self, request):
        return Response(search(request.query_params.get("q", "")))


class ExternalIdViewSet(UndoableDestroyMixin, viewsets.ModelViewSet):
    """Maps external provider IDs (myanimelist, anikoto, …) to AnimeLog shows/releases.

    GET /external-ids/?provider=X&value=Y returns the single match or 404.
    GET /external-ids/?series=&season=&movie=&provider= lists matching links.
    POST / PATCH / DELETE manage links (DELETE is undoable).
    """

    serializer_class = ExternalIdSerializer
    scope_write = "external-ids:write"

    def get_queryset(self):
        queryset = ExternalId.objects.select_related("series", "season", "movie")
        provider = (self.request.query_params.get("provider") or "").strip().lower()
        if provider:
            queryset = queryset.filter(provider=provider)
        value = (self.request.query_params.get("value") or "").strip()
        if value:
            queryset = queryset.filter(value=value)
        for name, field in (("series", "series_id"), ("season", "season_id"), ("movie", "movie_id")):
            pk = _int_param(self.request, name)
            if pk is not None:
                queryset = queryset.filter(**{field: pk})
        return queryset

    def list(self, request, *args, **kwargs):
        provider = (request.query_params.get("provider") or "").strip()
        value = (request.query_params.get("value") or "").strip()
        if provider and value:
            found = external_id_service.lookup(provider, value)
            if found is None:
                return Response({"detail": "External ID not found."}, status=status.HTTP_404_NOT_FOUND)
            return Response(self.get_serializer(found).data, status=status.HTTP_200_OK)
        return super().list(request, *args, **kwargs)


class ClientTokenViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    """Personal scoped API tokens. Managed only by session users (never by tokens)."""

    serializer_class = ClientTokenSerializer
    permission_classes = [SessionOnlyPermission]
    queryset = ClientToken.objects.all()

    def create(self, request, *args, **kwargs):
        payload = ClientTokenCreateSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        token, raw_key = ClientToken.create_token(
            name=payload.validated_data["name"],
            scopes=payload.validated_data["scopes"],
        )
        data = dict(self.get_serializer(token).data)
        data["token"] = raw_key
        return Response(data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def revoke(self, request, pk=None):
        token = self.get_object()
        if token.revoked_at is None:
            token.revoked_at = timezone.now()
            token.save(update_fields=["revoked_at"])
        return Response(self.get_serializer(token).data, status=status.HTTP_200_OK)

    def destroy(self, request, *args, **kwargs):
        return self.revoke(request, *args, **kwargs)
