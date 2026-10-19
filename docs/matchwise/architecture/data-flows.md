# OnzScore data flows

**Documentation date:** 2026-10-14. **Source baseline:** `ae11e7ac7079ee91185c8eeadf2f881e3a8e0711`.

## Evidence and diagram scope

The six flows below are VERIFIED from inspected routes, models, clients and configuration. Diagrams describe implemented logical paths, not independently verified live behavior. REPORTED earlier test results remain in the [evidence register](../evidence-register.md); deployed endpoints/configuration are UNKNOWN. OWNER DECISION is required for unresolved production routing/provider choices. No tests, provider calls or containers were run in this phase.

See [system context](system-context.md) and [trust boundaries](services-and-trust-boundaries.md) for ports, environment differences and limitations. No credential values or user data appear below.

## A. Login, refresh and logout

- **Entry/routes:** browser same-origin `POST /api/auth/login`, `/api/auth/refresh-token` and `/api/auth/logout` through the Next.js auth proxy; `GET /api/auth/session` supports session checking.
- **Participants/auth decisions:** auth validates request input and cookie-auth origin/header policy. Login checks bcrypt credentials; refresh resolves the cookie-held credential and rotates it; logout revokes its session.
- **Stores:** `users`, `auth_sessions`, `auth_refresh_tokens`. Refresh credentials are opaque random tokens stored as SHA-256 hashes, **not refresh JWTs**. Access JWT lifetime is **15 minutes**; session creation sets **seven days**. Rotation does not extend that session expiry in the inspected model.
- **External/cache:** no external provider or Redis operation is established for this identity flow. Compose's auth-to-Redis startup dependency is not an implemented auth cache.
- **Destination/failure:** browser receives access JWT/user data plus HttpOnly session cookie. Invalid login/session credentials are denied. Proxy failures return generic 503; refresh/logout storage errors return failure rather than successful revocation. Consumed refresh-token replay revokes the session. Subsequent protected consumer checks observe authoritative revocation, subject to the documented in-flight boundary.

```mermaid
sequenceDiagram
    participant B as Browser
    participant X as Next auth proxy
    participant A as Auth service
    participant D as PostgreSQL
    B->>X: Login, refresh or logout request
    X->>A: Allowlisted route and selected headers/cookie
    alt Login
        A->>D: Read user, create session and hashed refresh credential
        D-->>A: Committed session
        A-->>X: Access JWT and Set-Cookie
    else Refresh
        A->>D: Lock session/token, consume old hash, insert replacement hash
        D-->>A: Rotated credential or rejection
        A-->>X: New access JWT/cookie or failure
    else Logout
        A->>D: Mark session revoked
        D-->>A: Update result or error
        A-->>X: Clear cookie on success, otherwise failure
    end
    X-->>B: Upstream response with no-store
```

Evidence: [proxy](../../../frontend/src/app/api/auth/[...path]/route.ts), [frontend client](../../../frontend/src/lib/api.ts), [auth routes](../../../backend/auth-service/src/routes/authRoutes.js), [controller](../../../backend/auth-service/src/controllers/authController.js), [session model](../../../backend/auth-service/src/models/sessionModel.js), [JWT lifetime](../../../backend/auth-service/src/utils/jwt.js), [cookie policy](../../../backend/auth-service/src/utils/sessionCookie.js), [session schema](../../../backend/auth-service/migrations/002_create_sessions.sql).

Tests (definitions only): [auth controller](../../../backend/auth-service/tests/authController.test.js), [sessions](../../../backend/auth-service/tests/session.test.cjs), [frontend auth](../../../frontend/tests/auth.test.cjs), [cross-service revocation](../../../backend/notification-service/tests/sessionRevocation.integration.cjs).

## B. Password reset

