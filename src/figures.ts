// How many times a video was viewed and liked on YouTube. Nothing gives it
// without a key but the video's own page, which was not made for that: it is
// read when somebody opens the video, at most once a day, and the last figures
// known stay when it says nothing. When YouTube asks whether we are a robot,
// we stop asking it anything for an hour: MeTube downloads from this address.

import type { FetchLike } from "./metube.ts";
import type { Store } from "./store.ts";

/** `likes` is null when the author hides them; `at` is when they were read (ms). */
export type Figures = { views: number; likes: number | null; at: number };

/**
 * The two figures of `videoId` in its page, never those of the videos suggested
 * beside it: each is looked for right after the id it belongs to. Quotes inside a
 * title or a description are escaped, so nothing written there can match.
 */
export function readFigures(page: string, videoId: string): Omit<Figures, "at"> | null {
  const details = page.indexOf(`"videoDetails":{"videoId":"${videoId}"`);
  const views = details < 0 ? null : /"viewCount":"(\d{1,15})"/.exec(page.slice(details, details + 60_000));
  if (!views) return null;
  // Within the same braces: when the author hides the likes, the next count on the page is another video's.
  const own = page.indexOf(`"externalVideoId":"${videoId}"`);
  const likes = own < 0 ? null : /^[^{}]*?"likeCount":"(\d{1,15})"/.exec(page.slice(own, own + 2_000));
  return { views: Number(views[1]), likes: likes ? Number(likes[1]) : null };
}

/** null: nothing to read there today. "refused": YouTube wants to be left alone. */
export async function fetchFigures(videoId: string, fetchImpl: FetchLike): Promise<Omit<Figures, "at"> | "refused" | null> {
  try {
    const res = await fetchImpl(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`, { headers: { "Accept-Language": "en" }, signal: AbortSignal.timeout(10_000), redirect: "error" });
    if (res.status !== 200) {
      await res.body?.cancel();
      return res.status === 429 ? "refused" : null;
    }
    const page = await res.text();
    if (/"playabilityStatus":\{"status":"LOGIN_REQUIRED","reason":"[^"]*not a bot/.test(page)) return "refused";
    return readFigures(page, videoId);
  } catch {
    return null;
  }
}

const FRESH_FOR_MS = 24 * 3_600_000;
const RETRY_AFTER_MS = 3_600_000;

export type FiguresLookup = { of(videoId: string): Promise<Figures | null> };

export function createFiguresLookup(store: Store, fetchImpl: FetchLike, enabled: boolean, now: () => number = Date.now): FiguresLookup {
  const failedAt = new Map<string, number>();
  const asking = new Map<string, Promise<void>>();
  let refusedAt = Number.NEGATIVE_INFINITY;

  const ask = async (videoId: string) => {
    const found = await fetchFigures(videoId, fetchImpl);
    if (found === "refused") refusedAt = now();
    else if (found === null) failedAt.set(videoId, now());
    else store.setFigures(videoId, { ...found, at: now() });
  };

  return {
    async of(videoId) {
      const kept = store.figures()[videoId];
      const wait = Math.max(refusedAt, failedAt.get(videoId) ?? Number.NEGATIVE_INFINITY);
      if (enabled && !(kept && now() - kept.at < FRESH_FOR_MS) && now() - wait >= RETRY_AFTER_MS) {
        // Two people on the same video: one question.
        const asked = asking.get(videoId) ?? ask(videoId).finally(() => asking.delete(videoId));
        asking.set(videoId, asked);
        await asked;
      }
      return store.figures()[videoId] ?? null;
    },
  };
}
