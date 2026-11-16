/**
 * Time zone of the person asking, so "the matches of 20 October" means their
 * 20 October, not the server's (UTC). API-Football accepts an IANA zone in its
 * `timezone` parameter and then returns the fixtures of that local day.
 *
 * Returns the zone when it is a valid IANA name, null for "no zone / UTC",
 * and throws for anything else (the caller answers 400).
 */
const UTC_ALIASES = new Set(['UTC', 'Etc/UTC', 'GMT', 'Etc/GMT']);

function normalizeTimeZone(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string' || raw.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(raw)) {
    throw new Error('Invalid time zone');
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: raw });
  } catch {
    throw new Error('Invalid time zone');
  }
  return UTC_ALIASES.has(raw) ? null : raw;
}

module.exports = { normalizeTimeZone };
