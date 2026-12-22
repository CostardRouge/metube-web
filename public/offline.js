// The page's half of being offline: it installs the worker (sw.js) and keeps
// the last library read, for the day the server does not answer.

const EVERY_MS = 20_000;
const canKeep = "caches" in window;

let latest = null;
let timer = null;
let writtenAt = 0;

async function write() {
  timer = null;
  writtenAt = Date.now();
  try {
    await (await caches.open("library")).put("/api/library", new Response(JSON.stringify(latest)));
    const { active } = await navigator.serviceWorker.ready;
    active.postMessage({ pictures: latest.library.items.map((item) => item.thumb.small) });
  } catch {
    // No room, or a private window: the page works the same, online.
  }
}

/** Keeps the library just read; at most one write every 20 s, the last one always. */
export function remember(library) {
  if (!canKeep || !navigator.serviceWorker || !library.metube.ok) return;
  latest = { at: Date.now(), library };
  if (timer === null) timer = setTimeout(write, Math.max(1500, writtenAt + EVERY_MS - Date.now()));
}

/** The library as it was last read, `{ at, library }`, or null. */
export async function recall() {
  if (!canKeep) return null;
  try {
    return (await (await (await caches.open("library")).match("/api/library"))?.json()) ?? null;
  } catch {
    return null;
  }
}

// ---- installing

let offer = null;
window.addEventListener("beforeinstallprompt", (event) => {
  offer = event;
});
window.addEventListener("appinstalled", () => {
  offer = null;
});

/** How this browser installs the page: its own prompt, by hand on an iPhone, or null when it is done or cannot be. */
export function installer(byHand) {
  if (offer) return () => offer.prompt();
  // Only Safari on iOS knows `standalone`: false is a page in a tab.
  return navigator.standalone === false ? byHand : null;
}

navigator.serviceWorker?.register("/sw.js").catch(() => {});