- **Entry/routes:** `POST /api/auth/forgot-password` and `POST /api/auth/reset-password`, allowlisted by the auth proxy and credential-rate-limited in auth.
- **Participants/auth decisions:** forgot-password looks up the account but returns the same generic public message on account absence, lookup or delivery failure. Reset validates/consumes the supplied reset token, hashes the new password, updates the user and revokes existing sessions.
- **Stores:** `users`, `password_reset_tokens`, `auth_sessions`. Tokens are random/hash-stored, expire after **one hour**, and consumption marks other outstanding tokens for the user used. The consume operation uses a DB transaction/row lock.
- **External/cache:** AWS SES sends a link using the configured frontend origin, region and verified sender; no Redis dependency is established for this operation. Actual mail delivery/provider provisioning is UNKNOWN.
- **Destination/failure:** generic forgot response; reset returns success only after password update and revocation calls complete. Invalid/used/expired tokens are denied. Failures can consume a token before a later operation fails: **the whole reset is not one atomic transaction**. Safe retry/reconciliation and provider failures need retained integration evidence; no instantaneous cross-service invalidation is asserted.

```mermaid
sequenceDiagram
    participant B as Browser
    participant X as Next auth proxy
    participant A as Auth service
    participant D as PostgreSQL
    participant E as Amazon SES
    B->>X: Forgot-password request
    X->>A: Forward allowlisted request
    A->>D: Lookup user, store reset-token hash if account exists
    opt Account and mail configuration available
        A->>E: Send reset link
    end
    A-->>X: Generic public response
    X-->>B: Same public response
    B->>X: Reset request from received link
    X->>A: Forward token and new password
    A->>D: Consume token in its own transaction
    D-->>A: User ID or rejection
    Note over A,D: The following operations are separate from token consumption
    A->>D: Update password hash
    A->>D: Revoke all user sessions
    A-->>X: Success only after completion, otherwise failure
    X-->>B: Result
```

The reset branch illustrates a valid token; rejection stops before password update. External mailbox access is distinct from this browser request path.

Evidence: [reset controller](../../../backend/auth-service/src/controllers/passwordResetController.js), [token model](../../../backend/auth-service/src/models/passwordResetModel.js), [schema](../../../backend/auth-service/migrations/005_create_password_reset_tokens.sql), [email client](../../../backend/auth-service/src/config/email.js), [origin configuration](../../../backend/auth-service/src/utils/frontendOrigin.js), [auth app/rate limits](../../../backend/auth-service/src/app.js).

Tests: [controller](../../../backend/auth-service/tests/passwordResetController.test.js), [token model](../../../backend/auth-service/tests/passwordResetModel.test.js), [H1 integration](../../../backend/notification-service/tests/sessionRevocation.integration.cjs). No mail-delivery or failure-atomicity result is asserted here.

## C. Public football match data

- **Entry/routes:** gateway `/api/matches/...` rewrites to match-service `/matches/...`; examples are `GET /matches/live`, `/matches/date/:date`, `/matches/:id`, `/matches/:id/odds` and `/matches/h2h/:team1Id/:team2Id`. Internal clients also use actual `/teams/:teamId/stats` and `/leagues/:leagueId/standings` routes; corresponding public gateway routes were not established.
- **Participants/auth decisions:** these public-data routes do not enforce user VIP entitlement. Gateway/service policies and provider quota controls are distinct from user authentication. Absence of X-Forwarded-For affects match rate limiting but is not service authentication.
- **Stores/cache:** no PostgreSQL operation is established here. Redis keys include `cache:/matches/live`, `cache:/matches/date/{date}`, `cache:/matches/{id}` and `cache:/matches/{id}/odds`; route-specific cache builders and cron warming share keys. Other route caches must be derived from their actual builders, not a blanket namespace assumption.
- **External:** match-service calls the direct API-Sports football HTTPS endpoint using its provider credential/header.
- **Destination/failure:** JSON reaches the requesting browser/internal client. Redis cache hits avoid provider calls; expiry/refresh policies vary. Live routes explicitly disable stale serving. Some ordinary cache/connectivity failures use bounded process-local fallback; Redis authentication failures are configuration failures, not an entitlement fallback. Upstream failures/limits are surfaced or handled by the route's documented stale policy, not universally replaced with fabricated fixtures.

