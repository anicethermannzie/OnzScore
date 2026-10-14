# MatchWise development and security implementation history

**Snapshot:** 2026-10-12, HEAD `9721965c852a7b6c2421445b4cd4dd13718b1bb9`.

## Reading this history

The milestones below are **VERIFIED from Git history**. Dates are commit dates, not approved release or deployment dates. Commit subjects describe the recorded scope; detailed behavior is documented in the [control register](control-register.md). Product approvals, original prompts, tool usage and deployed revisions are UNKNOWN unless separately evidenced.

## Development milestones

| Date | Repository milestone | Representative commits |
|---|---|---|
| 2026-02-28 | Initial project, monorepo, authentication, match integration and gateway | `1449a3b`, `3735763`, `36d349a`, `0ba07b0`, `d5e3c26` |
| 2026-03-01 to 2026-03-05 | Next.js frontend flows, Dockerfiles, Compose, prediction and ticket foundations | `044c867`, `7549ae5`, `87ad5d2`, `ecb88a9`, `ed1c396` |
| 2026-05-18 to 2026-06-03 | CI pipeline foundations, CI repairs, Python tests and additional market analyzers | `313affb`, `3637705`, `c43eeb7` |
| 2026-09-01 | Terminal-style frontend redesign and design-system work | `d79ba27`, `b5e71d6` |
| 2026-09-05 to 2026-09-09 | Dependency upgrades, rotating cookie sessions, internal request authentication and HTTPS/Session Manager infrastructure | `5617c13`, `41b0310`, `2da2654`, `cdffa24`, `afb3315` |
| 2026-09-14 | Historical production audit, removal of fabricated data, plan restrictions and Stripe integration | `0d1c012`, `cbe9fd7`, `5d8dbcf`, `41bdfc6`, `abd4fbd` |
| 2026-09-21 to 2026-10-06 | Match insights, API quota conservation, rebrand, password reset/account deletion and ticket improvements | `2b9559d`, `146d4ae`, `e8c0f96`, `6a02fbf`, `8ebbcc9` |

## Security milestones

| Commit date | Change | Status and control references |
|---|---|---|
| 2026-10-11 | `b39ab8578e8d2db1ce826b29b91fa5513f30f870`: cross-service session revocation and bounded authentication workloads | COMMITTED; MW-H1-01 through MW-H1-03 |
| 2026-10-11 | `e041bca4b1222f9267cd6b6024359edf7bbcd825`: restrict alternate prediction analysis to entitled previews | COMMITTED; MW-H2-01 |
| 2026-10-12 | `a923101`: authoritative realtime entitlements and 72-hour payment-retry grace, including event-kind and plan-provenance corrections | COMMITTED; MW-H2-02 and MW-BILL-01 |
| 2026-10-12 | `1ef19fc`: authorize premium HTTP routes from authoritative session plan | COMMITTED; MW-H2-03 |
| 2026-10-12 | `9721965c852a7b6c2421445b4cd4dd13718b1bb9`: stop publishing database/internal service ports to host | COMMITTED; MW-NET-01 |
| 2026-10-12 (Redis status update) | `e88bb5c93b4a11911ba9beecb9067089e72eecc3`: Redis password authentication, strict startup validation and BOM-compatible clients | **COMMITTED LOCALLY**; MW-REDIS-01; deployment UNKNOWN |

Deployment status for every milestone remains UNKNOWN. Local branch names are organizational evidence, not release records. A separate frontend Smart Picks worktree exists; it was not inspected or modified in this documentation phase.

## Security review learning record

The following review sequence is **REPORTED from session history**, with current implementation corroborated by source. Intermediate changes were not necessarily separate commits; do not invent a commit for each correction.

1. H1 reviews identified missing cross-service session checks, socket expiry/recovery weaknesses, reuse of dispatched validation promises, refresh/reconnect loops and unbounded introspection. The committed H1 implementation incorporates authoritative checks, dispatch lifecycle separation, replay prevention, bounded recovery and workload limits.
2. H2 Phase 1 reviews confirmed premium analysis exposure through alternate HTTP routes. Allowlisted previews were added, followed by test corrections for event-loop ownership and genuine real-filter coverage.
3. H2 realtime work added recipient-specific shaping and authoritative subscription checks. Payment policy was subsequently clarified as a persisted 72-hour renewal grace. Independent probes exposed equal-timestamp and automatic-expiry compatibility problems; the final committed billing model includes event-kind/provenance fences and migrations 007/008.
4. Grace-aware realtime validation exposed a separate HTTP JWT-plan weakness. Commit `1ef19fc` changes HTTP prediction access to the authoritative plan. Earlier reports describing the JWT-only weakness must not be treated as the current implementation.
5. Redis reviews found newline-only passwords could produce unauthenticated startup. Startup checks were corrected. A later review found Node decoding stripped BOM bytes; both Node helpers now preserve them. The latest targeted review reported PASS for a scoped local commit. Status update: the implementation is now COMMITTED LOCALLY in `e88bb5c93b4a11911ba9beecb9067089e72eecc3`; deployment is not verified. Shared credentials, no per-service ACLs/TLS and provisioning/rotation work remain.

See the [evidence register](../evidence-register.md) for reported counts and their limitations. This phase did not re-execute security tests or inspect live deployments.

## Preservation and future updates

Keep [the September production audit](../../PRODUCTION_READINESS_AUDIT.md), [H1 notes](../../../backend/auth-service/H1_SESSION_REVOCATION.md) and [H2 notes](../../../backend/notification-service/H2_REALTIME_AUTHORIZATION.md) intact. Link superseding commits rather than overwriting historical findings. Some historical network/Redis statements describe pre-hardening behavior; current Compose and Git status must be consulted.

For each future milestone record the actual commit, affected control IDs, verification artifacts, approved product decisions and separately confirmed deployment date/environment. Redis's actual local commit is now recorded; deployment remains UNKNOWN until independently evidenced.
