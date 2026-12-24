"""What was happening when you watched something (issue #14)."""

from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from .auth import SessionOnlyPermission
from .services.around import around
from .services.pulse_days import days_between


class AroundMixin:
    @action(detail=True, methods=["get"])
    def around(self, request, pk=None):
        return Response(around(self.get_object()))


class _Range(serializers.Serializer):
    start = serializers.DateField()
    end = serializers.DateField()


class WorkDaysView(APIView):
    """GET /api/work-days/?start=2026-12-01&end=2026-12-24: what Pulse recorded on those days, or null.

    Closed to client tokens: what you work on is no business of the watch extension.
    """

    permission_classes = [SessionOnlyPermission]

    def get(self, request):
        span = _Range(data=request.query_params)
        span.is_valid(raise_exception=True)
        return Response({"work": days_between(**span.validated_data)})
