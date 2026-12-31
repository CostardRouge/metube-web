import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createApp } from "../src/app.ts";
import { createChannelLookup } from "../src/channels.ts";
import { readConfig } from "../src/config.ts";
import { createDemo } from "../src/demo.ts";
import { createFiguresLookup } from "../src/figures.ts";
import type { Library } from "../src/library.ts";
import { createMeTube } from "../src/metube.ts";
import { CSP, WORKER_CSP } from "../src/security.ts";
import { openStore } from "../src/store.ts";

// The whole server, on a real socket, in front of the demo MeTube.
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let server: Server;
let base = "";
let clock = 1_800_000_000_000;

before(async () => {
  const demo = createDemo({ clip: join(root, "demo", "clip.mp4"), now: () => clock });
  const store = await openStore(null);
  store.setChannels(demo.channels);
  for (const [id, figures] of Object.entries(demo.figures)) store.setFigures(id, figures);
  const config = readConfig({ METUBE_URL: "demo", PROFILE_HEADERS: "x-forwarded-email", NODE_ENV: "production" });
  const handle = await createApp({ config, metube: createMeTube("http://demo", config, demo.fetch), store, lookup: createChannelLookup(store, fetch, false), figures: createFiguresLookup(store, fetch, false), thumbs: () => null, version: "9.9.9", codename: "Essai", publicDir: join(root, "public"), now: () => clock });
  server = createServer((req, res) => void handle(req, res));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const own = () => ({ Origin: base, "Content-Type": "application/json" });
const post = (path: string, body: unknown, headers: Record<string, string> = own()) => fetch(`${base}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
const library = async (headers: Record<string, string> = {}) => (await (await fetch(`${base}/api/library`, { headers })).json()) as Library & { metube: { ok: boolean } };
const titled = async (title: string) => (await library()).items.find((i) => i.title.startsWith(title))?.id as string;

test("serves the page in its language and tone, with the security headers", async () => {
  const res = await fetch(`${base}/`, { headers: { "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8", Cookie: "theme=dark" } });
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-security-policy"), CSP);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.match(html, /<html lang="fr" data-theme="dark">/);
  assert.match(html, /"version":"9\.9\.9","codename":"Essai","demo":true/);
  assert.match(await (await fetch(`${base}/watch/abcdefgh12345678`, { headers: { Cookie: "lang=en" } })).text(), /<html lang="en">/);
});

test("the page loads nothing the policy forbids: no inline script or style, own assets only", async () => {
  const html = await (await fetch(`${base}/`)).text();
  const markup = html.slice(0, html.indexOf('<script type="application/json"'));
  assert.equal(/<style|\sstyle="|\son[a-z]+="/.test(markup), false, "an inline style or handler");
  for (const [, src] of html.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)) {
    if ((src as string).startsWith("data:image/")) continue;
    assert.match(src as string, /^\/(assets\/|manifest\.webmanifest$)/);
    assert.equal((await fetch(`${base}${src}`)).status, 200, src);
  }
  assert.equal([...html.matchAll(/<script(?![^>]*type="(?:module|application\/json)")/g)].length, 0);
});

test("assets are revalidated by ETag, fonts kept for good", async () => {
  const first = await fetch(`${base}/assets/app.js`);
  assert.equal(first.headers.get("cache-control"), "no-cache");
  assert.equal((await fetch(`${base}/assets/app.js`, { headers: { "If-None-Match": first.headers.get("etag") ?? "" } })).status, 304);
  assert.match((await fetch(`${base}/assets/fonts/familjen-grotesk-latin-wght-normal.woff2`)).headers.get("cache-control") ?? "", /immutable/);
  assert.equal((await fetch(`${base}/assets/../src/server.ts`)).status, 404);
  assert.equal((await fetch(`${base}/assets/nothing.js`)).status, 404);
});

test("the icons are in the page itself: a gate would answer Safari's request for them with its sign-in", async () => {
  const html = await (await fetch(`${base}/`)).text();
  const icons = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)" href="([^"]+)"/g)].map((m) => m[1] as string);
  assert.equal(icons.length, 3);
  assert.ok(icons.every((href) => /^data:image\/(png|svg\+xml);base64,/.test(href)));
  const touch = Buffer.from(icons[2]?.split(",")[1] ?? "", "base64");
  assert.equal(touch.readUInt32BE(16), 180, "the width of the home screen's PNG");
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest" crossorigin="use-credentials">/);
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="MeTube">/);
});

test("the worker knows the page's files, every one of them served, and never a video", async () => {
  const res = await fetch(`${base}/sw.js`);
  const body = await res.text();
  assert.match(res.headers.get("content-type") ?? "", /javascript/);
  assert.equal(res.headers.get("cache-control"), "no-cache");
  assert.equal(res.headers.get("content-security-policy"), WORKER_CSP);
  assert.match(WORKER_CSP, /connect-src 'self' https:\/\/i\.ytimg\.com(;|$)/);
  const { version, files } = JSON.parse(/^self\.SHELL = (.+);\n/.exec(body)?.[1] ?? "{}") as { version: string; files: string[] };
  assert.ok(version.length >= 12);
  for (const file of ["/", "/manifest.webmanifest", "/assets/app.js", "/assets/offline.js", "/assets/app.css", "/assets/fonts/familjen-grotesk-latin-wght-normal.woff2"]) assert.ok(files.includes(file), file);
  for (const file of files) assert.equal((await fetch(`${base}${file}`, { redirect: "error" })).status, 200, file);
  assert.equal((await fetch(`${base}/sw.js`, { headers: { "If-None-Match": res.headers.get("etag") ?? "" } })).status, 304);
});

test("gives the library, and says 304 while it has not changed", async () => {
  const res = await fetch(`${base}/api/library`);
  const lib = (await res.json()) as Library;
  assert.equal(lib.items.length, 22);
  assert.equal(lib.active.length, 1);
  assert.ok(lib.channels.some((c) => c.name === "Studio Onze"));
  assert.ok(lib.items.every((i) => /^\/thumb\/[\w-]{16}\.svg\?v=2$/.test(i.thumb.small)));
  assert.equal((await fetch(`${base}/api/library`, { headers: { "If-None-Match": res.headers.get("etag") ?? "" } })).status, 304);
});

test("remembers a position per person, and shelves the video to resume", async () => {
  const id = await titled("Peut-on");
  assert.equal((await post(`/api/progress/${id}`, { position: 12, duration: 30 }, { ...own(), "X-Forwarded-Email": "A@example.org" })).status, 204);
  assert.deepEqual((await library({ "X-Forwarded-Email": "a@example.org" })).resume, [id]);
  assert.deepEqual((await library({ "X-Forwarded-Email": "b@example.org" })).resume, []);
  assert.equal((await post(`/api/progress/${id}`, { position: 29.5, duration: 30 }, { ...own(), "X-Forwarded-Email": "a@example.org" })).status, 204);
  const mine = await library({ "X-Forwarded-Email": "a@example.org" });
  assert.deepEqual(mine.resume, []);
  assert.equal(mine.items.find((i) => i.id === id)?.progress?.watched, true);
  assert.equal((await post(`/api/watched/${id}`, { watched: false }, { ...own(), "X-Forwarded-Email": "a@example.org" })).status, 204);
  assert.ok((await library({ "X-Forwarded-Email": "a@example.org" })).unwatched.includes(id));
});

test("gives a video's views and likes, and nulls for what is not known", async () => {
  const items = (await library()).items;
  const figures = async (title: RegExp) => (await fetch(`${base}/api/figures/${items.find((i) => title.test(i.title))?.id}`)).json();
  assert.deepEqual(await figures(/28 mm/), { views: 1_214_806, likes: 48_312 });
  assert.deepEqual(await figures(/contre-jour/), { views: 312_954, likes: null });
  assert.deepEqual(await figures(/horloger/), { views: null, likes: null }, "never read");
  assert.deepEqual(await figures(/API du web/), { views: null, likes: null }, "not on YouTube");
  assert.equal((await fetch(`${base}/api/figures/unknown000`)).status, 404);
});

test("keeps favourites per person, the last chosen first", async () => {
  const mine = { "X-Forwarded-Email": "fan@example.org" };
  const [first, second] = [await titled("La rue"), await titled("Peut-on")];
  assert.equal((await post(`/api/favourite/${first}`, { favourite: true }, { ...own(), ...mine })).status, 204);
  clock += 1000;
  await post(`/api/favourite/${second}`, { favourite: true }, { ...own(), ...mine });
  const lib = await library(mine);
  assert.deepEqual(lib.favourites, [second, first]);
  assert.equal(lib.items.find((i) => i.id === first)?.favourite, true);
  assert.deepEqual((await library()).favourites, [], "someone else's");
  await post(`/api/favourite/${second}`, { favourite: false }, { ...own(), ...mine });
  assert.deepEqual((await library(mine)).favourites, [first]);
  assert.equal((await post("/api/favourite/unknown000", { favourite: true })).status, 404);
});

test("refuses a change that does not come from its own page", async () => {
  const id = await titled("Peut-on");
  assert.equal((await post(`/api/progress/${id}`, { position: 1, duration: 30 }, { Origin: "https://evil.example", "Content-Type": "application/json" })).status, 403);
  assert.equal((await post(`/api/progress/${id}`, { position: 1, duration: 30 }, { "Content-Type": "application/json" })).status, 403);
  assert.equal((await post(`/api/progress/${id}`, { position: 1, duration: 30 }, { ...own(), "Sec-Fetch-Site": "same-site" })).status, 403);
  // A form cannot send JSON across sites; anything else than JSON is refused outright.
  assert.equal((await fetch(`${base}/api/add`, { method: "POST", headers: { Origin: base, "Content-Type": "text/plain" }, body: "{}" })).status, 415);
  assert.equal((await post("/api/add", { url: "x".repeat(20_000) })).status, 413);
});

test("pipes the file with its ranges, and offers it as a download", async () => {
  const id = await titled("La rue");
  const whole = await fetch(`${base}/media/${id}`, { method: "HEAD" });
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get("content-type"), "video/mp4");
  const size = Number(whole.headers.get("content-length"));
  assert.ok(size > 10_000);
  const part = await fetch(`${base}/media/${id}`, { headers: { Range: "bytes=100-199" } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), `bytes 100-199/${size}`);
  assert.equal((await part.arrayBuffer()).byteLength, 100);
  assert.equal((await fetch(`${base}/media/${id}`, { headers: { Range: `bytes=${size}-` } })).status, 416);
  const download = await fetch(`${base}/media/${id}?download=1`, { method: "HEAD" });
  assert.match(download.headers.get("content-disposition") ?? "", /^attachment; filename\*=UTF-8''La%20rue/);
  assert.equal((await fetch(`${base}/media/aaaaaaaaaaaaaaaa`)).status, 404);
});

test("describes a video to the player: its subtitles and what comes next", async () => {
  const id = await titled("La rue");
  const watch = (await (await fetch(`${base}/api/watch/${id}`)).json()) as { item: { title: string }; tracks: { lang: string; src: string }[]; next: { title: string }[] };
  assert.deepEqual(watch.tracks, [{ lang: "fr", src: `/subs/${id}/fr.vtt` }, { lang: "en", src: `/subs/${id}/en.vtt` }]);
  assert.match(watch.next[0]?.title ?? "", /^Exposer pour/);
  const vtt = await fetch(`${base}/subs/${id}/fr.vtt`);
  assert.equal(vtt.headers.get("content-type"), "text/vtt; charset=utf-8");
  assert.match(await vtt.text(), /^WEBVTT/);
  assert.equal((await fetch(`${base}/subs/${id}/de.vtt`)).status, 404);
  // A failed download and one in flight cannot be watched.
  assert.equal((await fetch(`${base}/api/watch/${await titled("Une étagère")}`)).status, 404);
  assert.equal((await fetch(`${base}/api/watch/${await titled("Remonter")}`)).status, 404);
});

test("adds a link, refuses what is not one, and lists it once MeTube has it", async () => {
  assert.equal((await post("/api/add", { url: "javascript:alert(1)" })).status, 400);
  assert.equal((await post("/api/add", { url: "https://user:pw@example.org/v" })).status, 400);
  assert.equal((await post("/api/add", { url: "https://example.org/v/new", audio: true })).status, 204);
  const added = (await library()).items.find((i) => i.source === "https://example.org/v/new");
  assert.equal(added?.state, "active");
  assert.equal(added?.audio, true);
  clock += 60_000;
  assert.equal((await library()).items.find((i) => i.source === "https://example.org/v/new")?.state, "done");
});

test("deletes after looking the download up again, and forgets its position", async () => {
  const id = await titled("Session Onze — trio");
  await post(`/api/progress/${id}`, { position: 10, duration: 30 });
  const res = await post(`/api/delete/${id}`, {});
  assert.deepEqual(await res.json(), { fileGone: true });
  const lib = await library();
  assert.equal(lib.items.some((i) => i.id === id), false);
  assert.equal((await post(`/api/delete/${id}`, {})).status, 404);
  assert.equal((await fetch(`${base}/media/${id}`)).status, 404);
});

test("keeps the theme and the language in cookies the server reads", async () => {
  const res = await post("/api/prefs", { theme: "dark", lang: "fr" });
  assert.equal(res.status, 204);
  const cookies = res.headers.getSetCookie();
  assert.match(cookies[0] ?? "", /^theme=dark; Path=\/; Max-Age=34560000; SameSite=Lax; HttpOnly$/);
  assert.match(cookies[1] ?? "", /^lang=fr;/);
  const reset = await post("/api/prefs", { theme: "system", lang: "xx" }, { ...own(), "X-Forwarded-Proto": "https" });
  assert.deepEqual(reset.headers.getSetCookie(), ["theme=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly; Secure"]);
});

test("asks for the manifest with the session, or a gate in front answers it with its sign-in page", async () => {
  const page = await (await fetch(`${base}/`)).text();
  const link = /<link rel="manifest"[^>]*>/.exec(page)?.[0] ?? "";
  assert.ok(link.includes('crossorigin="use-credentials"'), link);
});

test("answers the small things: health, a drawn cover, the manifest, an unknown path", async () => {
  assert.equal(await (await fetch(`${base}/healthz`)).text(), "ok\n");
  const cover = await fetch(`${base}/thumb/abcdefgh12345678.svg`);
  assert.equal(cover.headers.get("content-type"), "image/svg+xml");
  assert.match(await cover.text(), /^<svg /);
  assert.equal((await fetch(`${base}/manifest.webmanifest`)).headers.get("content-type"), "application/manifest+json");
  assert.equal((await fetch(`${base}/apple-touch-icon.png`)).status, 200);
  assert.equal((await fetch(`${base}/nothing`)).status, 404);
  assert.equal((await fetch(`${base}/api/library`, { method: "DELETE", headers: { Origin: base } })).status, 405);
});

test("when MeTube stops answering, the last list stays and the answer says so", async () => {
  let down = false;
  const demo = createDemo({ now: () => clock });
  const store = await openStore(null);
  const config = readConfig({ METUBE_URL: "demo", NODE_ENV: "production" });
  const flaky = createMeTube("http://demo", config, (url, init) => (down ? Promise.reject(new TypeError("fetch failed")) : demo.fetch(url, init)));
  const handle = await createApp({ config, metube: flaky, store, lookup: createChannelLookup(store, fetch, false), figures: createFiguresLookup(store, fetch, false), thumbs: () => null, version: "9.9.9", codename: "", publicDir: join(root, "public"), now: () => clock });
  const other = createServer((req, res) => void handle(req, res));
  await new Promise<void>((resolve) => other.listen(0, "127.0.0.1", resolve));
  const at = `http://127.0.0.1:${(other.address() as AddressInfo).port}`;
  try {
    const before = (await (await fetch(`${at}/api/library`)).json()) as Library & { metube: { ok: boolean; kind?: string } };
    assert.equal(before.metube.ok, true);
    down = true;
    clock += 5_000;
    const during = (await (await fetch(`${at}/api/library`)).json()) as typeof before;
    assert.deepEqual([during.metube.ok, during.metube.kind, during.items.length], [false, "network", before.items.length]);
    // A change, on the other hand, fails out loud.
    const res = await fetch(`${at}/api/add`, { method: "POST", headers: { Origin: at, "Content-Type": "application/json" }, body: JSON.stringify({ url: "https://example.org/v" }) });
    assert.deepEqual([res.status, ((await res.json()) as { error: string }).error], [502, "network"]);
  } finally {
    other.close();
  }
});

test("whose a video is: whoever pasted its link, the main account otherwise, and anyone who takes it", async () => {
  const at = "https://www.youtube.com/watch?v=";
  const listed: string[] = [`${at}already0001`, `${at}already0002`];
  const failed = `${at}failed00001`;
  let arrivals: Record<string, string[]> = {};
  let meanwhile: () => Promise<void> = async () => {};
  const answer = (data: unknown) => new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });
  const config = readConfig({ METUBE_URL: "http://metube", PROFILE_HEADERS: "x-forwarded-email", MAIN_PROFILE: "Main@example.org", NODE_ENV: "production" });
  const metube = createMeTube("http://metube", config, async (url, init) => {
    if (!url.endsWith("/add")) return answer({ done: [...listed.map((key) => ({ url: key, title: key, status: "finished", filename: "v.mp4" })), { url: failed, title: failed, status: "error" }] });
    // MeTube files a link under the page's own address, and a playlist under each of its videos.
    const { url: link } = JSON.parse(String(init?.body)) as { url: string };
    await meanwhile();
    for (const key of arrivals[link] ?? []) if (!listed.includes(key)) listed.push(key);
    return answer({ status: "ok" });
  });
  const store = await openStore(null);
  const handle = await createApp({ config, metube, store, lookup: createChannelLookup(store, fetch, false), figures: createFiguresLookup(store, fetch, false), version: "9.9.9", codename: "", publicDir: join(root, "public") });
  const shared = createServer((req, res) => void handle(req, res));
  await new Promise<void>((resolve) => shared.listen(0, "127.0.0.1", resolve));
  const home = `http://127.0.0.1:${(shared.address() as AddressInfo).port}`;
  const as = (who: string | null) => ({ Origin: home, "Content-Type": "application/json", ...(who ? { "X-Forwarded-Email": `${who}@example.org` } : {}) });
  const send = async (who: string | null, path: string, body: unknown) => (await fetch(`${home}${path}`, { method: "POST", headers: as(who), body: JSON.stringify(body) })).status;
  const seen = async (who: string | null) => (await (await fetch(`${home}/api/library`, { headers: as(who) })).json()) as Library;
  const mine = async (who: string) => (await seen(who)).items.filter((i) => i.mine).map((i) => i.source.slice(at.length)).sort();
  try {
    assert.deepEqual(await mine("main"), ["already0001", "already0002", "failed00001"]);
    assert.deepEqual(await mine("other"), []);

    // A short link, listed under its long address.
    arrivals = { "https://youtu.be/pasted00001": [`${at}pasted00001`] };
    assert.equal(await send("other", "/api/add", { url: "https://youtu.be/pasted00001" }), 204);
    assert.deepEqual(await mine("other"), ["pasted00001"]);
    assert.equal((await mine("main")).includes("pasted00001"), false);
    assert.deepEqual((await seen("main")).items.find((i) => i.source.endsWith("pasted00001"))?.owners, ["other"]);

    // A playlist, while somebody else pastes a video of their own.
    const list = "https://www.youtube.com/playlist?list=PL1";
    arrivals = { [list]: [`${at}playlist001`, `${at}playlist002`], [`${at}between0001`]: [`${at}between0001`] };
    meanwhile = async () => {
      meanwhile = async () => {};
      await send("main", "/api/add", { url: `${at}between0001` });
    };
    await send("other", "/api/add", { url: list });
    assert.deepEqual(await mine("other"), ["pasted00001", "playlist001", "playlist002"]);
    assert.ok((await mine("main")).includes("between0001"));

    // Pasting what is already there shares it; trying a failed one again does not.
    await send("other", "/api/add", { url: `${at}already0001` });
    await send("other", "/api/add", { url: failed, retry: true });
    assert.deepEqual(await mine("other"), ["already0001", "pasted00001", "playlist001", "playlist002"]);
    assert.ok((await mine("main")).includes("already0001"));

    // By hand, one way and the other.
    const id = (await seen("other")).items.find((i) => i.source.endsWith("already0002"))?.id;
    assert.equal(await send("other", `/api/mine/${id}`, { mine: true }), 204);
    assert.ok((await mine("other")).includes("already0002"));
    assert.ok((await mine("main")).includes("already0002"));
    assert.equal(await send("main", `/api/mine/${id}`, { mine: false }), 204);
    assert.equal((await mine("main")).includes("already0002"), false);
    assert.ok((await mine("other")).includes("already0002"));

    // Nobody named: one library, and nothing to claim.
    assert.equal((await seen(null)).person, null);
    assert.equal(await send(null, `/api/mine/${id}`, { mine: true }), 400);
    assert.equal(await send("main", "/api/mine/unknown000", { mine: true }), 404);
  } finally {
    shared.close();
  }
});
