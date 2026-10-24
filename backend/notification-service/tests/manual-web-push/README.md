# Isolated manual Web Push fixtures - Phase 6L

Preparation and offline tests only. This phase does NOT authorize a server, browser,
real terminal session, credentials, DNS/TLS probing, enrollment or notifications.
Browser execution requires separate explicit owner authorization.

## Implemented scope

The coordinator supports local pairing and authenticated session closure only.
`coordinator.js` binds only to numeric `127.0.0.1` on an ephemeral port after an
explicit future `start('ALLOW_LOOPBACK_COORDINATOR_FOUNDATION')` call. Importing
modules or creating factories starts no listener, terminal input or provider work.

`enrollment.html` is now a pairing-only page using external same-origin `pairing.js`.
It contains no inline enrollment code, notification permission, service-worker
registration, push subscription, handoff or delivery operation.
The existing standalone service-worker asset is inert unless separately registered;
the pairing page never registers it. No operational CLI or automatic startup is added.

## Two-stage pairing protocol

1. The owner opens only the separately approved dedicated loopback origin in a fresh,
   owner-controlled browser profile. Pairing begins only on a deliberate button click.
2. The page creates a 256-bit request-continuity nonce in a JavaScript closure.
   `POST /pair/challenge` accepts exactly `{"requestId":"<64 lowercase hex>"}`.
   It reserves the session's only challenge and returns only a 16-hex non-secret label.
   This grants no capability, enrollment permission, or delivery permission.
3. The page displays the exact origin and label. It submits its label and private
   request-continuity nonce to `POST /pair` and waits. The nonce is not an operation
   capability; it prevents another page/request knowing the public label from
   substituting itself as the waiting recipient. It is never displayed or persisted.
4. Only this matching waiter invokes the injected owner approval callback. The
   terminal interface displays the same non-secret origin and label. The owner
   compares BOTH with the visible browser page and types exactly:
   `APPROVE <label> <exact-origin>` followed by Enter. If they differ, do not approve.
5. Challenge expiry is 30 seconds from stage A, including time before stage B.
   Only boolean true approval before that deadline returns a fresh 256-bit capability
   to the reserved waiting HTTP response. Nothing else can retrieve it or poll status.
6. The page holds that capability in a closure only. It authorizes exactly one
   `POST /close`, empty JSON body, `X-Onz-Capability` header. The close button is
   separate and explicit; pairing never automatically closes, enrolls or sends.
   The capability is consumed synchronously before closure; replay is rejected.

There is no pairing retry, second challenge, second waiter, renewal or fallback.
Wrong schema, proof, label or origin is rejected without disclosing selection data.
Duplicate requests cannot steal the legitimate waiter's response. Expiry, failed
approval, waiting-response disconnect and shutdown invalidate pending approval.
Late callback completion cannot revive the session. Invalid close attempts do not
consume the legitimate holder's capability. No capabilities appear in URLs, static
assets, terminal output, logs, browser storage, global variables or the DOM.

## Explicit terminal integration (future execution only)

A future separately approved harness may compose the factories as follows:

```js
const {createCoordinator} = require('./coordinator');
const {createTerminalApproval} = require('./terminal-approval');
const approvePair = createTerminalApproval();
const coordinator = createCoordinator({approvePair});
// No start() call or browser execution is authorized in Phase 6L.
// Before approvePair.dispose(), install successor 'error' handlers on BOTH
// terminal streams. Keep those handlers while the streams can still emit errors.
```

The coordinator still rejects a missing approval callback; it never defaults to
approval. The terminal adapter requires TTY input/output and an unoccupied input
stream, and accepts only its first approval context. EOF, blank or mismatched input,
cancellation, SIGINT/SIGTERM while prompting, errors, session abort, non-TTY input,
more than 256 input bytes, or a maximum 30-second prompt timeout deny approval.
Settlement removes request data/end/close, interrupt and abort listeners, clears
the prompt timer, restores paused input when appropriate and releases buffered input.
The adapter retains its input/output error handlers after settlement to contain
repeated or delayed errors. Before calling `dispose()`, the caller must attach
successor error handlers to BOTH terminal streams. An unsafe handoff throws
`TERMINAL_ERROR_OWNER_REQUIRED` without cancelling a pending request. A safe,
idempotent disposal cancels pending approval and removes only the adapter's error
handlers. The caller owns subsequent errors; removing successor handlers while
streams can still emit errors is unsafe. Disposal before use prevents approval.
It never echoes supplied input itself or prints exceptions, nonces or capabilities.
Use only the indicated confirmation; never paste credentials into the prompt.
Terminal echo and process memory are not secure secret-erasure mechanisms.

## HTTP boundary and disabled functionality

