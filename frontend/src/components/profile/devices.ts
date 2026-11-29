// What the "Connected devices" list needs to know about a device label such as "iPhone · Safari".
// The label comes from the server (derived from the User-Agent); here it only picks an icon.

export type DeviceKind = 'phone' | 'tablet' | 'computer' | 'unknown';

export function deviceKind(label: string | null | undefined): DeviceKind {
  if (!label) return 'unknown';
  const system = label.split('·')[0].trim();
  if (system === 'iPhone' || system === 'Android') return 'phone';
  if (system === 'iPad') return 'tablet';
  if (['Windows', 'Mac', 'Linux', 'Chromebook'].includes(system)) return 'computer';
  return 'unknown';
}

/** A session is "now" for the person if it was active in the last 2 minutes. */
export function isActiveNow(lastSeenAt: string, now: number = Date.now()): boolean {
  return now - new Date(lastSeenAt).getTime() < 2 * 60 * 1000;
}
