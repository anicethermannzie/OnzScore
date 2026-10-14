# MatchWise prioritized security roadmap

**Snapshot:** 2026-10-12. This roadmap is **PLANNED** work derived from inspected implementation and evidence gaps, not an authorization to change code or production. Current controls are listed in the [control register](control-register.md); provenance is in the [evidence register](../evidence-register.md).

## Priority 0: establish release and deployment evidence

| Work | Reason / current evidence | Completion criteria | Approval |
|---|---|---|---|
| Record Redis release provenance and prepare deployment verification | VERIFIED: authentication is COMMITTED LOCALLY in `e88bb5c93b4a11911ba9beecb9067089e72eecc3`; prior test evidence remains REPORTED; deployment UNKNOWN | Local commit complete; retain its 19-file scope and review provenance. Deployment/rotation verification remains PLANNED under the network/secret runtime gate; no production approval is inferred. | Repository/release owner |
| Record environment/revision inventory | UNKNOWN: deployed revisions and effective configuration | Environment-specific image/revision, migration ledger, ingress/bindings and accountable owners recorded without secrets | Release/operations owner |
| Validate billing rollout | VERIFIED: migrations 006-008 and old-writer draining are required | Prove migration order, drain old writers, enable/verify invoice.paid, test webhook retry/reconciliation and rollback plan | Billing and release owners |
| Validate auth/consumer compatibility | VERIFIED: plan-aware consumers depend on compatible auth responses | Auth-first rollout, primary DB reads, trusted internal keys and fail-closed older/malformed responses verified | Security/release owners |
| Exercise the release security gate | VERIFIED test definitions; execution evidence partially REPORTED | Retained revision-specific H1/H2/Redis, frontend reconnect and disposable PostgreSQL reports; blockers resolved; exceptions explicitly recorded | Independent security reviewer |
| Validate network and secret runtime | Source isolation VERIFIED; deployment UNKNOWN | No unintended public DB ports; production overrides checked; Redis requires auth and rejects disabled-auth health; credential delivery/redaction checked | Operations/security owners |

Do not describe the application as production-approved based on local tests or commit existence. Keep protected traffic disabled if a safe compatible rollback is unavailable.

## Priority 1: close operational and assurance gaps before production approval

- **Capacity and resilience:** validate introspection batching, queue/deadline limits, admission and isolated pools under representative socket counts, subscription history and replica counts. Measure query plans, timeout rates and responsiveness of login/refresh/logout/reset; synthetic local timings are insufficient.
- **Backup/recovery:** verify applied RDS settings, encryption and retention; agree RPO/RTO and perform an isolated restore exercise. Repository backup declarations do not prove recoverability.
- **Observability/incident response:** establish redacted security/audit events, webhook health, denied/saturated introspection metrics, auth-failure alerts, on-call routing, incident ownership and response procedures. Prometheus/Grafana/AlertManager deployment is UNKNOWN.
- **Security requirements mapping:** build an evidence-backed ASVS 5.0/API Security Top 10/applicable NIST SP 800-63B control matrix, documenting applicability and exceptions. Do not claim standards compliance from this register.
- **Identity roadmap decisions:** confirm MFA, email-verification, account recovery, password policy and session/device-management requirements. No MFA/email-verification route was identified in inspected auth routes; approval is required before choosing product behavior.
- **Browser verification:** exercise real browser cookies/proxies, cross-tab refresh, logout cancellation, socket recovery and anonymous fallback in an isolated deployment; test adapters do not establish all browser behavior.
- **CI gate review:** confirm actual branch protections, review approvals, scan outcomes and artifact retention. Ensure coverage of authenticated Redis, real PostgreSQL billing tests and baseline-known failures; do not silently suppress unrelated failures.

### Explicit production verification gates

The following are **PLANNED acceptance requirements**, not claims that controls are implemented or verified. Actual production configuration and runtime outcomes remain **UNKNOWN** until environment-specific evidence is collected. Tests must use approved isolated environments and synthetic accounts/data; this documentation task does not authorize production testing. Evidence must identify the environment, revision, configuration version, collector, date and exact results without credentials, tokens or personal data.

