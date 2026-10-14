# MatchWise technical and security documentation

**Company:** ZahTech LLC  
**Snapshot date:** 2026-10-12  
**Repository baseline:** `9721965c852a7b6c2421445b4cd4dd13718b1bb9`  
**Branch at discovery:** `feature/backend-compose-network-hardening`

This documentation preserves the current engineering evidence for MatchWise and supports future engineering handoffs. Phase 1 covers architecture orientation, evidence provenance, security controls, implementation history and the remaining security roadmap. It does not certify production readiness or deployment.

## Read first

- [Evidence register](evidence-register.md): what is verified, reported or unknown.
- [Security control register](security/control-register.md): implementation, maintenance and rollback requirements.
- [Implementation history](security/implementation-history.md): Git-supported development and security milestones.
- [Security roadmap](security/roadmap.md): prioritized verification, deployment and maintenance work.

**VERIFIED** means supported by inspected repository or Git evidence. **REPORTED** means supported by existing reports or session notes without independently retained execution artifacts in this documentation. **UNKNOWN** means not established. Evidence classification is separate from implementation status: COMMITTED, UNCOMMITTED, PLANNED or UNKNOWN. A committed control is not necessarily deployed; a test definition is not proof that the test passed.

## Architecture orientation

The following architecture is **VERIFIED from source**, not from a live production environment:

| Boundary | Responsibility | Source entry points |
|---|---|---|
| Browser/frontend | Next.js application, authentication UI, HTTP calls and Socket.IO consumers | [Frontend dependencies](../../frontend/package.json), [HTTP client](../../frontend/src/lib/api.ts), [socket client](../../frontend/src/lib/socket.ts) |
| API gateway | Nginx routing and gateway policies | [Nginx configuration](../../backend/api-gateway/nginx.conf), [gateway configuration directory](../../backend/api-gateway/conf.d/) |
| Auth service | Identity, rotating sessions, authoritative session/plan validation and Stripe billing state | [Auth source](../../backend/auth-service/src/), [migrations](../../backend/auth-service/migrations/) |
| Match service | API-Football integration, match information and caching | [Match source](../../backend/match-service/src/) |
| Prediction service | Python/FastAPI prediction APIs, analyzers and Free/VIP response shaping | [Prediction router](../../backend/prediction-service/src/routers/prediction_router.py), [Python dependencies](../../backend/prediction-service/requirements.txt) |
| Notification service | Socket.IO subscriptions and recipient-specific realtime delivery | [Socket service](../../backend/notification-service/src/services/socketService.js), [realtime policy](../../backend/notification-service/src/services/realtimePolicy.js) |
| Storage | PostgreSQL identity/subscription state; Redis cache and pub/sub | [Session model](../../backend/auth-service/src/models/sessionModel.js), [Compose](../../docker-compose.yml) |
| Infrastructure | Declared AWS EC2/Compose, RDS, ingress and supporting resources | [Terraform operator guide](../../infrastructure/terraform/README.md), [production Terraform](../../infrastructure/terraform/environments/prod/) |

The browser is an untrusted boundary. Client-side restrictions and JWT plan claims are not the authority for protected prediction entitlements. Auth-service resolves current session ownership, revocation, user existence and entitlement from PostgreSQL. Prediction and notification consumers call the trusted internal validation endpoint. Public match access remains intentionally available without login.

REST publishers, Redis publishers and internal services are separate trust boundaries. Internal API authentication, strict event classification and per-recipient shaping must remain intact even when a publisher is considered trusted. Database time and transaction snapshots determine entitlement visibility; authorization cannot know about billing changes before they are processed and committed.

## Existing reference documents

These documents remain in their original locations. Their scope and date must be considered before treating any statement as current:

- [Repository README](../../README.md): project overview and setup; its Redis section is COMMITTED LOCALLY in `e88bb5c93b4a11911ba9beecb9067089e72eecc3`.
- [Session security](../../backend/auth-service/SESSION_SECURITY.md) and [H1 implementation](../../backend/auth-service/H1_SESSION_REVOCATION.md): authentication and cross-service revocation details.
- [H2 realtime authorization](../../backend/notification-service/H2_REALTIME_AUTHORIZATION.md): entitlements, payment grace, migration ordering and consistency boundaries.
- [Design-system master](../../frontend/design-system/MASTER.md), [brand/design document](../../DESIGN.md) and [design audit](../../MATCHWISE-DESIGN-AUDIT.md): existing design references, requiring reconciliation where inconsistent.
- [Historical production-readiness audit](../PRODUCTION_READINESS_AUDIT.md): dated findings, not a current release verdict.
- [Team/process document](../TEAM.md): historical responsibilities, requiring owner confirmation.
- [CI workflow](../../.github/workflows/ci.yml), [security workflow](../../.github/workflows/security.yml) and [PR checks](../../.github/workflows/pr-checks.yml): declared automation, not evidence of successful runs or deployment.

The root agent guide contains older framework/infrastructure descriptions. Current source and dependency manifests take precedence for implementation facts; historical documents should be preserved rather than silently rewritten.

## Current status and handoff rules

- H1, H2 HTTP/realtime protection, authoritative HTTP plan validation and Compose port isolation are COMMITTED at this snapshot.
- Redis status update (2026-10-12): authentication is **COMMITTED LOCALLY** in `e88bb5c93b4a11911ba9beecb9067089e72eecc3`. Its 19-file scope is listed in the evidence register. Deployment remains UNKNOWN, not verified; shared credentials, no per-service ACLs, no Redis TLS and secret provisioning/rotation limitations remain.
- Deployment status for all controls is **UNKNOWN**. No live infrastructure or release evidence was inspected for this documentation phase.
- No ASVS, API Security Top 10 or NIST compliance certification is implied.
- Do not place credentials, raw tokens, personal data or production payloads in these documents or evidence artifacts.

For future updates, record the inspected revision, distinguish reported results from retained executable evidence, update the control and evidence registers together, and obtain the relevant approval before changing product access policy or production infrastructure.
