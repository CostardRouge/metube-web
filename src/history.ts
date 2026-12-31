// MeTube's /history, read into Downloads. Pure, unit-tested. The same rules
// as lib/history.js of metube-extension and History.kt of metube-tv.

export type State = "done" | "active" | "pending" | "error";

export type Download = {
  /** MeTube's key for the entry: the URL it was sent. /delete takes it. */
  key: string;
  ytdlpId: string;
  title: string;
  state: State;
  percent: number | null;
  speed: number | null;
  eta: number | null;
  filename: string | null;
  folder: string | null;
  size: number | null;
  quality: string | null;
  format: string | null;
  downloadType: string | null;
  /** When MeTube took it, in milliseconds. 0 when it does not say. */
  added: number;
  error: string | null;
};

const AUDIO_FORMATS = new Set(["m4a", "mp3", "opus", "wav", "flac", "aac", "ogg"]);
// Caption-only and thumbnail-only downloads cannot be played.
const UNPLAYABLE_TYPES = new Set(["captions", "thumbnail"]);
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOST = /^https?:\/\/([a-z0-9-]+\.)*(youtube\.com|youtu\.be)(\/|$)/;
const YOUTUBE_ID = /(?:[?&]v=|youtu\.be\/|\/shorts\/|\/live\/|\/embed\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/;

export function isAudio(d: Download): boolean {
  if (d.downloadType) return d.downloadType === "audio";
  return d.quality === "audio" || AUDIO_FORMATS.has((d.format ?? "").toLowerCase());
}

/** The YouTube video ID, from the URL or from yt-dlp's ID (possibly behind MeTube's "prefix."). */
export function videoId(d: Download): string | null {
  if (!YOUTUBE_HOST.test(d.key)) return null;
  const fromUrl = YOUTUBE_ID.exec(d.key)?.[1];
  if (fromUrl) return fromUrl;
  if (VIDEO_ID.test(d.ytdlpId)) return d.ytdlpId;
  const tail = d.ytdlpId.includes(".") ? d.ytdlpId.slice(d.ytdlpId.lastIndexOf(".") + 1) : "";
  return VIDEO_ID.test(tail) ? tail : null;
}

/** Whether a download is what this link leads to: MeTube may list it under the page's own address (youtu.be becomes youtube.com/watch). */
export function isFrom(d: Download, url: string): boolean {
  if (d.key === url) return true;
  const id = videoId({ ...d, key: url, ytdlpId: "" });
  return id !== null && id === videoId(d);
}

export function hostOf(url: string): string | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return host || null;
  } catch {
    return null;
  }
}

const text = (o: Record<string, unknown>, name: string): string | null => {
  const v = o[name];
  if (typeof v === "string") return v === "" ? null : v;
  return typeof v === "number" && Number.isFinite(v) ? String(v) : null;
};

const number = (o: Record<string, unknown>, name: string): number | null => {
  const v = o[name];
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : Number.NaN;
  return Number.isFinite(n) ? n : null;
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A bucket is a list of items; older MeTube sent [key, item] pairs, or an object keyed by URL. */
function itemsOf(bucket: unknown): Record<string, unknown>[] {
  if (Array.isArray(bucket)) {
    return bucket.flatMap((entry) => {
      if (isRecord(entry)) return [entry];
      return Array.isArray(entry) && entry.length === 2 && isRecord(entry[1]) ? [entry[1]] : [];
    });
  }
  return isRecord(bucket) ? Object.values(bucket).filter(isRecord) : [];
}

function toDownload(o: Record<string, unknown>, bucket: string): Download | null {
  const key = text(o, "url");
  if (!key) return null;
  const status = text(o, "status") ?? "";
  const filename = text(o, "filename");
  const state: State =
    status === "error"
      ? "error"
      : status === "finished" || bucket === "done"
        ? filename
          ? "done"
          : "error"
        : // "pending" = added with auto_start off: it waits for Start in MeTube's own page.
          bucket === "pending" || status === "pending"
          ? "pending"
          : "active";
  const percent = number(o, "percent");
  const timestamp = number(o, "timestamp") ?? 0;
  return {
    key,
    ytdlpId: text(o, "id") ?? "",
    title: text(o, "title") ?? key,
    state,
    percent: percent === null ? null : Math.min(100, Math.max(0, percent)),
    speed: number(o, "speed"),
    eta: number(o, "eta"),
    filename,
    folder: text(o, "folder"),
    size: number(o, "size"),
    quality: text(o, "quality"),
    format: text(o, "format"),
    downloadType: text(o, "download_type"),
    // MeTube stamps in nanoseconds (time.time_ns()).
    added: Math.round(timestamp / 1_000_000),
    error: text(o, "msg") ?? text(o, "error"),
  };
}

/** Every playable entry of a /history answer: queue, pending, done. One per key, the last one wins. */
export function parseHistory(root: unknown): Download[] {
  if (!isRecord(root)) throw new TypeError("not a /history answer");
  const byKey = new Map<string, Download>();
  for (const bucket of ["queue", "pending", "done"]) {
    for (const o of itemsOf(root[bucket])) {
      if (UNPLAYABLE_TYPES.has(text(o, "download_type") ?? "")) continue;
      const d = toDownload(o, bucket);
      if (d) byKey.set(d.key, d);
    }
  }
  return [...byKey.values()];
}

const segments = (path: string | null): string[] => (path ?? "").split("/").filter((s) => s !== "" && s !== "." && s !== "..");

/** "/download/{folder/}{filename}", each segment encoded; audio lives under /audio_download, as in MeTube's own page. */
export function filePath(d: Download, filename: string = d.filename ?? ""): string {
  const root = isAudio(d) ? "audio_download" : "download";
  return `/${[root, ...segments(d.folder), ...segments(filename)].map(encodeURIComponent).join("/")}`;
}

/** yt-dlp writes subtitles as "<file without its extension>.<lang>.vtt" beside the media. */
export function subtitlePath(d: Download, lang: string): string | null {
  const stem = (d.filename ?? "").replace(/\.[^./]+$/, "");
  return stem ? filePath(d, `${stem}.${lang}.vtt`) : null;
}
