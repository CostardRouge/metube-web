// Every request: the page, its assets, and the few things the page asks —
// the library, a position to remember, a download to delete or to add, and
// the files themselves, piped from MeTube so the browser never needs MeTube's
// address or its credentials.

import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join } from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import type { ChannelLookup } from "./channels.ts";
import { type Config, profileName } from "./config.ts";
import type { FiguresLookup } from "./figures.ts";
import { type Download, filePath, isFrom, subtitlePath, videoId } from "./history.ts";
import { parseTheme, type Shell, shell } from "./html.ts";
import { LANGS, type Lang, pickLang } from "./i18n.ts";
import { buildLibrary, idOf, nextProgress, ownersOf, type Thumbs, upNext, youtubeThumbs } from "./library.ts";
import { type ErrorKind, type MeTube, MeTubeError } from "./metube.ts";
import { acceptableMediaUrl, COMMON_HEADERS, cookie, sameOriginRequest, WORKER_CSP } from "./security.ts";
import type { Store } from "./store.ts";
import { coverSvg } from "./thumb.ts";

export type Deps = {
  config: Config;
  metube: MeTube;
  store: Store;
  lookup: ChannelLookup;
  figures: FiguresLookup;
  thumbs?: Thumbs;
  version: string;
  codename: string;
  publicDir: string;
  /** Who is looking when no header names anybody: the demo's visitor. Left out: nobody in particular. */
  visitor?: string;
  now?: () => number;
};

const TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
};

const MEDIA_TYPES: Record<string, string> = { ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mkv": "video/x-matroska", ".mov": "video/quicktime", ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".opus": "audio/ogg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".flac": "audio/flac", ".aac": "audio/aac" };

type Asset = { body: Buffer; type: string; etag: string; immutable: boolean };

async function loadAssets(dir: string, prefix = ""): Promise<Map<string, Asset>> {
  const assets = new Map<string, Asset>();
  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) for (const [k, v] of await loadAssets(dir, path)) assets.set(k, v);
    else if (TYPES[extname(entry.name)]) {
      const body = await readFile(join(dir, path));
      // A font never changes under its name; the rest is revalidated at each load, so a deploy shows at once.
      assets.set(path, { body, type: TYPES[extname(entry.name)] as string, etag: `"${createHash("sha256").update(body).digest("base64url").slice(0, 20)}"`, immutable: path.startsWith("fonts/") });
    }
  }
  return assets;
}

class HttpError extends Error {
  status: number;
  kind: string;
  constructor(status: number, kind: string) {
    super(kind);
    this.status = status;
    this.kind = kind;
  }
}

const STATUS_OF: Record<ErrorKind, number> = { network: 502, auth: 502, access: 502, forbidden: 502, bad_request: 502, http: 502, bad_response: 502, not_found: 404, metube: 422 };

const ID = "([\\w-]{8,32})";
const SUBTITLES_FOR_MS = 10 * 60_000;
const BODY_LIMIT = 16 * 1024;

