# H2 Phase 2: realtime authorization

Baseline: `e041bca4b1222f9267cd6b6024359edf7bbcd825`.

## Authoritative state and ordering

The trusted `/internal/session-status` endpoint retains its `active` boolean
array and adds a positionally aligned `plans` array. The same ownership-bound
query in the isolated session pool reads the committed user plan and latest
local Stripe subscription. VIP requires `users.plan = vip`, an `active` or
`trialing` subscription, and a future `current_period_end`, or an eligible
`past_due` subscription with a persisted, unexpired 72-hour retry deadline.
An explicit entitlement revocation denies both paths. Registration trials
never grant VIP. Missing subscriptions/periods, expired periods and other
statuses produce Free (valid retry grace may extend past period end). Invalid sessions return a null plan. Billing writes,
now enforce the approved retry policy; HTTP prediction shaping and curated free tickets are unchanged.

New protected operations dispatch a fresh authoritative check. Successful
decisions are not cached. Only operations awaiting dispatch share an entry;
session and entitlement callers share the same bounded scheduler. A validation
whose PostgreSQL statement snapshot starts after a downgrade transaction commits
sees that change, even if the JWT still claims VIP. Reads must use the primary,
not a lagging replica. Local state cannot precede receipt/commit of a Stripe
webhook; monitor delayed and failed webhook processing.

An operation whose validation snapshot precedes a simultaneous downgrade commit
may complete using its earlier VIP decision. A later operation cannot join that
dispatched request. This is the permitted in-flight consistency boundary, not
an instantaneous guarantee for all packets. Previously delivered data cannot be
recalled. Ordering every delivery against billing commit would require a shared
transactional fence/coordination protocol extending into billing; this phase
does not change billing workflows. Period expiration has the same outstanding
snapshot boundary. Subsequent queries evaluate expiration again.

## Payload policy and delivery

`realtimePolicy.js` classifies the one protected prediction event and the six
public match events. Unknown names are rejected. Public event-specific schemas
retain scalar identity/status facts and allowlisted score pairs; arbitrary
publisher fields and nested private context are stripped. Invalid required
fields are rejected. Redis `match:event` cannot disguise a protected prediction
as a public classification.

Authenticated Free callers receive only typed basic prediction facts and the
six HTTP market families (`one_x_two`/`1x2`, `over_under`, `btts`, `corners`,
`double_chance`, `clean_sheet`). Each family's probabilities have their own
allowlist. Reasoning, factors, detailed analysis, candidate comparisons, raw
context and unknown fields are excluded. Free envelopes report `limited: true`
and `plan: free`. VIP payloads are cloned without changing their shape; all
authorized detailed fields and 18 markets are preserved. No data is fabricated.
New legitimate free field shapes must be explicitly added to the allowlist.

All protected delivery helpers validate entitlement per recipient, recheck JWT
expiry/connection/room membership, and send volatile packets. REST publication
unions match, league and prediction room recipients, avoiding duplicate sends
and authorization queries within that publication. Independent publications
remain independent authorization operations, even for identical payloads.
Redis prediction messages retain their existing prediction-room destination.
Recovered rooms do not grant premium authorization; delivery checks current
state again. Anonymous sockets receive public match events only.

## Workload and rollout

Existing defaults remain: 100 tokens/batch, two notification requests in flight,
2,000 pending distinct entries, 500 ms queue wait and 1,500 ms request timeout,
with a combined ceiling of two seconds. Auth admission and its isolated database
pool/query timeouts are unchanged. Entitlement lookup adds an indexed lateral
lookup to the existing batched query, using
`subscriptions_user_id_created_at_idx`; it adds no separate per-recipient query.
Capacity-test that query with realistic subscription history and socket counts
before production rollout. Saturation/timeouts deny protected access; public
match delivery does not depend on auth availability.

Deploy the auth response extension before notification enforcement. Older auth
responses without plans continue to support session-only callers but cannot
authorize protected realtime subscriptions/delivery. Verify subscriptions
migrations, period values, webhook health, clocks and primary database routing.
Direct Redis publishing must be restricted: repository Compose exposes port
6379 without configuring Redis authentication. No infrastructure, secrets,
frontend or production prediction publishers are changed by this phase.

