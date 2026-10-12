"""H1 regression tests using synthetic tokens and an isolated auth transport.

Uses unittest so the suite can run in the existing production image without
installing test packages. The Node integration suite tests the real auth route.
"""

import secrets
import time
import unittest
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import httpx
import jwt
from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.config.settings import settings
from src.routers.prediction_router import router
from src.services import session_validation


class SessionRevocationTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.secret = secrets.token_hex(32)
        self.internal_key = secrets.token_hex(32)
        self.sid = str(uuid4())
        self.active = True
        self.user_exists = True
        self.session_expires = time.time() + 600
        self.status = 200
        self.requests = 0
        self.response_override = None
        self.plan = "vip"  # authoritative plan reported by the isolated auth transport

        def auth_service(request):
            self.assertEqual(request.headers.get("X-Internal-Api-Key"), self.internal_key)
            self.requests += 1
            if self.status == 0:
                raise httpx.ConnectError("synthetic outage", request=request)
            valid = self.active and self.user_exists and self.session_expires > time.time()
            return httpx.Response(self.status, json=self.response_override or {"active": [valid], "plans": [self.plan if valid else None]})

        self.transport_client = httpx.AsyncClient(transport=httpx.MockTransport(auth_service))
        self.patches = [
            patch.object(settings, "jwt_access_secret", self.secret),
            patch.object(settings, "internal_api_key", self.internal_key),
            patch.object(settings, "auth_service_url", "http://isolated-auth.test"),
            patch.object(session_validation, "get_client", return_value=self.transport_client),
            patch("src.routers.prediction_router.generate_today_tickets", new=AsyncMock(return_value=[])),
        ]
        for item in self.patches:
            item.start()
        app = FastAPI()
        app.include_router(router)
        self.client = TestClient(app)

    async def asyncTearDown(self):
        self.client.close()
        await self.transport_client.aclose()
        for item in reversed(self.patches):
            item.stop()

    def token(self, **overrides):
        claims = {"id": 7, "sid": self.sid, "plan": "vip", "exp": int(time.time()) + 600}
        claims.update(overrides)
        return jwt.encode(claims, self.secret, algorithm="HS256")

    def request(self, token=None, path="/predictions/tickets/today"):
        return self.client.get(path, headers={"Authorization": f"Bearer {token or self.token()}"})

    def test_active_session_can_access_authorized_predictions(self):
        response = self.request()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["plan"], "vip")
        self.assertEqual(self.requests, 1)

    def test_revoked_session_is_rejected_without_positive_cache(self):
        token = self.token()
        self.assertEqual(self.request(token).status_code, 200)
        self.active = False
        self.assertEqual(self.request(token).status_code, 401)
        self.assertEqual(self.requests, 2)

    def test_expired_session_is_rejected(self):
        self.session_expires = 0
        self.assertEqual(self.request().status_code, 401)

    def test_expired_jwt_is_rejected_before_introspection(self):
        self.assertEqual(self.request(self.token(exp=1)).status_code, 401)
        self.assertEqual(self.requests, 0)

    def test_deleted_user_is_rejected(self):
        self.user_exists = False
        self.assertEqual(self.request().status_code, 401)

    def test_password_reset_revocation_rejects_old_session(self):
        token = self.token()
        self.assertEqual(self.request(token).status_code, 200)
        self.active = False  # Auth's revokeAllForUser transition, exercised by Node integration.
        self.assertEqual(self.request(token).status_code, 401)

    def test_all_prediction_routes_reject_revoked_authentication(self):
        self.active = False
        paths = ["tickets/today", "tickets/safe", "today", "league/39", "smart-picks/today",
                 "smart-picks/date/2026-10-10", "1/markets", "1/deep-analysis",
                 "1/top-vs-bottom", "1/odds-anomaly", "1"]
        for path in paths:
            with self.subTest(path=path):
                self.assertEqual(self.request(path=f"/predictions/{path}").status_code, 401)

    def test_missing_session_or_expiration_is_rejected(self):
        for claim in ["sid", "exp", "id"]:
            claims = {"id": 7, "sid": self.sid, "exp": int(time.time()) + 600}
            del claims[claim]
            token = jwt.encode(claims, self.secret, algorithm="HS256")
            self.assertEqual(self.request(token).status_code, 401)
        self.assertEqual(self.requests, 0)

    def test_auth_outage_fails_closed(self):
        for status in [503, 0]:
            self.status = status
            response = self.request()
            self.assertEqual(response.status_code, 503)
            self.assertEqual(response.json()["detail"], "Authentication service unavailable")

    def test_untrusted_or_malformed_status_response_fails_closed(self):
        for result in [{"active": ["true"]}, {"active": []}, {"active": [True, True]}, {"other": True}]:
            self.response_override = result
            self.assertEqual(self.request().status_code, 503)

    def test_missing_secret_fails_closed_for_supplied_token(self):
        with patch.object(settings, "jwt_access_secret", ""):
            self.assertEqual(self.request().status_code, 503)

    def test_missing_service_key_fails_closed_before_introspection(self):
        with patch.object(settings, "internal_api_key", ""):
            self.assertEqual(self.request().status_code, 503)
        self.assertEqual(self.requests, 0)

    def test_anonymous_public_prediction_access_needs_no_auth_service(self):
        self.status = 503
        response = self.client.get("/predictions/tickets/today")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["plan"], "free")
        self.assertEqual(self.requests, 0)


if __name__ == "__main__":
    unittest.main()
