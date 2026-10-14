# MatchWise security control register

**Snapshot:** 2026-10-12, HEAD `9721965c852a7b6c2421445b4cd4dd13718b1bb9`.

Implementation descriptions below are **VERIFIED from source/Git**. Test links establish test definitions; execution claims are **REPORTED** unless accompanied by retained artifacts in the [evidence register](../evidence-register.md). Deployment status is **UNKNOWN for every control**. This register is not a production approval or compliance certification.

## MW-H1-01: authoritative cross-service session revocation

- **Threat:** expired/revoked sessions, deleted accounts or stolen-device credentials retaining protected API access after logout/reset.
- **Implementation:** JWT signature/expiry checks are combined with ownership-bound authoritative PostgreSQL session checks. A live user and non-revoked, unexpired session are required. Missing credentials retain intended public access; supplied invalid or unverifiable credentials fail closed.
- **Files/commit:** [session model](../../../backend/auth-service/src/models/sessionModel.js), [internal endpoint](../../../backend/auth-service/src/routes/sessionStatusRoutes.js), [Python validation](../../../backend/prediction-service/src/services/session_validation.py), [Node validation](../../../backend/notification-service/src/services/sessionValidation.js); `b39ab85`.
- **Test evidence:** [session tests](../../../backend/auth-service/tests/session.test.cjs), [Python revocation tests](../../../backend/prediction-service/tests/test_session_revocation.py), [cross-service tests](../../../backend/notification-service/tests/sessionRevocation.integration.cjs). See E04/E11; no new execution in this documentation phase.
- **Status:** COMMITTED. Deployment UNKNOWN.
- **Limitations:** authoritative state cannot precede committed revocation; a check begun earlier may complete on its earlier snapshot. Authentication-service availability is required for protected operations.
- **Maintenance:** preserve ownership/user-existence checks, primary reads, generic errors and service authentication. Test logout, reset, deletion and refresh rotation when session code changes.
- **Deployment/rollback:** provision compatible auth endpoint and internal keys before consumers; never roll consumers back to signature-only protection. Prefer disabling protected traffic to restoring bypasses.

## MW-H1-02: socket expiry, recovery and bounded reconnection

- **Threat:** active/recovered sockets retaining protected access, sensitive recovery replay, stale validation reuse and endless refresh/reconnect loops.
- **Implementation:** authorize handshake, subscriptions and protected delivery; expiration timers and staggered periodic checks remove access. Recovery reruns middleware; protected packets are volatile. Coalescing applies only before dispatch. Frontend recovery is limited to three attempts with backoff, stability-based reset, logout/token-version fencing and anonymous fallback.
- **Files/commit:** [socket service](../../../backend/notification-service/src/services/socketService.js), [Socket.IO configuration](../../../backend/notification-service/src/app.js), [validation scheduler](../../../backend/notification-service/src/services/sessionValidation.js), [frontend socket](../../../frontend/src/lib/socket.ts); `b39ab85`.
- **Test evidence:** [H1 integration](../../../backend/notification-service/tests/sessionRevocation.integration.cjs), [frontend socket tests](../../../frontend/src/lib/socket.test.ts), [load tests](../../../backend/notification-service/tests/sessionValidationLoad.test.js); E04/E11.
- **Status:** COMMITTED. Deployment UNKNOWN.
- **Limitations:** idle disconnection has a sweep/validation delay; protected operations validate independently. Volatile delivery intentionally sacrifices replay/reliability. Browser/cross-tab behavior needs environment verification.
- **Maintenance:** preserve dispatch detachment, timer cancellation and retry budgets across short-lived handshakes; test concurrent failure and logout paths.
- **Deployment/rollback:** keep compatible frontend refresh flow, auth and notification versions. Do not enable middleware skipping or protected replay as a rollback shortcut.

## MW-H1-03: bounded authentication workload