## Executable verification

### Payment-retry migration and ordering

Migrations apply in filename order and all three must be in place before the
new billing handlers process any webhook: `006_payment_retry_grace.sql` (grace
columns, fences, consistency constraint), then `007_billing_event_kind.sql`
(`billing_event_kind`, the kind of the last applied event) and then
`008_billing_plan_provenance.sql` (`billing_plan`, the plan billing last wrote
to `users.plan`). 007 and 008 add nullable columns with no default and no
rewrite. Existing past_due rows have no grace and remain Free; no backfill
grants retroactive access, and rows without a recorded kind or plan are treated
as ambiguous and fail closed. Then deploy auth before the secured notification
implementation.

Draining old webhook writers is mandatory, not advisory. The migration runner
executes when the first new task boots, so old tasks would otherwise keep
writing `subscriptions`/`users.plan` against the new schema. They do not
maintain the grace fences, the event kind, the plan provenance or the
revocation flag (an old writer changing `users.plan` is read as an external
downgrade and fails closed), and a delayed
old-writer `past_due` update can restore a canceled subscription's access for
the remainder of an open grace window. Stop (or stop routing webhooks to) every
old auth task before the new handlers receive traffic, and only then resume
delivery; Stripe retries failed deliveries.

Rollback: keep the added columns and constraints, and keep the new auth
handlers or leave webhook delivery paused. Do not return to older billing code
alongside the new writer. Never roll notification back to pre-H2 forwarding,
which disclosed premium predictions: if notification must be reverted, retain
the secured forwarding image or disable protected prediction forwarding first.
Redis exposure remains outside this change (port 6379 has no authentication).

The signed Stripe event creation time anchors first failure, conservatively
bounded by server time. Only a first-attempt renewal failure for a previously
authorized subscription can create grace. Missing first-attempt evidence,
missing ordering metadata, legacy past_due state, or missing period metadata
does not create a new window. Late delivery consumes elapsed time; it never
starts a fresh clock at receipt. This may deny grace if first failure was lost
or events arrive out of order. Reconcile such accounts using trusted billing
records rather than restarting grace.

User/subscription row locks serialize transitions inside the existing signed
webhook/idempotency transaction. Per-subscription event timestamps reject older
events, and equal-second nonterminal events are ignored, with one narrow
exception: Stripe emits `customer.subscription.updated(past_due)` and the first
`invoice.payment_failed` within the same second in either delivery order, so
that failure is admitted when, and only when, the last applied event was a
nonterminal past_due update (`billing_event_kind = 'updated'`) that left the
subscription past_due, eligible, unrevoked and without grace. Paid, terminal,
revoked, already-graced and kind-less (NULL) states never qualify, and the
failure must still pass every ordinary check (customer, renewal reason, first
attempt, invoice identity, not already paid). Confirmed matching paid-invoice
evidence can clear grace in the same second; terminal events win ties.
Repeated attempts preserve the original deadline.

Incomplete subscription updates. The current period end must be verifiable:
a positive integer on the subscription (older API versions) or on every
subscription item (current versions, where the earliest item end is used).
A missing, malformed or partly invalid value yields no period. An `active` or
`trialing` update without a verifiable period is not applied: it changes no
plan, status, grace or revocation flag, does not erase the stored period and
does not advance the ordering fence, so a later valid update still applies.
It is logged and acknowledged when a row already exists; when it would create
the first row, or confirms a paid invoice, it fails with a retryable error so
the event claim rolls back and Stripe redelivers. `past_due` and terminal
updates keep the stored period when theirs is unverifiable. An incomplete event
is never treated as an explicit downgrade.

