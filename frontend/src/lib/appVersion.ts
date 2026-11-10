/**
 * The build this tab is running. Set in next.config.mjs, identical in the
 * browser bundle and on the server of the same build.
 */
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? 'dev';

/** The product version shown to people (side menu). The build identifier above changes on every deploy. */
export const PRODUCT_VERSION = '3.0.0';

/** How often an open tab asks the server which build is live. */
export const VERSION_CHECK_MS = 5 * 60 * 1000;

/**
 * True for the errors a tab gets when it asks for a JavaScript file of an older
 * build that the new deploy no longer serves.
 */
export function isChunkLoadError(message: string | undefined | null): boolean {
  if (!message) return false;
  return /ChunkLoadError|Loading chunk [\w/.-]+ failed|Loading CSS chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i
    .test(message);
}

/** Reload at most once per this window, so a real outage cannot loop the page. */
export const RELOAD_GUARD_MS = 60 * 1000;

export function shouldReload(lastReloadAt: number | null, now: number): boolean {
  return lastReloadAt === null || now - lastReloadAt > RELOAD_GUARD_MS;
}
