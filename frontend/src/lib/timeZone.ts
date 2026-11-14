/**
 * The visitor's own time zone (IANA name such as "Africa/Abidjan" or
 * "America/New_York"), read from the browser. Sent to the API as `tz` so
 * "today's matches" are the visitor's today, wherever they are.
 */
export function userTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/** Query params carrying the visitor's zone, or none when it is unknown. */
export function tzParams(): { tz?: string } {
  const tz = userTimeZone();
  return tz ? { tz } : {};
}

/** Minutes between UTC and `timeZone` at `at` (e.g. -240 for New York in summer). */
export function utcOffsetMinutes(timeZone: string, at: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return Math.round((asUtc - Math.floor(at.getTime() / 60000) * 60000) / 60000);
}

/**
 * True when the visitor's clock differs from the coupons' official zone right
 * now, so the coupon page should say whose day the coupons follow.
 */
export function differsFromCouponZone(couponTimeZone: string, visitorZone = userTimeZone(), at: Date = new Date()): boolean {
  if (!visitorZone) return false;
  try {
    return utcOffsetMinutes(visitorZone, at) !== utcOffsetMinutes(couponTimeZone, at);
  } catch {
    return false;
  }
}
