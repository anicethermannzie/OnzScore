# MatchWise evidence register

**Snapshot:** 2026-10-12; branch `feature/backend-compose-network-hardening`; HEAD `9721965c852a7b6c2421445b4cd4dd13718b1bb9`.

## Classification and provenance

| Label | Meaning | Does not establish |
|---|---|---|
| VERIFIED | Directly supported by inspected source, configuration, file inventory or Git history | Deployment, runtime effectiveness or successful test execution unless separately evidenced |
| REPORTED | Supported by an existing report or conversation record | Independently retained execution evidence at this documentation snapshot |
| UNKNOWN | Evidence was unavailable or not inspected | Either presence or absence of a production control |

Implementation status is independent: **COMMITTED**, **UNCOMMITTED**, **PLANNED**, or **UNKNOWN**. Deployment is tracked separately. Test definitions and execution results must be separate entries. Never infer deployment from a commit, Terraform declaration, README instruction or successful local test.

## Evidence inventory

| ID | Statement / evidence | Classification | Implementation / deployment status |
|---|---|---|---|
| E01 | [Git-supported timeline](security/implementation-history.md) and current branch/HEAD | VERIFIED: inspected Git metadata | Listed milestones COMMITTED; deployment UNKNOWN |
| E02 | [Architecture source map](README.md#architecture-orientation); four backend services, frontend, gateway, PostgreSQL and Redis | VERIFIED: source/configuration | COMMITTED architecture; Redis authentication COMMITTED LOCALLY in `e88bb5c`; deployment UNKNOWN |
| E03 | [Frontend manifest](../../frontend/package.json) declares Next.js 16.3.4, React 19, Tailwind, Zustand, Socket.IO and Vitest | VERIFIED: declared dependencies | COMMITTED; installed/deployed versions not established by declaration |
| E04 | [H1 document](../../backend/auth-service/H1_SESSION_REVOCATION.md), session models and validation consumers | VERIFIED: implementation and test definitions | COMMITTED in `b39ab85`; deployment UNKNOWN |
| E05 | [H2 preview tests](../../backend/prediction-service/tests/test_alternate_entitlements.py) and centralized [entitlements](../../backend/prediction-service/src/services/entitlements.py) | VERIFIED: implementation and tests | COMMITTED in `e041bca`; deployment UNKNOWN |
| E06 | [Realtime policy](../../backend/notification-service/src/services/realtimePolicy.js), [integration tests](../../backend/notification-service/tests/realtimeEntitlements.integration.cjs) and [H2 document](../../backend/notification-service/H2_REALTIME_AUTHORIZATION.md) | VERIFIED: implementation and tests | COMMITTED in `a923101`; deployment UNKNOWN |
| E07 | [HTTP viewer](../../backend/prediction-service/src/middleware/auth.py) uses the authoritative introspected plan | VERIFIED: implementation | COMMITTED in `1ef19fc`; deployment UNKNOWN |
| E08 | [Subscription model](../../backend/auth-service/src/models/subscriptionModel.js), migrations 006-008 and [PostgreSQL grace tests](../../backend/auth-service/tests/paymentGrace.postgres.cjs) | VERIFIED: implementation and tests | COMMITTED in `a923101`; deployment UNKNOWN |
| E09 | [Compose](../../docker-compose.yml) and [loopback development override](../../docker-compose.dev-ports.yml) | VERIFIED: effective source declaration and Git change | Host-port isolation COMMITTED in `9721965`; Redis-auth additions COMMITTED LOCALLY in `e88bb5c`; runtime/deployment UNKNOWN |
| E10 | Redis startup validation, healthcheck and three client implementations | VERIFIED: source and local Git commit `e88bb5c93b4a11911ba9beecb9067089e72eecc3` | **COMMITTED LOCALLY**; deployment UNKNOWN, not verified; shared credentials, no per-service ACLs/TLS and provisioning/rotation work remain |
| E11 | Latest independent Redis review reported Match Jest 77/77, notification Jest 51/51, H1/H2 integration 77/77, Python Redis 19/19; eight isolated Redis scenarios passed | REPORTED: preceding review session; no execution transcript stored here | Local synthetic verification, not production certification; not rerun for documentation |
| E12 | Same review reported eight cross-language helper cases, 15 successful client authentications, denial of anonymous PING and disabled-auth healthcheck rejection | REPORTED: preceding review session | Node v24.11.1; disposable Redis/Python containers; exact image digests and durable artifacts not recorded here |
| E13 | [CI](../../.github/workflows/ci.yml), [weekly security scan](../../.github/workflows/security.yml), [PR checks](../../.github/workflows/pr-checks.yml) | VERIFIED: declared workflows | COMMITTED; recent execution outcomes and branch protection UNKNOWN |
| E14 | [RDS source](../../infrastructure/terraform/modules/rds/main.tf) declares encrypted/private storage, seven-day backup retention and deletion protection | VERIFIED: configuration | COMMITTED; applied state, restores and recovery objectives UNKNOWN |
| E15 | [Design master](../../frontend/design-system/MASTER.md), [CSS tokens](../../frontend/src/styles/globals.css) and [brand assets](../../frontend/public/brand/) | VERIFIED: files/source | COMMITTED; original approval and asset provenance incompletely established |
| E16 | [Historical audit](../PRODUCTION_READINESS_AUDIT.md) contains earlier findings and test claims | VERIFIED: report exists; its findings/results are REPORTED until reconciled | Historical, not a present verdict |
| E17 | Root agent guide describes monitoring directories not present in the inspected checkout and older framework/infrastructure choices | VERIFIED: documentation discrepancy | Actual production monitoring UNKNOWN |
| E18 | Production revision, environments, ingress, alerts, secret-manager integration, incident contacts and restore exercises | UNKNOWN | Owner/external operational evidence required |

## Redis implementation scope

Status update (2026-10-12): Redis authentication is COMMITTED LOCALLY in `e88bb5c93b4a11911ba9beecb9067089e72eecc3`, with exactly 19 files (12 modified and seven added). Before that commit, these were the reviewed modified/untracked files. Deployment remains UNKNOWN. Preserve this implementation independently from documentation work:

```text
.env.example
README.md
backend/match-service/.env.example
backend/match-service/src/config/redis.js
backend/match-service/src/config/redisAuth.js
backend/match-service/src/config/__tests__/redis.test.js
backend/match-service/src/config/__tests__/redisAuth.test.js
backend/notification-service/.env.example
backend/notification-service/src/config/redis.js
backend/notification-service/src/config/redisAuth.js
backend/notification-service/src/config/__tests__/redisAuth.test.js
backend/notification-service/src/config/__tests__/redisConfig.test.js
backend/prediction-service/.env.example
backend/prediction-service/src/config/redis_client.py
backend/prediction-service/src/config/settings.py
backend/prediction-service/src/services/prediction_service.py
backend/prediction-service/tests/test_redis_auth.py
docker-compose.dev-ports.yml
docker-compose.yml
```

Unrelated untracked `.claude/`, `frontend/AGENTS.md` and `frontend/CLAUDE.md` are excluded. File presence establishes neither historical agent usage nor authorization to stage those files.

## Evidence gaps and collection requirements

- Retain test reports with command, revision/working-tree identity, runtime/image versions, environment type, pass/fail/skip counts and sanitized artifacts. Previous session counts alone remain REPORTED here.
- Confirm the deployed revision and migration ledger per environment; obtain effective ingress/port configuration without recording secrets.
- Record webhook delivery health and enabled Stripe events, primary-database routing and representative load/query plans.
- Obtain restore-test evidence, RPO/RTO, on-call ownership, alert routing and incident procedures.
- Confirm product access policy, design approvals and historical release dates; do not reconstruct missing approval from commit messages.
- Original prompts and agent/tool usage remain UNKNOWN unless backed by retained records. Do not invent them from generated files.

## Update contract

Every new evidence entry records an ID, claim, classification, source/commit, collection date, collector, environment, limitations and artifact location. Links to sensitive artifacts must use an access-controlled system; this repository must not store credentials or user data. Redis's local commit is now recorded in E09/E10 and the control/history registers. E11/E12 remain REPORTED execution evidence; local commitment does not change deployment status or establish new runtime testing.
