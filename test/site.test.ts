import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { coverSvg } from "../src/thumb.ts";
import { codenameOf } from "../src/version.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Width, height and colour type of a PNG, from its header. */
async function png(path: string) {
  const bytes = await readFile(join(root, "public", path));
  assert.equal(bytes.subarray(1, 4).toString("latin1"), "PNG", path);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), colourType: bytes[25] };
}

test("the whole icon set is there, at the sizes declared (C11)", async () => {
  const manifest = JSON.parse(await readFile(join(root, "public", "manifest.webmanifest"), "utf8")) as { icons: { src: string; sizes: string; purpose: string }[]; start_url: string; scope: string };
  assert.deepEqual(manifest.icons.map((i) => `${i.sizes} ${i.purpose}`).sort(), ["192x192 any", "192x192 maskable", "512x512 any", "512x512 maskable"]);
  for (const icon of manifest.icons) {
    // Relative to the manifest, so it resolves under any base path.
    assert.doesNotMatch(icon.src, /^\//);
    const { width, height } = await png(icon.src.replace(/^assets\//, ""));
    assert.equal(`${width}x${height}`, icon.sizes, icon.src);
  }
  assert.equal(manifest.start_url, "./");
  assert.deepEqual(await png("icons/favicon-16.png").then((p) => p.width), 16);
  assert.deepEqual(await png("icons/favicon-32.png").then((p) => p.width), 32);
});

test("the touch icon is 180 px and opaque: iOS paints transparency black", async () => {
  const touch = await png("icons/apple-touch-icon.png");
  assert.deepEqual([touch.width, touch.height], [180, 180]);
  // Colour type 2 is RGB without alpha (6 would be RGBA).
  assert.equal(touch.colourType, 2);
});

test("the version shown is package.json's, with the changelog's codename", async () => {
  const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8")) as { version: string };
  const changelog = await readFile(join(root, "CHANGELOG.md"), "utf8");
  assert.ok(codenameOf(changelog, version), `no codename for ${version} in CHANGELOG.md`);
  assert.equal(codenameOf("## [1.2.3] - 2027-01-02 — Bobine\n", "1.2.3"), "Bobine");
  assert.equal(codenameOf("## [1.2.3] - 2027-01-02 — Bobine\n", "1.2.4"), "");
});

test("a drawn cover is the same for the same id, and differs from another's", () => {
  assert.equal(coverSvg("abcdefgh12345678"), coverSvg("abcdefgh12345678"));
  assert.notEqual(coverSvg("abcdefgh12345678"), coverSvg("abcdefgh12345679"));
  assert.match(coverSvg("x"), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 320 180"/);
});

test("a finger pulls the video down to its corner, and the page keeps its scroll", async () => {
  const player = await readFile(join(root, "public", "player.js"), "utf8");
  // The wiring only, as above. A passive listener could not take the first move from the scroll.
  assert.match(player, /addEventListener\("touchmove", [\s\S]*?\}, \{ passive: false \}\);/);
  assert.match(player, /dy <= Math\.abs\(touch\.clientX - drag\.x\) \|\| !event\.cancelable/);
  assert.match(player, /window\.scrollY > 0/);
});

test("under the title, the channel's name stays in the library and only the red arrow leaves for YouTube", async () => {
  const player = await readFile(join(root, "public", "player.js"), "utf8");
  assert.match(player, /href: filterHref\(\{ kind: "channel", name: item\.channel \}\), "data-link": true/);
  assert.match(player, /item\.channelUrl \? arrow\(item\.channelUrl, /);
});

test("the button for the floating window shows only where the window exists", async () => {
  const player = await readFile(join(root, "public", "player.js"), "utf8");
  // An installed app on an iPhone claims `pictureInPictureEnabled` and has no window.
  assert.match(player, /video\.webkitSupportsPresentationMode\("picture-in-picture"\)/);
  assert.match(player, /pip\.hidden = !floats\(video\)/);
  assert.match(player, /addEventListener\("loadedmetadata", s\.paint\)/);
  // A window the browser opened by itself must not open the video's page when it closes.
  assert.match(player, /set\("enterpictureinpicture", /);
  assert.match(player, /on === s && !alone && !stage/);
});

test("the video in its corner opens again from its picture, and from the floating window", async () => {
  const player = await readFile(join(root, "public", "player.js"), "utf8");
  const css = await readFile(join(root, "public", "app.css"), "utf8");
  // The wiring only: a browser is what proves the gesture (docs/memory/testing.md).
  assert.match(player, /class: "reopen", href: `\/watch\/\$\{item\.id\}`, "data-link": true/);
  assert.match(css, /\.docked \.reopen \{ position: absolute; inset: 0; display: block; \}/);
  // Safari on an iPhone only sends the second.
  for (const event of ["leavepictureinpicture", "webkitpresentationmodechanged"]) assert.ok(player.includes(`addEventListener("${event}"`), event);
});

test("the header and the rail are built once, for the library and for the page of a video", async () => {
  const app = await readFile(join(root, "public", "app.js"), "utf8");
  const player = await readFile(join(root, "public", "player.js"), "utf8");
  const css = await readFile(join(root, "public", "app.css"), "utf8");
  assert.equal(app.match(/class: "top"/g)?.length, 1);
  // The way back names the list it leads to, only beside a video.
  assert.match(app, /back\.hidden = !watching;/);
  assert.match(app, /back\.setAttribute\("aria-label", t\("backTo", name\)\)/);
  // Only the page beside them is given to the player.
  assert.match(app, /player\.mount\(main, /);
  // The rail moves the video without always resizing its slot.
  assert.match(player, /for \(const node of \[slot, root, root\.parentElement\]\) watching\.observe\(node\)/);
  // Folded, it is out of the keyboard's way; the page of a video follows the theme.
  assert.match(css, /\[data-rail="closed"\] \.rail \{ transform: translateX\(-100%\); visibility: hidden; \}/);
  assert.doesNotMatch(css, /\.stage \{\s*--paper/);
});

test("the logo is the first thing in the header, and the button that folds the lists comes after it", async () => {
  const app = await readFile(join(root, "public", "app.js"), "utf8");
  assert.match(app, /\{ class: "top-start" \}, brand, fold\),\s*back,/);
});
