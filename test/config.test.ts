import assert from "node:assert/strict";
import { test } from "node:test";
import { ConfigError, readConfig } from "../src/config.ts";

test("reads a plain configuration, with its defaults", () => {
  const c = readConfig({ METUBE_URL: "http://metube:8081/" });
  assert.equal(c.metubeUrl, "http://metube:8081");
  assert.equal(c.port, 4320);
  // No sign-in of its own: only the image, which stands behind a gate, listens beyond this machine.
  assert.equal(c.host, "127.0.0.1");
  assert.equal(readConfig({ METUBE_URL: "demo", NODE_ENV: "production" }).host, "0.0.0.0");
  assert.equal(readConfig({ METUBE_URL: "demo", HOST: "192.168.1.20" }).host, "192.168.1.20");
  assert.deepEqual(c.subtitleLangs, ["fr", "en"]);
  assert.equal(c.channelLookup, true);
  assert.equal(c.demo, false);
  assert.deepEqual(c.profileHeaders, []);
});

test("demo mode contacts nothing", () => {
  const c = readConfig({ METUBE_URL: "demo" });
  assert.equal(c.demo, true);
  assert.equal(c.channelLookup, false);
});

test("says every problem at once, and never starts on one", () => {
  assert.throws(
    () => readConfig({ METUBE_URL: "ftp://x", PORT: "0", CF_ACCESS_CLIENT_ID: "id", SUBTITLE_LANGS: "fr,../x", CHANNEL_LOOKUP: "maybe", PROFILE_HEADERS: "x forwarded", METUBE_PUBLIC_URL: "metube" }),
    (error) => error instanceof ConfigError && error.problems.length === 7,
  );
  assert.throws(() => readConfig({}), /METUBE_URL is missing/);
  assert.throws(() => readConfig({ METUBE_URL: "https://user:pw@metube.example.org" }), /credentials/);
});

test("lower-cases the header names, and keeps a language as yt-dlp writes it", () => {
  const c = readConfig({ METUBE_URL: "demo", PROFILE_HEADERS: "Cf-Access-Authenticated-User-Email, X-Forwarded-Email", SUBTITLE_LANGS: "fr, pt-BR" });
  assert.deepEqual(c.profileHeaders, ["cf-access-authenticated-user-email", "x-forwarded-email"]);
  assert.deepEqual(c.subtitleLangs, ["fr", "pt-BR"]);
});

test("the main account is spelled as the headers are read, and means nothing without them", () => {
  assert.equal(readConfig({ METUBE_URL: "demo" }).mainProfile, "");
  assert.equal(readConfig({ METUBE_URL: "http://metube:8081", PROFILE_HEADERS: "x-forwarded-email", MAIN_PROFILE: " A@Example.org " }).mainProfile, "a@example.org");
  assert.throws(() => readConfig({ METUBE_URL: "http://metube:8081", MAIN_PROFILE: "a@example.org" }), /PROFILE_HEADERS/);
});
