import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { LANGS, pickLang, STRINGS } from "../src/i18n.ts";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const placeholders = (text: string) => [...text.matchAll(/\{\d\}/g)].map((m) => m[0]).sort().join("");

test("English and French hold the same keys, with the same placeholders, and nothing empty", () => {
  const keys = Object.keys(STRINGS.en).sort();
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(STRINGS[lang]).sort(), keys, lang);
    for (const key of keys as (keyof typeof STRINGS.en)[]) {
      assert.ok(STRINGS[lang][key].trim(), `${lang}.${key} is empty`);
      assert.equal(placeholders(STRINGS[lang][key]), placeholders(STRINGS.en[key]), `${lang}.${key}`);
    }
  }
});

test("every string a script asks for exists, and every string is asked for", async () => {
  const scripts = (await Promise.all((await readdir(publicDir)).filter((f) => f.endsWith(".js")).map((f) => readFile(join(publicDir, f), "utf8")))).join("\n");
  const used = new Set<string>(["skipToContent", "needsScript"]);
  for (const [, key] of scripts.matchAll(/\bt\("([A-Za-z_]+)"/g)) used.add(key as string);
  for (const [, key] of scripts.matchAll(/\bcount\("([A-Za-z_]+)"/g)) for (const form of ["one", "other"]) used.add(`${key}_${form}`);
  // Keys built at run time: the three orders of the channels, and one message per kind of failure.
  for (const sort of ["recent", "name", "count"]) used.add(`sort_${sort}`);
  for (const [, list] of scripts.matchAll(/const known = \[([^\]]+)\]/g)) for (const [, kind] of (list as string).matchAll(/"([a-z_]+)"/g)) used.add(`err_${kind}`);
  const known = new Set(Object.keys(STRINGS.en));
  assert.deepEqual([...used].filter((key) => !known.has(key)), [], "asked for, missing from the dictionary");
  assert.deepEqual([...known].filter((key) => !used.has(key)), [], "in the dictionary, never asked for");
});

test("a page speaks the language chosen, else the browser's, else English", () => {
  assert.equal(pickLang("fr", "en-US"), "fr");
  assert.equal(pickLang(undefined, "fr-FR,fr;q=0.9,en;q=0.8"), "fr");
  assert.equal(pickLang(undefined, "de-DE,de;q=0.9,en;q=0.5,fr;q=0.7"), "fr");
  assert.equal(pickLang("de", "it"), "en");
  assert.equal(pickLang(undefined, undefined), "en");
});
