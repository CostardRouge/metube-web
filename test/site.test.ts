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
