"""Lessons that come back, then and now, the episode curve, and questions for an empty box."""

from django.contrib.contenttypes.models import ContentType
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import AnimeSeries, LessonRevision, LessonVerdict
from .services import lessons, passes, questions
from .views_undo import UndoableDestroyMixin


def _whole(raw, field):
    if not str(raw).isdigit() or int(raw) < 1:
        raise serializers.ValidationError({field: "Must be a whole number from 1."})
    return int(raw)


class LessonRevisionSerializer(serializers.ModelSerializer):
    target_type = serializers.ChoiceField(choices=list(lessons.TARGETS))
    target_id = serializers.IntegerField(min_value=1, source="object_id")

    class Meta:
        model = LessonRevision
        fields = ["id", "target_type", "target_id", "verdict", "text", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate(self, attrs):
        model = lessons.TARGETS[attrs.pop("target_type")]
        target = model.objects.filter(pk=attrs["object_id"]).first()
        if target is None or not lessons.original_text(target):
            raise serializers.ValidationError({"target_id": "There is no lesson there."})
        attrs["text"] = (attrs.get("text") or "").strip()
        if attrs["verdict"] == LessonVerdict.REVISED and not attrs["text"]:
            raise serializers.ValidationError({"text": "Write it the way you see it now."})
        if attrs["verdict"] == LessonVerdict.STILL_TRUE:
            attrs["text"] = ""
        attrs["content_type"] = ContentType.objects.get_for_model(model)
        return attrs


class LessonRevisionViewSet(
    UndoableDestroyMixin,
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """GET ?series= lists a show's answers, newest first. GET today/ is the lesson that comes back today."""

    serializer_class = LessonRevisionSerializer

    def get_queryset(self):
        queryset = LessonRevision.objects.select_related("content_type").order_by("-created_at", "-id")
        series = self.request.query_params.get("series")
        return queryset.for_series(_whole(series, "series")) if series else queryset

    @action(detail=False, methods=["get"])
    def today(self, request):
        return Response({"lesson": lessons.lesson_of_the_day()})


class ThenAndNowMixin:
    @action(detail=True, methods=["get"], url_path="then-and-now")
    def then_and_now(self, request, pk=None):
        release = self.get_object()
        episode = request.query_params.get("episode")
        if episode and not hasattr(release, "episode_notes"):
            raise serializers.ValidationError({"episode": "A movie has no episodes."})
        return Response(passes.then_and_now(release, _whole(episode, "episode") if episode else None))


class EpisodeCurveMixin:
    @action(detail=True, methods=["get"])
    def curve(self, request, pk=None):
        return Response(passes.episode_curve(self.get_object()))


class QuestionsView(APIView):
    """GET /api/questions/?for=episode&series=1&episode=3&character=Okabe"""

    def get(self, request):
        params = request.query_params
        kind = params.get("for", "")
        if kind not in questions.KINDS:
            raise serializers.ValidationError({"for": f"Use one of: {', '.join(questions.KINDS)}."})
        title, genres = "", []
        if params.get("series"):
            series = AnimeSeries.objects.filter(pk=_whole(params["series"], "series")).first()
            if series is None:
                return Response({"error": "That show isn't here."}, status=status.HTTP_404_NOT_FOUND)
            title, genres = series.title, [g.name for g in series.genres.all()]
        episode = _whole(params["episode"], "episode") if params.get("episode") else None
        found = questions.questions_for(
            kind, title=title, genres=genres, character=params.get("character", "").strip()[:100], episode=episode
        )
        return Response({"questions": found})
