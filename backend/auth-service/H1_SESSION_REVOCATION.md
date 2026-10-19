# H1: session revocation across services

The auth service remains the authority for sessions. Prediction and notification
send signed access tokens to `POST /internal/session-status` with a JSON `tokens`
array (1–100 entries). Auth verifies HS256 signatures and required identity,
session, and expiry claims before one parameterized PostgreSQL query. Each result
also requires a live user, matching session ownership, a non-revoked session, and
a future database expiration. Invalid credentials return `false`; database
failures return a generic 503. Successful decisions are not cached.

This route is deliberately outside the public client-IP limiter because service
requests share an IP. It now requires the existing `X-Internal-Api-Key` service
credential before parsing, plus separate aggregate admission controls. Signed
access tokens still establish the user/session claims; forwarding headers never
establish service trust. It is not routed by Nginx or the Next.js auth allowlist.
Compose's direct auth port remains reachable, but introspection without the key
is rejected. Keep the service network restricted and provision the same generated
key in auth, notification and prediction; no production secrets were changed.

## Consumer behavior

- Set `AUTH_SERVICE_URL` to the trusted auth-service origin in both consumers.
  Docker Compose supplies `http://auth-service:3001`; local defaults use port 3001.
- Prediction verifies JWTs locally, then introspects before running the handler.
  Invalid sessions return 401; unavailable or malformed validation returns 503.
  Requests without authentication retain the existing public/free behavior.
- Notification validates handshake/recovery, protected subscriptions, and each
  protected delivery. Checks awaiting dispatch coalesce by token and batch into
  one query per 100 distinct tokens. Dispatch synchronously detaches the pending
  batch before sending requests. New operations never reuse dispatched promises;
  completion only resolves that batch's promises, without altering later batches.
  There is no completed-decision cache.
- Authenticated sockets have a JWT-expiration timer. Staggered checks within the
  five-second window validate idle connections. Auth failures remove their rooms.
  Idle disconnection ordinarily occurs within five seconds plus the two-second
  validation timeout. Protected sends/subscriptions check immediately rather
  than waiting for the sweep.
- Recovery uses `skipMiddlewares: false`. Anonymous recovery removes restored
  prediction rooms. Protected packets are volatile and cannot enter the replay
  buffer, because Socket.IO can restore packets before middleware completes.
  Clients should refresh the current prediction over HTTP after reconnecting;
  a prediction update may be dropped under transport backpressure.
- Prediction events sent through match/league helpers are also authenticated.
  Ordinary public match events remain available anonymously. This change does
  not add VIP checks or change plan entitlements (H2 remains separate).

## Frontend reauthentication after JWT expiration

The frontend keeps one Socket.IO instance and its existing event handlers.
Server authentication disconnection or authentication rejection triggers the
existing `authApi.refreshToken()` single-flight HTTP flow, including its browser
refresh lock and HttpOnly cookie. Access tokens remain in memory. Token changes
update the mounted socket's handshake credentials and reconnect it.

At most three recovery attempts are allowed across short-lived connections.
Each attempt shares the existing single-flight HTTP refresh and waits before
reconnecting: 500–750 ms, 1,000–1,500 ms, then 2,000–3,000 ms. Positive jitter
and exponential backoff prevent rapid refresh/reconnect cycles. Token publication
cannot bypass an outstanding backoff, including publication by an HTTP refresh.
A successful handshake does not replenish the budget. Thirty seconds of
uninterrupted authenticated connection, or explicitly published authentication
(for example a new login), resets it. HTTP refresh publication preserves the
budget and cannot restart an exhausted anonymous socket. HTTP credentials may
continue rotating while the socket remains anonymous; this client scheduling
metadata never establishes authorization, which stays server-side.
Failed refresh or exhausted recovery clears authentication and reconnects
anonymously, restoring public match/league subscriptions only. Logout cancels
backoff and stability timers and fences outstanding refresh continuations.
Transport reconnection retains its existing five-attempt cap. Explicit logout
clears token state and disconnects the socket. Token-version fencing prevents a
delayed refresh response or auth-store continuation from reviving old credentials.

Subscription intent is reference-counted per room. Disconnected subscription
packets are not buffered; full reconnection restores each desired subscription
once. Successful Socket.IO recovery preserves existing subscriptions and applies
offline additions/removals. The legacy frontend `fixtureId` subscription payload
is normalized to the server's `matchId` field. All protected authentication,
subscription, expiry, session validation, and recovery checks remain server-side.

