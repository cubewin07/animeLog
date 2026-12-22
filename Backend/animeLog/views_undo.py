"""Undo for deletes: DELETE answers with a token, POST /api/undo/{token}/ puts it all back."""

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import DeletedBatch
from .services import undo


class UndoableDestroyMixin:
    """DELETE returns 200 with {"undo": token} instead of 204. The token lasts an hour."""

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        token = undo.delete_with_undo([instance], label=f"{instance._meta.verbose_name}: {instance}")
        return Response({"undo": token}, status=status.HTTP_200_OK)


class UndoView(APIView):
    def post(self, request, token):
        try:
            batch = undo.restore(token)
        except (DeletedBatch.DoesNotExist, DjangoValidationError):
            return Response(
                {"error": "It's too late to undo that."},
                status=status.HTTP_404_NOT_FOUND,
            )
        except undo.CannotRestore:
            return Response(
                {"error": "That can't come back: something it belonged to is gone, or something new took its place."},
                status=status.HTTP_409_CONFLICT,
            )
        return Response({"restored": batch.label}, status=status.HTTP_200_OK)
