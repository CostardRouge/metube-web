// METUBE_URL=demo: a MeTube that lives in this process, with a made-up
// library. It answers the same paths as the real one (/version, /history,
// /add, /delete, the files), so everything above it runs unchanged; it is
// also what the tests talk to. Nothing here is a real video or channel.

import { readFile } from "node:fs/promises";
import type { Figures } from "./figures.ts";
import type { Progress } from "./library.ts";
import type { FetchLike } from "./metube.ts";

type Entry = {
  url: string;
  id: string;
  title: string;
  channel: string;
  /** Hours before the demo started. */
  age: number;
  size: number;
  quality: string;
  format: string;
  type?: "audio";
  error?: string;
  subtitles?: boolean;
  /** Seconds this one takes to download; DOWNLOAD_SECONDS when unsaid. */
  takes?: number;
};

const video = (id: string, title: string, channel: string, age: number, size: number, quality = "1080", extra: Partial<Entry> = {}): Entry => ({
  url: `https://www.youtube.com/watch?v=${id}`,
  id,
  title,
  channel,
  age,
  size: size * 1_000_000,
  quality,
  format: "mp4",
  ...extra,
});

const LIBRARY: Entry[] = [
  video("lumiere0001", "La rue à 28 mm : une heure, un carrefour, douze images", "Atelier Lumière", 5, 412, "1080", { subtitles: true }),
  video("lumiere0002", "Exposer pour les hautes lumières, développer pour les ombres", "Atelier Lumière", 30, 286),
  video("lumiere0003", "Le contre-jour n'est pas un accident", "Atelier Lumière", 190, 198, "720"),
  video("lumiere0004", "Douze mois avec un seul objectif", "Atelier Lumière", 410, 655, "2160"),
  video("machines001", "The loom that learned to count: punched cards before computers", "Les Machines Patientes", 9, 731, "1080", { subtitles: true }),
  video("machines002", "Why the first compilers were written by hand", "Les Machines Patientes", 52, 540),
  video("machines003", "A short history of the terminal bell", "Les Machines Patientes", 120, 143, "720"),
  video("machines004", "Les mains de l'horloger : cent pièces, zéro vis", "Les Machines Patientes", 300, 390),
  video("machines005", "The people who drew the first fonts on graph paper", "Les Machines Patientes", 520, 610, "1440"),
  video("cartes00001", "Suivre une ligne de crête sur 40 km", "Cartes & Territoires", 14, 980, "2160"),
  video("cartes00002", "The island that moves three metres a year", "Cartes & Territoires", 75, 455),
  video("cartes00003", "Lire une carte marine sans GPS", "Cartes & Territoires", 240, 322),
  video("onze0000001", "Session Onze — trio, prise unique, sans casque", "Studio Onze", 20, 505),
  video("onze0000002", "Session Onze — quatre mains, un Rhodes", "Studio Onze", 96, 470),
  video("onze0000003", "Session Onze — la répétition avant la prise", "Studio Onze", 340, 221, "720"),
  video("pasdecote01", "Peut-on s'ennuyer exprès ?", "Le Pas de Côté", 40, 264),
  video("pasdecote02", "L'outil change-t-il la main ?", "Le Pas de Côté", 150, 301),
  video("fabrique001", "Restaurer un rabot : l'affûtage d'abord", "Petite Fabrique", 60, 720),
  video("fabrique002", "Une étagère sans une seule vis", "Petite Fabrique", 280, 845, "1080", { error: "Video unavailable. This video is private" }),
  { url: "https://www.youtube.com/watch?v=onze0000004", id: "onze0000004", title: "Session Onze — l'album entier, piste continue", channel: "Studio Onze", age: 26, size: 61_000_000, quality: "best", format: "m4a", type: "audio" },
  { url: "https://videos.example.org/w/2k9fq", id: "2k9fq", title: "Conférence — ce que les API du web savent déjà faire", channel: "", age: 44, size: 880_000_000, quality: "1080", format: "mp4" },
];

