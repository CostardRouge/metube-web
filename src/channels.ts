// Channel names by YouTube video ID: /history does not carry them, YouTube's
// oEmbed does. Asked in the background, four at a time, and kept in the store.

import type { FetchLike } from "./metube.ts";
import type { Store } from "./store.ts";

/**
 * The channel of one video. "" when YouTube says no (private, removed,
 * embedding off): remembered, not asked again. null on a network error or a
 * 5xx: asked again later.
 */
export async function fetchChannel(videoId: string, fetchImpl: FetchLike): Promise<string | null> {
  const watch = encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`);
  try {
    const res = await fetchImpl(`https://www.youtube.com/oembed?format=json&url=${watch}`, { signal: AbortSignal.timeout(8_000), redirect: "error" });
    if (res.status === 200) {
      const data = (await res.json().catch(() => null)) as { author_name?: unknown } | null;
      return typeof data?.author_name === "string" ? data.author_name.slice(0, 120) : "";
    }
    await res.body?.cancel();
    return res.status >= 400 && res.status <= 499 ? "" : null;
  } catch {
    return null;
  }
}

const RETRY_AFTER_MS = 5 * 60_000;

export type ChannelLookup = { want(videoIds: string[]): void; idle(): Promise<void> };

export function createChannelLookup(store: Store, fetchImpl: FetchLike, enabled: boolean): ChannelLookup {
  const failedAt = new Map<string, number>();
  const queue: string[] = [];
  const queued = new Set<string>();
  let running = 0;
  let settled: Promise<void> = Promise.resolve();

  const work = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      const name = await fetchChannel(id, fetchImpl);
      queued.delete(id);
      if (name === null) failedAt.set(id, Date.now());
      else store.setChannels({ [id]: name });
    }
  };

  return {
    want(videoIds) {
      if (!enabled) return;
      const known = store.channels();
      for (const id of videoIds) {
        if (id in known || queued.has(id) || Date.now() - (failedAt.get(id) ?? 0) < RETRY_AFTER_MS) continue;
        queued.add(id);
        queue.push(id);
      }
      while (running < 4 && queue.length > running) {
        running += 1;
        const done = work().finally(() => {
          running -= 1;
        });
        settled = Promise.all([settled, done]).then(() => undefined);
      }
    },
    idle: () => settled,
  };
}
