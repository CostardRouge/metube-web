// What the pages ask of their own server. Every answer is JSON; a failure is
// an ApiError carrying the kind the server named.

export class ApiError extends Error {
  constructor(kind, detail = "", status = 0) {
    super(kind);
    this.kind = kind;
    this.detail = detail;
    this.status = status;
  }
}

async function call(path, { method = "GET", body, headers = {}, signal } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      // A gate in front (Cloudflare Access, oauth2-proxy) answers an expired session with a redirect to its sign-in page.
      redirect: "manual",
      signal,
    });
  } catch {
    throw new ApiError("offline");
  }
  if (res.type === "opaqueredirect" || (res.status >= 300 && res.status <= 399 && res.status !== 304)) throw new ApiError("access", "", res.status);
  if (res.status === 304 || res.status === 204) return { status: res.status, data: null, etag: res.headers.get("ETag") };
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? "http", data?.detail ?? String(res.status), res.status);
  return { status: res.status, data, etag: res.headers.get("ETag") };
}

export const api = {
  /** The library, or null when it has not changed since `etag`. A request that hangs is given up: it would stop the polling. */
  async library(etag) {
    const { data, etag: next } = await call("/api/library", { headers: etag ? { "If-None-Match": etag } : {}, signal: AbortSignal.timeout(30_000) });
    return data ? { library: data, etag: next } : null;
  },
  watch: async (id) => (await call(`/api/watch/${id}`)).data,
  /** Views and likes on YouTube, null when unknown. The server may ask YouTube first: a second or two. */
  figures: async (id) => (await call(`/api/figures/${id}`)).data,
  progress: (id, body) => call(`/api/progress/${id}`, { method: "POST", body }),
  watched: (id, watched) => call(`/api/watched/${id}`, { method: "POST", body: { watched } }),
  favourite: (id, favourite) => call(`/api/favourite/${id}`, { method: "POST", body: { favourite } }),
  mine: (id, mine) => call(`/api/mine/${id}`, { method: "POST", body: { mine } }),
  remove: async (id) => (await call(`/api/delete/${id}`, { method: "POST", body: {} })).data,
  /** `retry`: a failed download asked again, which stays whose it was. */
  add: (url, audio, retry = false) => call("/api/add", { method: "POST", body: { url, audio, retry } }),
  prefs: (body) => call("/api/prefs", { method: "POST", body }),
  /** A last position sent while the page is leaving: a beacon outlives it. */
  beacon(id, body) {
    return navigator.sendBeacon(`/api/progress/${id}`, new Blob([JSON.stringify(body)], { type: "application/json" }));
  },
};
