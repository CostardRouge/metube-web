// What the pages show: every download as an item, and how they are shelved —
// what to resume, what is downloading, what was never started, the channels.
// Pure, unit-tested. The same sorting as Library.kt of metube-tv.

import { createHash } from "node:crypto";
import { type Download, hostOf, isAudio, type State, videoId } from "./history.ts";

/** What is remembered of one download: where it stopped, its length (seconds), when it was last played, whether it was watched. */
export type Progress = { position: number; duration: number; lastPlayed: number; watched: boolean };

export type Item = {
  id: string;
  title: string;
  channel: string;
  /** The channel's page on YouTube, when YouTube gave it. */
  channelUrl: string | null;
  state: State;
  audio: boolean;
  percent: number | null;
  speed: number | null;
  eta: number | null;
  size: number | null;
  quality: string | null;
  format: string | null;
  added: number;
  error: string | null;
  /** The page it came from. */
  source: string;
  host: string | null;
  thumb: { small: string; large: string; fallback: string };
  progress: Progress | null;
  favourite: boolean;
  /** Among this person's own videos; null when nobody is told apart. */
  mine: boolean | null;
  /** Whose it is when it is not theirs, by name. */
  owners: string[];
};

export type Channel = { name: string; ids: string[]; latest: number };

/** Who looks at the library, and the half of it the page opens on. */
export type Person = { id: string; name: string; opens: "mine" | "everyone" };

export type Library = {
  /** null when nothing in front names anybody: the library is then one, with no halves. */
  person: Person | null;
  items: Item[];
  resume: string[];
  favourites: string[];
  active: string[];
  unwatched: string[];
  channels: Channel[];
};

/** The public name of a download: opaque, stable, safe in a URL. The key itself (a URL) never travels in a path. */
export function idOf(key: string): string {
  return createHash("sha256").update(key).digest("base64url").slice(0, 16);
}

/** What a person is called on screen: an email without its domain. */
export const nameOf = (profile: string): string => profile.split("@")[0] || profile;

/** Whose a video is: those who have it among theirs, else the main account, since MeTube never says who sent it. */
export const ownersOf = (key: string, owners: Record<string, string[]>, main: string): string[] => (Object.hasOwn(owners, key) ? (owners[key] as string[]) : main ? [main] : []);

export const resumable = (p: Progress | null | undefined): boolean => !!p && p.position > 0 && !p.watched;
const started = (p: Progress | null | undefined): boolean => !!p && (p.watched || p.position > 0);

/** YouTube's channel (from `names`, by video ID), the site for another host, else "" (the page names it "Other"). */
export function channelOf(d: Download, names: Record<string, string>): string {
  const id = videoId(d);
  if (id) return names[id] ?? "";
  return hostOf(d.key) ?? "";
}

export type Thumbs = (d: Download, id: string) => { small: string; large: string } | null;

/** YouTube's own pictures: 320×180 for a card; 1280×720 for the wall's first and the player, missing on some videos (the page falls back). */
export const youtubeThumbs: Thumbs = (d) => {
  const id = videoId(d);
  return id ? { small: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, large: `https://i.ytimg.com/vi/${id}/maxresdefault.jpg` } : null;
};

