import assert from "node:assert/strict";
import { test } from "node:test";
import { type Download, parseHistory } from "../src/history.ts";
import { buildLibrary, idOf, nextProgress, type Progress, upNext } from "../src/library.ts";

const yt = (n: number) => `https://www.youtube.com/watch?v=video${String(n).padStart(6, "0")}`;
const entry = (n: number, hours: number, extra: Record<string, unknown> = {}) => ({ url: yt(n), id: `video${String(n).padStart(6, "0")}`, title: `Video ${n}`, status: "finished", filename: `v${n}.mp4`, timestamp: (1_000_000 - hours * 3600) * 1e9, ...extra });
const downloads: Download[] = parseHistory({
  queue: [entry(9, 0, { status: "downloading", filename: undefined, percent: 10 })],
  done: [entry(1, 1), entry(2, 2), entry(3, 3), entry(4, 4), entry(5, 5, { status: "error", filename: undefined }), { url: "https://videos.example.org/w/1", title: "Elsewhere", status: "finished", filename: "e.mp4", timestamp: 1 }],
});
const names = { video000001: "Alpha", video000002: "Beta", video000003: "Alpha", video000004: "", video000005: "Beta", video000009: "Alpha" };
const p = (position: number, lastPlayed: number, watched = false): Progress => ({ position, duration: 100, lastPlayed, watched });
const title = (lib: ReturnType<typeof buildLibrary>, ids: string[]) => ids.map((id) => lib.items.find((i) => i.id === id)?.title);

test("shelves what to resume (last played first), what downloads, what was never started", () => {
  const lib = buildLibrary(downloads, { [yt(2)]: p(40, 500), [yt(3)]: p(10, 900), [yt(1)]: p(0, 100, true) }, names);
  assert.deepEqual(title(lib, lib.resume), ["Video 3", "Video 2"]);
  assert.deepEqual(title(lib, lib.active), ["Video 9"]);
  assert.deepEqual(title(lib, lib.unwatched), ["Video 4", "Elsewhere"]);
});

test("groups finished and failed downloads by channel, newest first, the unnamed channel last", () => {
  const lib = buildLibrary(downloads, {}, names);
  assert.deepEqual(lib.channels.map((c) => c.name), ["Alpha", "Beta", "videos.example.org", ""]);
  assert.deepEqual(title(lib, lib.channels[0]?.ids ?? []), ["Video 1", "Video 3"]);
  assert.deepEqual(title(lib, lib.channels[1]?.ids ?? []), ["Video 2", "Video 5"]);
});

test("an item carries YouTube's pictures, or a drawn cover, and a progress only once finished", () => {
  const lib = buildLibrary(downloads, { [yt(1)]: p(5, 1), [yt(9)]: p(5, 1) }, names);
  const one = lib.items.find((i) => i.title === "Video 1");
  const elsewhere = lib.items.find((i) => i.title === "Elsewhere");
  assert.equal(one?.thumb.small, "https://i.ytimg.com/vi/video000001/mqdefault.jpg");
  assert.equal(elsewhere?.thumb.small, `/thumb/${idOf("https://videos.example.org/w/1")}.svg?v=2`);
  assert.equal(elsewhere?.channel, "videos.example.org");
  assert.equal(lib.items.find((i) => i.title === "Video 9")?.progress, null);
  assert.match(one?.id ?? "", /^[\w-]{16}$/);
});

test("plays next the rest of the channel, then what was never started, never a failed one or itself", () => {
  const lib = buildLibrary(downloads, {}, names);
  const id = (n: number) => idOf(yt(n));
  assert.deepEqual(title(lib, upNext(lib, id(1))), ["Video 3", "Video 2", "Video 4", "Elsewhere"]);
  assert.deepEqual(title(lib, upNext(lib, id(2))).includes("Video 5"), false);
});