/** Views and likes, as made up as the rest. null: an author who hides the likes; a video left out: nothing known. */
const FIGURES: Record<string, [views: number, likes: number | null]> = {
  lumiere0001: [1_214_806, 48_312],
  lumiere0002: [86_420, 5_107],
  lumiere0003: [312_954, null],
  lumiere0004: [7_803, 642],
  machines001: [2_450_118, 131_706],
  machines002: [401_377, 22_980],
  machines003: [58_214, 4_466],
  machines005: [964_002, 51_239],
  cartes00001: [177_350, 9_821],
  cartes00002: [3_902_641, 88_075],
  onze0000001: [12_688, 1_930],
  onze0000002: [954, 1],
  onze0000004: [640_219, 30_544],
  pasdecote01: [23_871, 1_402],
  fabrique001: [148_066, 7_315],
};

/** Seconds a demo download takes, from the moment it is added. */
const DOWNLOAD_SECONDS = 25;

const VTT: Record<string, string> = {
  fr: "WEBVTT\n\n00:00:01.000 --> 00:00:05.000\nCeci est une démonstration.\n\n00:00:06.000 --> 00:00:11.000\nLes sous-titres viennent de MeTube,\nquand yt-dlp les a écrits à côté du fichier.\n",
  en: "WEBVTT\n\n00:00:01.000 --> 00:00:05.000\nThis is a demonstration.\n\n00:00:06.000 --> 00:00:11.000\nSubtitles come from MeTube,\nwhen yt-dlp wrote them beside the file.\n",
};

export type Demo = {
  fetch: FetchLike;
  /** Channel names by video ID, as YouTube's oEmbed would have given them. */
  channels: Record<string, string>;
  /** Their pages, on a host that is nobody's. */
  channelUrls: Record<string, string>;
  /** Views and likes, by video ID. */
  figures: Record<string, Figures>;
  /** A few positions, by MeTube key, so the library opens with something to resume and something watched. */
  progress: Record<string, Progress>;
  /** A few favourites, by MeTube key, the last chosen first. */
  favourites: string[];
  /** Who visits the demo; the videos are theirs, but for the few in `owners`. */
  visitor: string;
  owners: Record<string, string[]>;
};

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

