import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format, parseISO, isToday, isTomorrow, isYesterday, type Locale as DateFnsLocale } from 'date-fns';
import { tk } from '@/i18n/translate';

// ── shadcn/ui utility ────────────────────────────────────────────────────────

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ── Date / time helpers ───────────────────────────────────────────────────────

export function formatMatchDate(
  dateString: string,
  t: (text: string) => string = (text) => text,
  locale?: DateFnsLocale,
): string {
  try {
    const date = parseISO(dateString);
    if (isToday(date))     return `${t('Today')} • ${format(date, 'HH:mm')}`;
    if (isTomorrow(date))  return `${t('Tomorrow')} • ${format(date, 'HH:mm')}`;
    if (isYesterday(date)) return `${t('Yesterday')} • ${format(date, 'HH:mm')}`;
    return format(date, t('MMM d • HH:mm'), { locale });
  } catch {
    return dateString;
  }
}

export function formatTime(dateString: string): string {
  try {
    return format(parseISO(dateString), 'HH:mm');
  } catch {
    return '--:--';
  }
}

export function formatFullDate(dateString: string, locale?: DateFnsLocale): string {
  try {
    // French reads "mercredi 14 octobre 2026"; English keeps its own order.
    const pattern = locale?.code?.startsWith('fr') ? 'EEEE d MMMM yyyy' : 'EEEE, MMMM d, yyyy';
    return format(parseISO(dateString), pattern, { locale });
  } catch {
    return dateString;
  }
}

export function formatShortDate(dateString: string): string {
  try {
    return format(parseISO(dateString), 'MMM d');
  } catch {
    return dateString;
  }
}

export function getTodayString(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

// ── Score helpers ─────────────────────────────────────────────────────────────

export function formatScore(home: number | null, away: number | null): string {
  if (home === null || away === null) return 'vs';
  return `${home} - ${away}`;
}

// ── Match status helpers ──────────────────────────────────────────────────────

const LIVE_STATUSES   = new Set(['1H', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT']);
const HT_STATUSES     = new Set(['HT']);
const FINISH_STATUSES = new Set(['FT', 'AET', 'PEN']);

export function isMatchLive(status: string): boolean {
  return LIVE_STATUSES.has(status);
}

export function isMatchHalftime(status: string): boolean {
  return HT_STATUSES.has(status);
}

export function isMatchFinished(status: string): boolean {
  return FINISH_STATUSES.has(status);
}

export function isMatchInProgress(status: string): boolean {
  return isMatchLive(status) || isMatchHalftime(status);
}

export function getMatchStatusLabel(status: string, elapsed: number | null): string {
  if (LIVE_STATUSES.has(status))   return elapsed ? `${elapsed}'` : tk('LIVE');
  if (HT_STATUSES.has(status))     return tk('HT');
  if (FINISH_STATUSES.has(status)) return tk('FT');
  return '';
}

// ── Prediction color helpers ──────────────────────────────────────────────────

export function getPredictionColors(prediction: string) {
  switch (prediction) {
    case 'HOME_WIN':
      return { text: 'text-primary', bg: 'bg-primary/10', border: 'border-primary/30' };
    case 'AWAY_WIN':
      return { text: 'text-down', bg: 'bg-down/10', border: 'border-down/30' };
    case 'DRAW':
      return { text: 'text-hold', bg: 'bg-hold/10', border: 'border-hold/30' };
    default:
      return { text: 'text-muted-foreground', bg: 'bg-muted', border: 'border-border' };
  }
}

export function getConfidenceConfig(confidence: string) {
  switch (confidence) {
    case 'high':   return { label: tk('High'),   color: 'text-primary', bg: 'bg-primary', width: '85%' };
    case 'medium': return { label: tk('Medium'), color: 'text-hold',    bg: 'bg-hold',    width: '55%' };
    case 'low':    return { label: tk('Low'),    color: 'text-down',    bg: 'bg-down',    width: '25%' };
    default:       return { label: 'N/A',    color: 'text-muted-foreground', bg: 'bg-muted-foreground', width: '0%' };
  }
}

export function formatProbability(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

// ── Team initials (fallback for missing logos) ────────────────────────────────

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
}
