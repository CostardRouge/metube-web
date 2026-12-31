// The two halves of a shared library: one's own videos, and everyone's. Pure,
// so the tests read it without a browser.

/** The half on screen: the one chosen here, else the one the server opens on. */
export const scopeOf = (state) => (state.library?.person ? (state.scope ?? state.library.person.opens) : "everyone");

/**
 * The library cut to one's own videos. What to resume and the favourites are
 * left whole: they are already this person's, whoever added the video.
 */
export function half(library, scope) {
  if (scope !== "mine") return library;
  const items = library.items.filter((i) => i.mine);
  const byId = new Map(items.map((i) => [i.id, i]));
  const own = (ids) => ids.filter((id) => byId.has(id));
  const channels = library.channels
    .map((c) => ({ ...c, ids: own(c.ids) }))
    .filter((c) => c.ids.length)
    .map((c) => ({ ...c, latest: Math.max(...c.ids.map((id) => byId.get(id).added)) }));
  return { ...library, items, active: own(library.active), unwatched: own(library.unwatched), channels };
}
