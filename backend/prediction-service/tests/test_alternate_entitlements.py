"""H2 Phase 1: actual HTTP serialization with synthetic, rich analysis payloads.

Only upstream data and the authoritative HTTP transport are isolated. JWT,
session middleware, entitlement helpers and FastAPI response models are real.
"""

import copy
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
from src.models.deep_analysis import (
    OddsAnomalyPayload, SmartPickResponse, TopVsBottomPayload,
)
from src.routers.prediction_router import router
from src.services import session_validation
from src.services.deep_analysis_service import DeepAnalysisService
from src.services.match_data_service import MatchServiceError
from src.services.smart_match_filter import SmartMatchFilter
from tests.deep_analysis_fixtures import ALL_FIXTURES, MATCH_1, MATCH_2


class AlternateEntitlementsTests(unittest.IsolatedAsyncioTestCase):
    paths = (
        "/predictions/smart-picks/today",
        "/predictions/smart-picks/date/2026-10-11",
        "/predictions/900001/top-vs-bottom",
        "/predictions/900002/odds-anomaly",
    )

    def setUp(self):
        self.secret = secrets.token_hex(32)
        self.key = secrets.token_hex(32)
        self.active = True
        self.status = 200
        self.introspections = 0
        self.malformed = False
        self.picks = SmartMatchFilter().filter_interesting_matches(copy.deepcopy(ALL_FIXTURES))
        service = DeepAnalysisService()
        self.top = service.top_vs_bottom.analyze(copy.deepcopy(MATCH_1))
        self.odds = service.odds_analyzer.analyze(copy.deepcopy(MATCH_2))
        # Future analyzer fields, nested extras and raw match context must not
        # silently become public when a new analyzer version is deployed.
        for pick in self.picks:
            pick["future_context"] = {"premium_marker": ["synthetic-private"]}
            pick["smart_analysis"]["future_detail"] = {"reasoning": "synthetic-private"}
        for data in (self.top, self.odds):
            data["future_detail"] = {"premium_marker": ["synthetic-private"]}

        def authority(request):
            self.introspections += 1
            self.assertEqual(request.headers["X-Internal-Api-Key"], self.key)
            if self.status == 0:
                raise httpx.ConnectError("synthetic outage", request=request)
            return httpx.Response(self.status, json={"active": ["true" if self.malformed else self.active]})

        self.authority = httpx.AsyncClient(transport=httpx.MockTransport(authority))
        self.build = AsyncMock(return_value=MATCH_1)
        self.collect = AsyncMock(return_value=ALL_FIXTURES)
        self.analyzer_patches = {
            "smart_filter": patch("src.routers.prediction_router.SmartMatchFilter.filter_interesting_matches", return_value=self.picks),
            "top_vs_bottom": patch("src.routers.prediction_router.deep_analysis_service.top_vs_bottom.analyze", return_value=self.top),
            "odds_anomaly": patch("src.routers.prediction_router.deep_analysis_service.odds_analyzer.analyze", return_value=self.odds),
        }
        self.patches = [
            patch.object(settings, "jwt_access_secret", self.secret),
            patch.object(settings, "internal_api_key", self.key),
            patch.object(settings, "auth_service_url", "http://isolated-auth.test"),
            patch.object(session_validation, "get_client", return_value=self.authority),
            patch("src.routers.prediction_router.deep_analysis_service.build_match_data", self.build),
            patch("src.routers.prediction_router.deep_analysis_service.collect_candidate_matches", self.collect),
            *self.analyzer_patches.values(),
        ]
        for item in self.patches:
            item.start()
            self.addCleanup(item.stop)
        app = FastAPI()
        app.include_router(router)
        self.client = TestClient(app)

    async def asyncTearDown(self):
        self.client.close()
        await self.authority.aclose()

    def headers(self, plan="free", **claims):
        payload = {"id": 7, "sid": str(uuid4()), "exp": int(time.time()) + 600, "plan": plan, **claims}
        return {"Authorization": "Bearer " + jwt.encode(payload, self.secret, algorithm="HS256")}

    def assert_preview(self, path, headers=None, query=""):
        response = self.client.get(path + query, headers=headers or {})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["plan"], "free")
        self.assertTrue(body["limited"])
        if "smart-picks" in path:
            self.assertEqual(body["count"], len(body["data"]))
            for pick in body["data"]:
                self.assertEqual(set(pick), {"fixture_id", "home_team", "away_team", "league", "smart_analysis"})
                self.assertEqual(pick["smart_analysis"], {"is_interesting": True})
        elif "top-vs-bottom" in path:
            self.assertEqual(body["data"], {"is_top_vs_bottom": True})
        else:
            self.assertEqual(body["data"], {"anomaly_detected": True, "insufficient_data": False})
        self.assertNotIn("synthetic-private", response.text)
        return body

    def test_free_preview_matrix(self):
        profiles = {
            "anonymous": {}, "free": self.headers(),
            "active_trial": self.headers(trial_ends_at="2099-01-01T00:00:00Z"),
            "expired_trial": self.headers(trial_ends_at="2000-01-01T00:00:00Z"),
        }
        for profile, headers in profiles.items():
            for path in self.paths:
                with self.subTest(profile=profile, path=path):
                    self.assert_preview(path, headers)
        self.assertEqual(self.introspections, 12)

    def test_vip_preserves_detailed_structure_and_unknown_extras(self):
        for path in self.paths:
            with self.subTest(path=path):
                response = self.client.get(path, headers=self.headers("vip"))
                self.assertEqual(response.status_code, 200)
                body = response.json()
                self.assertEqual(body["plan"], "vip")
                self.assertFalse(body["limited"])
                if "smart-picks" in path:
                    expected = [SmartPickResponse.model_validate(p).model_dump(mode="json") for p in self.picks]
                    self.assertTrue(expected[0]["smart_analysis"]["reasoning"])
                    self.assertEqual(len(expected[0]["smart_analysis"]["all_markets"]), 7)
                    self.assertIn("head_to_head", expected[0])
                elif "top-vs-bottom" in path:
                    expected = TopVsBottomPayload.model_validate(self.top).model_dump(mode="json")
                    self.assertTrue(expected["recommended_markets"][0]["reasoning"])
                else:
                    expected = OddsAnomalyPayload.model_validate(self.odds).model_dump(mode="json")
                    self.assertTrue(expected["anomaly_reasons"])
                self.assertEqual(body["data"], expected)
                self.assertIn("synthetic-private", response.text)

    def test_real_analyzers_and_filter_also_produce_restricted_previews(self):
        # Restore every production analyzer/filter; upstream data and the
        # authoritative transport remain isolated.
        for item in self.analyzer_patches.values():
            item.stop()
        self.build.side_effect = lambda fixture_id: copy.deepcopy(MATCH_2 if fixture_id == 900002 else MATCH_1)
        self.collect.side_effect = lambda *args, **kwargs: copy.deepcopy(ALL_FIXTURES)
        service = DeepAnalysisService()
        picks = SmartMatchFilter().filter_interesting_matches(copy.deepcopy(ALL_FIXTURES))
        self.assertTrue(picks)
        expected = (
            [SmartPickResponse.model_validate(p).model_dump(mode="json") for p in picks],
            TopVsBottomPayload.model_validate(service.top_vs_bottom.analyze(copy.deepcopy(MATCH_1))).model_dump(mode="json"),
            OddsAnomalyPayload.model_validate(service.odds_analyzer.analyze(copy.deepcopy(MATCH_2))).model_dump(mode="json"),
        )
        self.assertTrue(expected[0][0]["smart_analysis"]["reasoning"])
        self.assertTrue(expected[1]["recommended_markets"])
        self.assertTrue(expected[2]["anomaly_reasons"])
        for path in self.paths:
            with self.subTest(path=path):
                preview = self.assert_preview(path)
                if "smart-picks" in path:
                    self.assertGreater(preview["count"], 0)
                response = self.client.get(path, headers=self.headers("vip"))
                self.assertEqual(response.status_code, 200)
                body = response.json()
                self.assertEqual(body["plan"], "vip")
                self.assertFalse(body["limited"])
                index = 0 if "smart-picks" in path else 1 if "top-vs-bottom" in path else 2
                self.assertEqual(body["data"], expected[index])
                # Injected extras would identify a filter/analyzer still mocked.
                self.assertNotIn("synthetic-private", response.text)

    def test_expired_jwt_rejected_before_upstream_or_introspection(self):
        for path in self.paths:
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path, headers=self.headers("vip", exp=1)).status_code, 401)
        self.assertEqual(self.introspections, 0)
        self.build.assert_not_awaited()
        self.collect.assert_not_awaited()

    def test_revoked_or_expired_authoritative_session_rejected(self):
        self.active = False
        for path in self.paths:
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path, headers=self.headers("vip")).status_code, 401)
        self.build.assert_not_awaited()
        self.collect.assert_not_awaited()

    def test_authority_errors_fail_closed_but_anonymous_previews_remain(self):
        for status in (503, 0):
            self.status = status
            for path in self.paths:
                with self.subTest(status=status, path=path):
                    response = self.client.get(path, headers=self.headers("vip"))
                    self.assertEqual(response.status_code, 503)
                    self.assertEqual(response.json(), {"detail": "Authentication service unavailable"})
            self.build.assert_not_awaited()
            self.collect.assert_not_awaited()
            for path in self.paths:
                self.assert_preview(path)
            self.build.reset_mock()
            self.collect.reset_mock()

    def test_malformed_authoritative_decision_fails_closed(self):
        self.malformed = True
        for path in self.paths:
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path, headers=self.headers("vip")).status_code, 503)

    def test_query_parameters_cannot_upgrade_preview(self):
        for path in self.paths:
            for headers in ({}, self.headers()):
                with self.subTest(path=path, authenticated=bool(headers)):
                    self.assert_preview(path, headers, "?min_odds=1.01&max_odds=100&limit=50&plan=vip&include_details=true")

    def test_shared_cached_payload_survives_vip_free_vip_without_leaking(self):
        original = copy.deepcopy((self.picks, self.top, self.odds))
        for path in self.paths:
            with self.subTest(path=path):
                before = self.client.get(path, headers=self.headers("vip")).json()
                self.assert_preview(path)
                after = self.client.get(path, headers=self.headers("vip")).json()
                self.assertEqual(before, after)
        self.assertEqual((self.picks, self.top, self.odds), original)

    def test_empty_smart_picks_are_honest_and_restricted(self):
        self.picks.clear()
        for path in self.paths[:2]:
            body = self.assert_preview(path)
            self.assertEqual(body["data"], [])
            self.assertEqual(body["count"], 0)

    def test_insufficient_odds_data_has_only_availability_and_anomaly_flags(self):
        self.odds.update(anomaly_detected=False, insufficient_data=True)
        response = self.client.get(self.paths[3])
        self.assertEqual(response.json()["data"], {"anomaly_detected": False, "insufficient_data": True})
        self.assertTrue(response.json()["limited"])

    def test_nonqualifying_top_vs_bottom_remains_404(self):
        self.top["is_top_vs_bottom"] = False
        self.assertEqual(self.client.get(self.paths[2]).status_code, 404)

    def test_upstream_outages_and_missing_fixtures_never_create_previews(self):
        self.collect.side_effect = MatchServiceError("synthetic unavailable")
        self.build.side_effect = MatchServiceError("synthetic unavailable")
        for path in self.paths:
            self.assertEqual(self.client.get(path).status_code, 503)
        self.build.side_effect = ValueError("synthetic missing fixture")
        for path in self.paths[2:]:
            self.assertEqual(self.client.get(path).status_code, 404)


if __name__ == "__main__":
    unittest.main()