Validation on October 11, 2026:

- Cross-service H1 suite: 29 tests passed, including nine actual frontend-runtime
  integration cases and all existing revocation/stale-validation regressions.
- Frontend Vitest: 3 files, 30 tests passed. The sandbox's esbuild parent-directory
  access restriction required running this existing command outside the sandbox.
- Frontend auth Node suite: 4 tests passed; frontend typecheck passed.
- Existing notification Jest: 4 suites, 20 tests passed; its unchanged script
  reports three Redis handles and uses `--forceExit`.
- Changed frontend files and the integration test passed ESLint;
  `git diff --check` passed.

Integration fixtures use real loopback HTTP and Socket.IO servers with synthetic
database state. A test-only Axios adapter models browser cookie transport and
rotation; no refresh cookie is exposed by application JavaScript. Browser-specific
cookie/proxy behavior and cross-tab browser locks still require deployment-level
verification. The aggregate auth-workload finding is addressed by the admission,
queue, concurrency and database controls documented below; production capacity
validation remains required.

The consistency boundary is the authoritative PostgreSQL read. A validation
request dispatched after revocation commits must read revoked state; a later
operation cannot borrow an earlier request's positive result. Requests whose
database read precedes a concurrent revocation commit can still return true,
including when their responses arrive after revocation. JWT and local socket
invalidation are checked again before delivery, but they do not detect a remote
commit that has not been observed. Already delivered data cannot be retracted.

Strict ordering of every delivery against revocation acknowledgment would require
additional coordination: for example, a per-session authorization barrier shared
by revocation and delivery, with revocation acknowledgment waiting for earlier
authorized operations to finish. Repeating introspection or adding an unacknowledged
pub/sub signal cannot provide that guarantee. This targeted fix removes stale
promise reuse; it does not introduce a distributed delivery barrier. Production
auth-network reachability and latency still need deployment verification; outages
intentionally deny authenticated requests.

## Delayed-validation race regression

The isolated Socket.IO suite holds a positive authoritative snapshot, completes
real HTTP logout, and starts a new delivery, subscription, or connection while
the old response remains outstanding. Each new operation must independently
query auth and be denied before the old response is released. Lifecycle tests
also cover pre-dispatch sharing, post-dispatch separation, overlapping batches
completing out of order, and concurrent protected fanout retaining one query.

Race-fix validation on October 10, 2026:

- Before the code fix, the four focused lifecycle/delayed-response regressions
  failed against the old implementation (15 existing tests skipped).
- After the fix, all four focused regressions passed. The complete H1 suite,
  including concurrent protected fanout, passed all 20 tests and exited cleanly.
- The independent review's synthetic packet reproduction delivered one packet
  with one auth request before the fix. Re-running it against the fixed source
  delivered zero packets, made two auth requests, and disconnected the socket.
- Existing notification Jest: 4 suites, 20 tests passed (exit 0); its unchanged
  test script still reports three Redis handles and uses `--forceExit`.
- ESLint for the changed validation service and integration test passed;
  `git diff --check` passed.

## Regression commands

Use already installed dependencies. Do not load production `.env` files for tests.

```text
cd backend/auth-service
node node_modules/jest/bin/jest.js --runInBand
node --test tests/session.test.cjs

cd ../notification-service
npm test -- --runInBand
npm run test:h1
```

The cross-service suite requires auth-service and frontend dependencies as well
as notification dependencies. CI runs it in the job where all are installed.
It starts real loopback auth HTTP and Socket.IO servers with synthetic database
state and uses real logout, reset, deletion, login, and refresh handlers. It
does not send mail, call Stripe, or use production data.

For Python, run `python -m unittest tests.test_session_revocation -v` from the
prediction directory. It needs the application dependencies but no pytest.
Tests use an isolated HTTP transport and real prediction routes. Pytest also
discovers this unittest suite when the development dependencies are available.

`tests/sessionDatabase.integration.cjs` additionally runs the actual session
model and migrations against a disposable PostgreSQL database. It requires
`H1_TEST_PG_PORT` and `H1_TEST_PG_PASSWORD`, connects only to localhost and the
explicit `matchwise_h1` database, and must never target an existing database.
Run `node --test tests/sessionDatabase.integration.cjs`, then remove the
disposable cluster. The test checks actual SQL, logout, expiry, account deletion,
account-wide revocation, rotation, and consumed-token replay.