The origin comes from the actual numeric bound address, never from request input.
Requests require exact Host; POST also requires exact Origin, same-origin fetch
metadata, exact application/json and strict per-route schemas. Missing or duplicate
headers, compression, oversized input and cross-origin requests fail closed. No CORS.
Literal public assets only: GET `/`, `/pairing.js`, `/service-worker.js`.
No terminal scripts, coordinator modules, tests, README, paths from URL input,
credentials or directory listings are served. Responses use restrictive HTTP CSP,
frame-ancestors, no-store, nosniff, no-referrer and same-origin isolation headers.

Header cap 8 KiB; JSON body cap 4 KiB; body read deadline 5 seconds. Defaults remain
8 connections, 8 active handlers and 4 body readers; injected limits can only lower
these bounds. Handler deadline 35 seconds, session lifetime 10 minutes, startup
bound 5 seconds and shutdown grace 2 seconds. Closure invalidates authority before
flushing the closing response; repeated shutdown shares one promise. Counters and
buffers are released on completion, abort, timeout and shutdown.

No VAPID generation, notification permission, worker registration, subscription,
private browser handoff, DNS/TLS probing or delivery route is enabled. The coordinator
does not import generators, probe, sender, production transport, Redis, databases,
production credentials or subscription storage. `single-send.js` remains blocked
with `COORDINATOR_SESSION_BINDING_REQUIRED`; no direct web-push fallback is available.
The other five pre-existing fixture files remain unchanged.

## Offline mocked verification

From this directory, when offline test execution is authorized:

```text
node --test --test-concurrency=1 coordinator-session.node-test.cjs coordinator.node-test.cjs terminal-approval.node-test.cjs pairing.node-test.cjs
```

Node's built-in runner only. Clocks, randomness, HTTP server factories, request and
response objects, terminal I/O, DOM, browser fetch and user events are simulated.
The page script is evaluated in a Node VM with fake DOM/fetch, not a real browser.
No real server, terminal prompt, network socket, DNS lookup, browser subscription or
credential generation is used. Production security checks are not disabled.
The `.node-test.cjs` filenames remain excluded from current Jest patterns
`**/*.test.js` and `**/__tests__/**/*.js`; no test configuration/dependency changes.

`coordinator-loopback.node-test.cjs` implements the integration cases listed below. Do NOT
include it in this phase's command or use a wildcard: it starts real loopback servers
and requires a separate authorization and review. Its previous results do not prove
the revised two-stage protocol has been validated with real HTTP.

## Remaining checkpoints and limitations

- Separate security review of this implementation before any live local execution.
- Separately authorized loopback HTTP validation of the revised protocol: parser,
  disconnects, limits, socket errors, response flush, cancellation and shutdown.
- Separately authorized browser/terminal pairing validation, with no enrollment.
- VAPID provenance, private subscription transfer, enrollment and delivery remain
  future design/implementation phases, each requiring separate approval.
- A subsequent same-session coordinator must generate disposable VAPID keys itself,
  never import production keys, and bind exact endpoint and encryption keys to that
  session. Ownership cannot be established by labels/fingerprints/checkboxes alone.
- A local malicious process, compromised browser/extension, occupied origin or owner
  approving the wrong page is outside the claimed authenticated-owner boundary.
  The visible challenge is a comparison aid, not a secret authentication factor.
- Page departure aborts local waiting and discards references. Timers may be delayed
  in suspended browser tabs; authoritative server deadlines remain decisive.
  Process restart loses all in-memory state. No secure memory erasure is promised.

## Unchanged future provider tooling and privacy

The committed provider policy remains exact `fcm.googleapis.com` and
`updates.push.services.mozilla.com`, proper subdomains only of `notify.windows.com`
and `push.apple.com`, excluding suffix apexes. No policy expansion is authorized.
The separately gated probe still requires an approved exact hostname and
`ONZ_PUSH_PROBE_CONFIRM=ALLOW_ONE_DNS_TLS_PROBE:<exact-hostname>`.
It pins public DNS addresses and retains SNI/certificate/peer verification, with
2-second DNS, 5-second inactivity and 10-second absolute bounds, no HTTP or retries.
No probe or credential generation is run by this phase.

Never use production subscriptions, VAPID keys, application APIs, Redis or databases.
Never put endpoint URLs, encryption keys, private keys, nonces or capabilities in
console output, screenshots, shell arguments, environment dumps, storage or reports.
Keep only sanitized outcomes and separately approved non-secret review evidence.
Provider acceptance would not prove visible notification receipt; browser/provider
internal retries are outside the fixture's control.

## Cleanup boundaries

Normal coordinator closure destroys only its own listeners/sockets and invalidates
memory-held approval. Browser page departure sends no automatic cleanup request.
This pairing page creates no worker or subscription. Older separately executed
fixtures could leave browser-managed registrations/subscriptions after timeouts.
Inspect/unsubscribe/unregister/reset only the dedicated disposable profile and only
with separate approval. Do not delete production records or unrelated resources.
No automatic repair, retry, credential persistence or cleanup is implemented.

