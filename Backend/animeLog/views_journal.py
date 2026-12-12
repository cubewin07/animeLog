"""API view for the unified journal feed."""

from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .services.journal import DEFAULT_LIMIT, JOURNAL_KINDS, journal_feed


def _parse_int(raw, field, *, minimum):
    try:
        value = int(raw)
    except (TypeError, ValueError):
        raise serializers.ValidationError({field: f"Must be an integer >= {minimum}."})
    if value < minimum:
        raise serializers.ValidationError({field: f"Must be an integer >= {minimum}."})
    return value


class JournalView(APIView):
    """GET /api/journal/?kind=&q=&series=&limit=&offset="""

    def get(self, request):
        params = request.query_params

        raw_kind = params.get("kind")
        kinds = None
        if raw_kind is not None and raw_kind.strip():
            kinds = [part.strip().lower() for part in raw_kind.split(",") if part.strip()]
            unknown = [k for k in kinds if k not in JOURNAL_KINDS]
            if unknown:
                raise serializers.ValidationError(
                    {"kind": f"Unknown kind(s): {', '.join(unknown)}. Use: {', '.join(JOURNAL_KINDS)}."}
                )

        series_id = None
        raw_series = params.get("series")
        if raw_series is not None and raw_series.strip():
            series_id = _parse_int(raw_series.strip(), "series", minimum=1)

        limit = DEFAULT_LIMIT
        raw_limit = params.get("limit")
        if raw_limit is not None and raw_limit.strip():
            limit = _parse_int(raw_limit.strip(), "limit", minimum=1)

        offset = 0
        raw_offset = params.get("offset")
        if raw_offset is not None and raw_offset.strip():
            offset = _parse_int(raw_offset.strip(), "offset", minimum=0)

        q = params.get("q", "")
        return Response(
            journal_feed(kinds=kinds, q=q, series_id=series_id, limit=limit, offset=offset)
        )
