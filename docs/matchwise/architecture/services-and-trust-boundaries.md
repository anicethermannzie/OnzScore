# OnzScore services and trust boundaries

**Documentation date:** 2026-10-14. **Source baseline:** `ae11e7ac7079ee91185c8eeadf2f881e3a8e0711`.

## Evidence contract

VERIFIED identifies inspected source/Git declarations, not successful runtime behavior. REPORTED execution claims belong to the [evidence register](../evidence-register.md); UNKNOWN production facts and OWNER DECISION items remain explicit. No tests, infrastructure or running services were exercised for this document. See [system context](system-context.md) for the local topology and [technology register](technology-register.md) for declared/locked versions.

## Responsibility and communication matrix

| Component | Responsibility | Actual source-supported outgoing interactions | Store / protocol |
|---|---|---|---|
| Browser/Next.js | Render pages, manage client state and proxy allowlisted auth | Browser general API/Socket.IO calls; server auth proxy to auth | HTTP; browser cookies and in-memory access tokens |
| Nginx | Rewrite public API paths; proxy HTTP and Socket.IO | Auth, match, prediction and notification | HTTP/WebSocket upgrades |
| Auth | Identity, refresh/revocation, introspection, billing and recovery | PostgreSQL, Stripe HTTPS, SES SDK | PostgreSQL TCP; auth/session/subscription tables |
| Match | Provider-backed fixtures/statistics/odds and polling/cache | API-Sports HTTPS; Redis | RESP TCP; match caches |
| Prediction | Compute analysis/tickets and shape current viewer responses | Match HTTP, auth introspection HTTP, Redis | Cached model results; no PostgreSQL client identified in this path |
| Notification | Rooms, match polling, public schemas and per-recipient prediction delivery | Match HTTP, auth introspection HTTP, Redis subscription | Local Socket.IO adapter/state; RESP TCP |

VERIFIED evidence: [Next proxy](../../../frontend/src/app/api/auth/[...path]/route.ts), [Nginx](../../../backend/api-gateway/nginx.conf), [auth source](../../../backend/auth-service/src/), [match source](../../../backend/match-service/src/), [prediction client](../../../backend/prediction-service/src/services/match_data_service.py), [notification bootstrap](../../../backend/notification-service/src/server.js). Ports and host mappings are configuration-supported in [Compose](../../../docker-compose.yml), not independently tested reachability.

## Boundary diagram

This logical diagram separates credential and data boundaries; the internal network is not assumed trustworthy merely because it is Docker-local.

```mermaid
flowchart TB
    B["Untrusted browser / caller"]
    subgraph I["Ingress boundary"]
        AP["Next.js allowlisted auth proxy"]
        G["Nginx API / Socket.IO gateway"]
    end
    subgraph S["Application services on shared local network"]
        A["Auth authority"]
        M["Match public-data service"]
        P["Prediction resource service"]
        N["Notification resource service"]
    end
    subgraph D["Privileged data boundary"]
        DB[("PostgreSQL")]
        R[("Redis shared credential")]
    end
    X["External Stripe / API-Sports / SES"]
    O["Privileged operators / secret provisioning"]
    B -->|"Cookie auth"| AP
    AP --> A
    B -->|"API and realtime"| G
    G --> A
    G --> M
    G --> P
    G --> N
    P -->|"Internal key plus signed access token"| A
    N -->|"Internal key plus signed access token"| A
    A --> DB
    P --> M
    N --> M
    M --> R
    P --> R
    R --> N
    A --> X
    M --> X
    O -.-> A
    O -.-> DB
    O -.-> R
```

Provider directions/purposes are expanded in [system context](system-context.md); this condensed diagram does not represent one interchangeable provider API.

## Browser and ingress boundary

VERIFIED: [auth proxy](../../../frontend/src/app/api/auth/[...path]/route.ts) forwards only login/register/refresh/logout/session/profile/account/reset paths, selected headers and cookie responses. It does not expose `/internal/session-status` or proxy arbitrary URLs. [Cookie protection](../../../backend/auth-service/src/utils/sessionCookie.js) checks the application request header and supplied origin for state-changing auth calls; cookies use HttpOnly/SameSite strict and Secure outside development.

[Gateway routes](../../../backend/api-gateway/nginx.conf) preserve auth paths, rewrite match/prediction prefixes and strip the notification prefix. Forwarding headers are routing metadata, not credentials. The browser's built API/socket origins must match the environment; effective HTTPS, proxy trust and CORS behavior remain UNKNOWN until verified. Billing bearer routes are separate from cookie-auth proxy routes.

## Session and Free/VIP boundaries

VERIFIED: [introspection endpoint](../../../backend/auth-service/src/routes/sessionStatusRoutes.js) requires the internal key/admission before token work. It verifies access-token signatures/claims and uses [ownership-bound DB checks](../../../backend/auth-service/src/models/sessionModel.js) for live users, sessions, revocation and expiry. It returns aligned `active` and `plans` arrays from authoritative subscription state.

[Prediction auth](../../../backend/prediction-service/src/middleware/auth.py) allows intended anonymous Free access, rejects supplied invalid credentials and denies unverifiable supplied credentials. It ignores JWT plan claims for premium shaping and rechecks JWT expiry after introspection. [Entitlement helpers](../../../backend/prediction-service/src/services/entitlements.py) allowlist Free output rather than relying on UI hiding.

