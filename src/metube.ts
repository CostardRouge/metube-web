// The MeTube API client: /version, /history, /add, /delete, and the files.
// The same rules as lib/metube.js of metube-extension: Basic auth and the
// Cloudflare Access service token on every request, and a redirect is never
// followed — MeTube's API never redirects, so a 3xx is a sign-in page in the way.

import { type Download, parseHistory } from "./history.ts";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type ErrorKind = "network" | "auth" | "access" | "forbidden" | "not_found" | "bad_request" | "http" | "bad_response" | "metube";

export class MeTubeError extends Error {
  kind: ErrorKind;
  detail: string;
  constructor(kind: ErrorKind, detail = "") {
    super(`${kind} ${detail}`.trim());
    this.kind = kind;
    this.detail = detail;
  }
}

export type AddOptions = { audio: boolean };

export type MeTube = {
  version(): Promise<{ metube: string; ytdlp: string }>;
  history(): Promise<Download[]>;
  add(url: string, options: AddOptions): Promise<void>;
  remove(key: string): Promise<void>;
  /** A file, as MeTube serves it: the caller reads the status and pipes the body. */
  open(path: string, options?: { range?: string | undefined; signal?: AbortSignal }): Promise<Response>;
  /** Whether a file is served: one byte is asked for, the rest is never downloaded. */
  exists(path: string): Promise<boolean>;
};

export type Credentials = { username: string; password: string; accessClientId: string; accessClientSecret: string };

/** Every header that authenticates a request to MeTube. */
export function authHeaders(c: Credentials): Record<string, string> {
  const headers: Record<string, string> = {};
  if (c.username || c.password) headers.Authorization = `Basic ${Buffer.from(`${c.username}:${c.password}`, "utf8").toString("base64")}`;
  if (c.accessClientId && c.accessClientSecret) {
    headers["CF-Access-Client-Id"] = c.accessClientId;
    headers["CF-Access-Client-Secret"] = c.accessClientSecret;
  }
  return headers;
}

function check(status: number, body: string): void {
  if (status >= 200 && status <= 299) return;
  if (status >= 300 && status <= 399) throw new MeTubeError("access");
  if (status === 401) throw new MeTubeError("auth");
  if (status === 403) throw new MeTubeError("forbidden");
  if (status === 404) throw new MeTubeError("not_found");
  if (status === 400) throw new MeTubeError("bad_request", body.slice(0, 300));
  throw new MeTubeError("http", String(status));
}

export function createMeTube(baseUrl: string, credentials: Credentials, fetchImpl: FetchLike = fetch): MeTube {
  const auth = authHeaders(credentials);

  const call = async (path: string, init: RequestInit, timeoutMs: number | null): Promise<Response> => {
    const signals = [init.signal, timeoutMs === null ? null : AbortSignal.timeout(timeoutMs)].filter((s): s is AbortSignal => !!s);
    try {
      return await fetchImpl(`${baseUrl}${path}`, { ...init, redirect: "manual", headers: { ...auth, ...(init.headers as Record<string, string> | undefined) }, signal: AbortSignal.any(signals) });
    } catch (error) {
      if (init.signal?.aborted) throw error;
      throw new MeTubeError("network", error instanceof Error ? (error.cause instanceof Error ? error.cause.message : error.message) : "");
    }
  };

  const api = async (path: string, body?: unknown, timeoutMs = 20_000): Promise<unknown> => {
    const res = await call(
      path,
      body === undefined ? { headers: { Accept: "application/json" } } : { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(body) },
      timeoutMs,
    );
    const text = await res.text();
    check(res.status, text);
    try {
      return JSON.parse(text);
    } catch {
      throw new MeTubeError("bad_response");
    }
  };

  const answered = (data: unknown): void => {
    const o = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
    if (o.status === "ok") return;
    throw new MeTubeError(o.status === "error" ? "metube" : "bad_response", typeof o.msg === "string" ? o.msg.slice(0, 300) : "");
  };

  return {
    async version() {
      const v = (await api("/version")) as Record<string, unknown>;
      return { metube: typeof v?.version === "string" ? v.version : "?", ytdlp: typeof v?.["yt-dlp"] === "string" ? v["yt-dlp"] : "?" };
    },
    async history() {
      const data = await api("/history");
      try {
        return parseHistory(data);
      } catch {
        throw new MeTubeError("bad_response");
      }
    },
    async add(url, options) {
      // MP4 and M4A play in every browser, Safari included; "any" can be VP9 or AV1 in WebM.
      const body = { url, download_type: options.audio ? "audio" : "video", quality: "best", format: options.audio ? "m4a" : "mp4", auto_start: true };
      // A playlist is expanded before /add answers: allow it time.
      answered(await api("/add", body, 120_000));
    },
    // MeTube only erases the file when it runs with DELETE_FILE_ON_TRASHCAN=ask (or true): the caller checks.
    async remove(key) {
      answered(await api("/delete", { ids: [key], where: "done", delete_files: true }));
    },
    open(path, options = {}) {
      return call(path, { headers: options.range ? { Range: options.range } : {}, ...(options.signal ? { signal: options.signal } : {}) }, null);
    },
    async exists(path) {
      const res = await call(path, { headers: { Range: "bytes=0-0" } }, 10_000);
      await res.body?.cancel();
      if (res.status === 404) return false;
      if (res.status !== 416) check(res.status, "");
      return true;
    },
  };
}