/** A file answered with HTTP ranges, as aiohttp's static handler does. */
export function ranged(bytes: Uint8Array<ArrayBuffer>, type: string, range: string | null): Response {
  const base = { "Content-Type": type, "Accept-Ranges": "bytes" };
  const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (!match || (match[1] === "" && match[2] === "")) return new Response(bytes, { status: 200, headers: { ...base, "Content-Length": String(bytes.length) } });
  const size = bytes.length;
  const start = match[1] === "" ? Math.max(0, size - Number(match[2])) : Number(match[1]);
  const end = match[1] === "" || match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  if (start >= size || start > end) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } });
  return new Response(bytes.slice(start, end + 1), { status: 206, headers: { ...base, "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${size}` } });
}

const slug = (title: string) =>
  title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, " ");

export function createDemo(options: { clip?: string; now?: () => number } = {}): Demo {
  const now = options.now ?? Date.now;
  const born = now();
  let clip: Promise<Uint8Array<ArrayBuffer>> | null = null;
  const loadClip = () => {
    clip ??= options.clip ? readFile(options.clip).then((b) => new Uint8Array(b)) : Promise.resolve(new Uint8Array(64));
    return clip;
  };

  type Live = Entry & { addedAt: number; startedAt: number | null };
  const entries: Live[] = LIBRARY.map((e) => ({ ...e, addedAt: born - e.age * 3_600_000, startedAt: null }));
  // One download in flight when the demo opens, so the page has something moving.
  entries.push({ ...video("cartes00004", "Remonter un fleuve à la rame, de l'estuaire à la source", "Cartes & Territoires", 0, 1240, "2160", { takes: 240 }), addedAt: born, startedAt: born });

  const filename = (e: Entry) => `${slug(e.title)}.${e.format}`;
  const elapsed = (e: Live) => (e.startedAt === null ? Number.POSITIVE_INFINITY : (now() - e.startedAt) / 1000);

  const item = (e: Live) => {
    const base = { id: e.id, title: e.title, url: e.url, quality: e.quality, format: e.format, download_type: e.type ?? "video", folder: "", timestamp: e.addedAt * 1_000_000 };
    if (e.error) return { ...base, status: "error", msg: e.error };
    const seconds = elapsed(e);
    const takes = e.takes ?? DOWNLOAD_SECONDS;
    if (seconds >= takes) return { ...base, status: "finished", filename: filename(e), size: e.size };
    return { ...base, status: "downloading", percent: (seconds / takes) * 100, speed: e.size / takes, eta: Math.ceil(takes - seconds) };
  };

  const fetchImpl: FetchLike = async (address, init = {}) => {
    const url = new URL(address);
    const method = (init.method ?? "GET").toUpperCase();
    const body = typeof init.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};

    if (url.pathname === "/version") return json({ version: "demo", "yt-dlp": "demo" });

    if (url.pathname === "/history") {
      const all = entries.map((e) => ({ e, i: item(e) }));
      return json({
        queue: all.filter(({ i }) => i.status === "downloading").map(({ i }) => i),
        pending: [],
        done: all.filter(({ i }) => i.status !== "downloading").map(({ i }) => i),
      });
    }

    if (url.pathname === "/add" && method === "POST") {
      const target = typeof body.url === "string" ? body.url : "";
      if (!/^https?:\/\//.test(target)) return json({ status: "error", msg: "Unsupported URL" });
      if (!entries.some((e) => e.url === target)) {
        const audio = body.download_type === "audio";
        const id = `demo${String(entries.length).padStart(7, "0")}`;
        const host = new URL(target).hostname.replace(/^www\./, "");
        entries.push({ url: target, id, title: `${host} — ${new URL(target).pathname.slice(1) || "vidéo"}`.slice(0, 80), channel: "", age: 0, size: 300_000_000, quality: audio ? "best" : "1080", format: audio ? "m4a" : "mp4", ...(audio ? { type: "audio" as const } : {}), addedAt: now(), startedAt: now() });
      }
      return json({ status: "ok" });
    }

    if (url.pathname === "/delete" && method === "POST") {
      const ids = Array.isArray(body.ids) ? body.ids : [];
      for (const id of ids) {
        const index = entries.findIndex((e) => e.url === id);
        if (index >= 0) entries.splice(index, 1);
      }
      return json({ status: "ok" });
    }

    const file = /^\/(?:audio_)?download\/(.+)$/.exec(url.pathname);
    if (file?.[1]) {
      const name = decodeURIComponent(file[1]);
      const range = new Headers(init.headers).get("range");
      const owner = entries.find((e) => !e.error && elapsed(e) >= (e.takes ?? DOWNLOAD_SECONDS) && name.startsWith(slug(e.title)));
      if (!owner) return new Response("Not found", { status: 404 });
      if (name === filename(owner)) return ranged(await loadClip(), owner.type === "audio" ? "audio/mp4" : "video/mp4", range);
      const lang = /\.([a-z-]+)\.vtt$/.exec(name)?.[1];
      const vtt = owner.subtitles && lang ? VTT[lang] : undefined;
      if (vtt) return ranged(new TextEncoder().encode(vtt), "text/vtt", range);
    }
    return new Response("Not found", { status: 404 });
  };

  const at = (id: string) => `https://www.youtube.com/watch?v=${id}`;
  const progress: Record<string, Progress> = {
    [at("machines001")]: { position: 11, duration: 30, lastPlayed: born - 2 * 3_600_000, watched: false },
    [at("cartes00002")]: { position: 21, duration: 30, lastPlayed: born - 26 * 3_600_000, watched: false },
    [at("machines003")]: { position: 0, duration: 30, lastPlayed: born - 50 * 3_600_000, watched: true },
    [at("onze0000002")]: { position: 0, duration: 30, lastPlayed: born - 70 * 3_600_000, watched: true },
    [at("pasdecote02")]: { position: 0, duration: 30, lastPlayed: born - 90 * 3_600_000, watched: true },
  };

  const channels: Record<string, string> = Object.fromEntries(LIBRARY.filter((e) => e.channel).map((e) => [e.id, e.channel]).concat([["cartes00004", "Cartes & Territoires"]]));
  const channelUrls = Object.fromEntries(Object.entries(channels).map(([id, name]) => [id, `https://example.org/channels/${encodeURIComponent(name)}`]));
  const favourites = [at("onze0000004"), at("onze0000002"), at("pasdecote01")];
  const figures = Object.fromEntries(Object.entries(FIGURES).map(([id, [views, likes]]) => [id, { views, likes, at: born }]));
  // Two people share the demo's MeTube, on a domain that is nobody's.
  const owners = Object.fromEntries(["cartes00001", "onze0000003", "pasdecote02", "fabrique001"].map((id) => [at(id), ["alex@example.org"]]));
  return { fetch: fetchImpl, visitor: "camille@example.org", owners, progress, favourites, channels, channelUrls, figures };
}
