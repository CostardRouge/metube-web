// The library: the wall of pictures, the lists beside it, and what a card can do.

import { api } from "./api.js";
import { half, scopeOf } from "./halves.js";
import { ago, bytes, channelName, clock, closeMenu, confirmSheet, count, h, icon, menuItem, openMenu, problem, sheet, t, toast } from "./ui.js";

const SORTS = ["recent", "name", "count"];

/** The video playing in its corner, and how far it is (0 to 1): its picture follows. The player writes it. */
export const live = { id: null, at: 0 };

/** The channels in the reader's order; the unnamed one stays last. */
export function sortChannels(channels, sort) {
  const collator = new Intl.Collator(undefined, { sensitivity: "base" });
  const by = { recent: (a, b) => b.latest - a.latest, name: (a, b) => collator.compare(a.name, b.name), count: (a, b) => b.ids.length - a.ids.length || b.latest - a.latest };
  return [...channels].sort((a, b) => (a.name === "" ? 1 : 0) - (b.name === "" ? 1 : 0) || by[sort](a, b));
}

/** A picture that steps down when one is missing: the large one, the small one, the drawn cover. */
function picture(sources, layer) {
  const queue = [...new Set(sources)];
  const img = h("img", { class: layer, src: queue.shift(), alt: "", loading: "lazy", decoding: "async" });
  img.addEventListener("error", () => {
    const next = queue.shift();
    if (next) img.src = next;
  });
  return img;
}

const inProgress = (item) => item.state === "done" && !!item.progress && !item.progress.watched && item.progress.position > 0;
const isWatched = (item) => item.state === "done" && item.progress?.watched === true;
const loading = (item) => item.state === "active" || item.state === "pending";

/** How much of the picture is printed in blue: what was watched. A watched favourite goes back to full colour. */
function printed(item) {
  if (live.id === item.id) return live.at;
  if (isWatched(item)) return item.favourite ? 0 : 1;
  return inProgress(item) && item.progress.duration > 0 ? Math.min(1, item.progress.position / item.progress.duration) : 0;
}

/**
 * The cyanotype: the picture in blue where it was watched, in colour where it
 * is left to see; for a download, the colour arriving on unexposed paper. Two
 * layers of the same file, the second only when it shows.
 */
export function thumb(item, { large = false } = {}) {
  const sources = large ? [item.thumb.large, item.thumb.small, item.thumb.fallback] : [item.thumb.small, item.thumb.fallback];
  const share = loading(item) ? (item.percent ?? 0) / 100 : printed(item);
  const node = h("span", { class: "thumb" });
  if (share > 0 || item.state !== "done" || live.id === item.id) node.append(picture(sources, "print"));
  if (item.state !== "error") node.append(picture(sources, "colour"));
  node.style.setProperty("--p", String(share));
  if (loading(item)) node.append(h("strong", {}, item.percent === null ? "" : t("percent", Math.floor(item.percent))));
  if (item.audio) node.append(h("span", { class: "badge" }, icon("music", 16), h("span", { class: "sr" }, t("audio"))));
  if (item.favourite) node.append(h("span", { class: "badge liked" }, icon("heartOn", 17), h("span", { class: "sr" }, t("favourite"))));
  return node;
}

/** What a card says of its video, after the channel's name. */
export function standing(item, { resume = false } = {}) {
  if (item.state === "error") return item.error ?? t("failed");
  if (item.state === "pending") return t("waiting");
  if (item.state === "active") return [item.eta ? t("readyIn", clock(item.eta)) : "", item.speed ? t("perSecond", bytes(item.speed)) : ""].filter(Boolean).join(", ") || t("starting");
  if (live.id === item.id) return t("playing");
  if (isWatched(item)) return t("watched");
  if (!inProgress(item)) return ago(item.added);
  const left = t("minutesLeft", clock(item.progress.duration - item.progress.position));
  return resume ? `${t("resumeFrom", clock(item.progress.position))}, ${left}` : left;
}

