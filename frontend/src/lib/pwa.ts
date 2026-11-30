/** Keep the native launch canvas and the first in-app frame identical. */
export const PWA_BACKGROUND = '#0C0C0C';
export const PWA_THEME = '#0C0C0C';
export const SPLASH_SESSION_KEY = 'onzscore-splash-seen';

// Runs in <head>, before first paint. Only an attribute on <html> changes;
// the server/client component markup stays identical during hydration.
// If session storage is blocked, leave the app accessible without a splash.
export const SPLASH_BOOTSTRAP_SCRIPT = `(()=>{try{document.documentElement.dataset.onzscoreSplash=sessionStorage.getItem('${SPLASH_SESSION_KEY}')==='1'?'skip':'pending'}catch{document.documentElement.dataset.onzscoreSplash='skip'}})()`;
