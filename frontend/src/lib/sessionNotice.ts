// Why the person is back on the sign-in screen, remembered across the redirect.
// Only one reason exists for now: a third sign-in elsewhere ended this session.
export type SessionNotice = 'replaced';
const KEY = 'betaction-session-notice';

export const sessionNotice = {
  set(notice: SessionNotice) {
    try { sessionStorage.setItem(KEY, notice); } catch { /* storage may be disabled: the redirect still happens */ }
  },
  peek(): SessionNotice | null {
    try { return sessionStorage.getItem(KEY) === 'replaced' ? 'replaced' : null; } catch { return null; }
  },
  /** Read it once: the message must not come back on the next visit to the sign-in page. */
  take(): SessionNotice | null {
    const notice = sessionNotice.peek();
    try { sessionStorage.removeItem(KEY); } catch { /* nothing to remove */ }
    return notice;
  },
};
