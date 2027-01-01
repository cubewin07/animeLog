"""
ASGI config for config project.

It exposes the ASGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/6.1/howto/deployment/asgi/
"""

import json
import os

from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

# 1. Initialize Django ASGI application first so models and settings load
django_asgi = get_asgi_application()

# 2. Initialize FastMCP Streamable HTTP app
from animeLog.auth import check_mcp_asgi_auth
from animeLog.mcp.server import mcp_server

mcp_asgi = mcp_server.streamable_http_app(streamable_http_path='/mcp')


async def _send_json_error(send, status_code: int, detail: str):
    body = json.dumps({"detail": detail}).encode("utf-8")
    headers = [
        (b"content-type", b"application/json"),
        (b"content-length", str(len(body)).encode("ascii")),
    ]
    if status_code == 401:
        headers.append((b"www-authenticate", b"Token"))
    await send({"type": "http.response.start", "status": status_code, "headers": headers})
    await send({"type": "http.response.body", "body": body})


async def application(scope, receive, send):
    """
    Composite ASGI application routing:
    - lifespan -> MCP ASGI application (initializes background session manager)
    - /mcp (and /mcp/*) -> MCP Streamable HTTP endpoint (guarded by API_REQUIRE_AUTH)
    - Everything else -> Django ASGI application (/api/*, /admin/*, etc.)
    """
    scope_type = scope.get("type")
    if scope_type == "lifespan":
        await mcp_asgi(scope, receive, send)
        return

    path = scope.get("path", "")
    if scope_type in ("http", "websocket") and (path.rstrip("/") == "/mcp" or path.startswith("/mcp/")):
        status_code, detail = await check_mcp_asgi_auth(scope)
        if status_code != 200:
            if scope_type == "http":
                await _send_json_error(send, status_code, detail or "Unauthorized.")
            else:
                await send({"type": "websocket.close", "code": 4401})
            return
        await mcp_asgi(scope, receive, send)
    else:
        await django_asgi(scope, receive, send)