- **Threat:** session/entitlement introspection exhausting resources needed by login, refresh, logout and reset.
- **Implementation:** notification batches up to 100 tokens with bounded concurrency, queue size and deadlines; auth uses independent admission controls and an isolated PostgreSQL pool with timeouts. Failures deny protected access while public delivery remains independent.
- **Files/commit:** [scheduler](../../../backend/notification-service/src/services/sessionValidation.js), [database pools](../../../backend/auth-service/src/config/database.js), [endpoint admission](../../../backend/auth-service/src/routes/sessionStatusRoutes.js); `b39ab85`.
- **Test evidence:** [notification load tests](../../../backend/notification-service/tests/sessionValidationLoad.test.js), [auth admission](../../../backend/auth-service/tests/sessionAdmission.test.js), [pool tests](../../../backend/auth-service/tests/sessionPool.test.js), H1/H2 integration; E04/E06/E11.
- **Status:** COMMITTED. Deployment UNKNOWN.
- **Limitations:** synthetic performance does not establish production capacity. Multiple replicas require aggregate capacity planning.
- **Maintenance:** monitor saturation, latency and DB usage; capacity-test representative subscription history before changing limits. Preserve fail-closed deadlines.
- **Deployment/rollback:** coordinate limits across auth/notification replicas; retain isolated pool/admission controls or restrict protected workload during rollback.

## MW-H2-01: allowlisted HTTP premium previews

- **Threat:** alternate prediction endpoints disclosing detailed VIP analysis to anonymous or Free callers.
- **Implementation:** centralized entitlement shaping and explicit preview models protect both Smart Picks routes, Top-vs-Bottom and Odds Anomaly. Free/trial callers receive approved minimal fields; VIP retains authorized details. Unknown/nested analyzer fields are excluded by default.
- **Files/commit:** [router](../../../backend/prediction-service/src/routers/prediction_router.py), [entitlement helpers](../../../backend/prediction-service/src/services/entitlements.py), [analysis models](../../../backend/prediction-service/src/models/deep_analysis.py); `e041bca`.
- **Test evidence:** [alternate endpoint tests](../../../backend/prediction-service/tests/test_alternate_entitlements.py), [deep analysis tests](../../../backend/prediction-service/tests/test_deep_analysis.py), [entitlement tests](../../../backend/prediction-service/tests/test_entitlements.py); E05.
- **Status:** COMMITTED. Deployment UNKNOWN.
- **Limitations:** allowlists must evolve deliberately. This control does not change the approved curated Free ticket policy: up to three legs, including selected premium-market samples without detailed VIP analysis.
- **Maintenance:** require populated nested/unknown-field fixtures for new analyzer outputs; preserve identical today/date policies and restricted metadata.
- **Deployment/rollback:** deploy compatible response contracts and consumers; retain shaping on rollback rather than returning raw analyzer dictionaries.

## MW-H2-02: recipient-specific realtime entitlements

- **Threat:** premium payloads reaching unauthorized rooms/users, public-event disguise or recovery restoring unauthorized access.
- **Implementation:** unknown event names are rejected. For allowed public events, schemas construct an allowlisted payload and strip unknown payload fields; invalid required fields cause rejection. Protected prediction delivery validates each recipient's current session/plan, filters Free payloads to six families/basic information, clones authorized VIP data and deduplicates overlapping recipients. REST/Redis forwarding uses the secured policy.
- **Files/commit:** [policy](../../../backend/notification-service/src/services/realtimePolicy.js), [Redis forwarding](../../../backend/notification-service/src/services/redisForwarding.js), [REST controller](../../../backend/notification-service/src/controllers/notificationController.js), [socket delivery](../../../backend/notification-service/src/services/socketService.js); `a923101`.
- **Test evidence:** [policy tests](../../../backend/notification-service/tests/realtimePolicy.test.js), [integration matrix](../../../backend/notification-service/tests/realtimeEntitlements.integration.cjs), [baseline exposure reproduction](../../../backend/notification-service/tests/realtimeExposureReproduction.cjs); E06/E11.
- **Status:** COMMITTED. Deployment UNKNOWN.
- **Limitations:** an earlier DB snapshot may authorize an already-started delivery after a concurrent downgrade. Redis publishers remain a trusted-input boundary requiring network/credential controls.
- **Maintenance:** classify new events explicitly; keep free schemas allowlisted, publisher objects unmodified and protected packets volatile. Test stale VIP JWTs and room overlap.
- **Deployment/rollback:** deploy auth's aligned plan response before notification enforcement; older auth responses cannot grant protected entitlement. Retain secured forwarding or disable protected forwarding on rollback.