## Validation recorded on October 10, 2026

- Auth Jest: 8 suites, 70 tests passed.
- Notification Jest: 4 suites, 20 tests passed.
- Match Jest: 7 suites, 58 tests passed.
- Cross-service auth/Socket.IO H1 suite: 1 suite, 15 tests passed.
- Existing refresh/cookie Node suite: 6 tests passed.
- Actual PostgreSQL 16 disposable-cluster suite: 6 tests passed; cluster removed.
- Python H1 unittest suite: 12 tests passed in the existing prediction image,
  with networking disabled and source/test mounts read-only.
- Auth and notification source/test ESLint checks passed; `git diff --check`
  passed.

The local Python interpreter and existing prediction image do not have pytest,
so the complete historical Python pytest suite was not run. No packages were
installed. The existing notification/match Jest suites retain Redis handles;
their existing npm test scripts use `--forceExit`. The new H1 integration suite
exits cleanly without it. These unrelated test teardown issues were not changed.

## File manifest

- `.github/workflows/ci.yml`
- `docker-compose.yml`
- `backend/auth-service/src/app.js`
- `backend/auth-service/src/models/sessionModel.js`
- `backend/auth-service/src/routes/sessionStatusRoutes.js`
- `backend/auth-service/tests/sessionStatus.test.js`
- `backend/auth-service/tests/sessionDatabase.integration.cjs`
- `backend/auth-service/H1_SESSION_REVOCATION.md`
- `backend/notification-service/.env.example`
- `backend/notification-service/package.json`
- `backend/notification-service/src/app.js`
- `backend/notification-service/src/controllers/notificationController.js`
- `backend/notification-service/src/services/sessionValidation.js`
- `backend/notification-service/src/services/socketService.js`
- `backend/notification-service/tests/jwt.test.js`
- `backend/notification-service/tests/sessionRevocation.integration.cjs`
- `backend/prediction-service/.env.example`
- `backend/prediction-service/src/config/settings.py`
- `backend/prediction-service/src/main.py`
- `backend/prediction-service/src/middleware/auth.py`
- `backend/prediction-service/src/services/session_validation.py`
- `backend/prediction-service/tests/test_session_revocation.py`
- `frontend/src/lib/authTokens.ts`
- `frontend/src/lib/api.ts`
- `frontend/src/lib/socket.ts`
- `frontend/src/lib/socket.test.ts`
- `frontend/src/stores/authStore.ts`
- `frontend/tests/auth.test.cjs`
- `backend/auth-service/.env.example`
- `backend/auth-service/src/config/database.js`
- `backend/auth-service/src/config/sessionValidation.js`
- `backend/auth-service/src/middleware/internalAuth.js`
- `backend/auth-service/src/middleware/sessionAdmission.js`
- `backend/auth-service/tests/sessionAdmission.test.js`
- `backend/auth-service/tests/sessionPool.test.js`
- `backend/notification-service/tests/sessionValidationLoad.test.js`
- `backend/auth-service/tests/session.test.cjs`

## Authentication workload bounds (October 11, 2026)

Notification keeps one bounded validator per process. At most two requests are
in flight, each with up to 100 tokens. Up to 2,000 distinct token entries await
dispatch. Only pending entries share promises; a new operation never attaches to
an already-dispatched result. Excess queue entries resolve false immediately;
entries waiting too long expire false without being sent. A single expiry timer
bounds waiting without allocating a timer for every token. No successful session
decision is cached. `stats()` exposes counts only, never credentials.

| Environment setting | Default | Purpose |
| --- | --- | --- |
| `SESSION_VALIDATION_CONCURRENCY` | 2 | Notification requests in flight |
| `SESSION_VALIDATION_MAX_PENDING` | 2000 | Pending distinct token entries |
| `SESSION_VALIDATION_QUEUE_TIMEOUT_MS` | 500 | Maximum queue wait |
| `SESSION_VALIDATION_REQUEST_TIMEOUT_MS` | 1500 | HTTP request/body deadline |
| `SESSION_STATUS_MAX_CONCURRENT` | 2 | Auth admission and dedicated pool size |
| `SESSION_STATUS_RATE_PER_SECOND` | 20 | Trusted aggregate request rate |
| `SESSION_STATUS_BURST` | 40 | Trusted request burst allowance |
| `SESSION_STATUS_BODY_TIMEOUT_MS` | 250 | Authenticated request body deadline |
| `SESSION_STATUS_CONNECTION_TIMEOUT_MS` | 250 | Dedicated pool acquisition deadline |
| `SESSION_STATUS_QUERY_TIMEOUT_MS` | 750 | PostgreSQL statement deadline |

