// Rasterises the three SVG sources of public/icons/ into the PNGs a browser,
// iOS and an Android launcher ask for (C11). Run by hand when the mark
// changes; the PNGs are committed, because nothing rasterises at run time.
//   npm i --no-save sharp && node scripts/gen-icons.mjs
// sharp is never a dependency: CI would pay for a native install on every job.

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { default: sharp } = await import("sharp");
const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");

const outputs = [
  ["icon.svg", "favicon-16.png", 16, false],
  ["icon.svg", "favicon-32.png", 32, false],
  ["icon.svg", "icon-192.png", 192, false],
  ["icon.svg", "icon-512.png", 512, false],
  ["icon-maskable.svg", "icon-maskable-192.png", 192, false],
  ["icon-maskable.svg", "icon-maskable-512.png", 512, false],
  // iOS paints transparency black and masks the corners itself: full bleed, no alpha.
  ["icon-apple.svg", "apple-touch-icon.png", 180, true],
];

for (const [source, name, size, opaque] of outputs) {
  const image = sharp(await readFile(join(dir, source)), { density: 300 }).resize(size, size);
  await (opaque ? image.flatten({ background: "#0e3f73" }).removeAlpha() : image).png().toFile(join(dir, name));
  console.log(`${name} ${size}×${size}`);
}
