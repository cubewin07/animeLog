from datetime import timedelta
from io import StringIO

from asgiref.sync import async_to_sync
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from .auth import check_mcp_asgi_auth
from .models import AnimeSeason, AnimeSeries, ClientToken


class ClientTokenTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.user = User.objects.create_user(username="journal-owner", password="secret-password")
        cls.series = AnimeSeries.objects.create(title="Frieren")
        cls.season = AnimeSeason.objects.create(series=cls.series, title="Season 1", season_number=1, total_episodes=28)

    def _auth(self, raw_key):
        return {"HTTP_AUTHORIZATION": f"Token {raw_key}"}

    def test_create_token_hashes_key_and_never_exposes_raw_key_again(self):
        self.client.force_login(self.user)
        res = self.client.post(
            "/api/client-tokens/",
            {"name": "Dia extension", "scopes": ["read", "moments:write"]},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        raw = res.data["token"]
        self.assertTrue(raw.startswith("al_"))
        self.assertEqual(res.data["prefix"], raw[:8])

        stored = ClientToken.objects.get(pk=res.data["id"])
        self.assertNotEqual(stored.key_hash, raw)
        self.assertEqual(stored.key_hash, ClientToken.hash_key(raw))

        listed = self.client.get("/api/client-tokens/")
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(len(listed.data), 1)
        self.assertNotIn("token", listed.data[0])
        self.assertNotIn("key_hash", listed.data[0])

        detail = self.client.get(f"/api/client-tokens/{stored.pk}/")
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertNotIn("token", detail.data)
        self.assertNotIn("key_hash", detail.data)

    def test_web_app_can_save_while_signed_in_to_admin(self):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(self.user)
        client.cookies["csrftoken"] = "a" * 32
        body = {"name": "From the web app", "scopes": ["read"]}
        origin = {"HTTP_ORIGIN": "http://localhost:5173"}
        res = client.post("/api/client-tokens/", body, format="json", HTTP_X_CSRFTOKEN="a" * 32, **origin)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)
        self.assertEqual(client.post("/api/client-tokens/", body, format="json", **origin).status_code, status.HTTP_403_FORBIDDEN)

    def test_management_command_creates_token(self):
        out = StringIO()
        call_command("create_client_token", "CLI token", "--scopes", "read", "mcp", stdout=out)
        output = out.getvalue()
        token = ClientToken.objects.get(name="CLI token")
        self.assertEqual(token.scopes, ["read", "mcp"])
        raw_line = output.strip().splitlines()[-1]
        self.assertEqual(ClientToken.hash_key(raw_line), token.key_hash)

    @override_settings(API_REQUIRE_AUTH=True)
    def test_require_auth_blocks_anonymous_across_new_and_old_endpoints(self):
        for url in ("/api/moments/", "/api/series/", "/api/sessions/current/", "/api/external-ids/", "/api/client-tokens/"):
            res = self.client.get(url)
            self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED, f"Expected 401 on {url}, got {res.status_code}")

    @override_settings(API_REQUIRE_AUTH=True)
    def test_valid_token_read_and_last_used_throttle(self):
        token, raw = ClientToken.create_token("Reader", scopes=["read"])
        self.assertIsNone(token.last_used_at)

        res = self.client.get("/api/series/", **self._auth(raw))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        token.refresh_from_db()
        first_used = token.last_used_at
        self.assertIsNotNone(first_used)

        # Within 1 minute, last_used_at stays throttled.
        res2 = self.client.get("/api/moments/", **self._auth(raw))
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        token.refresh_from_db()
        self.assertEqual(token.last_used_at, first_used)

        # After 1 minute, last_used_at updates.
        older = timezone.now() - timedelta(minutes=2)
        ClientToken.objects.filter(pk=token.pk).update(last_used_at=older)
        self.client.get("/api/moments/", **self._auth(raw))
        token.refresh_from_db()
        self.assertGreater(token.last_used_at, older)

    @override_settings(API_REQUIRE_AUTH=True)
    def test_revoked_and_unknown_tokens_return_401(self):
        token, raw = ClientToken.create_token("Soon revoked", scopes=["read"])
        token2, raw2 = ClientToken.create_token("Deleted via DELETE", scopes=["read"])
        self.client.force_login(self.user)
        revoke = self.client.post(f"/api/client-tokens/{token.pk}/revoke/")
        self.assertEqual(revoke.status_code, status.HTTP_200_OK)
        self.assertFalse(revoke.data["is_active"])
        deleted = self.client.delete(f"/api/client-tokens/{token2.pk}/")
        self.assertEqual(deleted.status_code, status.HTTP_200_OK)
        self.assertFalse(deleted.data["is_active"])
        self.client.logout()

        self.assertEqual(self.client.get("/api/moments/", **self._auth(raw)).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.get("/api/moments/", **self._auth(raw2)).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.get("/api/moments/", **self._auth("al_bogus")).status_code, status.HTTP_401_UNAUTHORIZED)

    @override_settings(API_REQUIRE_AUTH=True)
    def test_scopes_are_enforced_per_resource(self):
        _, read_only = ClientToken.create_token("Read only", scopes=["read"])
        _, writer = ClientToken.create_token(
            "Writer", scopes=["read", "moments:write", "sessions:write", "external-ids:write"]
        )

        # Read-only cannot write moments, sessions, or external-ids.
        res = self.client.post(
            "/api/moments/",
            {"kind": "line", "series": self.series.pk, "text": "Beyond journey's end."},
            format="json",
            **self._auth(read_only),
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        res = self.client.post(
            "/api/sessions/",
            {"season": self.season.pk, "episode_number": 1, "source": "EXTENSION"},
            format="json",
            **self._auth(read_only),
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        res = self.client.post(
            "/api/external-ids/",
            {"provider": "myanimelist", "value": "52991", "series": self.series.pk},
            format="json",
            **self._auth(read_only),
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        # Writer with scopes succeeds on those endpoints, still blocked from /api/client-tokens/ and /api/series/ writes.
        res = self.client.post(
            "/api/moments/",
            {"kind": "line", "series": self.series.pk, "text": "Beyond journey's end."},
            format="json",
            **self._auth(writer),
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

        res = self.client.post(
            "/api/sessions/",
            {"season": self.season.pk, "episode_number": 1, "source": "EXTENSION"},
            format="json",
            **self._auth(writer),
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

        res = self.client.post(
            "/api/external-ids/",
            {"provider": "myanimelist", "value": "52991", "series": self.series.pk},
            format="json",
            **self._auth(writer),
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

        res = self.client.get("/api/client-tokens/", **self._auth(writer))
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        res = self.client.post(
            "/api/series/",
            {"title": "Unauthorized Show"},
            format="json",
            **self._auth(writer),
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    @override_settings(API_REQUIRE_AUTH=True)
    def test_session_user_passes_all_scopes(self):
        self.client.force_login(self.user)
        self.assertEqual(self.client.get("/api/series/").status_code, status.HTTP_200_OK)
        res = self.client.post(
            "/api/moments/",
            {"kind": "scene", "series": self.series.pk, "text": "Meteor shower."},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.data)

    @override_settings(API_REQUIRE_AUTH=False)
    def test_when_auth_not_required_anonymous_works_but_bad_token_still_rejected(self):
        self.assertEqual(self.client.get("/api/series/").status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get("/api/series/", **self._auth("al_invalid")).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_mcp_asgi_auth_check(self):
        _, no_mcp = ClientToken.create_token("No MCP", scopes=["read"])
        _, with_mcp = ClientToken.create_token("MCP", scopes=["mcp"])

        with override_settings(API_REQUIRE_AUTH=False):
            code, _ = async_to_sync(check_mcp_asgi_auth)({"headers": []})
            self.assertEqual(code, 200)

            code, _ = async_to_sync(check_mcp_asgi_auth)({"headers": [(b"authorization", b"Token bad")]})
            self.assertEqual(code, 401)

        with override_settings(API_REQUIRE_AUTH=True):
            code, _ = async_to_sync(check_mcp_asgi_auth)({"headers": []})
            self.assertEqual(code, 401)

            code, _ = async_to_sync(check_mcp_asgi_auth)({"headers": [(b"authorization", b"Token bad")]})
            self.assertEqual(code, 401)

            code, _ = async_to_sync(check_mcp_asgi_auth)({"headers": [(b"authorization", f"Token {no_mcp}".encode())]})
            self.assertEqual(code, 403)

            code, _ = async_to_sync(check_mcp_asgi_auth)({"headers": [(b"authorization", f"Token {with_mcp}".encode())]})
            self.assertEqual(code, 200)
