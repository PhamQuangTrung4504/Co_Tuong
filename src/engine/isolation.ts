const RELOAD_FLAG = 'kydao-coi-reloaded';

export function registerIsolationWorker(): void {
  if (typeof window === 'undefined' || window.crossOriginIsolated) return;
  const container = navigator.serviceWorker;
  if (!container) return;

  const workerUrl = new URL('./coi-serviceworker.js', document.baseURI).href;
  try {
    void container
      .register(workerUrl)
      .then((registration) => {
        if (registration.active && !container.controller) {
          registration.active.postMessage({ type: 'claim' });
        }
      })
      .catch(() => {
        // Fallback engine handles non-isolated environments cleanly.
      });
  } catch {
    return;
  }

  container.addEventListener('controllerchange', () => {
    if (sessionStorage.getItem(RELOAD_FLAG)) return;
    sessionStorage.setItem(RELOAD_FLAG, '1');
    window.location.reload();
  });
}