#### PostgreSQL security

| Requirement | Independently verifiable acceptance criteria | Required evidence |
|---|---|---|
| Enforced authentication | Inspect effective authentication rules or managed-database equivalent; no unauthenticated/trust access for application connections. Valid authorized credentials work; missing and incorrect credentials are denied from every permitted application path. | Redacted effective rules/settings and isolated positive/negative connection-test results, including client origin and transport |
| Least-privilege roles | Application roles have only required schema/table/sequence permissions and no superuser, role-creation or database-creation privilege. Migration/admin roles are separate. Unauthorized operations are denied. | Role/grant inventory, documented permission rationale and negative privilege tests |
| Credential provisioning and rotation | Credentials are unique per environment, delivered through an approved protected mechanism, absent from code/logs/arguments, and accessible only to authorized identities. An isolated rotation exercise proves new credentials work and retired credentials fail after the defined cutover. | Redacted provisioning/access policy, rotation procedure, cutover/recovery record and authentication results |
| Protected connections | Document the deployment-specific connection threat model. Use TLS with appropriate certificate/hostname verification where required, or explicitly approved equivalent protection for the architecture. Verify effective transport and reject forbidden plaintext or invalid certificates where TLS is required. | Approved transport decision, redacted server/client configuration and transport/certificate negative-test results |
| Backups and recovery | Confirm applied retention, encryption and authorized backup access; restore an isolated backup and demonstrate agreed RPO/RTO with functional and integrity checks. | Effective backup/access settings, approved RPO/RTO and sanitized restore report |

#### HTTPS and production ingress

| Requirement | Independently verifiable acceptance criteria | Required evidence |
|---|---|---|
| Valid HTTPS and renewal | Each public hostname presents a valid matching certificate and approved TLS configuration. Renewal ownership, mechanism and alerts are documented; renewal is demonstrated in an appropriate isolated/staging environment or through retained managed-service evidence. | External TLS results, certificate metadata, renewal evidence and alert/owner record |
| HTTP redirection | Public HTTP entry points redirect to the intended HTTPS hostname without an attacker-controlled redirect destination. Check representative auth/API/frontend paths. | External request/response results with status and sanitized Location headers |
| Session cookies | Actual production-shaped responses set Secure, HttpOnly and the intended SameSite/path/domain attributes. Browser verification confirms cookies are not exposed to JavaScript or sent over HTTP, while approved flows work. | Redacted header/browser assertions and automated cookie tests; omit cookie values |
| Trusted proxies | Only approved proxy hops/addresses influence client identity, scheme and secure-cookie decisions. Spoofed forwarding headers from untrusted paths do not bypass those decisions or rate limits. | Effective ingress/application proxy configuration and isolated spoofed-header tests |
| Origins and CORS | Approved origins are explicit; credentialed responses do not use wildcard origins. Unapproved origins and relevant cross-origin state-changing requests are denied according to the documented policy. | Origin inventory, effective CORS/CSRF settings and browser/preflight/negative-request results |
| Production configuration | Audit effective settings: development/debug modes, development origins, optional development port overlays and insecure cookie settings are absent; any deliberate exception has documented approval. | Redacted configuration comparison and independent external reachability/smoke-test report |

External verification must identify the tested hostname/environment and deployed revision. Terraform declarations or local Compose results alone do not satisfy these ingress gates.

#### Password-reset security

