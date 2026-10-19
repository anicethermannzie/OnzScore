# OnzScore system context

**Documentation date:** 2026-10-14. **Source baseline:** `ae11e7ac7079ee91185c8eeadf2f881e3a8e0711`, branch `feature/backend-compose-network-hardening`.

## Purpose, scope and evidence

OnzScore presents football fixtures, model predictions, market analysis and curated picks, with public/Free access and subscription-controlled premium detail. VERIFIED source evidence: [frontend routes](../../../frontend/src/app/), [prediction router](../../../backend/prediction-service/src/routers/prediction_router.py), [entitlement policy](../../../backend/prediction-service/src/services/entitlements.py) and [billing controller](../../../backend/auth-service/src/controllers/billingController.js).

**VERIFIED** means inspected source/configuration or Git. **REPORTED** means earlier review evidence. **UNKNOWN** means not established. **OWNER DECISION** identifies a choice requiring explicit approval. Source implementation, local commitment, test execution, declared infrastructure, deployment and planned work are separate facts. No services, containers, provider calls or runtime tests were executed for this document.

## Actors and context diagram

VERIFIED actors supported by source: anonymous visitors, authenticated Free/VIP users, browser clients and internal service callers. Operators administer privileged infrastructure/configuration; actual production owners and procedures are UNKNOWN. Registration trials do not independently confer VIP; current subscription state governs premium access. See [security controls](../security/control-register.md).

The diagram is a source-supported logical context, not a verified production network map. The Next.js authentication proxy and general Nginx API path are distinct. Actual public origins and webhook destination are environment configuration, currently UNKNOWN.

```mermaid
flowchart LR
    B["Browser: anonymous or authenticated"]
    subgraph MW["OnzScore logical system"]
        UI["Next.js frontend"]
        AP["Next.js auth proxy"]
        G["Nginx API gateway"]
        A["Auth service"]
        M["Match service"]
        P["Prediction service"]
        N["Notification service / Socket.IO"]
        DB[("PostgreSQL")]
        R[("Authenticated Redis")]
    end
    F["API-Sports / API-Football"]
    S["Stripe"]
    E["Amazon SES"]
    B -->|"Pages and UI"| UI
    B -->|"Cookie-auth requests"| AP
    AP -->|"Allowlisted auth routes"| A
    B -->|"General API calls"| G
    G --> A
    G --> M
    G --> P
    G -->|"REST and Socket.IO proxy"| N
    B -.->|"Local Socket.IO URL may use port 3003 directly"| N
    P -->|"Session and plan introspection"| A
    N -->|"Session and plan introspection"| A
    A --> DB
    A -->|"Checkout, portal, subscription calls"| S
    S -->|"Signed webhook via configured ingress"| G
    B -->|"Hosted checkout or portal"| S
    A -->|"Password-reset email"| E
    E -->|"Delivery to user mailbox"| B
    P -->|"Match context"| M
    N -->|"Live fixture polling"| M
    M -->|"HTTPS provider calls"| F
    M --> R
    P --> R
    R -->|"Notification channel subscription"| N
```

The SES-to-browser edge represents the user's mailbox interaction, not a direct SES browser API. Redis subscription demonstrates an implemented receiver, not an automatic prediction publisher.

Diagram evidence: [auth proxy](../../../frontend/src/app/api/auth/[...path]/route.ts), [frontend API client](../../../frontend/src/lib/api.ts), [socket client](../../../frontend/src/lib/socket.ts), [Nginx routes](../../../backend/api-gateway/nginx.conf), [match-data client](../../../backend/prediction-service/src/services/match_data_service.py), [notification bootstrap](../../../backend/notification-service/src/server.js), [SES client](../../../backend/auth-service/src/config/email.js). Detailed routes and failures are in [data flows](data-flows.md).

## Components and local topology

VERIFIED declarations in [base Compose](../../../docker-compose.yml) and [development overrides](../../../docker-compose.dev-ports.yml):

