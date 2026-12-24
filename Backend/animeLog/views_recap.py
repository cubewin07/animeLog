"""API view for the yearly recap."""

from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .services.recap import recap_for_year


class RecapView(APIView):
    """GET /api/recap/<year>/"""

    def get(self, request, year):
        try:
            data = recap_for_year(year)
        except ValueError as exc:
            raise serializers.ValidationError({"year": str(exc)})
        return Response(data)
