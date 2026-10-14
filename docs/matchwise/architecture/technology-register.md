# MatchWise technology register

**Snapshot:** 2026-10-12; branch `feature/backend-compose-network-hardening`; baseline `e88bb5c93b4a11911ba9beecb9067089e72eecc3`.

## Evidence and status

**VERIFIED** below means inspected source, manifests, lockfiles or Git evidence. **REPORTED** identifies earlier execution reports. **UNKNOWN** identifies facts not established. **OWNER DECISION** is reserved for explicitly approved policy. Implemented source, committed changes, tests, deployment and planned work are distinct: package pins and Docker tags do not prove installed or deployed versions. No application, container or infrastructure tests were run for this document.

## Frontend dependencies

VERIFIED against [package.json](../../../frontend/package.json) and [package-lock.json](../../../frontend/package-lock.json):

| Technology | Declared version | Lockfile version | Implemented role |
|---|---|---|---|
| Next.js | `16.3.4` | `16.3.4` | App Router and server-side auth proxy |
| React | `^19.2.8` | `19.2.8` | UI rendering |
| Tailwind CSS | `^3.4.1` | `3.4.19` | Semantic styling and responsive utilities |
| Zustand | `^4.5.2` | `4.5.7` | Client application stores |
| Axios | `^1.20.0` | `1.20.0` | HTTP clients and bounded refresh flow |
| Socket.IO client | `^4.8.3` | `4.8.3` | Realtime subscriptions/reconnection |
| Recharts | `^2.12.7` | `2.15.4` | Data visualization |
| Lucide React | `^0.468.0` | `0.468.0` | SVG icon vocabulary |
| Vitest | `^3.2.7` | `3.2.7` | Frontend test runner |

TypeScript, Radix primitives, class-variance-authority, tailwind-merge, date-fns and tailwindcss-animate are also declared in the manifest. Exact deployed versions are UNKNOWN. [Root layout](../../../frontend/src/app/layout.tsx) loads local Space Grotesk and JetBrains Mono fonts; [Tailwind configuration](../../../frontend/tailwind.config.ts) maps [CSS tokens](../../../frontend/src/styles/globals.css) to semantic utilities. Design policy is defined in [design governance](../design/design-governance.md).

## Services and dependencies

| Service | VERIFIED responsibility | Dependency/configuration evidence |
|---|---|---|
| Auth | Identity, sessions, password reset, deletion, current entitlement and Stripe state | [Manifest](../../../backend/auth-service/package.json), [lockfile](../../../backend/auth-service/package-lock.json), [source](../../../backend/auth-service/src/) |
| Match | API-Football proxy, quota controls, match data and caching | [Manifest](../../../backend/match-service/package.json), [lockfile](../../../backend/match-service/package-lock.json), [source](../../../backend/match-service/src/) |
| Prediction | FastAPI routes, modular analyzers, market/ticket output and entitlement shaping | [Requirements](../../../backend/prediction-service/requirements.txt), [router](../../../backend/prediction-service/src/routers/prediction_router.py), [prediction engine](../../../backend/prediction-service/src/algorithm/predictor.py) |
| Notification | Public/protected event policy, Socket.IO rooms and recipient-specific delivery | [Manifest](../../../backend/notification-service/package.json), [lockfile](../../../backend/notification-service/package-lock.json), [socket service](../../../backend/notification-service/src/services/socketService.js) |
| Gateway | HTTP/WebSocket proxying and gateway policies | [Nginx source](../../../backend/api-gateway/nginx.conf), [upstreams](../../../backend/api-gateway/conf.d/upstream.conf) |

VERIFIED Node lockfile selections: Express `5.2.1` across the three Node services; auth uses pg `8.21.0`, jsonwebtoken `9.0.3`, bcryptjs `2.4.3` and Stripe `22.6.2`; match/notification use ioredis `5.11.0`; notification also uses Socket.IO as declared in its manifest. Source declarations may be ranges; these are lockfile resolutions, not runtime measurements.

VERIFIED Python requirement pins include FastAPI `0.111.0`, Uvicorn `0.29.0`, HTTPX `0.27.0`, Pydantic `2.7.1`, NumPy `1.26.4`, redis `5.0.4`, APScheduler `3.10.4` and PyJWT `2.8.0`. These are declared pins, not a runtime inventory.

## Data and integration boundaries