Explicit downgrade versus automatic Free. `users.plan = 'free'` alone carries no
provenance, so the state machine records `subscriptions.billing_plan`, the plan
it last wrote. A Free plan with `billing_plan = 'free'` is an automatic outcome
(for example an `active` update whose valid period has already expired): it
sets no `entitlement_revoked`, realtime already denies VIP because the period is
not in the future, and a later valid, correctly ordered `active` or paid event
restores VIP. A `users.plan` that differs from what billing last wrote
(`billing_plan = 'vip'`, then Free) was changed by someone else and is an
explicit downgrade: it sets `entitlement_revoked` and no later Stripe event
undoes it. `billing_plan IS NULL` (rows from before migration 008 or written by
older writers) is ambiguous and keeps the fail-closed reading, a Free plan on a
live subscription is a downgrade. `setPlan(..., 'free')` always sets
`entitlement_revoked` directly, whatever `billing_plan` says. Operators who
downgrade with direct SQL should still set `entitlement_revoked = TRUE`: an
operator downgrade of an account that billing had already set to Free
automatically is indistinguishable from no change and a valid later payment
restores VIP. Cancellation and unpaid are terminal and are never reversed.
Grace expiry writes nothing, so it is neither a downgrade nor a revocation, and
a paid renewal afterwards restores VIP. Provenance is never read from JWT
claims. Signed
invoice.paid plus current subscription state clears grace; paid invoice IDs
cannot start grace again. Subscribe the Stripe webhook to invoice.paid.
Cancellation, unpaid and model-driven explicit downgrade fence restoration
on that subscription. A new authorized subscription is a new lifecycle.

Introspection checks database time on every new batch: the exact deadline is
Free without a job/webhook, even when users.plan still reads vip. In-flight
snapshot boundaries remain as documented.

#### OPEN HIGH-SEVERITY ISSUE: HTTP prediction entitlement outlives payment grace

This must be fixed before this work is merged or deployed. The realtime
entitlement fix does not resolve it.

HTTP prediction authorization still trusts the JWT `plan` claim, which is built
from `users.plan`. The baseline downgraded `users.plan` to Free on any
`customer.subscription.updated` whose status was not `trialing` or `active`, so
a past_due subscriber lost HTTP VIP analysis at their next token refresh. The H2
billing change deliberately keeps `users.plan = 'vip'` while a payment-retry
grace is open and never writes `users.plan` when the grace expires, because
expiry is enforced at read time without a webhook. This is a regression
compared with the baseline HTTP behavior:

- During the 72-hour grace, and after it expires, `users.plan` can remain VIP
  even though authoritative realtime entitlement has ended.
- Newly issued access tokens therefore still carry `plan: vip`, and can still
  grant VIP HTTP prediction analysis, until Stripe ends the subscription with a
  terminal event (canceled or unpaid) or a payment succeeds. That is
  determined by Stripe's retry schedule, not by the approved 72 hours.
- Verified against disposable PostgreSQL: after grace expiry with no webhook,
  `users.plan` stays `vip`, a freshly minted claim set is `plan: vip`, and a
  further past_due update does not change it.

A fix needs the HTTP path (token issue and refresh, or the entitlement it
trusts) to use the same authoritative subscription state as realtime, or to
demote `users.plan` when the grace expires. Do not treat the realtime
correction as covering HTTP.

Explicit administrative revocation must use `setPlan(client, userId, 'free')`
or an equivalent operation that also sets `entitlement_revoked = TRUE`. Writing
`users.plan = 'free'` alone is insufficient. When the account is already Free
(for example billing set it Free after an expired period) the write is
indistinguishable from no change, and a later valid payment restores VIP.

- Notification Jest suites, including `realtimePolicy.test.js`.
- `jest --runInBand --testMatch **/*.integration.cjs`: real HTTP/Socket.IO H1/H2
  tests with a synthetic database adapter. The H2 matrix is paced within the
  actual auth admission budget; overload is exercised separately.
- `node tests/realtimeExposureReproduction.cjs`: 16 synthetic REST/Redis profile
  checks plus public-label abuse. `--baseline` loads baseline source into memory
  and intentionally fails the identical disclosure assertions without checking
  out or changing repository files.
- Auth Jest and `node --test tests/session.test.cjs`.
- `node --test tests/realtimeEntitlements.postgres.cjs`: executes the actual
  query and migrations in disposable PostgreSQL, with no network/published ports.
  Requires Docker and an already available `postgres:16-alpine` image; removes
  only its uniquely named test container.

H1 integration fixtures now use valid public-event schemas and include the
authoritative plan in their synthetic query snapshots. Their security assertions
for revocation, stale validation, recovery, refresh and workload limits remain.
