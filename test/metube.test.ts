import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { authHeaders, createMeTube, MeTubeError } from "../src/metube.ts";

// A stand-in MeTube on a real socket: what matters here is what travels.
const seen: { method: string; url: string; headers: IncomingMessage["headers"]; body: string }[] = [];
const server = createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
  });
  req.on("end", () => {
    seen.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers, body });
    const json = (value: unknown, status = 200) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));
    if (req.url === "/version") return json({ version: "2026.12.1", "yt-dlp": "2026.12.10" });
    if (req.url === "/history") return json({ queue: [], pending: [], done: [{ url: "https://e.org/a", title: "a", status: "finished", filename: "a.mp4" }] });
    if (req.url === "/add") return json(JSON.parse(body).url.includes("refused") ? { status: "error", msg: "Unsupported URL" } : { status: "ok" });
    if (req.url === "/delete") return json({ status: "ok" });
    if (req.url === "/download/a.mp4") return res.writeHead(206, { "Content-Range": "bytes 0-0/10", "Content-Type": "video/mp4" }).end("x");
    if (req.url === "/signin/history") return res.writeHead(302, { Location: "https://login.example.org/" }).end();
    if (req.url === "/denied/history") return res.writeHead(401).end();
    if (req.url === "/html/history") return res.writeHead(200, { "Content-Type": "text/html" }).end("<html>");
    res.writeHead(404).end();
  });
});
let base = "";
before(() => new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => {
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  resolve();
})));
after(() => server.close());

const none = { username: "", password: "", accessClientId: "", accessClientSecret: "" };
const kind = (k: string) => (error: unknown) => error instanceof MeTubeError && error.kind === k;

test("sends Basic auth and the Access service token on every request, the file included", async () => {
  const metube = createMeTube(base, { username: "steeve", password: "pä:ss", accessClientId: "id.access", accessClientSecret: "secret" });
  seen.length = 0;
  await metube.history();
  assert.equal(await metube.exists("/download/a.mp4"), true);
  for (const request of seen) {
    assert.equal(request.headers.authorization, `Basic ${Buffer.from("steeve:pä:ss").toString("base64")}`);
    assert.equal(request.headers["cf-access-client-id"], "id.access");
    assert.equal(request.headers["cf-access-client-secret"], "secret");
  }
  assert.equal(seen[1]?.headers.range, "bytes=0-0");
  assert.deepEqual(authHeaders(none), {});
});

test("reads the version and the history", async () => {
  const metube = createMeTube(base, none);
  assert.deepEqual(await metube.version(), { metube: "2026.12.1", ytdlp: "2026.12.10" });
  assert.equal((await metube.history())[0]?.filename, "a.mp4");
});

test("asks for MP4 (M4A for audio), and deletes the file with the entry", async () => {
  const metube = createMeTube(base, none);
  seen.length = 0;
  await metube.add("https://e.org/v", { audio: false });
  await metube.add("https://e.org/v", { audio: true });
  await metube.remove("https://e.org/a");
  assert.deepEqual(JSON.parse(seen[0]?.body ?? ""), { url: "https://e.org/v", download_type: "video", quality: "best", format: "mp4", auto_start: true });
  assert.equal(JSON.parse(seen[1]?.body ?? "").format, "m4a");
  assert.deepEqual(JSON.parse(seen[2]?.body ?? ""), { ids: ["https://e.org/a"], where: "done", delete_files: true });
});

test("names what went wrong", async () => {
  await assert.rejects(createMeTube(base, none).add("https://refused.example/x", { audio: false }), (e) => e instanceof MeTubeError && e.kind === "metube" && e.detail === "Unsupported URL");
  // A redirect is a sign-in page in the way: never followed.
  await assert.rejects(createMeTube(`${base}/signin`, none).history(), kind("access"));
  await assert.rejects(createMeTube(`${base}/denied`, none).history(), kind("auth"));
  await assert.rejects(createMeTube(`${base}/html`, none).history(), kind("bad_response"));
  await assert.rejects(createMeTube(`${base}/nowhere`, none).history(), kind("not_found"));
  await assert.rejects(createMeTube("http://127.0.0.1:9", none).history(), kind("network"));
  assert.equal(await createMeTube(base, none).exists("/download/missing.mp4"), false);
});