/** What a card's ⋯ offers. `actions` are the page's: they change the library and say so. */
export function itemMenu(item, actions) {
  const items = [];
  if (item.owners?.length) items.push(h("div", { class: "label" }, t("ownedBy", item.owners.join(", "))));
  // Nobody is told apart, or a library kept from before this existed: nothing to offer.
  const whose = () => typeof item.mine === "boolean" && items.push(item.mine ? menuItem("check", t("removeMine"), () => actions.mine(item, false)) : menuItem("plus", t("addMine"), () => actions.mine(item, true)));
  if (item.state !== "done") whose();
  if (item.state === "done") {
    if (item.progress?.position > 0) items.push(menuItem("restart", t("playFromStart"), () => actions.open(item, { restart: true })));
    items.push(item.progress?.watched ? menuItem("eyeOff", t("markUnwatched"), () => actions.watched(item, false)) : menuItem("eye", t("markWatched"), () => actions.watched(item, true)));
    items.push(item.favourite ? menuItem("heartOn", t("removeFavourite"), () => actions.favourite(item, false)) : menuItem("heart", t("addFavourite"), () => actions.favourite(item, true)));
    whose();
    items.push(h("a", { href: `/media/${item.id}?download=1`, role: "menuitem", download: "", onclick: closeMenu }, icon("download"), t("downloadFile")));
  }
  if (item.state === "error") items.push(menuItem("restart", t("tryAgain"), () => actions.retry(item)));
  // MeTube's key is whatever it was sent: only a web address becomes a link.
  if (/^https?:\/\//i.test(item.source)) items.push(h("a", { href: item.source, target: "_blank", rel: "noreferrer noopener", role: "menuitem", onclick: closeMenu }, icon("external"), t("openSource", item.host ?? t("otherChannel"))));
  if (item.state === "done" || item.state === "error") items.push(h("hr"), menuItem("trash", t("delete"), () => actions.remove(item), { class: "danger" }));
  return items;
}

function card(item, actions, lead) {
  const says = standing(item, { resume: lead });
  const body = [thumb(item, { large: lead }), h("span", { class: "card-title" }, item.title), h("span", { class: "card-meta" }, h("span", { class: "from" }, channelName(item)), " ", h("span", { class: "says" }, says))];
  const kind = ["card", `is-${loading(item) ? "loading" : item.state}`, lead ? "lead" : "", live.id === item.id ? "is-live" : ""].filter(Boolean).join(" ");
  return h(
    "article",
    { class: kind, "data-id": item.id },
    item.state === "done" ? h("a", { class: "card-link", href: `/watch/${item.id}`, "data-link": true }, body) : h("div", { class: "card-link" }, body),
    h("button", { class: "btn quiet square card-more", type: "button", "aria-label": t("actionsFor", item.title), "aria-haspopup": "menu", onclick: (event) => openMenu(event.currentTarget, () => itemMenu(item, actions)) }, icon("more")),
  );
}

// A card is built again only when its video changed: the library is read every
// two seconds during a download, and a picture set again would blink.
let cards = new Map();
let wasAway = false;
function cardOf(item, actions, lead, used) {
  const key = `${item.id}:${lead}`;
  const says = standing(item, { resume: lead });
  // A download moves all the time: its card is kept, and only its figures change.
  const { percent, speed, eta, ...rest } = item;
  const stamp = JSON.stringify([loading(item) ? rest : item, says === t("playing") || loading(item) ? "" : says, live.id === item.id]);
  let entry = cards.get(key);
  if (entry?.stamp !== stamp) entry = { stamp, node: card(item, actions, lead) };
  else if (loading(item)) {
    entry.node.querySelector(".thumb").style.setProperty("--p", String((percent ?? 0) / 100));
    entry.node.querySelector(".thumb strong").textContent = percent === null ? "" : t("percent", Math.floor(percent));
    entry.node.querySelector(".says").textContent = says;
  }
  used.set(key, entry);
  return entry.node;
}

/** The address of a list. */
export const filterHref = (filter) => (filter.kind === "all" ? "/" : filter.kind === "channel" ? `/?c=${encodeURIComponent(filter.name)}` : `/?f=${filter.kind}`);

/** The switch above the lists: one's own videos, or everyone's. Built once, so it keeps the focus. */
function paintSwitch(node, state, actions) {
  node.hidden = !state.library.person;
  if (!node.childElementCount) for (const [scope, label] of [["mine", t("mine")], ["everyone", t("everyone")]]) node.append(h("button", { type: "button", "data-scope": scope, onclick: () => actions.scope(scope) }, label));
  for (const button of node.children) button.setAttribute("aria-pressed", String(button.dataset.scope === scopeOf(state)));
}

/** The rail: the switch, the lists, then the channels in the chosen order, each with what is left to watch. Beside a video, the current one is the list it was opened from. */
export function renderRail(rail, state, actions, { watching = false } = {}) {
  const { filter, sort } = state;
  const library = half(state.library, scopeOf(state));
  const [whose, lists] = rail.children;
  paintSwitch(whose, state, actions);
  const link = (target, label, n, { title = null, spent = false } = {}) => {
    const current = target.kind === filter.kind && (target.kind !== "channel" || target.name === filter.name);
    return h("a", { href: filterHref(target), "data-link": true, "aria-current": current ? (watching ? "true" : "page") : null, class: spent ? "spent" : null, title }, h("span", {}, label), n ? h("i", {}, String(n)) : null);
  };
  const byId = new Map(library.items.map((i) => [i.id, i]));
  const left = (channel) => channel.ids.filter((id) => byId.get(id)?.state === "done" && !isWatched(byId.get(id))).length;
  // replaceChildren, unlike h(), prints a null: the list is filtered first.
  const entries = [
    link({ kind: "all" }, t("all"), library.items.filter((i) => i.state === "done").length),
    library.resume.length ? link({ kind: "resume" }, t("resumeList"), library.resume.length) : null,
    library.favourites.length ? link({ kind: "favourites" }, t("favourites"), library.favourites.length) : null,
    library.active.length ? link({ kind: "active" }, t("downloading"), library.active.length) : null,
    link({ kind: "unwatched" }, t("unwatched"), library.unwatched.length),
    library.channels.length === 0 ? null : h("h2", {}, t("channels"), h("button", { type: "button", title: t("sortChannels"), onclick: () => actions.sort(SORTS[(SORTS.indexOf(sort) + 1) % SORTS.length]) }, icon("sort", 14), t(`sort_${sort}`))),
    ...sortChannels(library.channels, sort).map((c) => {
      const n = left(c);
      return link({ kind: "channel", name: c.name }, c.name || t("otherChannel"), n, { spent: n === 0, title: n ? t("toWatch", n) : null });
    }),
  ];
  const at = document.activeElement;
  const focus = lists.contains(at) ? (at.getAttribute("href") ?? "sort") : null;
  lists.replaceChildren(...entries.filter(Boolean));
  if (focus) (focus === "sort" ? lists.querySelector("h2 button") : lists.querySelector(`a[href="${CSS.escape(focus)}"]`))?.focus({ preventScroll: true });
}

const matches = (item, words) => {
  const text = `${item.title} ${item.channel} ${item.host ?? ""}`.toLowerCase();
  return words.every((w) => text.includes(w));
};

/** The wall's order: what is started (last played first), what downloads, what was never seen (newest first), what failed. */
const rank = (item) => (inProgress(item) || live.id === item.id ? 0 : loading(item) ? 1 : item.state === "error" ? 3 : 2);
const forWall = (a, b) => rank(a) - rank(b) || (rank(a) === 0 ? (b.progress?.lastPlayed ?? 0) - (a.progress?.lastPlayed ?? 0) : 0) || b.added - a.added;

/** The page under the bar: what is left to watch first, what was watched below, in blue. */
export function renderMain(main, state, actions) {
  const { library, filter, query, away } = state;
  const byId = new Map(library.items.map((i) => [i.id, i]));
  const shelf = half(library, scopeOf(state));
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const nodes = [];
  const used = new Map();
  const wall = (items, attrs, lead = false) => h("div", { class: "wall", ...attrs }, items.map((item, n) => cardOf(item, actions, lead && n === 0, used)));

  // Back online: the pictures that could not be read are asked again.
  if (wasAway && !away) cards = new Map();
  wasAway = away !== null;
  if (away) nodes.push(h("p", { class: "notice calm", role: "status" }, icon("offline"), h("span", {}, t("offlineNotice", ago(away) || t("justNow")))));
  else if (!library.metube.ok) nodes.push(h("p", { class: "notice", role: "alert" }, icon("alert"), h("span", {}, t("staleNotice", problem(library.metube)))));

  if (library.items.length === 0) {
    nodes.push(h("div", { class: "blank" }, h("h1", {}, t("emptyTitle")), h("p", {}, t("emptyBody")), h("button", { class: "btn primary big", type: "button", onclick: () => actions.add() }, icon("plus"), t("addVideo"))));
  } else if (!words.length && filter.kind === "all" && shelf.items.length === 0) {
    nodes.push(h("div", { class: "blank" }, h("h1", {}, t("emptyMineTitle")), h("p", {}, t("emptyMineBody")), h("div", { class: "choices" }, h("button", { class: "btn primary big", type: "button", onclick: () => actions.add() }, icon("plus"), t("addVideo")), h("button", { class: "btn big", type: "button", onclick: () => actions.scope("everyone") }, t("seeEveryone")))));
  } else {
    const names = { all: t("all"), resume: t("resumeList"), favourites: t("favourites"), active: t("downloading"), unwatched: t("unwatched") };
    // A search looks through everyone's videos, whichever half is on screen.
    const shown = words.length
      ? library.items.filter((i) => matches(i, words))
      : filter.kind === "all"
        ? shelf.items
        : filter.kind === "channel"
          ? shelf.items.filter((i) => i.channel === filter.name)
          : shelf[filter.kind].map((id) => byId.get(id)).filter(Boolean);
    const title = words.length ? t("resultsFor", query.trim()) : filter.kind === "channel" ? filter.name || t("otherChannel") : names[filter.kind];
    // The rail says which list this is; a search says it here.
    nodes.push(h("div", { class: words.length ? "page-head" : "page-head sr" }, h("h1", {}, title), h("small", {}, count("videos", shown.length))));
    // The favourites keep the order they were chosen in, watched or not.
    const whole = !words.length && filter.kind === "favourites";
    const seen = whole ? [] : shown.filter((i) => isWatched(i) && live.id !== i.id).sort((a, b) => (b.progress?.lastPlayed ?? 0) - (a.progress?.lastPlayed ?? 0));
    const ahead = whole ? shown : shown.filter((i) => !seen.includes(i)).sort(forWall);
    if (ahead.length) nodes.push(wall(ahead, {}, ahead.length > 2 && !words.length));
    if (seen.length) {
      const weight = bytes(seen.reduce((sum, i) => sum + (i.size ?? 0), 0));
      nodes.push(h("h2", { class: "seen-head" }, t("watchedList"), h("small", {}, [String(seen.length), weight].filter(Boolean).join(" · "))), wall(seen, { class: "wall seen" }));
    }
    if (!shown.length) nodes.push(h("p", { class: "blank" }, words.length ? t("noResults") : t("emptyList")));
  }
  cards = used;

  // Keep the focus on the card it was on.
  const focused = document.activeElement?.closest?.(".card");
  const focus = focused && main.contains(focused) ? { id: focused.dataset.id, more: document.activeElement.classList.contains("card-more") } : null;
  main.replaceChildren(...nodes);
  if (focus) focusCard(main, focus.id, focus.more);
}

export function focusCard(main, id, more = false) {
  main.querySelector(`.card[data-id="${CSS.escape(id)}"] ${more ? ".card-more" : ".card-link"}`)?.focus({ preventScroll: true });
}

/** The picture of the video playing in its corner, printed as it goes. */
export function printLive() {
  if (!live.id) return;
  for (const node of document.querySelectorAll(`.card[data-id="${CSS.escape(live.id)}"] .thumb`)) node.style.setProperty("--p", String(live.at));
}

/** Arrow keys walk the cards: along a row, and to the nearest card of the row above or below. */
export function walkCards(event, main) {
  const current = document.activeElement?.closest?.(".card");
  if (!current || !main.contains(current) || !event.key.startsWith("Arrow")) return false;
  const box = current.getBoundingClientRect();
  const centre = (b) => ({ x: b.left + b.width / 2, y: b.top + b.height / 2 });
  const from = centre(box);
  const sideways = event.key === "ArrowRight" || event.key === "ArrowLeft";
  let best = null;
  for (const other of main.querySelectorAll(".card")) {
    if (other === current) continue;
    const place = other.getBoundingClientRect();
    const to = centre(place);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const along = { ArrowRight: dx, ArrowLeft: -dx, ArrowDown: dy, ArrowUp: -dy }[event.key];
    // The first card is two rows tall: beside it is whatever shares some of its height.
    const beside = Math.min(box.bottom, place.bottom) - Math.max(box.top, place.top) > Math.min(box.height, place.height) / 3;
    if (along <= 4 || beside !== sideways) continue;
    const score = along + Math.abs(sideways ? dy : dx) * 0.35;
    if (!best || score < best.score) best = { node: other, score };
  }
  if (!best) return false;
  const target = best.node.querySelector(".card-link");
  if (target?.tagName !== "A") target?.setAttribute("tabindex", "-1");
  target?.focus();
  best.node.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  return true;
}

/** "Add to MeTube": a link, video or audio. Resolves once MeTube has taken it. */
export async function addSheet(prefill = "") {
  let request = null;
  await sheet((dialog) => {
    const input = h("input", { type: "url", name: "url", required: true, placeholder: "https://", value: prefill, autofocus: true, autocomplete: "off", inputmode: "url" });
    const choice = (value, label, checked) => h("label", {}, h("input", { type: "radio", name: "kind", value, checked }), h("span", {}, label));
    const submit = h("button", { class: "btn primary", value: "add" }, icon("plus"), t("add"));
    const form = h(
      "form",
      { method: "dialog" },
      h("h2", {}, t("addTitle")),
      h("p", {}, t("addBody")),
      h("label", { class: "field" }, t("link"), input),
      h("div", { class: "seg", role: "radiogroup", "aria-label": t("kind") }, choice("video", t("video"), true), choice("audio", t("audioOnly"), false)),
      h("p", { class: "hint" }, t("addHint")),
      h("footer", {}, h("button", { class: "btn", type: "button", onclick: () => dialog.close("") }, t("cancel")), submit),
    );
    form.addEventListener("submit", (event) => {
      // The sheet stays open until MeTube answers: a refused link is corrected in place.
      event.preventDefault();
      submit.disabled = true;
      const audio = new FormData(form).get("kind") === "audio";
      api.add(input.value.trim(), audio).then(
        () => {
          request = true;
          dialog.close("add");
        },
        (error) => {
          submit.disabled = false;
          toast(problem(error), { bad: true });
          input.focus();
        },
      );
    });
    return form;
  });
  return request === true;
}

export function shortcutsSheet() {
  const row = (keys, label) => [h("dt", {}, keys.map((k) => h("kbd", {}, k))), h("dd", {}, label)];
  return sheet((dialog) =>
    h(
      "div",
      {},
      h("h2", {}, t("shortcuts")),
      h("dl", {}, row(["/"], t("keySearch")), row(["A"], t("keyAdd")), row(["←", "→", "↑", "↓"], t("keyWalk")), row(["Space", "K"], t("keyPlay")), row(["J", "L"], t("keySeek")), row(["F"], t("keyFullscreen")), row(["M"], t("keyMute")), row(["C"], t("keyCaptions")), row(["P"], t("keyPip")), row(["R"], t("keyRepeat")), row(["H"], t("keyFavourite")), row(["<", ">"], t("keySpeed")), row(["N"], t("keyNext")), row(["Esc"], t("keyBack"))),
      h("footer", {}, h("button", { class: "btn primary", type: "button", autofocus: true, onclick: () => dialog.close("") }, t("close"))),
    ),
  );
}

/** The page's actions on an item, shared by the library and the player. `after` runs once the library changed. */
export function itemActions({ open, after }) {
  return {
    open,
    async watched(item, watched) {
      try {
        await api.watched(item.id, watched);
        await after();
      } catch (error) {
        toast(problem(error), { bad: true });
      }
    },
    async favourite(item, favourite) {
      try {
        await api.favourite(item.id, favourite);
        await after();
        return true;
      } catch (error) {
        toast(problem(error), { bad: true });
        return false;
      }
    },
    async mine(item, mine, { quiet = false } = {}) {
      try {
        await api.mine(item.id, mine);
        await after();
        const undo = { label: t("undo"), run: () => this.mine(item, !mine, { quiet: true }) };
        if (!quiet) toast(mine ? t("mineToast") : t("notMineToast"), { action: undo });
      } catch (error) {
        toast(problem(error), { bad: true });
      }
    },
    async retry(item) {
      try {
        await api.add(item.source, item.audio, true);
        toast(t("addedToast"));
        await after();
      } catch (error) {
        toast(problem(error), { bad: true });
      }
    },
    async remove(item) {
      const yes = await confirmSheet({ title: t("deleteTitle"), body: t("deleteBody"), quote: item.title, confirm: t("delete") });
      if (!yes) return false;
      try {
        const answer = await api.remove(item.id);
        toast(answer?.fileGone === false ? t("deletedKept") : t("deleted"));
        await after(item);
        return true;
      } catch (error) {
        toast(problem(error), { bad: true });
        return false;
      }
    },
  };
}
