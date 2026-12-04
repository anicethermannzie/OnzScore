import axios, { type AxiosError, type AxiosInstance, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import type { Competition, MatchOutcome, User, UserCoupon, UserCouponLegInput, UserCouponsResponse, WellbeingSummary, BudgetCurrency } from '@/types';
import { authTokens } from '@/lib/authTokens';
import { tzParams } from '@/lib/timeZone';
import { idleSession } from '@/lib/idleSession';
import type { TeamSearchResponse } from '@/lib/search';
import type { LeagueStats, TeamSummary } from '@/lib/leagueStats';
import { cached, seedFixtures } from '@/lib/apiCache';
import { sessionNotice } from '@/lib/sessionNotice';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost/api';
export const api = axios.create({ baseURL: BASE_URL, timeout: 12000, headers: { 'Content-Type': 'application/json' } });
const authClient = axios.create({ baseURL: '/api', withCredentials: true, timeout: 12000,
  headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'BetAction' } });
let refreshing: Promise<AxiosResponse<{ user: User; accessToken: string }>> | null = null;
function refreshSession() {
  if (idleSession.remaining() <= 0) return Promise.reject(new Error('Session expired after inactivity'));
  if (!refreshing) {
    const version = authTokens.getVersion();
    const refresh = async () => {
      if (idleSession.remaining() <= 0) throw new Error('Session expired after inactivity');
      let response;
      try {
        response = await authClient.post<{ user: User; accessToken: string }>('/auth/refresh-token');
      } catch (err) {
        // A third sign-in on another device ended this session: say so on the sign-in screen. Only when
        // this page was signed in (it holds an access token): a page opened fresh, such as the sign-in
        // page itself, would otherwise write the message again right after showing it.
        if ((err as AxiosError<{ code?: string }>).response?.data?.code === 'session_replaced' && authTokens.getAccess()) {
          sessionNotice.set('replaced');
        }
        throw err;
      }
      // Logout/identity changes invalidate outstanding refresh responses.
      if (authTokens.getVersion() !== version || idleSession.remaining() <= 0) throw new Error('Authentication changed during refresh');
      authTokens.setAccess(response.data.accessToken, 'refresh');
      return response;
    };
    refreshing = (async () => {
      if (typeof navigator !== 'undefined' && navigator.locks) {
        return await navigator.locks.request('betaction-refresh', refresh);
      }
      return await refresh();
    })()
      .finally(() => { refreshing = null; });
  }
  return refreshing!;
}
function attachAccessToken(config: InternalAxiosRequestConfig) {
  const token = idleSession.remaining() > 0 ? authTokens.getAccess() : null;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
}
async function retryAfterRefresh(err: AxiosError & { config?: { _retry?: boolean } }, client: AxiosInstance) {
  if (!err.config || err.response?.status !== 401 || err.config._retry || typeof window === 'undefined') throw err;
  err.config._retry = true;
  const version = authTokens.getVersion();
  try {
    const { data } = await refreshSession();
    err.config.headers.Authorization = `Bearer ${data.accessToken}`;
    return client(err.config);
  } catch (error) {
    if (authTokens.getVersion() === version) authTokens.clear();
    throw error;
  }
}
api.interceptors.request.use(attachAccessToken);
api.interceptors.response.use(res => res, err => retryAfterRefresh(err, api));

// authClient carries the session cookie (CSRF-protected) for /auth/* routes.
// Most of those routes — login, register, refresh-token, logout — are either
// unauthenticated or cookie-only, and a 401 from them is a real rejection
// (wrong password, invalid/expired session), not an access token that merely
// needs refreshing. Blanket-attaching a token and retry-on-401 to every
// request on this client, the way `api` does, broke exactly that: a wrong
// password on /auth/login got silently replaced with whatever
// refreshSession() failed with, because that 401 triggered the same "maybe
// the token expired, refresh and retry" logic. /auth/account is the only
// route here that actually needs it — it is guarded by the authenticate
// middleware's Bearer token AND the cookie CSRF check — so both interceptors
// are scoped to it alone, not applied client-wide.
// The devices list and its sign-out buttons (/auth/sessions...) carry the token too.
const needsAccessToken = (url = '') => url === '/auth/account' || url === '/auth/sessions' || url.startsWith('/auth/sessions/');
authClient.interceptors.request.use((config) =>
  needsAccessToken(config.url) ? attachAccessToken(config) : config
);
authClient.interceptors.response.use(res => res, (err: AxiosError) =>
  needsAccessToken(err.config?.url) ? retryAfterRefresh(err, authClient) : Promise.reject(err)
);