Notification configuration rejects queue + request budgets above 2,000 ms.
With the defaults, protected authorization waits at most 500 + 1,500 ms, subject
to event-loop scheduling. Queue overload and network errors fail closed. The
server distinguishes unauthorized service credentials (401), exhausted rate
credits (429), concurrent admission overload (503), incomplete bodies (408), and
misconfiguration/database failures (503), using generic errors. Busy responses
include `Retry-After: 1`; notification does not retry or accept stale results.

Service authentication reuses `INTERNAL_API_KEY`, with a fixed-length digest and
constant-time comparison. Missing, short and obvious placeholder server values
fail closed. Generate at least 32 random bytes, provision through environment
secret management, and use the same key for both consumers and auth. Compose
passes its existing root key to the three services. No key is logged or sent to
the frontend. Signing a user JWT or spoofing forwarding headers cannot replace it.

Admission runs before JSON/JWT work. Auth's token bucket is aggregate per process,
not keyed by spoofable IP headers, and is separate from public login limits.
There is no server-side admission queue. A disconnected caller does not release
an admission slot while its database work remains outstanding. Statement timeout
runs in PostgreSQL itself, so cancelling an upstream fetch cannot leave unbounded
queries. The client-side query deadline is statement timeout + 250 ms.

Introspection uses its own two-connection pool; critical auth operations retain
the existing ten-connection pool. Budget twelve PostgreSQL connections per auth
process at defaults, multiplied by replicas. The main pool's existing two-second
connection acquisition timeout remains unchanged. Tune query/connection deadlines
below the consumer HTTP budget, allowing headroom for parsing and JWT verification.

A 250 ms scheduler spreads initial checks and subsequent 4,5004,750 ms deadlines
per socket. Each socket has at most one periodic check outstanding. Rounding to
the next tick retains the maximum five-second scheduling window and default
seven-second idle invalidation budget. Protected delivery/subscription checks
still happen immediately through the bounded validator. JWT expiry timers,
server recovery authentication and volatile protected packets are unchanged.

### Workload evidence

- Before: 1,001 synthetic tokens produced 11 requests simultaneously.
- After: 1,001 tokens retained 11 batches, with peak concurrency 2 and all allowed,
  completing in 100 ms in the recorded isolated mocked-transport run.
- Saturation fixture: one active request and two pending entries; the excess entry
  failed immediately and both queued entries expired without extra requests.
- Loopback auth fixture: login, refresh, logout and reset completed in 176 ms
  while two introspection requests were held; revocation remained effective.
- Disposable PostgreSQL 16: two `pg_sleep(5)` statements were terminated by the
  750 ms server deadline; critical session operations took 17 ms. Pool-acquisition
  timeout and ordinary session/rotation/revocation behavior are also tested.

These measurements demonstrate bounds and isolation, not production capacity.
Timeouts and saturation intentionally disconnect authenticated sockets, whose
client can fall back to public access; overload can therefore interrupt legitimate
protected notifications. Protected packets remain volatile and may be dropped.
Tune limits with representative socket counts, prediction rates, JWT sizes,
replica counts and database latency. Observe queue expiry/saturation, admission
rejections and critical-auth latency. The service key and HTTP transport assume a
trusted service network; restrict direct ports and use encrypted transport where
that trust boundary requires it. A compromised trusted service can consume its
admission budget. CPU and database capacity are still shared at the host level.
Distributed quotas or per-service credentials are not added in this scoped fix.

### Files changed for the workload finding

