# Inactivity logout

The workspace previously had only the server's seven-day absolute session expiry. Token refresh and live-score polling could keep the interface signed in; no user inactivity clock existed.

The frontend now signs out after 30 minutes without pointer, keyboard, touch, wheel or scroll interaction, with a warning in the last minute. The deadline is shared across tabs and survives reloads. Visibility/page restoration checks use wall time so suspended mobile tabs and laptop sleep do not extend it. Background requests, refresh tokens and WebSocket updates do not count as activity.

Expiration immediately clears access credentials, disconnects the socket, resets private stores, and requests the existing `/api/auth/logout` endpoint to revoke the server session and clear its HttpOnly cookie. The login page explains the expiration in FR/EN. If offline, the persisted expired marker blocks cookie refresh on reload; revocation is retried during initialization. A fresh successful login starts a new inactivity period and waits for any pending logout response to avoid a cookie race.

This is the application's browser inactivity policy, not a new server-enforced idle deadline: the backend's seven-day absolute limit is unchanged. An offline browser cannot revoke a server session until it can reach the server. No tokens or passwords are stored in the activity record.

Verification: Vitest covers the deadline, interaction extension, reload, cross-tab timestamps, sleep, blocked storage, offline expiration and login/revocation ordering. Browser tests using an illustrative account and intercepted API requests cover the warning, continue button, offline sign-out, blocked refresh after reload, cross-tab activity and resume after sleep. No real user's session is modified by those browser tests.