test("a position is kept as it is, and becomes \"watched\" in the last 5 % or 30 s, or at the end", () => {
  assert.deepEqual(nextProgress(null, 61.26, 1000, 7), { position: 61.3, duration: 1000, lastPlayed: 7, watched: false });
  assert.equal(nextProgress(null, 971, 1000, 7).watched, true);
  assert.equal(nextProgress(null, 940, 1000, 7).watched, false);
  assert.equal(nextProgress(null, 19, 20, 7).watched, true);
  assert.deepEqual(nextProgress(null, 3, 1000, 7, true), { position: 0, duration: 1000, lastPlayed: 7, watched: true });
});

test("a position is cleaned: never negative, never past the end, never NaN", () => {
  assert.equal(nextProgress(null, -5, 100, 1).position, 0);
  assert.equal(nextProgress(null, Number.NaN, 100, 1).position, 0);
  assert.equal(nextProgress(p(10, 1), 20, Number.NaN, 2).duration, 100);
  // Watching a watched video again from its middle puts it back among those to resume.
  assert.equal(nextProgress(p(0, 1, true), 30, 100, 2).watched, false);
  assert.equal(nextProgress(p(0, 1, true), 0, 100, 2).watched, true);
});

test("a video is its owners', else the main account's, and nobody's when there is none", () => {
  const owners = { [yt(1)]: ["alex@example.org"], [yt(2)]: ["camille@example.org", "alex@example.org"], [yt(3)]: [] };
  const seen = (person: string | null, main: string) => buildLibrary(downloads, {}, names, undefined, { owners, person, main });
  const mine = (lib: ReturnType<typeof buildLibrary>) => lib.items.filter((i) => i.mine).map((i) => i.title).sort();
  const camille = seen("camille@example.org", "camille@example.org");
  assert.deepEqual(mine(camille), ["Elsewhere", "Video 2", "Video 4", "Video 5", "Video 9"]);
  assert.deepEqual(camille.person, { id: "camille@example.org", name: "camille", opens: "mine" });
  assert.deepEqual(camille.items.find((i) => i.title === "Video 1")?.owners, ["alex"]);
  assert.deepEqual(camille.items.find((i) => i.title === "Video 2")?.owners, [], "hers too");
  assert.deepEqual(mine(seen("alex@example.org", "camille@example.org")), ["Video 1", "Video 2"]);
  const without = seen("alex@example.org", "");
  assert.equal(without.person?.opens, "everyone");
  assert.deepEqual(without.items.find((i) => i.title === "Video 4")?.owners, []);
  const nobody = seen(null, "");
  assert.equal(nobody.person, null);
  assert.ok(nobody.items.every((i) => i.mine === null && i.owners.length === 0));
});

test("one's own half cuts the lists and the channels, never what to resume nor the favourites", async () => {
  // The page's own module, read as Node reads any other.
  const path = "../public/halves.js";
  const { half, scopeOf } = await import(path);
  const lib = buildLibrary(downloads, { [yt(1)]: p(5, 1) }, names, undefined, { owners: { [yt(1)]: ["b"], [yt(9)]: ["b"], [yt(2)]: ["b"] }, person: "a", main: "a", favourites: { [yt(2)]: 1 } });
  const own = half(lib, "mine") as typeof lib;
  assert.deepEqual(own.items.map((i) => i.title).sort(), ["Elsewhere", "Video 3", "Video 4", "Video 5"]);
  assert.deepEqual(own.channels.map((c) => [c.name, title(lib, c.ids)]), [["Alpha", ["Video 3"]], ["Beta", ["Video 5"]], ["videos.example.org", ["Elsewhere"]], ["", ["Video 4"]]]);
  assert.equal(own.channels[0]?.latest, lib.items.find((i) => i.title === "Video 3")?.added);
  assert.deepEqual([own.active, title(lib, own.unwatched)], [[], ["Video 3", "Video 4", "Elsewhere"]]);
  assert.deepEqual([title(lib, own.resume), title(lib, own.favourites)], [["Video 1"], ["Video 2"]]);
  assert.equal(half(lib, "everyone"), lib);
  assert.equal(scopeOf({ library: lib, scope: null }), "mine");
  assert.equal(scopeOf({ library: lib, scope: "everyone" }), "everyone");
  assert.equal(scopeOf({ library: { ...lib, person: null }, scope: "mine" }), "everyone", "nobody is told apart");
});