Evidence: [gateway rewrites](../../../backend/api-gateway/nginx.conf), [match routes](../../../backend/match-service/src/routes/matchRoutes.js), [controllers](../../../backend/match-service/src/controllers/matchController.js), [cache middleware](../../../backend/match-service/src/middleware/cacheMiddleware.js), [keys](../../../backend/match-service/src/utils/cacheKeys.js), [provider client](../../../backend/match-service/src/config/apiFootball.js), [Redis wrapper](../../../backend/match-service/src/config/redis.js).

Tests: [cache middleware](../../../backend/match-service/src/middleware/__tests__/cacheMiddleware.test.js), [controllers](../../../backend/match-service/src/controllers/__tests__/matchController.test.js), [provider service](../../../backend/match-service/src/services/__tests__/apiFootballService.test.js), [Redis behavior](../../../backend/match-service/src/config/__tests__/redis.test.js).

## D. HTTP prediction analysis and Free/VIP shaping

- **Entry/routes:** gateway `/api/predictions/...` rewrites to `/predictions/...`. Verified examples: `GET /predictions/{fixture_id}`, `/{fixture_id}/markets`, `/{fixture_id}/deep-analysis`, `/{fixture_id}/top-vs-bottom`, `/{fixture_id}/odds-anomaly`, `/smart-picks/today` and `/smart-picks/date/{date}` under that router prefix.
- **Participants/auth decisions:** missing credentials receive intended anonymous Free behavior. Supplied invalid/expired/revoked credentials are denied; unavailable/unverifiable authoritative validation fails closed. Prediction verifies JWTs, calls `POST /internal/session-status` with the internal key, uses the returned plan rather than JWT plan claims and rechecks JWT expiry.
- **Stores/cache:** auth introspection reads `users`, `auth_sessions` and latest `subscriptions`; prediction has no direct PostgreSQL interaction in this path. Prediction cache keys include `prediction:{fixture_id}`, `markets:{fixture_id}` and `tickets:{date}`. Cached/shared model data is not a cached authorization decision: the route shapes the current viewer's response after obtaining results.
- **External:** prediction calls match-service for fixtures, team stats, H2H, odds and supporting data; match-service owns API-Sports access. No direct Stripe call is required for each prediction; local committed subscription state is authoritative.
- **Destination/failure:** browser receives authorized analysis or minimal previews. Free callers receive six approved market families and no premium reasoning; VIP receives intended details. The curated Free ticket policy is separate: up to three legs can include approved premium-market samples without underlying VIP analysis. Ordinary cache problems can become cache misses; upstream/algorithm failures follow router/service error handling and are not authority to invent predictions. Auth failures must not silently upgrade or reuse a VIP decision.

Evidence: [router](../../../backend/prediction-service/src/routers/prediction_router.py), [viewer](../../../backend/prediction-service/src/middleware/auth.py), [validation client](../../../backend/prediction-service/src/services/session_validation.py), [prediction service/cache](../../../backend/prediction-service/src/services/prediction_service.py), [match-data client](../../../backend/prediction-service/src/services/match_data_service.py), [shaping](../../../backend/prediction-service/src/services/entitlements.py), [auth query](../../../backend/auth-service/src/models/sessionModel.js).

Tests: [revocation](../../../backend/prediction-service/tests/test_session_revocation.py), [alternate previews](../../../backend/prediction-service/tests/test_alternate_entitlements.py), [entitlements](../../../backend/prediction-service/tests/test_entitlements.py), [router](../../../backend/prediction-service/tests/test_prediction_router.py).

## E. Stripe checkout, webhook and entitlement state