## MW-H2-03: authoritative HTTP plan validation

- **Threat:** stale or newly refreshed VIP JWT claims preserving premium HTTP access after downgrade or grace expiry.
- **Implementation:** prediction's existing session introspection also returns the authoritative plan; the viewer ignores JWT plan claims. There is no additional introspection request for this plan resolution.
- **Files/commit:** [viewer dependency](../../../backend/prediction-service/src/middleware/auth.py), [session validation](../../../backend/prediction-service/src/services/session_validation.py); `1ef19fc`.
- **Test evidence:** [alternate endpoint matrix](../../../backend/prediction-service/tests/test_alternate_entitlements.py), [entitlement tests](../../../backend/prediction-service/tests/test_entitlements.py), [revocation tests](../../../backend/prediction-service/tests/test_session_revocation.py); E07 and the [H2 reference](../../../backend/notification-service/H2_REALTIME_AUTHORIZATION.md).
- **Status:** COMMITTED. Deployment UNKNOWN. The earlier JWT-only HTTP limitation is historical, not the current implementation.
- **Limitations:** protects callers using this dependency; future premium paths require explicit review. Missing/malformed authority responses must deny protected access.
- **Maintenance:** preserve expiry recheck after introspection; test stale claims, missing plans, downgrade and grace boundaries.
- **Deployment/rollback:** auth response compatibility precedes consumer rollout. Do not restore JWT-only entitlement resolution; disable premium responses if compatibility cannot be maintained.

## MW-BILL-01: persisted payment grace and billing-state fencing

- **Threat:** indefinite VIP access during payment retries, deadline extension, stale webhook restoration or automatic expiry being mistaken for explicit revocation.
- **Implementation:** a qualifying first failed renewal anchors a persisted 72-hour deadline to signed event time. Authoritative DB-time checks enforce expiry without a new webhook. Transactional event claims/locks, event-kind ordering and billing-plan provenance distinguish retries, payment success and explicit downgrade. Cancellation/unpaid are terminal; approved paid-through scheduled cancellation and Stripe trialing remain distinct from registration trials (Free).
- **Files/commit:** [billing controller](../../../backend/auth-service/src/controllers/billingController.js), [subscription model](../../../backend/auth-service/src/models/subscriptionModel.js), [authoritative query](../../../backend/auth-service/src/models/sessionModel.js), migrations [006](../../../backend/auth-service/migrations/006_payment_retry_grace.sql), [007](../../../backend/auth-service/migrations/007_billing_event_kind.sql), [008](../../../backend/auth-service/migrations/008_billing_plan_provenance.sql); `a923101`.
- **Test evidence:** [billing tests](../../../backend/auth-service/tests/billingController.test.js), [real PostgreSQL grace tests](../../../backend/auth-service/tests/paymentGrace.postgres.cjs), [PostgreSQL entitlement tests](../../../backend/auth-service/tests/realtimeEntitlements.postgres.cjs); E08. Historical review failures and subsequent corrections are described in the implementation history, not assumed still open.
- **Status:** COMMITTED. Deployment UNKNOWN.
- **Limitations:** delayed/missing webhooks and ambiguous legacy provenance can fail closed. Local state cannot precede Stripe event processing. In-flight authorization uses its statement snapshot.
- **Maintenance:** monitor webhook health/idempotency; enable `invoice.paid`; reconcile using trusted billing evidence without restarting grace. Direct operator downgrades must set the revocation flag where required by the state model.
- **Deployment/rollback:** apply migrations 006-008 in order and drain old webhook writers before new handlers process events. Preserve columns/constraints on rollback; retain new handlers or pause webhook delivery. Mixed-version old writers are unsafe.

## MW-NET-01: Compose host-port isolation

