/**
 * Who runs MatchWise and how to reach them. Overridable at build time
 * (NEXT_PUBLIC_* values are inlined into the browser bundle) so the support
 * email or WhatsApp number can change without touching the code.
 */
export const COMPANY_NAME = 'ZahTech LLC';
export const COMPANY_LOCATION = 'Maryland, USA';

export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'contact@zahtech.net';

/** International format, digits only (wa.me links). Empty disables WhatsApp support links. */
export const SUPPORT_WHATSAPP = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? '12407978060').replace(/\D/g, '');

export function whatsappLink(text?: string): string | null {
  if (!SUPPORT_WHATSAPP) return null;
  return `https://wa.me/${SUPPORT_WHATSAPP}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export function formatPhone(digits: string): string {
  // +1 240 797 8060 style for North American numbers, plain +digits otherwise.
  if (digits.length === 11 && digits.startsWith('1')) return `+1 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  return `+${digits}`;
}