export const matchApi = {
  // Teams of every supported league, with their next fixtures (any date).
  searchTeams: (q: string)                 => api.get<TeamSearchResponse>('/teams/search', { params: { q } }),
  live:       ()                           => api.get('/matches/live'),
  // Read by the home screen, the match list and the picks page at once: one
  // shared request, kept for a minute. Every match it returns is remembered so
  // that opening a match can draw its header immediately.
  byDate:     (date: string)               => cached(`byDate:${date}:${tzParams().tz ?? "UTC"}`, 60_000, () => api.get(`/matches/date/${date}`, { params: tzParams() }).then((res) => { seedFixtures(res.data); return res; })),
  byId:       (id: number)                 => api.get(`/matches/${id}`),
  odds:       (id: number)                 => cached(`odds:${id}`, 60_000, () => api.get(`/matches/${id}/odds`)),
  statistics: (id: number)                 => api.get(`/matches/${id}/statistics`),
  h2h:        (t1: number, t2: number)     => cached(`h2h:${t1}:${t2}`, 10 * 60_000, () => api.get(`/matches/h2h/${t1}/${t2}`)),
  // Current season's tables + knockout bracket (cup formats).
  competition: (leagueId: number) => api.get<Competition>(`/leagues/${leagueId}/competition`),
  standings:  (leagueId: number, season?: number) =>
    api.get(`/leagues/${leagueId}/standings`, { params: { season } }),
  teamStats:  (teamId: number, leagueId: number, season?: number) =>
    cached(`teamStats:${teamId}:${leagueId}:${season ?? 'current'}`, 5 * 60_000, () => api.get(`/teams/${teamId}/stats`, { params: { league: leagueId, season } })),
  getInternationalMatches: (date?: string) =>
    api.get('/matches/international' + (date ? `/${date}` : '')),
  getClubMatches: (date?: string) =>
    api.get('/matches/clubs' + (date ? `/${date}` : '')),
  getAllLeagues: () => api.get('/leagues'),
  // Season statistics of one league / one team, computed in memory by match-service (no API-Football call).
  leagueStats: (leagueId: number) => cached(`leagueStats:${leagueId}`, 5 * 60_000, () => api.get<LeagueStats>(`/leagues/${leagueId}/stats`)),
  teamSummary: (teamId: number) => cached(`teamSummary:${teamId}`, 5 * 60_000, () => api.get<TeamSummary>(`/teams/${teamId}/summary`)),
  events:     (id: number, isLive = false) => api.get(`/matches/${id}/events`, { params: { live: isLive } }),
  lineups:    (id: number)                 => api.get(`/matches/${id}/lineups`),
  // `live` tells the gateway/cache whether to use the short TTL — the caller
  // already knows the fixture's status (it fetched the fixture itself first),
  // so this avoids match-service needing a second upstream call just to
  // answer "is this still live?" purely to pick a cache duration.
  momentum:   (id: number, isLive: boolean) =>
    api.get(`/matches/${id}/momentum`, { params: { live: isLive } }),
  liveOdds:   (id: number, isLive: boolean) =>
    api.get(`/matches/${id}/odds/live`, { params: { live: isLive } }),
};

export const predictionApi = {
  forMatch:  (fixtureId: number) => api.get(`/predictions/${fixtureId}`),
  // Depends on who is signed in (VIP sees more), so the key follows the session:
  // any login, logout or token refresh starts a fresh copy.
  // A cold batch computes a whole day's fixtures. Keep the schedule usable
  // while it finishes instead of failing at the ordinary 12-second deadline.
  today:     ()                  => cached(`today:${authTokens.getVersion()}:${new Date().toLocaleDateString('en-CA')}:${tzParams().tz ?? 'UTC'}`, 30_000, () => api.get('/predictions/today', { params: tzParams(), timeout: 45000 })),
  forLeague: (leagueId: number)  => api.get(`/predictions/league/${leagueId}`),
  markets:   (fixtureId: number) => api.get(`/predictions/${fixtureId}/markets`),
  getMatchMarkets: (fixtureId: number, category?: string) =>
    api.get(`/predictions/${fixtureId}/markets`, { params: { category } }),
  deepAnalysis: (fixtureId: number) => api.get(`/predictions/${fixtureId}/deep-analysis`),
  // Public: the measured record is the same for every plan.
  trackRecord: () => api.get('/predictions/track-record'),
  // Public: one match a day with the full analysis unlocked for everyone.
  freePick: () => api.get('/predictions/free-pick/today'),
  // Signed-in: Ask OnzScore AI about one match. LLM replies can take a while.
  chat: (fixtureId: number, messages: ChatTurn[], locale: string) =>
    api.post<ChatReply>(`/predictions/${fixtureId}/chat`, { messages, locale }, { timeout: 45000 }),
};

export interface ChatTurn { role: 'user' | 'assistant'; content: string }
export interface ChatReply { reply: string; remaining: number; limit: number }

