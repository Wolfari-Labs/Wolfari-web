/** Choreography length of the splash in index.html (star lands at ~1.4 s, scene settles by 1.9 s). */
const SPLASH_MS = 1900;

/** Lifts the boot splash once the app has rendered, never before its short animation ends. */
export function releaseSplash() {
  const splash = document.getElementById('wolfari-splash');
  if (!splash) return;
  const leave = (window as Window & { __wolfariLeaveSplash?: () => void }).__wolfariLeaveSplash;
  const started = Number(splash.dataset.start) || 0;
  const wait = Math.max(0, SPLASH_MS - (performance.now() - started));
  window.setTimeout(() => (leave ? leave() : splash.remove()), wait);
}
