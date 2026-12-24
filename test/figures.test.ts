import assert from "node:assert/strict";
import { test } from "node:test";
import { createFiguresLookup, fetchFigures, readFigures } from "../src/figures.ts";
import { openStore } from "../src/store.ts";

// The parts of a video's page that carry its figures, and what stands around them.
const page = (id: string, { views = "1214806", likes = "48312" as string | null, description = "" } = {}) =>
  `<script>var ytInitialPlayerResponse = {"playabilityStatus":{"status":"OK"},"videoDetails":{"videoId":"${id}","title":"A","shortDescription":${JSON.stringify(description)},"viewCount":"${views}","author":"B"},"microformat":{"playerMicroformatRenderer":{"externalVideoId":"${id}"${likes === null ? "" : `,"likeCount":"${likes}"`}}}};</script><script>{"compactVideoRenderer":{"videoId":"other","viewCount":"99","likeCount":"98"}}</script>`;
const ROBOT = '{"playabilityStatus":{"status":"LOGIN_REQUIRED","reason":"Sign in to confirm you’re not a bot"},"viewCount":"5"}';
const answer = (body: string, status = 200) => async () => new Response(body, { status });

test("reads the views and likes of the video asked, never those of its neighbours or of its description", () => {
  assert.deepEqual(readFigures(page("abc"), "abc"), { views: 1_214_806, likes: 48_312 });
  assert.deepEqual(readFigures(page("abc", { likes: null }), "abc"), { views: 1_214_806, likes: null });
  assert.deepEqual(readFigures(page("abc", { description: '"viewCount":"1"' }), "abc"), { views: 1_214_806, likes: 48_312 });
  assert.equal(readFigures(page("abc"), "xyz"), null);
  assert.equal(readFigures("", "abc"), null);
});

test("tells a page with nothing to read from YouTube asking to be left alone", async () => {
  assert.equal(await fetchFigures("abc", answer("<html>")), null);
  assert.equal(await fetchFigures("abc", answer("", 404)), null);
  assert.equal(await fetchFigures("abc", answer("", 429)), "refused");
  assert.equal(await fetchFigures("abc", answer(ROBOT)), "refused");
  assert.equal(await fetchFigures("abc", async () => Promise.reject(new TypeError("redirect"))), null);
});

test("asks once a day, once for two people, and keeps the last figures when the page says nothing", async () => {
  const store = await openStore(null);
  let clock = 1_800_000_000_000;
  let asked = 0;
  let says = answer(page("abc"));
  const ask = async () => {
    asked++;
    return says();
  };
  const lookup = createFiguresLookup(store, ask, true, () => clock);
  const first = { views: 1_214_806, likes: 48_312, at: clock };
  assert.deepEqual(await Promise.all([lookup.of("abc"), lookup.of("abc")]), [first, first]);
  clock += 23 * 3_600_000;
  await lookup.of("abc");
  assert.equal(asked, 1);

  clock += 2 * 3_600_000;
  says = answer("<html>");
  assert.deepEqual(await lookup.of("abc"), first);
  assert.deepEqual(await lookup.of("abc"), first);
  assert.equal(asked, 2, "not again within the hour");

  clock += 3_600_000;
  says = answer(page("abc", { views: "1300000" }));
  assert.equal((await lookup.of("abc"))?.views, 1_300_000);
});

test("leaves YouTube alone for an hour, for every video, once it asks for a sign-in", async () => {
  const store = await openStore(null);
  let clock = 1_800_000_000_000;
  let asked = 0;
  const ask = async () => {
    asked++;
    return answer(ROBOT)();
  };
  const lookup = createFiguresLookup(store, ask, true, () => clock);
  assert.equal(await lookup.of("abc"), null);
  assert.equal(await lookup.of("def"), null);
  assert.equal(asked, 1);
  clock += 3_600_000;
  await lookup.of("def");
  assert.equal(asked, 2);
});

test("asks nothing when the lookups are off, and still shows what it holds", async () => {
  const store = await openStore(null);
  store.setFigures("abc", { views: 3, likes: null, at: 0 });
  const lookup = createFiguresLookup(store, async () => assert.fail("asked"), false);
  assert.deepEqual(await lookup.of("abc"), { views: 3, likes: null, at: 0 });
  assert.equal(await lookup.of("def"), null);
});