// Web Push (notification-service). Public: a subscription is an anonymous
// browser endpoint, so visitors can opt in without an account.
export const notificationApi = {
  publicKey:   () => api.get('/notifications/push/public-key'),
  subscribe:   (subscription: PushSubscriptionJSON, locale: string) =>
    api.post('/notifications/push/subscribe', { subscription, locale }),
  unsubscribe: (endpoint: string) => api.post('/notifications/push/unsubscribe', { endpoint }),
};

// The signed-in user's own 1X2 picks, locked at kick-off and graded.
export const wellbeingApi = {
  get:         ()                               => api.get<WellbeingSummary>('/auth/wellbeing'),
  setBudget:   (amount: number | null, currency?: BudgetCurrency) => api.put<WellbeingSummary>('/auth/wellbeing/budget', { amount, currency }),
  addSpend:    (amount: number, note?: string)  => api.post<WellbeingSummary>('/auth/wellbeing/spend', { amount, note }),
  deleteSpend: (id: number)                     => api.delete<WellbeingSummary>(`/auth/wellbeing/spend/${id}`),
  startCalm:   (days: 1 | 3 | 7 | 30)           => api.post<WellbeingSummary>('/auth/wellbeing/calm', { days }),
};

export const myCouponsApi = {
  list:   ()                                => api.get<UserCouponsResponse>('/predictions/my-coupons'),
  create: (legs: UserCouponLegInput[])      => api.post<UserCoupon>('/predictions/my-coupons', { legs }),
  remove: (id: number)                      => api.delete(`/predictions/my-coupons/${id}`),
};

export const myPicksApi = {
  list:   ()                                   => api.get('/predictions/my-picks'),
  get:    (fixtureId: number)                  => api.get(`/predictions/my-picks/${fixtureId}`),
  set:    (fixtureId: number, pick: MatchOutcome) => api.put(`/predictions/my-picks/${fixtureId}`, { pick }),
  remove: (fixtureId: number)                  => api.delete(`/predictions/my-picks/${fixtureId}`),
};

export interface CouponResultLeg {
  fixture_id: number; match: string; selection: string; probability: number; odds: number;
  result: 'won' | 'lost' | 'void' | 'pending';
}
export interface CouponResult {
  date: string;
  status: 'won' | 'lost' | 'void' | 'pending';
  ticket: { id: string; tier: string; name: string; combined_odds: number; legs: CouponResultLeg[] };
}

export interface WeekendLeg extends CouponResultLeg { league: string; kickoff: string | null; market: string }
export type WeekendDayStatus = 'won' | 'lost' | 'void' | 'pending' | 'upcoming' | 'none';
export interface WeekendDay {
  date: string;
  status: WeekendDayStatus;
  /** For a free viewer `legs` is empty and only the counts are sent (the ticket is VIP). */
  ticket: { id: string; legs: WeekendLeg[]; combined_probability?: number; leg_count?: number; legs_won?: number } | null;
}
export interface WeekendTicket {
  weekend_start: string;
  weekend_end: string;
  status: 'pending' | 'on_track' | 'won' | 'lost' | 'void' | 'none';
  legs_total: number;
  legs_won: number;
  combined_probability: number | null;
  days: WeekendDay[];
  plan: 'free' | 'vip';
  limited: boolean;
}

export const ticketApi = {
  announcements: () => api.get<{ events: CouponAnnouncement[] }>('/predictions/tickets/announcements'),
  weekendResults: () => api.get<{ results: WeekendTicket[] }>('/predictions/tickets/weekend/results'),
  // Public: Friday-to-Sunday ticket, 3 matches a day, each day graded.
  weekend: () => api.get<WeekendTicket>('/predictions/tickets/weekend'),
  // Public: past days' coupons with their outcome, wins and losses alike.
  results: (days = 7) => api.get<{ days: number; results: CouponResult[] }>('/predictions/tickets/results', { params: { days } }),
  today:  ()              => api.get('/predictions/tickets/today'),
  byTier: (tier: string)  => api.get(`/predictions/tickets/${tier}`),
};

export interface CouponAnnouncement {
  id: string; kind: 'daily' | 'week_ticket'; date: string;
  won: number; total: number; tiers: string[]; settled_at: string; pending?: number;
}

/** The server wants an e-mailed code before it opens the session: after registering, or from a new device. */
export interface VerificationChallenge {
  status: 'verification_required';
  purpose: 'verify_email' | 'new_device';
  challengeId: string;
  /** "j***@gmail.com": enough to recognise the mailbox. */
  emailHint: string;
  /** False when the e-mail could not be sent: the screen offers "Resend the code" straight away. */
  emailSent: boolean;
  expiresInSeconds: number;
  resendAfterSeconds: number;
}
export type LoginResponse = { user: User; accessToken: string } | VerificationChallenge;

