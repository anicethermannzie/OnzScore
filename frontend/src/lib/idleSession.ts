// User interaction, never token refresh or background requests, extends this clock.
export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
export const IDLE_WARNING_MS = 60 * 1000;
export const IDLE_STORAGE_KEY = 'onzscore-session-activity';
type Activity = { lastActivity: number; expired: boolean };
let fallback: Activity | null = null;

function read(): Activity | null {
  try {
    const raw = localStorage.getItem(IDLE_STORAGE_KEY);
    if (!raw) return fallback;
    const value = JSON.parse(raw) as Activity;
    if (Number.isFinite(value.lastActivity) && typeof value.expired === 'boolean') return value;
  } catch { /* Private browsing/storage restrictions: keep the in-memory clock. */ }
  return fallback;
}
function write(value: Activity) {
  fallback = value;
  try { localStorage.setItem(IDLE_STORAGE_KEY, JSON.stringify(value)); } catch { /* In-memory fallback. */ }
}
export const idleSession = {
  remaining(now = Date.now()) {
    const value = read();
    if (!value) return IDLE_TIMEOUT_MS;
    return value.expired ? 0 : Math.max(0, Math.min(IDLE_TIMEOUT_MS, value.lastActivity + IDLE_TIMEOUT_MS - now));
  },
  start() { write({ lastActivity: Date.now(), expired: false }); },
  ensureStarted() { if (!read()) this.start(); },
  touch() {
    // A late event after laptop sleep must not revive an expired session.
    if (this.remaining() <= 0) return false;
    this.start();
    return true;
  },
  expire() { write({ lastActivity: Date.now(), expired: true }); },
};
