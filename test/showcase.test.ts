import assert from "node:assert/strict";
import { access, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildShowcase, SITE } from "../scripts/showcase.ts";
import { en, fr } from "../showcase/strings.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path: string) => readFile(join(root, path), "utf8");
let out = "";
const pages: [string, string][] = [];

before(async () => {
  out = await mkdtemp(join(tmpdir(), "showcase-"));
  await buildShowcase(out);
  for (const page of ["index.html", "fr/index.html"]) pages.push([page, await readFile(join(out, page), "utf8")]);
});
after(() => rm(out, { recursive: true, force: true }));

test("the showcase says the same things in both languages", async () => {
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort());
  const template = await read("showcase/index.html");
  const asked = new Set([...template.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]));
  // sliderAt is also read by the script that puts the page together.
  assert.deepEqual(Object.keys(en).filter((key) => !asked.has(key)), []);
  for (const [page, html] of pages) assert.doesNotMatch(html, /\{\{/, page);
});

test("every file and every anchor the showcase names is there", async () => {
  for (const [page, html] of pages) {
    const local = [...html.matchAll(/(?:src|href|poster)="([^"]+)"/g), ...[...html.matchAll(/srcset="([^"]+)"/g)].flatMap((m) => (m[1] ?? "").split(", ").map((part) => [part, part.split(" ")[0]]))].map((m) => m[1] ?? "").filter((url) => !/^https?:/.test(url));
    assert.ok(local.length > 30, page);
    for (const url of local) {
      if (url.startsWith("#")) assert.ok(html.includes(`id="${url.slice(1)}"`), `${page} ${url}`);
      else await access(join(out, dirname(page), url.endsWith("/") ? `${url}index.html` : url));
    }
  }
});

test("the showcase only links to public places, and publishes nothing of the project's memory", async () => {
  // An address of the owner's own server would show here.
  const known = new Set([new URL(SITE).host, "github.com", "docs.github.com", "opensource.org", "schema.org", "localhost:4320", "metube:8081"]);
  const llms: [string, string] = ["llms.txt", await readFile(join(out, "llms.txt"), "utf8")];
  for (const [page, html] of [...pages, llms]) {
    for (const [, host] of html.matchAll(/https?:\/\/([^/\s"'<)]+)/g)) assert.ok(known.has(host ?? ""), `${page} names ${host}`);
  }
  assert.deepEqual((await readdir(out)).sort(), [".nojekyll", "covers", "fonts", "fr", "icons", "index.html", "llms.txt", "og.png", "screens", "site.css", "site.js", "sitemap.xml"]);
  const workflow = await read(".github/workflows/pages.yml");
  assert.match(workflow, /path: _site\n/);
  assert.match(workflow, /if: \$\{\{ !github\.event\.repository\.private \}\}/);
});

test("the showcase respects its own CSP and shows the version", async () => {
  const { version } = JSON.parse(await read("package.json")) as { version: string };
  for (const [page, html] of pages) {
    assert.doesNotMatch(html, /<style|\sstyle=|\son\w+=/, page);
    for (const [, attributes] of html.matchAll(/<script([^>]*)>/g)) assert.match(attributes ?? "", /src=|application\/ld\+json/, page);
    assert.ok(html.includes(`Version ${version}<`), page);
    const data = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)?.[1] ?? "";
    assert.equal(JSON.parse(data).softwareVersion, version);
    assert.equal([...html.matchAll(/<h1/g)].length, 1);
  }
});

test("the showcase wears the app's colours", async () => {
  const [app, site] = await Promise.all([read("public/app.css"), read("showcase/site.css")]);
  const tokens = (css: string, opening: string) => {
    const from = css.indexOf(opening);
    assert.ok(from >= 0, opening);
    return new Map([...css.slice(from, css.indexOf("}", from)).matchAll(/(--[\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1] ?? "", m[2] ?? ""]));
  };
  const light = tokens(app, ":root {");
  const dark = tokens(app, ':root[data-theme="dark"],');
  const held = (mine: Map<string, string>, theirs: Map<string, string>) => {
    assert.ok(mine.size > 8);
    for (const [name, value] of mine) assert.equal(value, theirs.get(name), name);
  };
  held(tokens(site, ":root {"), light);
  held(tokens(site, "@media (prefers-color-scheme: dark) {\n  :root {"), dark);
  held(tokens(site, ".night {"), dark);
});

test("the link preview is 1200 × 630", async () => {
  const bytes = await readFile(join(out, "og.png"));
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1200, 630]);
});
