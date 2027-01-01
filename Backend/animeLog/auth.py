"""Client token authentication and scope permissions for DRF and MCP."""

from datetime import timedelta

from asgiref.sync import sync_to_async
from django.conf import settings
from django.utils import timezone
from rest_framework import authentication, exceptions, permissions

from .models import ClientToken

LAST_USED_THROTTLE = timedelta(minutes=1)


class TokenPrincipal:
    """Lightweight authenticated principal for a ClientToken request."""

    is_authenticated = True
    is_anonymous = False
    is_active = True
    is_staff = False
    is_superuser = False
    is_token = True

    def __init__(self, token: ClientToken):
        self.token = token
        self.pk = None
        self.id = None
        self.username = f"token:{token.prefix}"

    def __str__(self):
        return f"ClientToken({self.token.name})"


def _touch_last_used(token: ClientToken) -> None:
    now = timezone.now()
    if token.last_used_at is None or now - token.last_used_at >= LAST_USED_THROTTLE:
        ClientToken.objects.filter(pk=token.pk).update(last_used_at=now)
        token.last_used_at = now


def authenticate_raw_token(raw_key: str) -> ClientToken | None:
    if not raw_key:
        return None
    digest = ClientToken.hash_key(raw_key)
    token = ClientToken.objects.filter(key_hash=digest).first()
    if token is None or token.revoked_at is not None:
        return None
    _touch_last_used(token)
    return token


class ClientTokenAuthentication(authentication.BaseAuthentication):
    """Authenticates `Authorization: Token <key>` against hashed ClientToken rows."""

    keyword = "Token"

    def authenticate(self, request):
        header = authentication.get_authorization_header(request).split()
        if not header or header[0].lower() != self.keyword.lower().encode("ascii"):
            return None
        if len(header) != 2:
            raise exceptions.AuthenticationFailed("Invalid token header.")
        try:
            raw_key = header[1].decode("utf-8")
        except UnicodeDecodeError as exc:
            raise exceptions.AuthenticationFailed("Invalid token encoding.") from exc
        token = authenticate_raw_token(raw_key)
        if token is None:
            raise exceptions.AuthenticationFailed("Invalid or revoked token.")
        return (TokenPrincipal(token), token)

    def authenticate_header(self, request):
        return self.keyword


class HasScope(permissions.BasePermission):
    """Checks required scopes for ClientToken requests; session users pass all scopes."""

    def has_permission(self, request, view):
        if not isinstance(request.auth, ClientToken):
            return True
        if request.method in permissions.SAFE_METHODS:
            required = getattr(view, "scope_read", "read")
        else:
            required = getattr(view, "scope_write", None)
        if not required:
            return False
        if isinstance(required, (list, tuple, set)):
            return any(request.auth.has_scope(scope) for scope in required)
        return request.auth.has_scope(required)


class APIAuthPermission(permissions.BasePermission):
    """Default API permission controlled by `settings.API_REQUIRE_AUTH`.

    When `API_REQUIRE_AUTH` is False (local development), anonymous requests are
    allowed; presented tokens are still scope-checked. When True (hosted), every
    request must authenticate via a valid ClientToken or Django session.
    """

    def has_permission(self, request, view):
        if isinstance(request.auth, ClientToken):
            return HasScope().has_permission(request, view)
        if request.user and request.user.is_authenticated:
            return True
        return not getattr(settings, "API_REQUIRE_AUTH", False)


class SessionOnlyPermission(permissions.BasePermission):
    """For managing ClientTokens: tokens may never manage tokens."""

    def has_permission(self, request, view):
        if isinstance(request.auth, ClientToken):
            return False
        if request.user and request.user.is_authenticated:
            return True
        return not getattr(settings, "API_REQUIRE_AUTH", False)


def _check_mcp_token_sync(auth_header: str) -> tuple[int, str | None]:
    parts = (auth_header or "").strip().split()
    if len(parts) != 2 or parts[0].lower() != "token":
        return 401, "Authentication credentials were not provided."
    token = authenticate_raw_token(parts[1])
    if token is None:
        return 401, "Invalid or revoked token."
    if not token.has_scope("mcp"):
        return 403, "Token does not have the required 'mcp' scope."
    return 200, None


async def check_mcp_asgi_auth(scope) -> tuple[int, str | None]:
    """Verify Authorization header for `/mcp` ASGI requests.

    When API_REQUIRE_AUTH is False and no Authorization header is supplied,
    requests pass through for local development; an explicitly supplied header
    is still validated.
    """
    auth_header = ""
    for name, value in scope.get("headers") or ():
        if name.lower() == b"authorization":
            auth_header = value.decode("latin-1")
            break
    if not getattr(settings, "API_REQUIRE_AUTH", False) and not auth_header.strip():
        return 200, None
    return await sync_to_async(_check_mcp_token_sync)(auth_header)