- **Entry/routes:** bearer-authenticated `POST /api/auth/billing/create-checkout-session`, `/create-portal-session` and `GET /api/auth/billing/status`. Stripe sends `POST /api/auth/billing/webhook` through the configured ingress; the Next.js cookie-auth proxy does not allow billing routes.
- **Participants/auth decisions:** billing API routes require valid access/session credentials. Auth calls Stripe and returns a hosted URL. Browser return/success pages do not grant VIP. Webhook processing verifies the signature on the raw body before JSON parsing.
- **Stores:** `users`, `subscriptions`, `stripe_webhook_events`; session authorization also reads `auth_sessions`. Transactional event claims/row locks guard state changes and idempotency. Migrations 006-008 persist grace, event ordering and billing provenance.
- **External/cache:** Stripe checkout/portal/subscription API and inbound signed events. No Redis billing cache is established. Local authoritative plan checks avoid a live Stripe call per resource access.
- **Destination/failure:** validated webhook commits feed subsequent HTTP/realtime entitlement checks. A qualifying first renewal failure establishes a persisted 72-hour deadline; repeated failures do not extend it. DB-time reads expire grace without another webhook. Matching payment success, terminal cancellation/unpaid and explicit downgrade follow state fences. Missing/ambiguous required metadata fails closed or follows documented retry handling. Invalid signature is denied; transaction failure rolls back the event claim and returns failure for provider retry. Actual provider delivery timing and production routing are UNKNOWN.

```mermaid
sequenceDiagram
    participant B as Browser
    participant G as API ingress
    participant A as Auth service
    participant S as Stripe
    participant D as PostgreSQL
    B->>G: Bearer-authenticated checkout or portal request
    G->>A: Billing route
    A->>D: Validate current session / obtain billing identity
    A->>S: Create hosted session
    S-->>A: Hosted URL
    A-->>B: URL through ingress
    B->>S: Hosted checkout or portal
    Note over B,S: Browser return does not authorize premium access
    S->>G: Signed webhook body
    G->>A: Raw request body and signature
    A->>A: Verify signature
    A->>D: Begin, claim event, apply fenced billing transition
    alt Successful processing
        D-->>A: Commit
        A-->>S: Acknowledge through ingress
    else Transaction failure
        A->>D: Rollback event/state work
        A-->>S: Failure through ingress, provider may retry
    end
```

The diagram assumes signature validation succeeds before database processing. Hosted-payment outcome and event delivery are not assumed synchronous.

Evidence: [billing routes](../../../backend/auth-service/src/routes/billingRoutes.js), [raw-body registration](../../../backend/auth-service/src/app.js), [controller](../../../backend/auth-service/src/controllers/billingController.js), [Stripe client](../../../backend/auth-service/src/config/stripe.js), [state model](../../../backend/auth-service/src/models/subscriptionModel.js), [subscription/event schema](../../../backend/auth-service/migrations/004_create_subscriptions.sql).

Tests: [billing controller](../../../backend/auth-service/tests/billingController.test.js), [PostgreSQL grace](../../../backend/auth-service/tests/paymentGrace.postgres.cjs), [PostgreSQL entitlements](../../../backend/auth-service/tests/realtimeEntitlements.postgres.cjs). Deployment must apply migrations/drain old writers as described in [H2 rollout guidance](../../../backend/notification-service/H2_REALTIME_AUTHORIZATION.md).

## F. Realtime match and prediction notifications

