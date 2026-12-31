import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { openStore, parseData } from "../src/store.ts";

test("reads whatever the file holds without throwing", () => {
  assert.deepEqual(parseData("not json"), { version: 1, progress: {}, favourites: {}, owners: {}, channels: {}, channelUrls: {}, figures: {} });
  assert.deepEqual(parseData("[1]"), { version: 1, progress: {}, favourites: {}, owners: {}, channels: {}, channelUrls: {}, figures: {} });
  const data = parseData(JSON.stringify({ progress: { me: { k: { position: 4, duration: -1, watched: "yes" }, bad: 3 } }, favourites: { me: { k: 7, bad: "yes" }, you: 3 }, owners: { k: ["me", 4], none: [], bad: "me" }, channels: { a: "A", b: 2 }, figures: { a: { views: 9, likes: "many", at: 1 }, b: { views: "9", at: 1 }, c: 4 } }));
  assert.deepEqual(data.progress.me, { k: { position: 4, duration: 0, lastPlayed: 0, watched: false } });
  assert.deepEqual(data.favourites, { me: { k: 7 } });
  assert.deepEqual(data.owners, { k: ["me"], none: [] });
  assert.deepEqual(data.channels, { a: "A" });
  assert.deepEqual(data.figures, { a: { views: 9, likes: null, at: 1 } });
});

test("keeps positions per person and channel names across a restart", async () => {
  const dir = await mkdtemp(join(tmpdir(), "metube-web-"));
  const file = join(dir, "nested", "state.json");
  try {
    const store = await openStore(file);
    store.setProgress("a@example.org", "k1", { position: 12, duration: 100, lastPlayed: 5, watched: false });
    store.setProgress("b@example.org", "k1", { position: 80, duration: 100, lastPlayed: 6, watched: false });
    store.setFavourite("a@example.org", "k1", 7);
    store.setFavourite("a@example.org", "k2", 8);
    store.setFavourite("a@example.org", "k2", null);
    store.setOwners("k1", ["a@example.org", "a@example.org"]);
    store.setOwners("k2", []);
    store.setChannels({ abc: "Channel" });
    await store.flush();
    const again = await openStore(file);
    assert.equal(again.progressOf("a@example.org").k1?.position, 12);
    assert.equal(again.progressOf("b@example.org").k1?.position, 80);
    assert.deepEqual(again.progressOf("nobody"), {});
    assert.deepEqual(again.favouritesOf("a@example.org"), { k1: 7 });
    assert.deepEqual(again.favouritesOf("b@example.org"), {});
    assert.deepEqual(again.channels(), { abc: "Channel" });
    assert.deepEqual(again.owners(), { k1: ["a@example.org"], k2: [] });
    again.forget("k1");
    assert.deepEqual(again.owners(), { k2: [] });
    await again.flush();
    assert.equal(JSON.parse(await readFile(file, "utf8")).progress["a@example.org"].k1, undefined);
    assert.deepEqual(again.favouritesOf("a@example.org"), {});
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("a damaged file starts an empty store instead of stopping the server", async () => {
  const dir = await mkdtemp(join(tmpdir(), "metube-web-"));
  try {
    await writeFile(join(dir, "state.json"), "{ half");
    assert.deepEqual((await openStore(join(dir, "state.json"))).channels(), {});
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("forgets positions of downloads MeTube dropped, once nobody played them for 30 days", async () => {
  const store = await openStore(null);
  const day = 86_400_000;
  store.setProgress("me", "gone-old", { position: 1, duration: 9, lastPlayed: 0, watched: false });
  store.setProgress("me", "gone-recent", { position: 1, duration: 9, lastPlayed: 40 * day, watched: false });
  store.setProgress("me", "listed-old", { position: 1, duration: 9, lastPlayed: 0, watched: false });
  store.prune(new Set(["listed-old"]), 45 * day);
  assert.deepEqual(Object.keys(store.progressOf("me")).sort(), ["gone-recent", "listed-old"]);
});
