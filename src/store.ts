// What is kept between runs: playback positions per person, and the channel
// names YouTube gave. One small JSON file, written whole and atomically; no
// file at all in demo mode and in the tests.

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Progress } from "./library.ts";

type Data = { version: 1; progress: Record<string, Record<string, Progress>>; channels: Record<string, string> };

export type Store = {
  progressOf(profile: string): Record<string, Progress>;
  setProgress(profile: string, key: string, progress: Progress): void;
  /** A download deleted from MeTube: nobody's position survives it. */
  forget(key: string): void;
  channels(): Record<string, string>;
  setChannels(found: Record<string, string>): void;
  /** Positions of downloads MeTube no longer lists and nobody played for 30 days. */
  prune(liveKeys: Set<string>, now: number): void;
  flush(): Promise<void>;
};

const empty = (): Data => ({ version: 1, progress: {}, channels: {} });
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
  if (isRecord(root.channels)) {
    for (const [id, name] of Object.entries(root.channels)) if (typeof name === "string") data.channels[id] = name;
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
    forget(key) {
      for (const entries of Object.values(data.progress)) delete entries[key];
      dirty();
    },
    channels: () => data.channels,
    setChannels(found) {
      if (Object.keys(found).length === 0) return;
      data.channels = { ...data.channels, ...found };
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