- `docker-compose.yml`
- `backend/auth-service/.env.example`
- `backend/auth-service/src/app.js`
- `backend/auth-service/src/config/database.js`
- `backend/auth-service/src/config/sessionValidation.js`
- `backend/auth-service/src/middleware/internalAuth.js`
- `backend/auth-service/src/middleware/sessionAdmission.js`
- `backend/auth-service/src/models/sessionModel.js`
- `backend/auth-service/src/routes/sessionStatusRoutes.js`
- `backend/auth-service/tests/sessionAdmission.test.js`
- `backend/auth-service/tests/sessionPool.test.js`
- `backend/auth-service/tests/sessionStatus.test.js`
- `backend/auth-service/tests/sessionDatabase.integration.cjs`
- `backend/auth-service/tests/session.test.cjs`
- `backend/auth-service/H1_SESSION_REVOCATION.md`
- `backend/notification-service/.env.example`
- `backend/notification-service/src/services/sessionValidation.js`
- `backend/notification-service/src/services/socketService.js`
- `backend/notification-service/tests/sessionValidationLoad.test.js`
- `backend/notification-service/tests/sessionRevocation.integration.cjs`
- `backend/prediction-service/.env.example`
- `backend/prediction-service/src/config/settings.py`
- `backend/prediction-service/src/services/session_validation.py`
- `backend/prediction-service/tests/test_session_revocation.py`

Final workload-fix verification: auth Jest 10 suites/76 tests; notification Jest
5 suites/24 tests; cross-service H1 1 suite/30 tests; Python H1 13 tests; disposable
PostgreSQL 7 tests; refresh/cookie Node suite 6 tests, all passed. Auth and
notification source/test ESLint and `git diff --check` passed. Disposable database
containers were removed and their absence verified. The existing notification
Redis teardown handles remain unchanged; its npm script uses `--forceExit`.

## Final refresh/reconnect loop correction (October 11, 2026)

The previous handshake-success reset allowed protected subscription failures to
restart recovery indefinitely. The retry budget now survives short-lived
handshakes and HTTP access-token rotation. Each attempt obtains or joins the
existing HTTP refresh immediately, then reconnects only after its jittered
backoff and refresh have both completed. This preserves single-flight sharing
with concurrent HTTP requests while spacing subsequent loop-triggered refreshes.
Failure of the refresh itself falls back immediately; there is no refresh-cookie
access from application JavaScript.

Connection stability uses a cancellable 30-second timer. Disconnection cancels
that timer; logout and explicit authentication invalidate older recovery
generations. HTTP publication carries a scheduling-only `refresh` marker, so
even a later successful HTTP refresh cannot re-open exhausted socket recovery.
The marker never replaces server JWT/session authorization. Pending recovery is
cancelled on logout; already dispatched HTTP requests remain fenced by the
existing token-version check. Concurrent failures share one recovery, including
an authentication rejection arriving during completion of an earlier attempt.

Executable evidence:

- Before the correction, the new loopback regression failed against the old
  implementation: consecutive refresh requests were only 48 ms apart. The
  independent review previously observed five authenticated connections, four
  refresh requests and nine introspection requests in 150 ms.
- After: four authenticated connections, three socket recovery refresh requests
  and eight introspection requests, followed by anonymous public delivery. The
  final isolated run took 4,621 ms; refresh gaps were 545 ms and 1,082 ms. A later
  explicit HTTP refresh succeeded without reconnecting the anonymous socket.
- Complete H1 integration: 31/31 passed, including stale-validation, revocation,
  JWT expiry, recovery, refresh rotation and workload regressions.
- Frontend Vitest: four files, 44/44 passed, including 14 recovery tests using
  controlled clocks for jitter bounds, stability reset, cancellation, concurrent
  failures and HTTP refresh after exhaustion. Frontend auth Node: 4/4 passed.
- Auth Jest: 76/76; notification Jest: 24/24; refresh/cookie Node: 6/6;
  Python H1 unittest: 13/13; disposable PostgreSQL: 7/7 passed.
- Frontend typecheck, scoped frontend/integration ESLint and diff checks passed.
  An initial test-variable lint violation was corrected. No packages were
  installed and no production endpoints were exercised.

The three-attempt policy intentionally leaves protected realtime subscriptions
disabled after exhaustion until explicit authentication or a new client
lifecycle. Anonymous match/league subscriptions remain. Browser timer throttling
can extend recovery delays; the policy does not guarantee reconnect timing under
transport failure. Browser cookie/proxy and cross-tab behavior still need
deployment verification. Existing notification Redis teardown handles and the
authoritative-read revocation consistency boundary remain unchanged.
