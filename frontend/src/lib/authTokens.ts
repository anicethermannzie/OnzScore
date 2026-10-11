// Only short-lived access tokens are available to JavaScript.
let accessToken: string | null = null;
let version = 0;
export type AuthTokenSource = 'authentication' | 'refresh';
const listeners = new Set<(token: string | null, source: AuthTokenSource) => void>();
function publish(token: string | null, source: AuthTokenSource = 'authentication') {
  accessToken = token;
  version++;
  for (const listener of Array.from(listeners)) listener(token, source);
}
export const authTokens = {
  getAccess: () => accessToken,
  getVersion: () => version,
  setAccess: (token: string, source: AuthTokenSource = 'authentication') => { if (token !== accessToken) publish(token, source); },
  clear: () => { publish(null); },
  subscribe: (listener: (token: string | null, source: AuthTokenSource) => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
