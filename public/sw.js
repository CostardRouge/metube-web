// What still answers when the network does not: the page itself, the library
// as it was last read (kept by offline.js) and its pictures. Never a video:
// they are gigabytes, and ranges are the browser's business. The network goes
// first, so a deploy shows at once and a sign-in page in the way is followed.
//
// The server writes the first line of this file: self.SHELL, the files of the
// page and a version that changes with any of them.

const { version, files } = self.SHELL;
const SHELL = `shell-${version}`;
const PICTURES = "pictures";
const PATIENCE_MS = 4000;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  // A gate that answers with its sign-in page must not be kept as a script: a redirect is an error.
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(files.map((file) => new Request(file, { cache: "no-cache", redirect: "error" })))));
});

self.addEventListener("activate", (event) => {
  const old = caches.keys().then((names) => Promise.all(names.filter((name) => name.startsWith("shell-") && name !== SHELL).map((name) => caches.delete(name))));
  event.waitUntil(old.then(() => self.clients.claim()));
});

// Once the network failed, the files of the same page do not each wait for it.
let downUntil = 0;

/** The network's answer, or the kept one when it fails, is too slow, or is a proxy saying the server is down. */
async function fresh(request, key) {
  const cache = await caches.open(SHELL);
  const kept = await cache.match(key, { ignoreVary: true });
  const page = request.mode === "navigate";
  if (kept && !page && Date.now() < downUntil) return kept;
  if (!kept) return fetch(request);
  // Given up on, a request is really dropped: left hanging, it would hold back the next one for the same page.
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), PATIENCE_MS);
  try {
    const answer = await fetch(request, { signal: late.signal });
    clearTimeout(timer);
    // A redirect (status 0 here) is the gate asking to sign in: the browser follows it.
    if (answer.status < 500) {
      if (page && answer.ok && !answer.redirected) await cache.put(key, answer.clone());
      return answer;
    }
  } catch {
    // Offline, or too slow: what was kept is better than nothing.
  }
  clearTimeout(timer);
  downUntil = Date.now() + 10_000;
  return kept;
}

async function picture(request) {
  const cache = await caches.open(PICTURES);
  return (await cache.match(request, { ignoreVary: true })) ?? fetch(request);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const own = url.origin === self.location.origin;
  // Every address of the page is the same shell; a file to download is not one of them.
  if (request.mode === "navigate") {
    if (own && (url.pathname === "/" || url.pathname.startsWith("/watch/"))) event.respondWith(fresh(request, "/"));
  } else if (own && files.includes(url.pathname)) event.respondWith(fresh(request, url.pathname));
  else if (request.destination === "image" && (own ? url.pathname.startsWith("/thumb/") : url.hostname === "i.ytimg.com")) event.respondWith(picture(request));
});

/** Holds exactly the pictures of the library: the new ones come in, those of deleted videos go. */
async function keep(pictures) {
  const cache = await caches.open(PICTURES);
  const wanted = new Set(pictures.map((src) => new URL(src, self.location.origin).href));
  const held = new Set();
  for (const request of await cache.keys()) {
    if (wanted.has(request.url)) held.add(request.url);
    else await cache.delete(request);
  }
  const missing = [...wanted].filter((src) => !held.has(src));
  while (missing.length) {
    // Asked with CORS: a browser counts an opaque answer as megabytes of storage.
    await Promise.all(missing.splice(0, 6).map(async (src) => {
      const answer = await fetch(src, { redirect: "error" });
      if (answer.ok) await cache.put(src, answer);
    }));
  }
}

let keeping = null;
self.addEventListener("message", (event) => {
  if (!Array.isArray(event.data?.pictures) || keeping) return;
  keeping = keep(event.data.pictures).catch(() => {}).finally(() => { keeping = null; });
  event.waitUntil(keeping);
});