export async function createApp(deps: Deps): Promise<(req: IncomingMessage, res: ServerResponse) => Promise<void>> {
  const { config, metube, store, lookup, figures } = deps;
  const now = deps.now ?? Date.now;
  const thumbs = deps.thumbs ?? youtubeThumbs;
  let assets = await loadAssets(deps.publicDir);

  // ---- what MeTube lists, read at most every second and a half whoever asks

  let cache: { at: number; downloads: Download[]; byId: Map<string, Download>; problem: { kind: ErrorKind; detail: string } | null } = { at: Number.NEGATIVE_INFINITY, downloads: [], byId: new Map(), problem: null };
  let reading: Promise<void> | null = null;
  const sync = async (maxAgeMs = 1500): Promise<void> => {
    if (now() - cache.at < maxAgeMs) return;
    reading ??= (async () => {
      try {
        const downloads = await metube.history();
        cache = { at: now(), downloads, byId: new Map(downloads.map((d) => [idOf(d.key), d])), problem: null };
        store.prune(new Set(downloads.map((d) => d.key)), now());
        lookup.want(downloads.map(videoId).filter((id): id is string => id !== null));
      } catch (error) {
        if (!(error instanceof MeTubeError)) throw error;
        // The last list stays: a page that shows yesterday's library beats an empty one.
        cache = { ...cache, at: now(), problem: { kind: error.kind, detail: error.detail } };
      } finally {
        reading = null;
      }
    })();
    await reading;
  };
  const stale = () => {
    cache.at = Number.NEGATIVE_INFINITY;
  };

  const subtitles = new Map<string, { at: number; langs: string[] }>();
  const subtitlesOf = async (d: Download): Promise<string[]> => {
    const known = subtitles.get(d.key);
    if (known && now() - known.at < SUBTITLES_FOR_MS) return known.langs;
    const found = await Promise.all(
      config.subtitleLangs.map(async (lang) => {
        const path = subtitlePath(d, lang);
        return path && (await metube.exists(path).catch(() => false)) ? lang : null;
      }),
    );
    const langs = found.filter((l): l is string => l !== null);
    subtitles.set(d.key, { at: now(), langs });
    return langs;
  };

  // ---- small helpers

  /** The person the gate in front names, or null. */
  const personOf = (req: IncomingMessage): string | null => {
    for (const name of config.profileHeaders) {
      const value = req.headers[name];
      const person = profileName(Array.isArray(value) ? value[0] : value);
      if (person) return person;
    }
    return deps.visitor ?? null;
  };
  /** Whose positions: that person's, else one shared profile. */
  const profileOf = (req: IncomingMessage): string => personOf(req) ?? "everyone";

  /**
   * What a link brought becomes the videos of whoever pasted it. MeTube does
   * not say which entries a link made: the video itself is recognised by its
   * address, and a playlist (or a link that leads elsewhere) by what was not
   * listed before. What somebody else claimed meanwhile stays theirs.
   */
  const claim = async (person: string, link: string, before: Set<string> | null) => {
    // A reading begun before MeTube took the link would not have it.
    await reading;
    await sync(0);
    const own = cache.downloads.filter((d) => isFrom(d, link));
    for (const d of own) store.setOwners(d.key, before?.has(d.key) ? [...ownersOf(d.key, store.owners(), config.mainProfile), person] : [person]);
    if (!before || (own.length && !/[?&]list=/.test(link))) return;
    for (const d of cache.downloads) if (!before.has(d.key) && !Object.hasOwn(store.owners(), d.key)) store.setOwners(d.key, [person]);
  };

  const send = (res: ServerResponse, status: number, body: string | Buffer | null, headers: Record<string, string> = {}) => {
    res.writeHead(status, body === null ? headers : { ...headers, "Content-Length": Buffer.byteLength(body) });
    res.end(res.req.method === "HEAD" ? undefined : (body ?? undefined));
  };
  const json = (res: ServerResponse, status: number, value: unknown, headers: Record<string, string> = {}) => send(res, status, JSON.stringify(value), { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });

  const readBody = async (req: IncomingMessage): Promise<Record<string, unknown>> => {
    if (!(req.headers["content-type"] ?? "").startsWith("application/json")) throw new HttpError(415, "bad_request");
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += (chunk as Buffer).length;
      if (size > BODY_LIMIT) throw new HttpError(413, "bad_request");
      chunks.push(chunk as Buffer);
    }
    try {
      const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      if (typeof value === "object" && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
    } catch {
      // Falls through to the refusal below.
    }
    throw new HttpError(400, "bad_request");
  };

  const found = async (id: string, states: Download["state"][]): Promise<Download> => {
    await sync();
    let d = cache.byId.get(id);
    if (!d) {
      // Just added, or the list is a second old: ask once more before saying no.
      await sync(0);
      d = cache.byId.get(id);
    }
    if (!d || !states.includes(d.state)) throw new HttpError(404, "not_found");
    return d;
  };

  const asset = async (req: IncomingMessage, res: ServerResponse, path: string) => {
    if (config.dev) assets = await loadAssets(deps.publicDir);
    const a = assets.get(path);
    if (!a) throw new HttpError(404, "not_found");
    const headers = { "Content-Type": a.type, ETag: a.etag, "Cache-Control": a.immutable ? "public, max-age=31536000, immutable" : "no-cache" };
    if (req.headers["if-none-match"] === a.etag) return send(res, 304, null, headers);
    send(res, 200, a.body, headers);
  };

  const pageFor = (lang: Lang, theme: Shell["theme"]): string =>
    shell({
      lang,
      theme,
      version: deps.version,
      codename: deps.codename,
      demo: config.demo,
      metubeUrl: config.metubePublicUrl,
      asset: (file) => `/assets/${file}`,
      inline: (file) => {
        const a = assets.get(file) as Asset;
        return `data:${a.type};base64,${a.body.toString("base64")}`;
      },
    });

  /** The worker that answers offline, told which files make the page. A new version of any of them makes it a new worker. */
  const worker = async (req: IncomingMessage, res: ServerResponse) => {
    if (config.dev) assets = await loadAssets(deps.publicDir);
    const files = [...assets.keys()].filter((path) => /\.(js|css|woff2)$/.test(path) && path !== "sw.js").sort();
    const hash = createHash("sha256");
    for (const file of files) hash.update(`${file} ${assets.get(file)?.etag}\n`);
    for (const lang of LANGS) hash.update(pageFor(lang, "system"));
    const self = { version: hash.digest("base64url").slice(0, 16), files: ["/", "/manifest.webmanifest", ...files.map((file) => `/assets/${file}`)] };
    const body = `self.SHELL = ${JSON.stringify(self)};\n${assets.get("sw.js")?.body.toString("utf8")}`;
    const etag = `"${createHash("sha256").update(body).digest("base64url").slice(0, 20)}"`;
    const headers = { "Content-Type": TYPES[".js"] as string, ETag: etag, "Cache-Control": "no-cache", "Content-Security-Policy": WORKER_CSP };
    if (req.headers["if-none-match"] === etag) return send(res, 304, null, headers);
    send(res, 200, body, headers);
  };

  const libraryFor = (req: IncomingMessage) => buildLibrary(cache.downloads, store.progressOf(profileOf(req)), store.channels(), thumbs, { favourites: store.favouritesOf(profileOf(req)), channelUrls: store.channelUrls(), owners: store.owners(), person: personOf(req), main: config.mainProfile });

  // ---- the files, piped from MeTube with their ranges

  const media = async (req: IncomingMessage, res: ServerResponse, d: Download, download: boolean) => {
    const gone = new AbortController();
    res.on("close", () => gone.abort());
    const range = typeof req.headers.range === "string" ? req.headers.range : undefined;
    const upstream = await metube.open(filePath(d), { range, signal: gone.signal });
    if (upstream.status === 404) {
      await upstream.body?.cancel();
      throw new HttpError(404, "gone");
    }
    if (upstream.status !== 200 && upstream.status !== 206 && upstream.status !== 416) {
      await upstream.body?.cancel();
      throw new MeTubeError(upstream.status >= 300 && upstream.status <= 399 ? "access" : "http", String(upstream.status));
    }
    const headers: Record<string, string> = { "Cache-Control": "private, max-age=3600", "Accept-Ranges": "bytes" };
    for (const name of ["content-length", "content-range", "last-modified", "etag"]) {
      const value = upstream.headers.get(name);
      if (value) headers[name] = value;
    }
    const name = (d.filename ?? "").split("/").pop() ?? "";
    const type = upstream.headers.get("content-type") ?? "";
    headers["Content-Type"] = /^(video|audio)\//.test(type) ? type : (MEDIA_TYPES[extname(name).toLowerCase()] ?? "application/octet-stream");
    if (download) headers["Content-Disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(name)}`;
    res.writeHead(upstream.status, headers);
    if (req.method === "HEAD" || !upstream.body) {
      await upstream.body?.cancel();
      res.end();
      return;
    }
    const body = Readable.fromWeb(upstream.body as ReadableStream<Uint8Array>);
    // A viewer who seeks or leaves closes the connection: that is not an error to report.
    body.on("error", () => res.destroy());
    body.pipe(res);
  };

  // ---- the routes

  const route = async (req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> => {
    const method = req.method ?? "GET";
    const path = url.pathname;
    const read = method === "GET" || method === "HEAD";
    const match = (pattern: string) => new RegExp(`^${pattern}$`).exec(path);
    let m: RegExpExecArray | null;

    if (read && path === "/healthz") return send(res, 200, "ok\n", { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });

    if (read && (path === "/" || match(`/watch/${ID}`))) {
      const page = pageFor(pickLang(cookie(req.headers.cookie, "lang"), req.headers["accept-language"]), parseTheme(cookie(req.headers.cookie, "theme")));
      return send(res, 200, page, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", Vary: "Cookie, Accept-Language" });
    }

    if (read && path.startsWith("/assets/")) return asset(req, res, path.slice("/assets/".length));
    if (read && path === "/sw.js") return worker(req, res);
    if (read && path === "/manifest.webmanifest") return asset(req, res, "manifest.webmanifest");
    if (read && path === "/apple-touch-icon.png") return asset(req, res, "icons/apple-touch-icon.png");
    if (read && path === "/favicon.ico") return asset(req, res, "icons/favicon-32.png");

    m = read ? match(`/thumb/${ID}\\.svg`) : null;
    if (m) return send(res, 200, coverSvg(m[1] as string), { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=31536000, immutable" });

    if (read && path === "/api/library") {
      await sync();
      const body = JSON.stringify({ ...libraryFor(req), metube: cache.problem ? { ok: false, ...cache.problem } : { ok: true } });
      const etag = `W/"${createHash("sha1").update(body).digest("base64url")}"`;
      const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache", ETag: etag };
      return req.headers["if-none-match"] === etag ? send(res, 304, null, headers) : send(res, 200, body, headers);
    }

    m = read ? match(`/api/watch/${ID}`) : null;
    if (m) {
      const id = m[1] as string;
      const d = await found(id, ["done"]);
      const library = libraryFor(req);
      const byId = new Map(library.items.map((i) => [i.id, i]));
      const langs = await subtitlesOf(d);
      return json(res, 200, { item: byId.get(id), tracks: langs.map((lang) => ({ lang, src: `/subs/${id}/${lang}.vtt` })), next: upNext(library, id).map((other) => byId.get(other)) });
    }

    // Asked apart from the rest: YouTube takes a second to answer, and the video does not wait for it.
    m = read ? match(`/api/figures/${ID}`) : null;
    if (m) {
      const video = videoId(await found(m[1] as string, ["done"]));
      const known = video ? await figures.of(video) : null;
      return json(res, 200, { views: known?.views ?? null, likes: known?.likes ?? null });
    }

    m = read ? match(`/media/${ID}`) : null;
    if (m) return media(req, res, await found(m[1] as string, ["done"]), url.searchParams.has("download"));

    m = read ? match(`/subs/${ID}/([A-Za-z0-9-]{2,12})\\.vtt`) : null;
    if (m) {
      const d = await found(m[1] as string, ["done"]);
      const lang = m[2] as string;
      const file = config.subtitleLangs.includes(lang) ? subtitlePath(d, lang) : null;
      if (!file) throw new HttpError(404, "not_found");
      const upstream = await metube.open(file, { signal: AbortSignal.timeout(15_000) });
      if (upstream.status !== 200) {
        await upstream.body?.cancel();
        throw new HttpError(404, "not_found");
      }
      const text = await upstream.text();
      return send(res, 200, text.slice(0, 2_000_000), { "Content-Type": "text/vtt; charset=utf-8", "Cache-Control": "private, max-age=600" });
    }

    m = method === "POST" ? match(`/api/progress/${ID}`) : null;
    if (m) {
      const body = await readBody(req);
      const d = await found(m[1] as string, ["done"]);
      const profile = profileOf(req);
      const previous = store.progressOf(profile)[d.key] ?? null;
      store.setProgress(profile, d.key, nextProgress(previous, Number(body.position), Number(body.duration), now(), body.ended === true));
      return send(res, 204, null);
    }

    m = method === "POST" ? match(`/api/watched/${ID}`) : null;
    if (m) {
      const body = await readBody(req);
      const d = await found(m[1] as string, ["done"]);
      const profile = profileOf(req);
      const previous = store.progressOf(profile)[d.key];
      store.setProgress(profile, d.key, { position: 0, duration: previous?.duration ?? 0, lastPlayed: now(), watched: body.watched === true });
      return send(res, 204, null);
    }

    m = method === "POST" ? match(`/api/favourite/${ID}`) : null;
    if (m) {
      const body = await readBody(req);
      const d = await found(m[1] as string, ["done"]);
      store.setFavourite(profileOf(req), d.key, body.favourite === true ? now() : null);
      return send(res, 204, null);
    }

    m = method === "POST" ? match(`/api/mine/${ID}`) : null;
    if (m) {
      const body = await readBody(req);
      const person = personOf(req);
      if (!person) throw new HttpError(400, "bad_request");
      const d = await found(m[1] as string, ["done", "active", "pending", "error"]);
      const others = ownersOf(d.key, store.owners(), config.mainProfile).filter((p) => p !== person);
      store.setOwners(d.key, body.mine === true ? [...others, person] : others);
      return send(res, 204, null);
    }

    m = method === "POST" ? match(`/api/delete/${ID}`) : null;
    if (m) {
      await readBody(req);
      // Looked up again by its id, never trusted from the screen.
      const d = await found(m[1] as string, ["done", "error"]);
      await metube.remove(d.key);
      // MeTube only erases the file with DELETE_FILE_ON_TRASHCAN=ask (or true): say what really happened.
      const fileGone = d.state === "done" ? await metube.exists(filePath(d)).then((there) => !there, () => null) : null;
      store.forget(d.key);
      subtitles.delete(d.key);
      stale();
      return json(res, 200, { fileGone });
    }

    if (method === "POST" && path === "/api/add") {
      const body = await readBody(req);
      const target = acceptableMediaUrl(body.url);
      if (!target) throw new HttpError(400, "invalid_url");
      // Trying a failed download again does not change whose it is.
      const person = body.retry === true ? null : personOf(req);
      if (person) await sync(0);
      const before = cache.problem ? null : new Set(cache.downloads.map((d) => d.key));
      await metube.add(target, { audio: body.audio === true });
      stale();
      if (person) await claim(person, target, before);
      return send(res, 204, null);
    }

    if (method === "POST" && path === "/api/prefs") {
      const body = await readBody(req);
      const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
      const cookies: string[] = [];
      // 400 days: what a browser keeps a cookie for at most. "system" forgets the choice.
      if (typeof body.theme === "string") cookies.push(parseTheme(body.theme) === "system" ? `theme=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly${secure}` : `theme=${parseTheme(body.theme)}; Path=/; Max-Age=34560000; SameSite=Lax; HttpOnly${secure}`);
      if (typeof body.lang === "string" && (LANGS as string[]).includes(body.lang)) cookies.push(`lang=${body.lang}; Path=/; Max-Age=34560000; SameSite=Lax; HttpOnly${secure}`);
      res.setHeader("Set-Cookie", cookies);
      return send(res, 204, null);
    }

    throw new HttpError(read || method === "POST" ? 404 : 405, "not_found");
  };

  return async (req, res) => {
    for (const [name, value] of Object.entries(COMMON_HEADERS)) res.setHeader(name, value);
    try {
      if (!sameOriginRequest(req.method ?? "GET", { origin: req.headers.origin, host: req.headers.host, "sec-fetch-site": req.headers["sec-fetch-site"] as string | undefined })) throw new HttpError(403, "forbidden");
      await route(req, res, new URL(req.url ?? "/", "http://localhost"));
    } catch (error) {
      if (res.headersSent) return void res.destroy();
      if (error instanceof HttpError) return json(res, error.status, { error: error.kind });
      if (error instanceof MeTubeError) return json(res, STATUS_OF[error.kind], { error: error.kind === "not_found" ? "gone" : error.kind, detail: error.detail });
      if (error instanceof Error && error.name === "AbortError") return void res.destroy();
      console.error(`${req.method} ${req.url}:`, error);
      json(res, 500, { error: "http", detail: "500" });
    }
  };
}
