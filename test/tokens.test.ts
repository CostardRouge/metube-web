import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// The stylesheet's colours, held to what a reader needs (C17): the two dark
// blocks say the same thing, and text keeps its contrast in both tones.
const css = await readFile(join(dirname(fileURLToPath(import.meta.url)), "..", "public", "app.css"), "utf8");

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  assert.ok(start >= 0, `no block ${selector}`);
  const block = css.slice(css.indexOf("{", start + selector.length - 1) + 1, css.indexOf("}", start));
  return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1] as string, (m[2] as string).trim()]));
}

const light = tokens(":root {");
const darkByDevice = tokens(':root:not([data-theme="light"]) {');
const darkByChoice = tokens('.stage {');

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

test("the dark tone is written twice (the device's, the chosen one) and says the same both times", () => {
  assert.deepEqual(darkByDevice, darkByChoice);
  assert.ok(Object.keys(darkByChoice).length >= 15);
});

test("every colour the dark tone changes exists in the light one", () => {
  for (const name of Object.keys(darkByChoice)) assert.ok(name in light, name);
});

for (const [tone, t] of [["light", light], ["dark", { ...light, ...darkByChoice }]] as const) {
  test(`${tone}: text keeps its contrast on the paper, the cards and the buttons`, () => {
    const at = (name: string) => t[name] as string;
    for (const ground of ["--paper", "--card", "--well"]) {
      assert.ok(contrast(at("--ink"), at(ground)) >= 7, `ink on ${ground}`);
      assert.ok(contrast(at("--ink-2"), at(ground)) >= 4.5, `ink-2 on ${ground}`);
      assert.ok(contrast(at("--muted"), at(ground)) >= 4.5, `muted on ${ground}`);
    }
    // Small capitals and counts: large-text contrast is the floor.
    assert.ok(contrast(at("--faint"), at("--paper")) >= 3, "faint on paper");
    assert.ok(contrast(at("--btn-ink"), at("--btn")) >= 7, "the primary button");
    assert.ok(contrast(at("--danger"), at("--card")) >= 4.5, "danger on a card");
    assert.ok(contrast(at("--danger"), at("--danger-wash")) >= 4.5, "danger on its wash");
    // The focus ring is seen against the paper.
    assert.ok(contrast(at("--accent"), at("--paper")) >= 3, "the focus ring");
  });
}