| Requirement | Independently verifiable acceptance criteria | Required evidence |
|---|---|---|
| Email delivery | A synthetic account receives the reset message through the intended environment-specific mail flow. The link uses the approved HTTPS origin and contains no credential in retained evidence. | Redacted delivery/provider result and synthetic end-to-end integration report |
| Token expiration and single use | Tests reject malformed, unknown and expired tokens, including the expiration boundary. A consumed token cannot be reused; concurrent consumption permits at most one successful reset. Outstanding-token invalidation follows the documented policy. | Automated negative, boundary and concurrency tests with exact results |
| Enumeration resistance | Existing/nonexistent accounts receive equivalent public status/body behavior; delivery/storage failures do not reveal account existence. Assess timing differences under a documented method and disposition material discrepancies. | Synthetic response comparisons, timing methodology/results and failure-injection tests |
| Safe failures and retries | Inject mail, storage, password-write and revocation failures. No raw token or secret is logged; completion is not reported before required state changes finish. Retries preserve single-use behavior and do not silently leave old sessions authorized. | Automated failure/retry results and a documented recovery/reconciliation procedure |
| Cross-service invalidation | After successful reset, prior access/refresh credentials cannot authorize protected HTTP predictions, refresh or socket subscriptions/delivery. Exercise existing sockets and recovery; a new legitimate login works. | Real-service integration evidence with synthetic accounts, including H1 negative assertions and documented in-flight boundaries |

Keep [reset-controller tests](../../../backend/auth-service/tests/passwordResetController.test.js), [reset-token tests](../../../backend/auth-service/tests/passwordResetModel.test.js) and [H1 integration tests](../../../backend/notification-service/tests/sessionRevocation.integration.cjs) as source references, not proof these gates passed. Retain actual execution evidence for release approval.

#### MFA: OWNER DECISION

Whether MFA is required, for whom, and which factors/recovery policy are supported remains an **OWNER DECISION**. Do not describe MFA as implemented or verified without source and execution evidence. If implemented, release acceptance requires documented enrollment/factor verification, recovery and factor replacement, enforcement across login/refresh/sensitive operations, and automated/integration tests for bypass, replay, unenrolled callers and recovery abuse. Retain the approved requirement, threat model, implementation references, negative-test results and independent review disposition. Recovery must not silently bypass the approved assurance policy.

Acceptance requires a named owner, sanitized evidence, resolved blocking findings and an approved rollout/rollback plan for each work item. Priority indicates recommended sequencing, not a newly assessed vulnerability severity.

## Priority 2: strengthen isolation and long-term maintainability

- Plan per-service Redis ACL users and TLS according to the deployment threat model; current shared credentials do not isolate a compromised participating service.
- Move production credential provisioning/rotation to an approved secrets-management process; document container/host access limitations and emergency rotation.
- Evaluate finer service-network isolation and least-privilege container/runtime policies without unnecessarily disrupting internal dependencies.
- Review availability requirements: Terraform declares single-AZ RDS; choose resilience changes against approved business targets rather than assuming Multi-AZ is mandatory.
- Reconcile stale architecture/design/agent documentation with actual code. Preserve historical records and link superseding evidence.
- Confirm data retention, privacy obligations and log access controls with the owner; do not invent legal or product policy.

## Ongoing maintenance

Proposed cadence requires owner approval:

| Trigger / cadence | Required activity | Evidence to retain |
|---|---|---|
| Every security-sensitive change | Focused negative/concurrency tests and independent review; verify scope and secrets | Revision, diff manifest, test command/results and review disposition |
| Every release | Compatibility, migration, network, secret and rollback checklist | Approved release record and environment smoke tests |
| Monthly or on dependency advisories | Dependency/image review and remediation prioritization | Scan versions/results, exceptions and upgrade validation |
| Quarterly or after material architecture change | Threat-model/control-register review, rotation and recovery exercises | Owners, decisions, sanitized exercise results and follow-up actions |
| After an incident | Revoke/contain safely, review root cause and add regression coverage | Incident timeline, remediation evidence and updated runbooks |

## Handoff and evidence ownership

The product owner must identify accountable security, billing, release and operations owners, confirm access/grace policy, and approve RPO/RTO and incident contacts. These assignments are UNKNOWN at this snapshot. Keep operational evidence outside public documentation when access-controlled details are needed.

Update this roadmap when a task has executable evidence and an approved disposition. Keep implementation status, evidence classification and deployment status separate; a planned task is not an implemented control.
