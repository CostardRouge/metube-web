// The guards every response and every request pass. Pure, unit-tested; a
// drift test holds the policy to what the pages really load.

// No inline script or style anywhere, so the policy forbids both outright.
// i.ytimg.com serves YouTube's thumbnails; everything else is this origin.
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: https://i.ytimg.com",
  "media-src 'self'",
  "connect-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "object-src 'none'",
].join("; ");

/** The worker keeps the library's pictures for a day without a network: it alone may read them from YouTube. */
export const WORKER_CSP = CSP.replace("connect-src 'self'", "connect-src 'self' https://i.ytimg.com");

export const COMMON_HEADERS: Record<string, string> = {
  "Content-Security-Policy": CSP,
  "X-Content-Type-Options": "nosniff",
  // Thumbnails are asked of YouTube without saying which page wanted them.
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  // A private library: nothing here is for a search engine.
  "X-Robots-Tag": "noindex, nofollow",
};

/**
 * A request that changes something must come from one of our own pages:
 * Origin names this host (every current browser sends it on a POST, a beacon
 * included), and Sec-Fetch-Site, when sent, says same-origin. The gate in
 * front (Cloudflare Access, oauth2-proxy) signs people in with a cookie every
 * sibling page of the domain can ride; this is what stops them.
 */
export function sameOriginRequest(method: string, headers: { origin?: string | undefined; host?: string | undefined; "sec-fetch-site"?: string | undefined }): boolean {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  const site = headers["sec-fetch-site"];
  if (site && site !== "same-origin") return false;
  if (!headers.origin || !headers.host) return false;
  try {
    return new URL(headers.origin).host === headers.host;
  } catch {
    return false;
  }
}

/** What a media URL may be: http(s), no credentials, not absurdly long. */
export function acceptableMediaUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2000) return null;
  try {
    const url = new URL(value.trim());
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** A cookie's value by name, from the Cookie header. */
export function cookie(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return undefined;
}