/** A device signed in to the account, as the profile lists it. */
export interface DeviceSession {
  id: string;
  /** "iPhone · Safari", or null when the browser was not recognised. */
  deviceLabel: string | null;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export const authApi = {
  login:        (email: string, password: string) =>
    authClient.post<LoginResponse>('/auth/login', { email, password }),
  register:     (username: string, email: string, password: string, ageConfirmed: boolean, referralCode?: string | null, security?: { locale: 'fr' | 'en'; turnstileToken: string }) =>
    authClient.post<{ user: User } & Partial<VerificationChallenge>>('/auth/register', { username, email, password, ageConfirmed, ...(referralCode ? { referralCode } : {}), ...security }),
  registrationSecurity: async () => {
    const [server, frontend] = await Promise.all([
      authClient.get<{ turnstileRequired: boolean }>('/auth/registration-security'),
      axios.get<{ turnstileSiteKey: string | null }>('/api/registration-security'),
    ]);
    if (server.data.turnstileRequired !== Boolean(frontend.data.turnstileSiteKey)) throw new Error('Incomplete security configuration');
    return { data: frontend.data };
  },
  verifyEmail: (token: string) => authClient.post<{ verified: boolean; trialGranted: boolean }>('/auth/verify-email', { token }),
  resendVerification: (email: string, locale: string) => authClient.post('/auth/resend-verification', { email, locale }),
  verifyCode:   (challengeId: string, code: string, rememberDevice: boolean) =>
    authClient.post<{ user: User; accessToken: string }>('/auth/verify-code', { challengeId, code, rememberDevice }),
  resendCode:   (challengeId: string) =>
    authClient.post<{ status: 'sent'; resendAfterSeconds: number; expiresInSeconds: number }>('/auth/resend-code', { challengeId }),
  sessions:     () => authClient.get<{ maxSessions: number; sessions: DeviceSession[] }>('/auth/sessions'),
  revokeSession: (id: string) => authClient.delete(`/auth/sessions/${encodeURIComponent(id)}`),
  revokeOtherSessions: () => authClient.post<{ revoked: number }>('/auth/sessions/revoke-others'),
  refreshToken: refreshSession,
  logout: () => authClient.post('/auth/logout'),
  profile:      () => api.get('/auth/profile'),
  deleteAccount: (password: string) => authClient.delete('/auth/account', { data: { password } }),
  forgotPassword: (email: string) => authClient.post('/auth/forgot-password', { email }),
  resetPassword: (token: string, password: string) => authClient.post('/auth/reset-password', { token, password }),
};

// Bearer-token-authenticated, same as authApi.profile — these hit the gateway
// directly rather than going through the Next.js cookie-proxy route, because
// they carry no CSRF-sensitive cookie the way login/refresh/logout do.
export const billingApi = {
  createCheckoutSession: () => api.post('/auth/billing/create-checkout-session'),
  createPortalSession:   () => api.post('/auth/billing/create-portal-session'),
  status:                () => api.get('/auth/billing/status'),
  // Mobile Money (CinetPay): a one-off payment buys a VIP pass. The offer is public.
  mobileMoneyOffer:      () => api.get<MobileMoneyOffer>('/auth/billing/mobile-money/offer'),
  // Card VIP pass: a one-off Stripe payment for a few days of VIP. The offer is public.
  passOffer:             () => api.get<CardPassOffer>('/auth/billing/pass/offer'),
  createPassCheckoutSession: () => api.post<{ url: string }>('/auth/billing/pass/checkout'),
  mobileMoneyCheckout:   (lang: string) =>
    api.post<{ url: string; transactionId: string }>('/auth/billing/mobile-money/checkout', { lang }, { timeout: 20000 }),
  // Referral (parrainage): code, invite link, results.
  referral:              () => api.get<ReferralSummary>('/auth/billing/referral'),
  mobileMoneyPayment:    (transactionId: string) =>
    api.get<MobileMoneyPayment>(`/auth/billing/mobile-money/${encodeURIComponent(transactionId)}`, { timeout: 20000 }),
};

export interface ReferralSummary {
  code: string;
  link: string;
  invited: number;
  paid: number;
  daysEarned: number;
  rewardDays: number;
}

export type MobileMoneyOffer = { enabled: false } | { enabled: true; amount: number; currency: string; days: number };
export type CardPassOffer = { enabled: false } | { enabled: true; amount: number; currency: string; days: number };
export interface MobileMoneyPayment {
  transactionId: string;
  status: 'pending' | 'accepted' | 'refused';
  amount: number;
  currency: string;
  passDays: number;
  passEndsAt: string | null;
  createdAt: string;
}