## Phase 6N: strict schemas and contained response failures

All POST bodies must be plain JSON objects with exactly the route's own fields:
`/close` has zero keys, `/pair/challenge` has only `requestId`, and `/pair` has
exactly `label` and `requestId`. Empty-string/unknown keys, arrays, null, primitives
and malformed JSON are rejected before consuming authorization. Rejected close
bodies leave a valid closure capability available for a subsequent valid request.
The 4 KiB body cap and five-second read bound are unchanged.

Native JSON.parse remains the syntax validator. A second bounded scan checks the
flat string-member grammar of these three routes and rejects duplicate decoded
member names, including Unicode-escaped spellings. It is not a general recursive
JSON parser and is not exported. Unique escaped field spellings and hex characters
keep their decoded meanings. Discarded duplicate values containing nested objects
or primitives fail closed. No dependency or alternate parser package is added.

Response state is private and permits at most one write attempt. Headers include
an explicit Content-Length, then the bounded payload is written and ended. A failed
writeHead/write/end never triggers a second response. Persistent sanitized error
sinks absorb repeated or late response/socket error events; no raw exceptions are
returned, logged, or passed to destroy(). Fatal response/socket I/O errors invalidate
the session and initiate bounded shutdown. A normal premature client disconnect
cancels that handler and any pairing authority it owns, without automatically
stopping the listener. A successfully finished response is not treated as an abort.

Handler/body-reader reservations release exactly once on terminal paths; waiting
operations are cancellable. Shutdown publishes its shared promise before invoking
cancellation callbacks, making reentrant/repeated calls idempotent. A valid closing
response retains its existing two-second flush grace; error, disconnect or expiry
can terminate that wait. No endpoint, origin, provider or capability scope is widened.

Offline tests cover invalid close bodies followed by valid closure, duplicate and
escaped member names, writeHead/write/end failures, response/socket errors,
disconnects, repeated events, cancellation, no duplicate writes, counter underflow
and closing-response/shutdown races. The existing four-file offline command remains
unchanged. No real socket/HTTP behavior has been executed in Phase 6N.

### Implemented loopback tests - not executed in this controlled offline fix

The harness composes the actual terminal adapter with fake TTY input/output,
interrupt emitters and captured non-secret prompts; it never uses real stdin.
Implemented cases cover public assets and request boundaries; two-stage pairing;
exact affirmative confirmation; wrong nonce/origin and concurrent requests;
strict close JSON and duplicate decoded keys; complete close response and replay;
incorrect input, denial and EOF; real 30-second expiry and late input; disconnect
and shutdown while approval is pending; one native framing rejection; and
synthetically emitted errors on actual server socket/response objects.

Terminal cleanup checks request listeners, both interrupt listeners, prompt timers
and paused input. It installs successor error owners on both fake terminals before
idempotent disposal, checks that only those owners remain, and verifies ownership
with post-disposal synthetic errors. Successor handlers remain attached for delayed
errors. Final cleanup also disposes pending prompts after an early failure.
Authorization assertions still require exact explicit approval and reject late
input, denial, disconnect and shutdown without issuing a capability.

The planned budget is 43 client connections, with hard checks at most 60 total and
at most 10 concurrent client sockets. Only numeric 127.0.0.1 and ephemeral ports
are used if separately authorized. The expiry case alone uses 35/38-second client
bounds; other requests retain 7/8-second bounds. A watchdog begins cleanup at 85
seconds and the test timeout is 88 seconds; these are harness safeguards, not a
proven OS-level wall-clock guarantee. Final cleanup closes owned clients, accepted
sockets and coordinators and checks that listeners have stopped.

### Execution evidence for this controlled offline fix

Only `node --test backend/notification-service/tests/manual-web-push/terminal-approval.node-test.cjs`
was executed here on 2026-10-23: **PASS, 33 tests passed, zero failed**.
This uses simulated terminal streams, timers and aborts, with no network activity.
The other mocked suites listed above were not rerun here; their implemented cases
are not evidence of execution. No current result for those suites is claimed.
The revised loopback harness has not been executed here, including its disposal
handoff changes. Historical results do not validate this revision. No HTTP server,
network connection, real browser or real terminal approval session is authorized.

### Remaining native transport and resource-limit gaps

The loopback harness does not yet exercise connection/handler/body-reader limit
exhaustion and recovery, native slow-header/body deadlines, oversized native input,
OS-level resets, native transport-induced errors, backpressure or forced close-flush
timeout. Synthetic error emission does not establish native error ordering or
backpressure behavior. The single framing case is not broad parser coverage.
Even implemented disconnect, expiry, shutdown and response-receipt cases remain
unverified over real HTTP for this revision until separately authorized execution.
No real
browser, VAPID keys, enrollment, subscriptions, provider DNS/TLS or delivery belongs
to that future loopback-only test. All require separate owner authorization.