- **Entry/routes:** browser Socket.IO on configured origin/path; client events `subscribe:match`, `unsubscribe:match`, `subscribe:league`, `unsubscribe:league`, `subscribe:predictions`. Internal REST `POST /notify/match-event` requires the internal API key; gateway strips `/api/notifications/` before forwarding. `GET /stats` is also internal-key protected.
- **Participants/auth decisions:** notification authorizes connection/recovery, protected subscription and each protected recipient delivery. Anonymous public match/league access remains intentional; room membership alone does not authorize premium delivery. Current session/plan checks go to auth's internal endpoint, not the browser's claims about status.
- **Stores/cache:** auth checks `users`, `auth_sessions`, `subscriptions`; notification owns local room/poll snapshots. Redis channel is exactly `betaction:notifications`. Redis forwarding accepts `prediction:updated` envelopes and `match:event` envelopes containing an allowlisted public event; prediction envelopes target prediction rooms, public match envelopes target match/optional league rooms.
- **Events:** public `match:started`, `match:goal`, `match:halftime`, `match:ended`, `match:redcard`, `live:score`; protected `prediction:updated`. Unknown event names are rejected; unknown payload fields are stripped from allowed public events. Invalid required public fields cause rejection. REST prediction publication unions match/league/prediction recipients and deduplicates that publication.
- **Producer/external:** polling calls match-service `GET /matches/live` every 30 seconds as scheduled in source, then detects public changes. REST/Redis receiver paths are implemented, but **no automatic prediction publisher was identified in the searched backend application source**. Existing receiver/configured publisher connections do not prove generation publishes notifications. Production publisher identity/payload schedule is UNKNOWN.
- **Destination/failure:** recipients receive strict public payloads or recipient-shaped protected data. Invalid Redis envelopes are rejected without logging raw payloads. Unverifiable protected sessions/plans receive no protected packet; public delivery is independent. Protected packets are volatile, recovery reruns middleware, and frontend retries are bounded with logout fencing/anonymous fallback. Transport replay reliability and multi-instance recovery are not guaranteed by this Redis subscription.

```mermaid
sequenceDiagram
    participant P as Authorized publisher path
    participant N as Notification service
    participant A as Auth service
    participant D as PostgreSQL
    participant B as Socket recipient
    P->>N: Protected prediction through REST or Redis receiver
    N->>N: Validate classification, select/deduplicate recipients
    N->>A: Internal-key session/plan validation with signed token
    A->>D: Ownership-bound session and subscription query
    D-->>A: Current statement snapshot
    A-->>N: Active/plan decision or validation failure
    alt Valid recipient
        N->>N: Recheck expiry, connection and room, shape Free/VIP
        N-->>B: Volatile prediction:updated
    else Revoked, expired or unverifiable
        N->>N: Deny protected delivery and remove access as applicable
    end
```

The publisher participant represents a supported input contract, not proof an automatic application publisher is deployed. REST-key validation and Redis credential boundaries differ. The query can precede a concurrent downgrade; that earlier in-flight decision is not an instantaneous guarantee for every packet after commit.

Evidence: [event/room/channel constants](../../../backend/notification-service/src/services/notificationTypes.js), [REST controller](../../../backend/notification-service/src/controllers/notificationController.js), [routes](../../../backend/notification-service/src/routes/notificationRoutes.js), [Redis receiver](../../../backend/notification-service/src/services/redisForwarding.js), [polling](../../../backend/notification-service/src/services/matchPollingService.js), [socket delivery](../../../backend/notification-service/src/services/socketService.js), [recovery configuration](../../../backend/notification-service/src/app.js), [frontend socket](../../../frontend/src/lib/socket.ts).

Tests: [policy](../../../backend/notification-service/tests/realtimePolicy.test.js), [H2 integration](../../../backend/notification-service/tests/realtimeEntitlements.integration.cjs), [H1 integration](../../../backend/notification-service/tests/sessionRevocation.integration.cjs), [load](../../../backend/notification-service/tests/sessionValidationLoad.test.js), [frontend socket](../../../frontend/src/lib/socket.test.ts). These are VERIFIED test definitions, not results from this documentation phase.

## Environment and evidence gaps

Production ALB/API origins and billing webhook routing may differ from the local paths; potential mismatches are not confirmed outages. Local PostgreSQL versus declared RDS wiring, deployed versions, effective HTTPS, SES delivery, live Redis health, publisher configuration and multi-instance recovery remain UNKNOWN. Older Next.js/ECS comments must not override actual manifests/Terraform. Shared Redis credentials, ACL/TLS gaps and rotation work remain in the [control register](../security/control-register.md) and [roadmap](../security/roadmap.md). No new production verification or deployment approval is inferred.
