// Puts the showcase together: showcase/ (one page, two languages) with the
// app's own font, icons, version and compose example, so none of them has a
// second copy to forget. The Pages workflow runs it, and so does a look at it:
//   node scripts/showcase.ts          writes _site/
//   npm run showcase                  the same, then serves it on :4330

import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { en, fr } from "../showcase/strings.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = "https://github.com/CostardRouge/metube-web";
/** GitHub Pages serves a project's site under the repository's name. */
export const SITE = "https://costardrouge.github.io/metube-web/";
const DEMO = "docker run --rm -p 127.0.0.1:4320:4320 \\\n  -e METUBE_URL=demo \\\n  ghcr.io/costardrouge/metube-web";

const encode = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const read = (path: string) => readFile(join(root, path), "utf8");

export async function buildShowcase(out: string): Promise<void> {
  const template = await read("showcase/index.html");
  const { version } = JSON.parse(await read("package.json")) as { version: string };
  // The example the repository ships, without the comments that speak to its reader.
  const compose = (await read("docker-compose.yml")).split("\n").filter((line) => !line.startsWith("#")).join("\n").trim();

  await rm(out, { recursive: true, force: true });
  await mkdir(join(out, "fr"), { recursive: true });
  for (const name of ["site.css", "site.js", "covers", "screens", "og.png", "llms.txt"]) await cp(join(root, "showcase", name), join(out, name), { recursive: true });
  await cp(join(root, "public", "fonts"), join(out, "fonts"), { recursive: true });
  for (const name of ["icon.svg", "favicon-16.png", "favicon-32.png", "apple-touch-icon.png"]) await cp(join(root, "public", "icons", name), join(out, "icons", name));

  for (const [lang, strings] of [["en", en], ["fr", fr]] as const) {
    const french = lang === "fr";
    const url = french ? `${SITE}fr/` : SITE;
    const values: Record<string, string> = {
      ...strings,
      lang,
      url,
      site: SITE,
      root: french ? "../" : "",
      other: french ? "en" : "fr",
      otherHref: french ? "../" : "fr/",
      locale: french ? "fr_FR" : "en_GB",
      version,
      sliderFirst: strings.sliderAt.replace("{at}", "0:11").replace("{left}", "0:19"),
      demoCommand: encode(DEMO),
      compose: encode(compose),
      // "<" is escaped so that no text can close the script it is written in.
      jsonld: JSON.stringify({ "@context": "https://schema.org", "@type": "SoftwareApplication", name: "MeTube Web", url, inLanguage: lang, description: strings.description, applicationCategory: "MultimediaApplication", operatingSystem: "Docker, Linux, macOS, Windows", softwareVersion: version, image: `${SITE}og.png`, license: "https://opensource.org/licenses/MIT", isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" }, codeRepository: REPO, author: { "@type": "Person", name: "Steeve Pommier" } }).replaceAll("<", "\\u003c"),
    };
    const fill = (text: string) =>
      text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
        const value = values[key];
        if (value === undefined) throw new Error(`showcase/index.html asks for {{${key}}}, which nothing gives`);
        return value;
      });
    // Twice: a text may itself name the version or the way back to the root.
    await writeFile(join(out, french ? "fr" : "", "index.html"), fill(fill(template)));
  }

  const entry = (loc: string) => `  <url><loc>${loc}</loc></url>`;
  await writeFile(join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[SITE, `${SITE}fr/`].map(entry).join("\n")}\n</urlset>\n`);
  // Pages would otherwise run the folder through Jekyll.
  await writeFile(join(out, ".nojekyll"), "");
}

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".mp4": "video/mp4", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = join(root, "_site");
  await buildShowcase(out);
  console.log("_site/ written");
  if (process.argv.includes("--serve")) {
    // Under the same path as on Pages, to catch a link that forgets it.
    createServer(async (request, response) => {
      const path = normalize(decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname));
      if (!path.startsWith("/metube-web/")) return response.writeHead(302, { location: "/metube-web/" }).end();
      const file = join(out, path.slice("/metube-web/".length), path.endsWith("/") ? "index.html" : "");
      const body = await readFile(file).catch(() => null);
      response.writeHead(body ? 200 : 404, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(body ?? "Not found");
    }).listen(4330, "127.0.0.1", () => console.log("http://localhost:4330/metube-web/"));
  }
}