| Component | Container port / protocol | Base host publication | Responsibility |
|---|---|---|---|
| Next.js | 3000 / HTTP | `3000:3000` | UI and allowlisted cookie-auth proxy |
| Nginx | 80 / HTTP, WebSocket upgrade | `80:80` | General APIs and Socket.IO proxy |
| Auth | 3001 / HTTP | `127.0.0.1:3001:3001` | Identity, sessions, billing and reset mail |
| Match | 3002 / HTTP | None | Football-provider integration and caching |
| Prediction | 8000 / HTTP | None | Python analysis, market/ticket output and shaping |
| Notification | 3003 / HTTP, Socket.IO | `127.0.0.1:3003:3003` | Public match and protected prediction delivery |
| PostgreSQL | 5432 / PostgreSQL TCP | None | Auth-owned relational data |
| Redis | 6379 / RESP TCP | None | Cache and pub/sub, with mandatory authentication |

Containers share `betaction-network`; absence of host publication does not imply per-service network segmentation. The development override adds explicit loopback access, including database/cache ports. Base Compose uses development settings/source mounts and is not a verified production configuration.

Auth declares a Redis startup dependency/environment setting in Compose, but no Redis application client/use was identified in inspected auth source. This dependency must not be drawn as established auth cache or pub/sub traffic.

## External dependencies

- **VERIFIED API-Sports:** [provider client](../../../backend/match-service/src/config/apiFootball.js) uses the direct football API endpoint, its provider header and outbound quota controls. Actual account limits, availability and production data use are UNKNOWN.
- **VERIFIED Stripe:** [client](../../../backend/auth-service/src/config/stripe.js), [billing routes](../../../backend/auth-service/src/routes/billingRoutes.js) and signed webhook handling implement billing. Actual products, enabled events, webhook URL and delivery health are UNKNOWN.
- **VERIFIED Amazon SES:** [email configuration](../../../backend/auth-service/src/config/email.js) uses the AWS SDK credential-provider chain, configured region and sender identity. IAM provisioning, sender verification, account restrictions and real delivery are UNKNOWN. SES is a distinct recovery dependency, not part of Stripe or the football provider.

## Declared infrastructure versus deployment

VERIFIED: [production Terraform](../../../infrastructure/terraform/environments/prod/) declares EC2, ALB, RDS, VPC/security groups, ECR, S3/CloudFront and Route53/ACM. [ALB source](../../../infrastructure/terraform/environments/prod/alb.tf) declares HTTP-to-HTTPS redirection, certificate-backed HTTPS and frontend/API target rules. [RDS source](../../../infrastructure/terraform/modules/rds/main.tf) declares private/encrypted storage, retention and deletion protection. These resources are **not verified as deployed**.

UNKNOWN: production DNS, effective HTTPS, applied security groups, image digests, migration ledger, RDS wiring, secret delivery, backup restores and observability. Local Compose directs auth to its `postgres` container; merely declaring RDS does not establish production use of it. [CI](../../../.github/workflows/ci.yml) defines quality/build/scan jobs, not proof of a deployed application.

## Architecture documentation risks

| Evidence | Risk to documentation | Required treatment |
|---|---|---|
| VERIFIED: [root README](../../../README.md), [agent context](../../../CLAUDE.md) and SES comments retain older Next.js/ECS descriptions | Historical descriptions conflict with current manifests/EC2 Terraform | Preserve historical files; prefer [technology register](technology-register.md) and current configuration |
| VERIFIED: ALB gateway path rules omit same-host billing paths; auth proxy excludes billing | Production API/webhook origin choices may not match client configuration | Potential mismatch only; actual outage UNKNOWN. Require environment routing evidence |
| VERIFIED: notification health reports Redis connected based on startup assumptions | A successful health response may be mistaken for a live Redis probe | Document its limited semantics; verify monitoring separately |
| VERIFIED: receivers and local Socket.IO state exist; no application prediction publisher was identified in the searched backend source | Diagram could invent automatic broadcasts or distributed recovery | Mark publisher deployment and multi-instance behavior UNKNOWN |

OWNER DECISION is required for production origin/routing, database selection, SES provisioning and realtime publishing/scaling strategy. No such decision blocks documenting the source-supported local system. See [trust boundaries](services-and-trust-boundaries.md) and the [security roadmap](../security/roadmap.md) before production approval.
