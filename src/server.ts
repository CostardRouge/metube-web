// The process: reads its configuration (and refuses to start on a bad one),
// opens the store, and listens. METUBE_URL=demo serves a made-up library.

import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.ts";
import { createChannelLookup } from "./channels.ts";
import { ConfigError, readConfig } from "./config.ts";
import { createDemo } from "./demo.ts";
import { createFiguresLookup } from "./figures.ts";
import { createMeTube } from "./metube.ts";
import { openStore } from "./store.ts";
import { codenameOf } from "./version.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

async function main() {
  const config = readConfig(process.env);
  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8")) as { version: string };
  const codename = codenameOf(await readFile(join(root, "CHANGELOG.md"), "utf8").catch(() => ""), pkg.version);

  const demo = config.demo ? createDemo({ clip: join(root, "demo", "clip.mp4") }) : null;
  const store = await openStore(demo ? null : join(resolve(config.dataDir), "state.json"));
  if (demo) {
    store.setChannels(demo.channels);
    store.setChannelUrls(demo.channelUrls);
    for (const [id, figures] of Object.entries(demo.figures)) store.setFigures(id, figures);
    for (const [key, progress] of Object.entries(demo.progress)) store.setProgress(demo.visitor, key, progress);
    demo.favourites.forEach((key, n) => { store.setFavourite(demo.visitor, key, Date.now() - n); });
    for (const [key, owners] of Object.entries(demo.owners)) store.setOwners(key, owners);
  }
  const metube = createMeTube(demo ? "http://demo" : config.metubeUrl, config, demo ? demo.fetch : fetch);
  const lookup = createChannelLookup(store, fetch, config.channelLookup);
  const figures = createFiguresLookup(store, fetch, config.channelLookup);

  const handle = await createApp({
    config: demo ? { ...config, mainProfile: demo.visitor } : config,
    metube,
    store,
    lookup,
    figures,
    // The demo's videos do not exist: each gets a drawn cover.
    ...(demo ? { thumbs: () => null, visitor: demo.visitor } : {}),
    version: pkg.version,
    codename,
    publicDir: join(root, "public"),
  });

  const server = createServer((req, res) => void handle(req, res));
  // A video is watched for hours on one connection: no timeout on a response in flight.
  server.requestTimeout = 0;
  server.listen(config.port, config.host, () => console.log(`MeTube Web ${pkg.version}${codename ? ` « ${codename} »` : ""} on ${config.host}:${config.port} — ${demo ? "demo library" : config.metubeUrl}`));

  const stop = () => {
    server.close();
    server.closeAllConnections();
    store.flush().finally(() => process.exit(0));
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((error) => {
  console.error(error instanceof ConfigError ? error.message : error);
  process.exit(1);
});
