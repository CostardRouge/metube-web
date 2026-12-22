import assert from "node:assert/strict";
import { test } from "node:test";
import { createChannelLookup, fetchChannel } from "../src/channels.ts";
import { openStore } from "../src/store.ts";

const answer = (status: number, body: unknown = {}) => async () => new Response(JSON.stringify(body), { status });

test("reads a channel's name and page, and keeps YouTube's own addresses only", async () => {
  assert.deepEqual(await fetchChannel("a", answer(200, { author_name: "Alpha", author_url: "https://www.youtube.com/@alpha" })), { name: "Alpha", url: "https://www.youtube.com/@alpha" });
  assert.deepEqual(await fetchChannel("a", answer(200, { author_name: "Alpha", author_url: "javascript:alert(1)" })), { name: "Alpha", url: "" });
  assert.deepEqual(await fetchChannel("a", answer(200, { author_name: "Alpha", author_url: "https://www.youtube.com.example.org/" })), { name: "Alpha", url: "" });
  assert.deepEqual(await fetchChannel("a", answer(403)), { name: "", url: "" });
  assert.equal(await fetchChannel("a", answer(503)), null);
});

test("asks once more for a name stored before its page was, and never loses the name", async () => {
  const store = await openStore(null);
  store.setChannels({ open: "Alpha", private: "Beta", refused: "" });
  const asked: string[] = [];
  const lookup = createChannelLookup(
    store,
    async (url) => {
      const id = /v%3D(\w+)/.exec(String(url))?.[1] ?? "";
      asked.push(id);
      return id === "open" ? answer(200, { author_name: "Alpha", author_url: "https://www.youtube.com/@alpha" })() : answer(403)();
    },
    true,
  );
  lookup.want(["open", "private", "refused"]);
  await lookup.idle();
  assert.deepEqual(asked.sort(), ["open", "private"]);
  assert.deepEqual(store.channels(), { open: "Alpha", private: "Beta", refused: "" });
  assert.deepEqual(store.channelUrls(), { open: "https://www.youtube.com/@alpha", private: "" });
  lookup.want(["open", "private", "refused"]);
  await lookup.idle();
  assert.equal(asked.length, 2);
});
