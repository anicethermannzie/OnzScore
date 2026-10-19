"""H2 Phase 1: actual HTTP serialization with synthetic, rich analysis payloads.

Only upstream data and the authoritative HTTP transport are isolated. JWT,
session middleware, entitlement helpers and FastAPI response models are real.
"""

import copy
import json
import secrets
import time
import unittest
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import httpx
import jwt
from fastapi import FastAPI, HTTPException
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
from tests.test_entitlements import _full_prediction, _ticket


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
        self.plan = "free"  # what auth-service reports; the JWT plan claim is irrelevant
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
            return httpx.Response(self.status, json={"active": ["true" if self.malformed else self.active],
                                                      "plans": [self.plan if self.active else None]})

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
        self.plan = "vip"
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
        self.plan = "vip"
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
        self.plan = "vip"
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


_UNSET = object()
_ABSENT = object()


class AuthoritativePlanTests(unittest.IsolatedAsyncioTestCase):
    """HTTP prediction entitlement is the plan auth-service reports for this very
    session. The JWT `plan` claim is verified as part of the token and then ignored.

    The billing states below are evaluated by auth-service's PostgreSQL suites
    (paymentGrace.postgres.cjs, realtimeEntitlements.postgres.cjs); here the
    authority is isolated and the assertion is that prediction-service serves
    exactly what it is told, for all eleven premium routes.
    """

    ROUTES = (
        "/predictions/tickets/today", "/predictions/tickets/ultra_safe", "/predictions/today",
        "/predictions/league/39", "/predictions/900001/markets",
        "/predictions/smart-picks/today", "/predictions/smart-picks/date/2026-10-11",
        "/predictions/900001/deep-analysis", "/predictions/900001/top-vs-bottom",
        "/predictions/900002/odds-anomaly", "/predictions/900001",
    )
    # billing state -> plan the authority reports (the claim used in the test is deliberately the opposite)
    STATES = {
        "grace_open": "vip", "grace_expired_without_webhook": "free",
        "expired_grace_then_past_due_update": "free", "canceled": "free", "terminal_unpaid": "free",
        "explicit_downgrade": "free", "registration_trial": "free", "stripe_trialing": "vip",
        "successful_renewal": "vip", "expired_active_period": "free",
    }

    def setUp(self):
        self.secret = secrets.token_hex(32)
        self.key = secrets.token_hex(32)
        self.sid = str(uuid4())
        self.plan = "free"
        self.active = True
        self.plans = _UNSET          # raw `plans` value override (may be absent/None/garbage)
        self.reply = None            # full response override: callable(request) -> httpx.Response
        self.introspections = []
        self.full = _full_prediction()
        self.picks = SmartMatchFilter().filter_interesting_matches(copy.deepcopy(ALL_FIXTURES))
        service = DeepAnalysisService()
        self.top = service.top_vs_bottom.analyze(copy.deepcopy(MATCH_1))
        self.odds = service.odds_analyzer.analyze(copy.deepcopy(MATCH_2))

        def authority(request):
            self.assertEqual(request.headers["X-Internal-Api-Key"], self.key)
            self.introspections.append(json.loads(request.content))
            if self.reply is not None:
                return self.reply(request)
            plans = [self.plan if self.active else None] if self.plans is _UNSET else self.plans
            body = {"active": [self.active]}
            if plans is not _ABSENT:
                body["plans"] = plans
            return httpx.Response(200, json=body)

        self.authority = httpx.AsyncClient(transport=httpx.MockTransport(authority))
        self.upstreams = {
            "tickets": AsyncMock(return_value=[_ticket("ultra_safe", 4), _ticket("moderate", 3)]),
            "by_date": AsyncMock(return_value=[self.full]),
            "league": AsyncMock(return_value=[self.full]),
            "fixture": AsyncMock(return_value=self.full),
            "markets": AsyncMock(return_value=self.full),
            "build": AsyncMock(return_value=MATCH_1),
            "collect": AsyncMock(return_value=ALL_FIXTURES),
        }
        self.patches = [
            patch.object(settings, "jwt_access_secret", self.secret),
            patch.object(settings, "internal_api_key", self.key),
            patch.object(settings, "auth_service_url", "http://isolated-auth.test"),
            patch.object(session_validation, "get_client", return_value=self.authority),
            patch("src.routers.prediction_router.generate_today_tickets", self.upstreams["tickets"]),
            patch("src.routers.prediction_router.predict_fixtures_by_date", self.upstreams["by_date"]),
            patch("src.routers.prediction_router.predict_league_fixtures", self.upstreams["league"]),
            patch("src.routers.prediction_router.predict_fixture", self.upstreams["fixture"]),
            patch("src.routers.prediction_router.predict_fixture_with_markets", self.upstreams["markets"]),
            patch("src.routers.prediction_router.deep_analysis_service.build_match_data", self.upstreams["build"]),
            patch("src.routers.prediction_router.deep_analysis_service.collect_candidate_matches", self.upstreams["collect"]),
            patch("src.routers.prediction_router.SmartMatchFilter.filter_interesting_matches", return_value=self.picks),
            patch("src.routers.prediction_router.deep_analysis_service.top_vs_bottom.analyze", return_value=self.top),
            patch("src.routers.prediction_router.deep_analysis_service.odds_analyzer.analyze", return_value=self.odds),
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

    def token(self, claim="vip", **claims):
        payload = {"id": 7, "sid": self.sid, "exp": int(time.time()) + 600, "plan": claim, **claims}
        return jwt.encode(payload, self.secret, algorithm="HS256")

    def get(self, path, token=None):
        headers = {} if token is False else {"Authorization": "Bearer " + (token or self.token())}
        return self.client.get(path, headers=headers)

    def assert_no_upstream_work(self):
        for name, mock in self.upstreams.items():
            with self.subTest(upstream=name):
                mock.assert_not_awaited()

    # ── The claim never decides ──────────────────────────────────────────────
    def test_authoritative_plan_wins_over_the_claim_on_all_eleven_routes(self):
        self.assertEqual(len(self.ROUTES), 11)
        for claim in ("vip", "free"):
            for plan in ("free", "vip"):
                self.plan = plan
                for path in self.ROUTES:
                    with self.subTest(claim=claim, authoritative=plan, path=path):
                        before = len(self.introspections)
                        token = self.token(claim)
                        response = self.get(path, token)
                        self.assertEqual(response.status_code, 200, response.text)
                        body = response.json()
                        self.assertEqual(body["plan"], plan)
                        self.assertEqual(body["limited"], plan != "vip")
                        # exactly one introspection per authenticated request, for exactly this token
                        self.assertEqual(self.introspections[before:], [{"tokens": [token]}])

    def test_billing_states_are_served_as_the_authority_reports_them(self):
        for state, plan in self.STATES.items():
            self.plan = plan
            claim = "free" if plan == "vip" else "vip"   # the stale/forged claim is always the wrong one
            for path in self.ROUTES:
                with self.subTest(state=state, path=path):
                    body = self.get(path, self.token(claim)).json()
                    self.assertEqual(body["plan"], plan)
                    self.assertEqual(body["limited"], plan != "vip")

    def test_free_shaping_and_vip_shaping_are_preserved(self):
        self.plan = "free"
        free = self.get("/predictions/900001/markets", self.token("vip")).json()
        self.assertIsNone(free["data"]["markets"].get("handicap"))   # a VIP-only market
        self.assertIsNotNone(free["data"]["markets"]["1x2"])
        self.plan = "vip"
        vip = self.get("/predictions/900001/markets", self.token("free")).json()
        self.assertIsNotNone(vip["data"]["markets"]["handicap"])

    def test_cached_object_reused_across_plans_is_shaped_per_request_and_never_mutated(self):
        original = self.full.model_copy(deep=True)
        outputs = {}
        for plan in ("vip", "free", "vip"):
            self.plan = plan
            outputs.setdefault(plan, []).append([self.get(p, self.token(plan)).json() for p in
                                                 ("/predictions/900001", "/predictions/900001/markets", "/predictions/today")])
        self.assertEqual(outputs["vip"][0], outputs["vip"][1])        # a Free request in between changed nothing
        self.assertEqual(self.full, original)                          # the shared (cached) object is intact
        self.assertNotEqual(outputs["vip"][0], outputs["free"][0])

    # ── Anonymous access is unchanged ────────────────────────────────────────
    def test_anonymous_callers_stay_public_free_and_never_hit_the_authority(self):
        for path in self.ROUTES:
            with self.subTest(path=path):
                response = self.get(path, False)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json()["plan"], "free")
                self.assertTrue(response.json()["limited"])
        self.assertEqual(self.introspections, [])

    # ── Missing, malformed or ambiguous authority answers fail closed ────────
    def test_missing_null_invalid_or_ambiguous_plans_are_503_and_never_fall_back_to_the_claim(self):
        cases = {
            "plans absent": _ABSENT, "plans null": None, "plan null": [None], "empty plan": [""],
            "wrong case": ["VIP"], "padded": ["vip "], "unknown plan": ["admin"], "number": [1],
            "boolean": [True], "nested list": [["vip"]], "object": [{"plan": "vip"}],
            "string instead of list": "vip", "dict instead of list": {"0": "vip"},
            "no entries": [], "two entries": ["vip", "vip"], "mixed entries": ["free", "vip"],
        }
        for name, plans in cases.items():
            for claim in ("vip", "free"):
                self.plans = plans
                for path in self.ROUTES:
                    with self.subTest(case=name, claim=claim, path=path):
                        response = self.get(path, self.token(claim))
                        self.assertEqual(response.status_code, 503)
                        self.assertEqual(response.json(), {"detail": "Authentication service unavailable"})
        self.assert_no_upstream_work()

    def test_inconsistent_session_state_is_503_not_a_downgrade_or_an_upgrade(self):
        self.active = False
        self.plans = ["vip"]                    # an inactive session cannot have a plan
        for path in self.ROUTES:
            with self.subTest(path=path):
                self.assertEqual(self.get(path).status_code, 503)
        self.active = True
        for active in ([], [True, True], ["true"], [1], None, "yes"):
            self.reply = lambda request, active=active: httpx.Response(200, json={"active": active, "plans": ["vip"]})
            with self.subTest(active=active):
                self.assertEqual(self.get("/predictions/tickets/today").status_code, 503)
        self.assert_no_upstream_work()

    def test_authority_outages_timeouts_and_garbage_are_503_for_every_claim(self):
        def raising(exc):
            def reply(request):
                raise exc("synthetic", request=request)
            return reply
        replies = {
            "http 500": lambda r: httpx.Response(500), "http 502": lambda r: httpx.Response(502),
            "http 503": lambda r: httpx.Response(503), "http 401": lambda r: httpx.Response(401),
            "connect error": raising(httpx.ConnectError), "read timeout": raising(httpx.ReadTimeout),
            "not json": lambda r: httpx.Response(200, content=b"<html>vip</html>"),
            "json list": lambda r: httpx.Response(200, json=["vip"]), "empty": lambda r: httpx.Response(200, content=b""),
        }
        for name, reply in replies.items():
            self.reply = reply
            for claim in ("vip", "free"):
                for path in self.ROUTES:
                    with self.subTest(failure=name, claim=claim, path=path):
                        response = self.get(path, self.token(claim))
                        self.assertEqual(response.status_code, 503)
                        self.assertNotIn("plan", response.json())
        self.assert_no_upstream_work()

    def test_unknown_revoked_or_expired_sessions_are_401_whatever_the_claim(self):
        self.active = False
        for claim in ("vip", "free"):
            for path in self.ROUTES:
                with self.subTest(claim=claim, path=path):
                    self.assertEqual(self.get(path, self.token(claim)).status_code, 401)
        # an authority that omits plans for an inactive session is the normal revoked answer
        self.plans = _ABSENT
        self.assertEqual(self.get(self.ROUTES[0]).status_code, 401)
        self.assert_no_upstream_work()

    def test_expired_jwt_is_rejected_before_any_introspection(self):
        for path in self.ROUTES:
            with self.subTest(path=path):
                self.assertEqual(self.get(path, self.token("vip", exp=1)).status_code, 401)
        self.assertEqual(self.introspections, [])

    # ── The helper itself ────────────────────────────────────────────────────
    async def test_validate_session_returns_exactly_the_reported_plan(self):
        for plan in ("free", "vip"):
            self.plan = plan
            self.assertEqual(await session_validation.validate_session("t"), plan)
        self.plans = ["vip"]
        self.active = False
        with self.assertRaises(HTTPException) as raised:
            await session_validation.validate_session("t")
        self.assertEqual(raised.exception.status_code, 503)


if __name__ == "__main__":
    unittest.main()
