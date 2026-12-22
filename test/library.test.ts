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
  assert.equal(title(lib, [lib.spotlight as string])[0], "Video 3");
});

test("groups finished and failed downloads by channel, newest first, the unnamed channel last", () => {
  const lib = buildLibrary(downloads, {}, names);
  assert.deepEqual(lib.channels.map((c) => c.name), ["Alpha", "Beta", "videos.example.org", ""]);
  assert.deepEqual(title(lib, lib.channels[0]?.ids ?? []), ["Video 1", "Video 3"]);
  assert.deepEqual(title(lib, lib.channels[1]?.ids ?? []), ["Video 2", "Video 5"]);
});

test("opens on the newest unwatched when nothing is left unfinished, and on nothing when the library is empty", () => {
  assert.equal(title(buildLibrary(downloads, {}, names), [buildLibrary(downloads, {}, names).spotlight as string])[0], "Video 1");
  assert.equal(buildLibrary([], {}, {}).spotlight, null);
});

test("an item carries YouTube's pictures, or a drawn cover, and a progress only once finished", () => {
  const lib = buildLibrary(downloads, { [yt(1)]: p(5, 1), [yt(9)]: p(5, 1) }, names);
  const one = lib.items.find((i) => i.title === "Video 1");
  const elsewhere = lib.items.find((i) => i.title === "Elsewhere");
  assert.equal(one?.thumb.small, "https://i.ytimg.com/vi/video000001/mqdefault.jpg");
  assert.equal(elsewhere?.thumb.small, `/thumb/${idOf("https://videos.example.org/w/1")}.svg`);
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
