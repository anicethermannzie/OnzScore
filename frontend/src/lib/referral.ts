/**
 * Referral code from an invite link (?ref=CODE on any page), kept 30 days in
 * this browser so a friend who looks around before signing up still counts.
 * The server validates the code; this only carries it to the signup form.
 */

const KEY = 'mw-ref';
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CODE = /^[A-Z0-9]{4,12}$/;

export function normaliseReferralCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const code = raw.trim().toUpperCase();
  return CODE.test(code) ? code : null;
}

export function captureReferralFromUrl(search: string, now = Date.now()): void {
  const code = normaliseReferralCode(new URLSearchParams(search).get('ref'));
  if (!code) return;
  try { localStorage.setItem(KEY, JSON.stringify({ code, at: now })); } catch { /* private mode */ }
}

export function readStoredReferral(now = Date.now()): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const { code, at } = JSON.parse(raw) as { code?: string; at?: number };
    if (typeof at !== 'number' || now - at > TTL_MS) return null;
    return normaliseReferralCode(code);
  } catch {
    return null;
  }
}

export function clearStoredReferral(): void {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

/** Invite message for WhatsApp / the share sheet. */
export function inviteMessage(link: string, lang: 'fr' | 'en'): string {
  return lang === 'fr'
    ? `Je regarde les pronos foot analysés par l'IA sur MatchWise : un prono gratuit chaque jour et tous les résultats publiés. Inscris-toi avec mon lien : ${link}`
    : `I use MatchWise for AI-analysed football picks: a free pick every day and every result published. Sign up with my link: ${link}`;
}
