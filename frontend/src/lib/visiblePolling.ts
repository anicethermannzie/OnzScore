/** Poll only while the page is visible; returning to it refreshes immediately. */
export function startVisiblePolling(load: () => Promise<unknown>, intervalMs: number, repeat = true) {
  let stopped = false;
  let running = false;
  let loaded = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const run = async () => {
    if (stopped || running || document.visibilityState !== 'visible' || (!repeat && loaded)) return;
    running = true;
    loaded = true;
    try { await load(); } catch { /* Callers report their own request failures. */ }
    finally { running = false; }
  };
  const schedule = () => {
    clearInterval(timer);
    if (document.visibilityState !== 'visible') return;
    void run();
    if (repeat) timer = setInterval(() => { void run(); }, intervalMs);
  };
  document.addEventListener('visibilitychange', schedule);
  schedule();
  return () => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', schedule); };
}