export function buildLibrary(downloads: Download[], progress: Record<string, Progress>, names: Record<string, string>, thumbs: Thumbs = youtubeThumbs, { favourites = {}, channelUrls = {}, owners = {}, person = null, main = "" }: { favourites?: Record<string, number>; channelUrls?: Record<string, string>; owners?: Record<string, string[]>; person?: string | null; main?: string } = {}): Library {
  const keyed = downloads.map((d) => ({ d, id: idOf(d.key), p: progress[d.key] ?? null }));
  const items: Item[] = keyed.map(({ d, id, p }) => {
    // Kept for a year by the browser: a new drawing (thumb.ts) takes a new number.
    const cover = `/thumb/${id}.svg?v=2`;
    const t = thumbs(d, id);
    const whose = person === null ? [] : ownersOf(d.key, owners, main);
    const mine = person === null ? null : whose.includes(person);
    return {
      id,
      title: d.title,
      channel: channelOf(d, names),
      channelUrl: channelUrls[videoId(d) ?? ""] || null,
      state: d.state,
      audio: isAudio(d),
      percent: d.percent,
      speed: d.speed,
      eta: d.eta,
      size: d.size,
      quality: d.quality,
      format: d.format,
      added: d.added,
      error: d.error,
      source: d.key,
      host: hostOf(d.key),
      thumb: { small: t?.small ?? cover, large: t?.large ?? cover, fallback: cover },
      progress: d.state === "done" ? p : null,
      favourite: d.state === "done" && Object.hasOwn(favourites, d.key),
      mine,
      owners: mine ? [] : whose.map(nameOf),
    };
  });

  const done = keyed.filter(({ d }) => d.state === "done");
  const newest = (a: { d: Download }, b: { d: Download }) => b.d.added - a.d.added;
  // Started and not finished, last played first.
  const resume = done.filter(({ p }) => resumable(p)).sort((a, b) => (b.p?.lastPlayed ?? 0) - (a.p?.lastPlayed ?? 0));
  // The favourites, last chosen first.
  const liked = done.filter(({ d }) => Object.hasOwn(favourites, d.key)).sort((a, b) => (favourites[b.d.key] ?? 0) - (favourites[a.d.key] ?? 0));
  // Never started, newest first.
  const unwatched = done.filter(({ p }) => !started(p)).sort(newest);
  // Downloading or waiting, oldest first, like MeTube's queue.
  const active = keyed.filter(({ d }) => d.state === "active" || d.state === "pending").sort((a, b) => a.d.added - b.d.added);

  // Finished and failed downloads by channel, each newest first; the channels most recent first, the unnamed one last.
  const groups = new Map<string, { d: Download; id: string }[]>();
  for (const entry of keyed) {
    if (entry.d.state !== "done" && entry.d.state !== "error") continue;
    const name = channelOf(entry.d, names);
    groups.set(name, [...(groups.get(name) ?? []), entry]);
  }
  const channels: Channel[] = [...groups.entries()]
    .map(([name, entries]) => {
      const sorted = entries.sort(newest);
      return { name, ids: sorted.map((e) => e.id), latest: sorted[0]?.d.added ?? 0 };
    })
    .sort((a, b) => (a.name === "" ? 1 : 0) - (b.name === "" ? 1 : 0) || b.latest - a.latest);

  // Without a main account the videos already there are nobody's: opening on one's own would show an empty page.
  const who: Person | null = person === null ? null : { id: person, name: nameOf(person), opens: main ? "mine" : "everyone" };
  return { person: who, items, resume: resume.map((e) => e.id), favourites: liked.map((e) => e.id), active: active.map((e) => e.id), unwatched: unwatched.map((e) => e.id), channels };
}

/** What plays after `id`: the rest of its channel, newest first, then what was never started elsewhere. */
export function upNext(library: Library, id: string, limit = 12): string[] {
  const playable = new Set(library.items.filter((i) => i.state === "done").map((i) => i.id));
  const own = library.channels.find((c) => c.ids.includes(id))?.ids ?? [];
  const after = own.slice(own.indexOf(id) + 1);
  const before = own.slice(0, Math.max(0, own.indexOf(id)));
  const ordered = [...after, ...library.unwatched, ...before];
  return [...new Set(ordered)].filter((other) => other !== id && playable.has(other)).slice(0, limit);
}

/** A stored position, cleaned: finite, within the length, and "watched" once the last 5 % or 30 s are reached. */
export function nextProgress(previous: Progress | null, position: number, duration: number, now: number, ended = false): Progress {
  const length = Number.isFinite(duration) && duration > 0 ? duration : (previous?.duration ?? 0);
  const at = Number.isFinite(position) ? Math.max(0, length > 0 ? Math.min(position, length) : position) : 0;
  const nearEnd = length > 0 && at >= Math.max(length * 0.95, length - 30);
  if (ended || nearEnd) return { position: 0, duration: length, lastPlayed: now, watched: true };
  return { position: Math.round(at * 10) / 10, duration: Math.round(length * 10) / 10, lastPlayed: now, watched: previous?.watched === true && at === 0 };
}
