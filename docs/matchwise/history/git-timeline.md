# MatchWise Git-supported development timeline

**Snapshot:** 2026-10-12; branch `feature/backend-compose-network-hardening`; baseline `e88bb5c93b4a11911ba9beecb9067089e72eecc3`.

## Evidence rules

**VERIFIED:** the dates and commit references below are Git metadata, with affected implementation files available in each commit. Dates describe repository changes, not production releases or deployments. Engineering lessons are present-day interpretations of that history, not claims about original intent. **REPORTED** review narratives remain separately labeled in the [security history](../security/implementation-history.md). **UNKNOWN:** original AI prompts, undocumented approvals/rationale, exact tool contributions and deployment dates. No such facts are invented here.

## Milestones

| Git-supported period | Commits and major changes | Technology evidence / engineering lesson |
|---|---|---|
| 2026-02-28 | `1449a3b` initial commit; `3735763` monorepo; `36d349a` auth; `0ba07b0` match/API integration; `d5e3c26` gateway | Node services, PostgreSQL, Redis and Nginx foundations. Lesson: record service contracts and trust boundaries alongside the initial architecture. |
| 2026-03-01 to 2026-03-03 | `044c867` Next.js 14/ESPN-style layout; `8f54d9f` initial homepage; `55382a0` match browsing; `e0ead5e` prediction detail; `7549ae5` auth UI | Earlier frontend direction is historical, not current design authority. Lesson: distinguish illustrative data from operational data and track shared state/API contracts. |
| 2026-03-03 to 2026-03-05 | `87ad5d2` Dockerfiles; `ecb88a9` Compose; `ed1c396` markets/ticket generator; `9ddc138` ticket UI | Containerized services and Python prediction flow. Lesson: local orchestration does not certify a production topology. |
| 2026-05-18 to 2026-06-03 | `313affb` pipeline foundation; `b7564e8` dependency-lock repairs; `3637705` Python tests; `c43eeb7` additional market analyzers | Workflow/test expansion. Lesson: inspect executable pipeline jobs and retained results, rather than infer current deployment capability from a historical CI/CD title. |
| 2026-06-11 | `c8def5e` DraftKings-style landing page and auth split | A documented earlier visual direction. Lesson: preserve design history while separating it from current governing policy. |
| 2026-09-01 | `d79ba27` market-terminal redesign; `b5e71d6` master-system polish; `a2530a1` component polish; `aedf91c` remaining master backlog | Semantic tokens and typography consolidation. Lesson: keep active components and design rules synchronized. |
| 2026-09-05 to 2026-09-09 | `5617c13` cookie-session rotation/revocation; `2da2654` backend dependency repairs; `41b0310` Next 16/React 19 upgrade; `cdffa24` internal authentication; `afb3315` HTTPS/Session Manager infrastructure | Identity, dependency and ingress changes. Lesson: verify compatibility and environment configuration independently of source changes. |
| 2026-09-14 | `0d1c012` readiness audit; `8095fd5` migrations/entitlements; `cbe9fd7` server entitlement/data corrections; `5d8dbcf` frontend data corrections; `41bdfc6` and `abd4fbd` Stripe backend/frontend | Truthful error/data behavior and billing. Lesson: access policy and data provenance are product requirements, not merely presentation decisions. |
| 2026-09-21 to 2026-10-04 | `2b9559d` match insights; `146d4ae` quota controls; `e8c0f96` rebrand; `288e108` brand/hero changes; `6a02fbf` reset/deletion; `a560411` landing accessibility/CTA corrections | MatchWise naming and experience evolution. Lesson: preserve stable technical identifiers while changing product identity. |
| 2026-10-06 | `088aed3` ticket odds calibration; `8ebbcc9` market-family diversity; `3466e05` correct model-derived price labeling | Prediction/ticket presentation corrections. Lesson: distinguish measured bookmaker prices, model-implied prices and illustrative examples. |
| 2026-10-11 | `b39ab8578e8d2db1ce826b29b91fa5513f30f870` H1; `e041bca4b1222f9267cd6b6024359edf7bbcd825` alternate HTTP previews | Authoritative session checks, bounded recovery/workloads and Free/VIP shaping. Lesson: exercise revocation, stale in-flight results and nested premium disclosure. |
| 2026-10-12 | `a923101` realtime entitlements/payment grace; `1ef19fc` authoritative HTTP plans; `9721965` Compose host-port hardening | Billing ordering/provenance and server-authoritative access. Lesson: document transaction boundaries, migration order and safe rollback. |
| 2026-10-12 | `d4a4a50550def7488119a03571eae8980987c0b5` Phase 1 documentation; `e88bb5c93b4a11911ba9beecb9067089e72eecc3` Redis authentication | COMMITTED LOCALLY. Lesson: independently review, preserve evidence and commit exact scopes. Deployment remains UNKNOWN. |

Current source references: [technology register](../architecture/technology-register.md), [design governance](../design/design-governance.md), [control register](../security/control-register.md) and [evidence register](../evidence-register.md). Use `git show <commit>` to inspect the actual historical changes; a commit message alone does not establish runtime success.

## Branches and missing history

VERIFIED local branch inventory includes billing, terminal redesign, prediction analysis, dependency security, production-readiness, realtime entitlement and Compose hardening branches. A separate Smart Picks worktree is recorded by Git; it was not inspected or changed. Branch names do not establish completed review, merge approval or deployment.

UNKNOWN historical evidence includes client/design approvals before the current owner decision, original prompts, rationale for service decomposition or provider selection, asset authorship/licensing, historical CI outcomes and exact release/deployment dates. Existing sprint documents attribute agent roles and completion, but such attribution is REPORTED unless supported by independent records. The current [owner design decision](../design/design-governance.md#owner-decision-primary-authority) must not be projected backward onto earlier commits.
