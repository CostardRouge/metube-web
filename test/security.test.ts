import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptableMediaUrl, cookie, CSP, sameOriginRequest } from "../src/security.ts";

test("a read is always let through; a change must come from the same origin", () => {
  assert.equal(sameOriginRequest("GET", {}), true);
  assert.equal(sameOriginRequest("POST", { origin: "https://metube-web.steeve.website", host: "metube-web.steeve.website" }), true);
  assert.equal(sameOriginRequest("POST", { origin: "https://metube-web.steeve.website", host: "metube-web.steeve.website", "sec-fetch-site": "same-origin" }), true);
  // A sibling page of the same site: the gate's cookie would let it in, this does not.
  assert.equal(sameOriginRequest("POST", { origin: "https://other.steeve.website", host: "metube-web.steeve.website" }), false);
  assert.equal(sameOriginRequest("POST", { origin: "https://metube-web.steeve.website", host: "metube-web.steeve.website", "sec-fetch-site": "same-site" }), false);
  assert.equal(sameOriginRequest("POST", { host: "metube-web.steeve.website" }), false);
  assert.equal(sameOriginRequest("POST", { origin: "null", host: "metube-web.steeve.website" }), false);
  assert.equal(sameOriginRequest("DELETE", { origin: "http://localhost:4320", host: "localhost:4320" }), true);
});

test("a link to add is http(s), without credentials", () => {
  assert.equal(acceptableMediaUrl(" https://www.youtube.com/watch?v=abcdefghijk "), "https://www.youtube.com/watch?v=abcdefghijk");
  for (const bad of ["javascript:alert(1)", "file:///etc/passwd", "ftp://e.org/a", "https://u:p@e.org/", "watch?v=1", "", 12, null, `https://e.org/${"a".repeat(2000)}`]) assert.equal(acceptableMediaUrl(bad), null, String(bad));
});

test("the policy allows this origin, YouTube's thumbnails, and nothing inline", () => {
  assert.match(CSP, /script-src 'self'(;|$)/);
  assert.match(CSP, /style-src 'self'(;|$)/);
  assert.match(CSP, /img-src 'self' data: https:\/\/i\.ytimg\.com(;|$)/);
  assert.match(CSP, /frame-ancestors 'none'/);
  assert.doesNotMatch(CSP, /unsafe/);
});

test("reads a cookie by its name", () => {
  assert.equal(cookie("a=1; theme=dark; lang=fr", "theme"), "dark");
  assert.equal(cookie("xtheme=dark", "theme"), undefined);
  assert.equal(cookie(undefined, "theme"), undefined);
});