[Auth's local bearer middleware](../../../backend/auth-service/src/middleware/authMiddleware.js) checks JWT validity and active `sid`; this is a different implementation from the ownership-bound batch introspection query. Do not claim every service executes identical validation code. Error status behavior also differs: local auth middleware can return generic 401, while unavailable prediction introspection returns 503.

VERIFIED: [socket service](../../../backend/notification-service/src/services/socketService.js) checks handshake, protected subscriptions and protected recipient delivery. [Realtime policy](../../../backend/notification-service/src/services/realtimePolicy.js) rejects unknown event names, strips unknown fields from allowed public events and shapes Free predictions to approved families/basic data. Public match events do not depend on protected introspection availability.

## Internal service credential boundary

VERIFIED: [auth internal-key middleware](../../../backend/auth-service/src/middleware/internalAuth.js) and [notification middleware](../../../backend/notification-service/src/middleware/internalAuth.js) protect introspection and internal notification/statistics routes. A shared key establishes possession of a service credential; it is not distinct cryptographic identity for each service. Signed user tokens and DB checks remain necessary.

[Match rate limiting](../../../backend/match-service/src/app.js) skips requests without `X-Forwarded-For` to distinguish direct local calls from proxied traffic. This is **not service authentication** and must not be generalized into an internal authorization guarantee. Shared-network compromise and access through deployment overrides require separate review.

## Redis and database boundaries

VERIFIED: Redis authentication is COMMITTED LOCALLY in `e88bb5c93b4a11911ba9beecb9067089e72eecc3`; [startup/healthcheck](../../../docker-compose.yml), [Node helper](../../../backend/notification-service/src/config/redisAuth.js) and [Python client](../../../backend/prediction-service/src/config/redis_client.py) establish credential handling. Shared credentials do not provide per-service isolation; ACLs and Redis TLS are absent from this configuration. Secret provisioning/rotation and compromised-container/host risks remain.

REPORTED: prior review found Compose 5.0.2 copied a readable secret file into participating containers. That is not a deployment observation made in this phase; see [control register](../security/control-register.md). Redis publisher access cannot replace event classification or per-recipient authorization.

VERIFIED: PostgreSQL stores identity, session, reset and billing data through auth models. [Database pools](../../../backend/auth-service/src/config/database.js) isolate introspection work. Operators with database privileges can change access state; [billing model](../../../backend/auth-service/src/models/subscriptionModel.js) documents explicit-revocation/provenance requirements. Effective production authentication, least privilege, encrypted transport, RDS wiring and recovery remain UNKNOWN. Never document a declared backup as an exercised restore.

## External and operational boundaries

API-Sports responses, Stripe signed events and SES delivery have different trust contracts. [Stripe webhook](../../../backend/auth-service/src/controllers/billingController.js) verifies signed raw bodies and claims event IDs transactionally. [SES](../../../backend/auth-service/src/config/email.js) requires provisioned credentials/identity; successful dispatch and receipt are UNKNOWN. Provider failures must not be described as fabricated replacement data.

Operators control Docker, secrets, migration execution, network overlays and release rollback. [Terraform](../../../infrastructure/terraform/environments/prod/) describes infrastructure, not applied state. [CI](../../../.github/workflows/ci.yml) describes checks, not retained success or deployment. OWNER DECISION is needed for accountable operations/security ownership and production topology.

## Failure, consistency and scaling limitations

- VERIFIED: notification [validation scheduler](../../../backend/notification-service/src/services/sessionValidation.js) bounds batches/concurrency/queue deadlines, shares only undispatched checks and caches no successful authorization decisions. Auth admission and pool isolation preserve a separate budget; representative production capacity is UNKNOWN.
- VERIFIED: a statement snapshot preceding concurrent revocation/downgrade may authorize an already-started operation. Later operations cannot join its dispatched validation promise. Local authority cannot know Stripe changes before webhook processing commits.
- VERIFIED: [Socket.IO configuration](../../../backend/notification-service/src/app.js) reruns recovery middleware; protected packets are volatile and excluded from recovery buffering. [Frontend recovery](../../../frontend/src/lib/socket.ts) has bounded attempts, stability-based reset and logout fencing.
- VERIFIED: no distributed Socket.IO Redis adapter was identified in current setup. The channel subscriber does not establish shared room/recovery state. Multi-instance routing, polling duplication and recovery behavior are UNKNOWN.
- VERIFIED: [notification health](../../../backend/notification-service/src/routes/notificationRoutes.js) reports Redis connected based on startup assumptions, not a new live probe. Monitor connection loss separately.
- VERIFIED: password-reset token consumption, password update and session revocation are separate operations; the entire flow is not atomic. See [data flows](data-flows.md#b-password-reset).

Relevant test definitions: [H1 integration](../../../backend/notification-service/tests/sessionRevocation.integration.cjs), [H2 integration](../../../backend/notification-service/tests/realtimeEntitlements.integration.cjs), [load tests](../../../backend/notification-service/tests/sessionValidationLoad.test.js), [pool tests](../../../backend/auth-service/tests/sessionPool.test.js), [PostgreSQL entitlement tests](../../../backend/auth-service/tests/realtimeEntitlements.postgres.cjs). Their presence is VERIFIED; they were not executed for this document. Planned deployment validation remains in the [roadmap](../security/roadmap.md).