- **VERIFIED PostgreSQL:** [migrations 001-008](../../../backend/auth-service/migrations/) define identity, sessions, subscriptions, reset-token and billing-state storage. [Session model](../../../backend/auth-service/src/models/sessionModel.js) joins current users/sessions/subscriptions; [database configuration](../../../backend/auth-service/src/config/database.js) isolates introspection resources from critical auth operations.
- **VERIFIED Redis:** [Compose](../../../docker-compose.yml), [Node helper](../../../backend/match-service/src/config/redisAuth.js) and [Python client](../../../backend/prediction-service/src/config/redis_client.py) implement authenticated cache/pub-sub access. Authentication is COMMITTED LOCALLY in `e88bb5c`; deployment UNKNOWN. Shared credentials, no per-service ACLs and no Redis TLS remain limitations; provisioning and rotation require operational work.
- **VERIFIED API-Football:** [client configuration](../../../backend/match-service/src/config/apiFootball.js) targets the direct API-Sports football endpoint with its provider header and outbound rate controls. The legacy environment variable name does not establish RapidAPI marketplace routing. Account subscription/quota and production usage are UNKNOWN.
- **VERIFIED Stripe:** [Stripe configuration](../../../backend/auth-service/src/config/stripe.js), [billing controller](../../../backend/auth-service/src/controllers/billingController.js) and [subscription model](../../../backend/auth-service/src/models/subscriptionModel.js) implement checkout/portal and signed webhook state transitions. Configured production products, enabled events and successful delivery are UNKNOWN.
- **VERIFIED browser boundary:** [HTTP client](../../../frontend/src/lib/api.ts) separates cookie-based refresh from bearer-token API calls. [Socket client](../../../frontend/src/lib/socket.ts) restores subscriptions with bounded recovery. Client restrictions and JWT plan claims are not premium authorization authorities.
- **VERIFIED protected-resource boundary:** [HTTP viewer](../../../backend/prediction-service/src/middleware/auth.py) and [notification validation](../../../backend/notification-service/src/services/sessionValidation.js) obtain authoritative session/plan results. See the [control register](../security/control-register.md) for revocation, expiry, concurrency and billing limitations.

## Infrastructure and development assumptions

VERIFIED declarations:

- [Compose](../../../docker-compose.yml) is a local-development configuration with source mounts and development settings; PostgreSQL `16-alpine` and Redis `7-alpine` are image tags. [Development port overrides](../../../docker-compose.dev-ports.yml) opt into loopback bindings. Tags do not establish an exact image digest or production patch level.
- [Frontend Dockerfile](../../../frontend/Dockerfile) and Node service Dockerfiles declare Node `20-alpine`; [prediction Dockerfile](../../../backend/prediction-service/Dockerfile) declares Python `3.11-slim`; [gateway Dockerfile](../../../backend/api-gateway/Dockerfile) declares `nginx:alpine`.
- [CI](../../../.github/workflows/ci.yml) declares lint, typecheck, tests, image builds and scans; [security workflow](../../../.github/workflows/security.yml) declares scheduled scans. Their presence does not establish successful execution or production deployment. No current production deployment job was identified in the inspected CI workflow.
- [Production Terraform](../../../infrastructure/terraform/environments/prod/) declares VPC, security groups, EC2/Compose, RDS, ECR, ALB, S3/CloudFront and Route53/ACM. [RDS source](../../../infrastructure/terraform/modules/rds/main.tf) declares private/encrypted storage, seven-day backups, deletion protection and single-AZ operation. Applied infrastructure, availability and restore effectiveness are UNKNOWN.

**REPORTED runtime:** the earlier Redis review used Node v24.11.1 and Compose 5.0.2 in local/disposable checks, as recorded in the [evidence register](../evidence-register.md). Those observations do not supersede Node 20 Docker declarations or establish production behavior. No runtime verification occurred in this phase.

## Decisions, limitations and handoff

The [Git timeline](../history/git-timeline.md) establishes when implementations changed, not the original alternatives or approval rationale. Formal ADRs are not reconstructed from commit subjects. The root agent guide's older Next.js 14/ECS/ElastiCache descriptions are historical inconsistencies; source/manifests establish the current declared implementation.

UNKNOWN items needing owner/operational evidence: deployed revisions and image digests, environment configuration, provider contracts, secret management, observability, recovery objectives and actual resource topology. Planned verification remains in the [security roadmap](../security/roadmap.md). Do not turn these unknowns into deployment claims.