- **Threat:** database/internal service access through unintended host bindings.
- **Implementation:** base Compose removes host publishing for PostgreSQL, Redis and internal services addressed by the hardening change; development opt-in bindings are loopback-only. Existing notification loopback exposure remains documented; isolation is not equivalent to separate per-service networks.
- **Files/commit:** [base Compose](../../../docker-compose.yml), [development override](../../../docker-compose.dev-ports.yml); `9721965`.
- **Test evidence:** VERIFIED Git/configuration changes; actual deployed port bindings and external reachability remain UNKNOWN. Configuration inspection is not a network scan.
- **Status:** COMMITTED for port isolation; Redis-auth additions are COMMITTED LOCALLY in `e88bb5c93b4a11911ba9beecb9067089e72eecc3`. Deployment UNKNOWN.
- **Limitations:** services share a Docker network; cloud security groups, proxy routes and effective deployment overlays need separate validation.
- **Maintenance:** inspect effective Compose configuration and host bindings after changes; keep development overrides explicit and out of production startup.
- **Deployment/rollback:** confirm operator access and healthchecks through supported paths before rollout. Do not restore public database bindings for troubleshooting or rollback.

## MW-REDIS-01: mandatory password and byte-compatible clients

- **Threat:** unauthenticated Redis, silent empty-password startup and inconsistent Node/Python secret decoding.
- **Implementation:** startup measures/encodes secret bytes, removes exactly one trailing LF, rejects empty or remaining trailing CR/LF, checks configuration output and starts Redis with `requirepass`. Health requires authenticated PONG and denial of anonymous PONG. Both Node decoders preserve BOM with `ignoreBOM: true`; Python preserves BOM and rejects invalid UTF-8. Credentials are passed separately from URLs/process arguments.
- **Files/commit:** [Compose startup/healthcheck](../../../docker-compose.yml), [match helper](../../../backend/match-service/src/config/redisAuth.js), [notification helper](../../../backend/notification-service/src/config/redisAuth.js), [Python client](../../../backend/prediction-service/src/config/redis_client.py); local commit `e88bb5c93b4a11911ba9beecb9067089e72eecc3`. Full 19-file scope: [evidence register](../evidence-register.md#redis-implementation-scope).
- **Test evidence:** [match auth tests](../../../backend/match-service/src/config/__tests__/redisAuth.test.js), [notification auth tests](../../../backend/notification-service/src/config/__tests__/redisAuth.test.js), [Python auth tests](../../../backend/prediction-service/tests/test_redis_auth.py). E11/E12 record prior-session results as REPORTED; tests were not rerun for documentation.
- **Status:** **COMMITTED LOCALLY** in `e88bb5c93b4a11911ba9beecb9067089e72eecc3` (2026-10-12). Deployment UNKNOWN, not verified. Prior targeted review reported approval for a scoped local commit, not production deployment; no new runtime testing is established by the commit.
- **Limitations:** shared password, no per-service ACLs/TLS. **REPORTED runtime evidence:** the previous independent Redis review reported that Docker Compose **5.0.2** copied the secret into container storage as a root-owned, mode `0444` file, rather than a secret mount. This version is established by that review's runtime output; the [evidence register's E11/E12](../evidence-register.md#evidence-inventory) records prior-review execution evidence and its provenance limitations. No runtime tests were executed during the documentation review or this correction. Other Compose versions and production behavior are not established by that observation. Host administrators/container processes can access the reported world-readable file; this is not protection from a compromised participating container.
- **Maintenance:** use unique high-entropy values per environment, preserve strict normalization and BOM/invalid-input tests, monitor auth failures and rotate server/clients together. Never record password values in documentation/evidence.
- **Deployment/rollback:** arrange secret delivery to Redis and all three clients; inspect actual Compose-version semantics. Coordinated recreation is an operator action, not part of documentation work. Rollback must retain authentication and compatible credentials; never restore unauthenticated Redis.

## Register maintenance

Assign an accountable human owner and review cadence to each control before production handoff; ownership is currently UNKNOWN. Link future verification artifacts through the evidence register and track missing operational evidence in the [roadmap](roadmap.md). Update commit status only from actual Git evidence and deployment status only from environment-specific records.
