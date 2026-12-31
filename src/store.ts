// What is kept between runs: playback positions and favourites per person, whose
// each video is, and what YouTube gave: channel names and pages, views and likes. One small JSON file, written whole and atomically; no
// file at all in demo mode and in the tests.

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Figures } from "./figures.ts";
import type { Progress } from "./library.ts";

type Data = { version: 1; progress: Record<string, Record<string, Progress>>; favourites: Record<string, Record<string, number>>; owners: Record<string, string[]>; channels: Record<string, string>; channelUrls: Record<string, string>; figures: Record<string, Figures> };

export type Store = {
  progressOf(profile: string): Record<string, Progress>;
  setProgress(profile: string, key: string, progress: Progress): void;
  /** When each favourite was chosen (ms), by MeTube key. */
  favouritesOf(profile: string): Record<string, number>;
  setFavourite(profile: string, key: string, since: number | null): void;
  /** Whose each video is, by MeTube key: the people who have it among theirs. A key left out was never claimed. */
  owners(): Record<string, string[]>;
  setOwners(key: string, profiles: string[]): void;
  /** A download deleted from MeTube: nobody's position or favourite survives it, nor whose it was. */
  forget(key: string): void;
  channels(): Record<string, string>;
  setChannels(found: Record<string, string>): void;
  /** The channels' own pages, by video ID; "" when YouTube gave none. */
  channelUrls(): Record<string, string>;
  setChannelUrls(found: Record<string, string>): void;
  /** Views and likes, by video ID. */
  figures(): Record<string, Figures>;
  setFigures(videoId: string, figures: Figures): void;
  /** Positions of downloads MeTube no longer lists and nobody played for 30 days. */
  prune(liveKeys: Set<string>, now: number): void;
  flush(): Promise<void>;
};

const empty = (): Data => ({ version: 1, progress: {}, favourites: {}, owners: {}, channels: {}, channelUrls: {}, figures: {} });
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function readProgress(v: unknown): Progress | null {
  if (!isRecord(v)) return null;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : 0);
  return { position: n(v.position), duration: n(v.duration), lastPlayed: n(v.lastPlayed), watched: v.watched === true };
}

/** A file's content, whatever shape it is in: anything unreadable is dropped, never thrown. */
export function parseData(text: string): Data {
  const data = empty();
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return data;
  }
  if (!isRecord(root)) return data;
  if (isRecord(root.progress)) {
    for (const [profile, entries] of Object.entries(root.progress)) {
      if (!isRecord(entries)) continue;
      const kept: Record<string, Progress> = {};
      for (const [key, value] of Object.entries(entries)) {
        const p = readProgress(value);
        if (p) kept[key] = p;
      }
      data.progress[profile] = kept;
    }
  }
  if (isRecord(root.favourites)) {
    for (const [profile, entries] of Object.entries(root.favourites)) {
      if (!isRecord(entries)) continue;
      const kept: Record<string, number> = {};
      for (const [key, since] of Object.entries(entries)) if (typeof since === "number" && Number.isFinite(since)) kept[key] = since;
      data.favourites[profile] = kept;
    }
  }
  if (isRecord(root.owners)) {
    // An empty list is kept: everybody took the video out of theirs.
    for (const [key, profiles] of Object.entries(root.owners)) if (Array.isArray(profiles)) data.owners[key] = profiles.filter((p) => typeof p === "string");
  }
  for (const field of ["channels", "channelUrls"] as const) {
    const entries = root[field];
    if (!isRecord(entries)) continue;
    for (const [id, text] of Object.entries(entries)) if (typeof text === "string") data[field][id] = text;
  }
  if (isRecord(root.figures)) {
    const whole = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
    for (const [id, f] of Object.entries(root.figures)) if (isRecord(f) && whole(f.views) && whole(f.at)) data.figures[id] = { views: f.views, likes: whole(f.likes) ? f.likes : null, at: f.at };
  }
  return data;
}

const PRUNE_AFTER_MS = 30 * 86_400_000;

export async function openStore(file: string | null): Promise<Store> {
  let data = empty();
  if (file) {
    try {
      data = parseData(await readFile(file, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  let timer: NodeJS.Timeout | null = null;
  let writing: Promise<void> = Promise.resolve();

  const write = async () => {
    if (!file) return;
    await mkdir(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    await writeFile(tmp, `${JSON.stringify(data)}\n`, { mode: 0o600 });
    await rename(tmp, file);
  };
  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    writing = writing.then(write, write);
    return writing;
  };
  const dirty = () => {
    if (!file || timer) return;
    timer = setTimeout(() => {
      flush().catch((error) => console.error("store: write failed", error));
    }, 800);
    timer.unref();
  };

  return {
    progressOf: (profile) => data.progress[profile] ?? {},
    setProgress(profile, key, progress) {
      data.progress[profile] = { ...data.progress[profile], [key]: progress };
      dirty();
    },
    favouritesOf: (profile) => data.favourites[profile] ?? {},
    setFavourite(profile, key, since) {
      const { [key]: _, ...others } = data.favourites[profile] ?? {};
      data.favourites[profile] = since === null ? others : { ...others, [key]: since };
      dirty();
    },
    owners: () => data.owners,
    setOwners(key, profiles) {
      data.owners[key] = [...new Set(profiles)];
      dirty();
    },
    forget(key) {
      delete data.owners[key];
      for (const entries of [...Object.values(data.progress), ...Object.values(data.favourites)]) delete entries[key];
      dirty();
    },
    channels: () => data.channels,
    setChannels(found) {
      if (Object.keys(found).length === 0) return;
      data.channels = { ...data.channels, ...found };
      dirty();
    },
    channelUrls: () => data.channelUrls,
    setChannelUrls(found) {
      if (Object.keys(found).length === 0) return;
      data.channelUrls = { ...data.channelUrls, ...found };
      dirty();
    },
    figures: () => data.figures,
    setFigures(videoId, figures) {
      data.figures = { ...data.figures, [videoId]: figures };
      dirty();
    },
    prune(liveKeys, now) {
      for (const entries of Object.values(data.progress)) {
        for (const [key, p] of Object.entries(entries)) {
          if (!liveKeys.has(key) && now - p.lastPlayed > PRUNE_AFTER_MS) {
            delete entries[key];
            dirty();
          }
        }
      }
    },
    flush,
  };
}
