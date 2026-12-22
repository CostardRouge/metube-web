// The library: the spotlight, the shelves, the lists, and what a card can do.

import { api } from "./api.js";
import { bytes, channelName, clock, closeMenu, confirmSheet, count, facts, h, icon, menuItem, openMenu, problem, sheet, t, toast } from "./ui.js";

const SORTS = ["recent", "name", "count"];

/** The channels in the reader's order; the unnamed one stays last. */
export function sortChannels(channels, sort) {
  const collator = new Intl.Collator(undefined, { sensitivity: "base" });
  const by = { recent: (a, b) => b.latest - a.latest, name: (a, b) => collator.compare(a.name, b.name), count: (a, b) => b.ids.length - a.ids.length || b.latest - a.latest };
  return [...channels].sort((a, b) => (a.name === "" ? 1 : 0) - (b.name === "" ? 1 : 0) || by[sort](a, b));
}

/** A picture that steps down when one is missing: the large one, the small one, the drawn cover. */
function picture(sources) {
  const queue = [...new Set(sources)];
  const img = h("img", { src: queue.shift(), alt: "", loading: "lazy", decoding: "async" });
  img.addEventListener("error", () => {
    const next = queue.shift();
    if (next) img.src = next;
  });
  return img;
}

const fraction = (p) => (p && p.duration > 0 ? Math.min(1, p.position / p.duration) : 0);
function bar(value) {
  const node = h("span", { class: "bar" }, h("b"));
  node.style.setProperty("--p", String(value));
  return node;
}

/** "12 MB/s · 2 min left", for a download in flight. */
function flight(item) {
  const parts = [];
  if (item.speed) parts.push(t("perSecond", bytes(item.speed)));
  if (item.eta) parts.push(t("timeLeft", clock(item.eta)));
  return parts.join(" · ") || (item.state === "pending" ? t("waiting") : t("starting"));
}

export function thumb(item, { hint = true } = {}) {
  const node = h("span", { class: "thumb" }, picture([item.thumb.small, item.thumb.fallback]));
  if (item.state === "active" || item.state === "pending") {
    node.append(h("span", { class: "shade" }, h("span", {}, h("strong", {}, item.percent === null ? "…" : t("percent", Math.floor(item.percent))), h("small", {}, flight(item)))));
    if (item.percent !== null) node.append(bar(item.percent / 100));
  } else if (item.state === "error") {
    node.append(h("span", { class: "shade" }, h("span", {}, icon("alert", 26), h("small", {}, t("failed")))));
  } else {
    if (hint) node.append(h("span", { class: "play-hint" }, h("span", {}, icon("play", 22))));
    if (item.progress?.watched) node.append(h("span", { class: "badge" }, icon("check", 13), t("watched")));
    else if (item.audio) node.append(h("span", { class: "badge" }, icon("music", 13), t("audio")));
    if (item.favourite) node.append(h("span", { class: "badge liked" }, icon("heartOn", 13), h("span", { class: "sr" }, t("favourite"))));
    if (item.progress && !item.progress.watched && item.progress.position > 0) node.append(bar(fraction(item.progress)));
  }
  return node;
}

