import assert from "node:assert/strict";
import { test } from "node:test";
import { filePath, hostOf, isAudio, isFrom, parseHistory, subtitlePath, videoId } from "../src/history.ts";

const done = (extra: Record<string, unknown> = {}) => ({ url: "https://www.youtube.com/watch?v=abcdefghijk", id: "abcdefghijk", title: "A title", status: "finished", filename: "A title.mp4", timestamp: 1_767_000_000_000_000_000, ...extra });

test("reads the three buckets, and gives each entry its state", () => {
  const list = parseHistory({
    queue: [{ url: "https://e.org/a", title: "a", status: "downloading", percent: 41.5, speed: 1000, eta: 12 }],
    pending: [{ url: "https://e.org/b", title: "b", status: "pending" }],
    done: [done(), { url: "https://e.org/c", title: "c", status: "error", msg: "private" }, { url: "https://e.org/d", title: "d", status: "finished" }],
  });
  assert.deepEqual(list.map((d) => d.state), ["active", "pending", "done", "error", "error"]);
  assert.equal(list[0]?.percent, 41.5);
  assert.equal(list[2]?.added, 1_767_000_000_000);
  assert.equal(list[3]?.error, "private");
});

test("reads the older shapes: [key, item] pairs and an object keyed by URL", () => {
  assert.equal(parseHistory({ done: [["k", done()]] }).length, 1);
  assert.equal(parseHistory({ done: { k: done() } }).length, 1);
});

test("leaves out what cannot be played, and keeps one entry per key", () => {
  const list = parseHistory({ queue: [done({ status: "downloading" })], done: [done(), done({ url: "https://e.org/s", download_type: "captions" }), done({ url: "https://e.org/t", download_type: "thumbnail" })] });
  assert.equal(list.length, 1);
  assert.equal(list[0]?.state, "done");
});

test("refuses what is not a /history answer", () => {
  assert.throws(() => parseHistory("<html>sign in</html>"));
  assert.throws(() => parseHistory(null));
});

test("clamps a percentage and tolerates numbers sent as text", () => {
  const [d] = parseHistory({ queue: [{ url: "https://e.org/a", status: "downloading", percent: "140", size: "2048" }] });
  assert.equal(d?.percent, 100);
  assert.equal(d?.size, 2048);
  assert.equal(d?.title, "https://e.org/a");
});

test("knows audio from the type, the quality or the format", () => {
  const [a, b, c, d] = parseHistory({ done: [done({ url: "u1", download_type: "audio" }), done({ url: "u2", quality: "audio" }), done({ url: "u3", format: "M4A" }), done({ url: "u4", download_type: "video", format: "m4a" })] });
  assert.deepEqual([a, b, c, d].map((x) => x && isAudio(x)), [true, true, true, false]);
});

test("finds the YouTube id in the URL, else in yt-dlp's id, never on another site", () => {
  const id = (url: string, ytdlpId = "") => videoId(parseHistory({ done: [done({ url, id: ytdlpId })] })[0] as never);
  assert.equal(id("https://www.youtube.com/watch?v=abcdefghijk&t=3"), "abcdefghijk");
  assert.equal(id("https://youtu.be/abcdefghijk"), "abcdefghijk");
  assert.equal(id("https://www.youtube.com/shorts/abcdefghijk"), "abcdefghijk");
  assert.equal(id("https://www.youtube.com/playlist?list=PL1", "prefix.abcdefghijk"), "abcdefghijk");
  assert.equal(id("https://vimeo.com/123?v=abcdefghijk", "abcdefghijk"), null);
  assert.equal(id("https://notyoutube.com.evil.org/watch?v=abcdefghijk"), null);
});

test("builds the file's path as MeTube serves it, each segment encoded and no way up", () => {
  const [video, audio] = parseHistory({ done: [done({ folder: "talks/2026", filename: "Été — 100% #1.mp4" }), done({ url: "u2", download_type: "audio", folder: "../../etc", filename: "../a b.m4a" })] });
  assert.equal(filePath(video as never), "/download/talks/2026/%C3%89t%C3%A9%20%E2%80%94%20100%25%20%231.mp4");
  assert.equal(filePath(audio as never), "/audio_download/etc/a%20b.m4a");
  assert.equal(subtitlePath(video as never, "fr"), "/download/talks/2026/%C3%89t%C3%A9%20%E2%80%94%20100%25%20%231.fr.vtt");
});

test("names the site of a URL", () => {
  assert.equal(hostOf("https://www.example.org/a"), "example.org");
  assert.equal(hostOf("not a url"), null);
});

test("knows the download a link led to, under MeTube's own address for it", () => {
  const [d] = parseHistory({ done: [done()] });
  assert.ok(d);
  for (const url of ["https://www.youtube.com/watch?v=abcdefghijk", "https://youtu.be/abcdefghijk", "https://m.youtube.com/watch?v=abcdefghijk&t=30"]) assert.equal(isFrom(d, url), true, url);
  for (const url of ["https://youtu.be/zzzzzzzzzzz", "https://www.youtube.com/playlist?list=PL1", "https://example.org/abcdefghijk"]) assert.equal(isFrom(d, url), false, url);
});