/** What a card's ⋯ offers. `actions` are the page's: they change the library and say so. */
export function itemMenu(item, actions) {
  const items = [];
  if (item.state === "done") {
    if (item.progress?.position > 0) items.push(menuItem("restart", t("playFromStart"), () => actions.open(item, { restart: true })));
    items.push(item.progress?.watched ? menuItem("eyeOff", t("markUnwatched"), () => actions.watched(item, false)) : menuItem("eye", t("markWatched"), () => actions.watched(item, true)));
    items.push(item.favourite ? menuItem("heartOn", t("removeFavourite"), () => actions.favourite(item, false)) : menuItem("heart", t("addFavourite"), () => actions.favourite(item, true)));
    items.push(h("a", { href: `/media/${item.id}?download=1`, role: "menuitem", download: "", onclick: closeMenu }, icon("download"), t("downloadFile")));
  }
  if (item.state === "error") items.push(menuItem("restart", t("tryAgain"), () => actions.retry(item)));
  // MeTube's key is whatever it was sent: only a web address becomes a link.
  if (/^https?:\/\//i.test(item.source)) items.push(h("a", { href: item.source, target: "_blank", rel: "noreferrer noopener", role: "menuitem", onclick: closeMenu }, icon("external"), t("openSource", item.host ?? t("otherChannel"))));
  if (item.state === "done" || item.state === "error") items.push(h("hr"), menuItem("trash", t("delete"), () => actions.remove(item), { class: "danger" }));
  return items;
}

export function card(item, actions) {
  const playable = item.state === "done";
  const meta = item.state === "error" ? (item.error ?? t("failed")) : item.state === "done" ? [channelName(item), item.progress && !item.progress.watched && item.progress.position > 0 ? t("minutesLeft", clock(item.progress.duration - item.progress.position)) : ""].filter(Boolean).join(" · ") : channelName(item);
  const body = [thumb(item), h("span", { class: "card-title" }, item.title), h("span", { class: "card-meta", title: item.state === "error" ? (item.error ?? "") : null }, meta)];
  return h(
    "article",
    { class: `card is-${item.state}`, "data-id": item.id },
    playable ? h("a", { class: "card-link", href: `/watch/${item.id}`, "data-link": true }, body) : h("div", { class: "card-link" }, body),
    h("button", { class: "btn quiet square card-more", type: "button", "aria-label": t("actionsFor", item.title), "aria-haspopup": "menu", onclick: (event) => openMenu(event.currentTarget, () => itemMenu(item, actions)) }, icon("more")),
  );
}

function spotlight(item, actions) {
  const p = item.progress;
  const resume = p && !p.watched && p.position > 0;
  return h(
    "section",
    { class: "spot", "aria-label": t("spotlight") },
    h(
      "div",
      { class: "spot-text" },
      h("p", { class: "kicker" }, channelName(item)),
      h("h1", {}, item.title),
      h("p", { class: "spot-meta mono" }, facts(item)),
      resume ? h("p", { class: "spot-resume" }, bar(fraction(p)), t("resumeAt", clock(p.position), clock(p.duration))) : null,
      h(
        "div",
        { class: "spot-actions" },
        h("a", { class: "btn primary big", href: `/watch/${item.id}`, "data-link": true }, icon("play", 20), resume ? t("resume") : p?.watched ? t("watchAgain") : t("play")),
        h("button", { class: "btn big square", type: "button", "aria-label": t("actionsFor", item.title), "aria-haspopup": "menu", onclick: (event) => openMenu(event.currentTarget, () => itemMenu(item, actions)) }, icon("more", 20)),
      ),
    ),
    h("a", { class: "spot-art", href: `/watch/${item.id}`, "data-link": true, tabindex: "-1", "aria-hidden": "true" }, picture([item.thumb.large, item.thumb.small, item.thumb.fallback])),
  );
}

const filterHref = (filter) => (filter.kind === "all" ? "/" : filter.kind === "channel" ? `/?c=${encodeURIComponent(filter.name)}` : `/?f=${filter.kind}`);

/** The rail: the lists, then the channels in the chosen order. */
export function renderRail(rail, state, actions) {
  const { library, filter, sort } = state;
  const link = (target, label, n, live = false) => {
    const current = target.kind === filter.kind && (target.kind !== "channel" || target.name === filter.name);
    return h("a", { href: filterHref(target), "data-link": true, "aria-current": current ? "page" : null }, live ? h("b", { class: "live" }) : null, h("span", {}, label), h("i", {}, String(n)));
  };
  const done = library.items.filter((i) => i.state === "done").length;
  // replaceChildren, unlike h(), prints a null: the list is filtered first.
  const entries = [
    h("h2", {}, t("library")),
    link({ kind: "all" }, t("all"), done),
    library.resume.length ? link({ kind: "resume" }, t("resumeList"), library.resume.length) : null,
    library.favourites.length ? link({ kind: "favourites" }, t("favourites"), library.favourites.length) : null,
    library.active.length ? link({ kind: "active" }, t("downloading"), library.active.length, true) : null,
    link({ kind: "unwatched" }, t("unwatched"), library.unwatched.length),
    h("h2", {}, t("channels"), h("button", { type: "button", title: t("sortChannels"), onclick: () => actions.sort(SORTS[(SORTS.indexOf(sort) + 1) % SORTS.length]) }, icon("sort", 14), t(`sort_${sort}`))),
    ...sortChannels(library.channels, sort).map((c) => link({ kind: "channel", name: c.name }, c.name || t("otherChannel"), c.ids.length)),
  ];
  rail.replaceChildren(...entries.filter(Boolean));
}

const matches = (item, words) => {
  const text = `${item.title} ${item.channel} ${item.host ?? ""}`.toLowerCase();
  return words.every((w) => text.includes(w));
};

/** The page under the bar: rows when everything is shown, one list for a filter or a search. */
export function renderMain(main, state, actions) {
  const { library, filter, sort, query } = state;
  const byId = new Map(library.items.map((i) => [i.id, i]));
  const pick = (ids) => ids.map((id) => byId.get(id)).filter(Boolean);
  const nodes = [];

  if (!library.metube.ok) nodes.push(h("p", { class: "notice", role: "alert" }, icon("alert"), h("span", {}, t("staleNotice", problem(library.metube)))));

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) {
    const found = library.items.filter((i) => matches(i, words)).sort((a, b) => b.added - a.added);
    nodes.push(h("div", { class: "page-head" }, h("h1", {}, t("resultsFor", query.trim())), h("span", { class: "mono" }, count("videos", found.length))));
    nodes.push(found.length ? h("div", { class: "grid" }, found.map((i) => card(i, actions))) : h("p", { class: "blank" }, t("noResults")));
  } else if (filter.kind === "all") {
    if (library.items.length === 0) {
      nodes.push(h("div", { class: "blank" }, h("h1", {}, t("emptyTitle")), h("p", {}, t("emptyBody")), h("button", { class: "btn primary big", type: "button", onclick: () => actions.add() }, icon("plus"), t("addVideo"))));
    } else {
      const lead = byId.get(library.spotlight);
      if (lead) nodes.push(spotlight(lead, actions));
      const shelves = [
        { key: "resume", title: t("resumeList"), items: pick(library.resume), href: "/?f=resume" },
        { key: "favourites", title: t("favourites"), items: pick(library.favourites), href: "/?f=favourites" },
        { key: "active", title: t("downloading"), items: pick(library.active), href: "/?f=active" },
        ...sortChannels(library.channels, sort).map((c) => ({ key: `c:${c.name}`, title: c.name || t("otherChannel"), items: pick(c.ids), href: filterHref({ kind: "channel", name: c.name }) })),
      ];
      for (const shelf of shelves) {
        if (shelf.items.length === 0) continue;
        nodes.push(
          h(
            "section",
            { class: "shelf", "data-shelf": shelf.key },
            h("div", { class: "shelf-head" }, h("h2", {}, shelf.title), h("span", { class: "mono" }, count("videos", shelf.items.length)), shelf.items.length > 3 ? h("a", { href: shelf.href, "data-link": true }, t("seeAll")) : null),
            h("div", { class: "row" }, shelf.items.map((i) => card(i, actions))),
          ),
        );
      }
    }
  } else {
    const lists = { resume: [t("resumeList"), library.resume], favourites: [t("favourites"), library.favourites], active: [t("downloading"), library.active], unwatched: [t("unwatched"), library.unwatched] };
    const [title, ids] = filter.kind === "channel" ? [filter.name || t("otherChannel"), library.channels.find((c) => c.name === filter.name)?.ids ?? []] : lists[filter.kind];
    const items = pick(ids);
    nodes.push(h("div", { class: "page-head" }, h("h1", {}, title), h("span", { class: "mono" }, count("videos", items.length))));
    nodes.push(items.length ? h("div", { class: "grid" }, items.map((i) => card(i, actions))) : h("p", { class: "blank" }, t("emptyList")));
  }

  // Keep each shelf where it was scrolled, and the focus on the card it was on.
  const scrolled = new Map([...main.querySelectorAll("[data-shelf]")].map((s) => [s.dataset.shelf, s.querySelector(".row")?.scrollLeft ?? 0]));
  const focused = document.activeElement?.closest?.(".card");
  const focus = focused && main.contains(focused) ? { id: focused.dataset.id, shelf: focused.closest("[data-shelf]")?.dataset.shelf, more: document.activeElement.classList.contains("card-more") } : null;
  main.replaceChildren(...nodes);
  for (const shelf of main.querySelectorAll("[data-shelf]")) {
    const row = shelf.querySelector(".row");
    if (row) row.scrollLeft = scrolled.get(shelf.dataset.shelf) ?? 0;
  }
  if (focus) {
    const scope = (focus.shelf && main.querySelector(`[data-shelf="${CSS.escape(focus.shelf)}"]`)) || main;
    scope.querySelector(`.card[data-id="${CSS.escape(focus.id)}"] ${focus.more ? ".card-more" : ".card-link"}`)?.focus({ preventScroll: true });
  }
}

/** Arrow keys walk the cards: along a row, and to the nearest card of the row above or below. */
export function walkCards(event, main) {
  const current = document.activeElement?.closest?.(".card");
  if (!current || !main.contains(current) || !event.key.startsWith("Arrow")) return false;
  const cards = [...main.querySelectorAll(".card")];
  const box = current.getBoundingClientRect();
  const centre = (b) => ({ x: b.left + b.width / 2, y: b.top + b.height / 2 });
  const from = centre(box);
  let best = null;
  for (const other of cards) {
    if (other === current) continue;
    const to = centre(other.getBoundingClientRect());
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const along = { ArrowRight: dx, ArrowLeft: -dx, ArrowDown: dy, ArrowUp: -dy }[event.key];
    const across = Math.abs(event.key === "ArrowRight" || event.key === "ArrowLeft" ? dy : dx);
    const sameRow = Math.abs(dy) < box.height / 2;
    if (along <= 4) continue;
    if ((event.key === "ArrowRight" || event.key === "ArrowLeft") && !sameRow) continue;
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && sameRow) continue;
    const score = along + across * 0.35;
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
    async retry(item) {
      try {
        await api.add(item.source, item.audio);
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
