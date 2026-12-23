// The page: one shell, two views (the library, the stage), the address bar as
// the only state that travels. It reads the library again every few seconds —
// faster while something downloads — and only redraws when it changed. The
// player is the page's, not a view's: a video goes on in a corner of the library.

import { api } from "./api.js";
import { addSheet, focusCard, itemActions, renderMain, renderRail, shortcutsSheet, walkCards } from "./library.js";
import { installer, recall, remember } from "./offline.js";
import { createPlayer } from "./player.js";
import { boot, closeMenu, h, icon, mark, openMenu, paintBar, problem, sheet, t, toast } from "./ui.js";

const REPOSITORY = "https://github.com/CostardRouge/metube-web";

const app = document.getElementById("app");
const state = { library: null, etag: null, away: null, filter: { kind: "all" }, query: "", sort: ["recent", "name", "count"].includes(localStorage.getItem("sort")) ? localStorage.getItem("sort") : "recent" };
let view = null; // { kind: "library", rail, main, search } | { kind: "stage", id }
let last = { path: "/", y: 0 }; // where the library was when a video was opened
let timer = null;

function readAddress() {
  const url = new URL(location.href);
  const watch = /^\/watch\/([\w-]{8,32})$/.exec(url.pathname);
  if (watch) return { stage: watch[1] };
  const f = url.searchParams.get("f");
  const filter = url.searchParams.has("c") ? { kind: "channel", name: url.searchParams.get("c") } : ["resume", "favourites", "active", "unwatched"].includes(f) ? { kind: f } : { kind: "all" };
  // A share sheet puts the link in "link", or somewhere in the shared text ("add").
  const shared = url.searchParams.get("link") || /https?:\/\/\S+/.exec(url.searchParams.get("add") ?? "")?.[0] || null;
  return { filter, query: url.searchParams.get("q") ?? "", add: shared };
}

function go(path, { replace = false } = {}) {
  if (replace) history.replaceState(null, "", path);
  else history.pushState(null, "", path);
  route();
}

const player = createPlayer({
  go,
  home: () => go(last.path),
  back: () => last.path,
  item: (id) => state.library?.items.find((i) => i.id === id) ?? null,
  refresh: () => refresh(true),
  draw,
  remove: (item) => actions.remove(item),
  gone,
});

/** A video was deleted: it stops, its page gives way to the library. */
async function gone(item) {
  player.forget(item.id);
  if (state.library) state.library.items = state.library.items.filter((i) => i.id !== item.id);
  if (view?.kind === "stage" && view.id === item.id) go(last.path);
  await refresh(true);
}

const actions = itemActions({
  open: (item, { restart = false } = {}) => (restart && !player.restart(item.id) ? api.progress(item.id, { position: 0, duration: item.progress?.duration ?? 0 }).then(() => go(`/watch/${item.id}`), () => go(`/watch/${item.id}`)) : go(`/watch/${item.id}`)),
  after: (deleted) => (deleted ? gone(deleted) : refresh(true)),
});
actions.add = async (prefill) => {
  if (await addSheet(prefill)) {
    toast(t("addedToast"));
    await refresh(true);
  }
};
actions.sort = (sort) => {
  state.sort = sort;
  localStorage.setItem("sort", sort);
  draw();
};

// ---- the library view

function settingsMenu(anchor) {
  const theme = document.documentElement.dataset.theme ?? "system";
  const pick = (name, value, label, current) =>
    h("button", { type: "button", "aria-pressed": String(current === value), onclick: async () => {
      try {
        await api.prefs({ [name]: value });
      } catch (error) {
        return toast(problem(error), { bad: true });
      }
      if (name === "lang") return location.reload();
      if (value === "system") delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = value;
      paintBar(false);
      closeMenu();
    } }, label);
  const install = installer(installSheet);
  openMenu(anchor, () => [
    h("div", { class: "label" }, t("theme")),
    h("div", { class: "seg" }, pick("theme", "system", t("themeSystem"), theme), pick("theme", "light", t("themeLight"), theme), pick("theme", "dark", t("themeDark"), theme)),
    h("div", { class: "label" }, t("language")),
    h("div", { class: "seg" }, pick("lang", "en", "English", boot.lang), pick("lang", "fr", "Français", boot.lang)),
    h("hr"),
    h("button", { type: "button", onclick: () => { closeMenu(); shortcutsSheet(); } }, icon("keyboard"), t("shortcuts")),
    install ? h("button", { type: "button", onclick: () => { closeMenu(); install(); } }, icon("download"), t("install")) : null,
    boot.metubeUrl ? h("a", { href: boot.metubeUrl, target: "_blank", rel: "noreferrer noopener", onclick: closeMenu }, icon("external"), t("openMeTube")) : null,
    h("a", { href: REPOSITORY, target: "_blank", rel: "noreferrer noopener", onclick: closeMenu }, icon("external"), t("openRepository")),
    h("hr"),
    h("div", { class: "about" }, `MeTube Web ${boot.version} « ${boot.codename} »`, boot.demo ? h("div", {}, t("demoNote")) : null),
  ]);
}

/** An iPhone installs a page by hand, from Safari's own menu. */
function installSheet() {
  return sheet((dialog) => h("div", {}, h("h2", {}, t("install")), h("p", {}, t("installBody")), h("footer", {}, h("button", { class: "btn primary", type: "button", autofocus: true, onclick: () => dialog.close("") }, t("close")))));
}

function mountLibrary() {
  document.title = "MeTube";
  const input = h("input", { type: "search", placeholder: t("search"), "aria-label": t("search"), value: state.query, autocomplete: "off", spellcheck: "false" });
  input.addEventListener("input", () => {
    state.query = input.value;
    const url = new URL(location.href);
    if (state.query) url.searchParams.set("q", state.query);
    else url.searchParams.delete("q");
    history.replaceState(null, "", url);
    view.path = url.pathname + url.search;
    draw();
  });
  const rail = h("nav", { class: "rail", "aria-label": t("library") });
  const main = h("main", { id: "main", tabindex: "-1" });
  app.replaceChildren(
    h(
      "header",
      { class: "top" },
      h("a", { class: "brand", href: "/", "data-link": true, "aria-label": "MeTube" }, mark(), h("b", {}, "MeTube"), boot.demo ? h("small", {}, t("demo")) : null),
      h("label", { class: "search" }, icon("search", 20), input, h("kbd", {}, "/")),
      h(
        "div",
        { class: "top-end" },
        h("button", { class: "btn primary", type: "button", onclick: () => actions.add() }, icon("plus"), h("span", { class: "wide" }, t("add"))),
        h("button", { class: "btn square", type: "button", "aria-label": t("settings"), "aria-haspopup": "menu", onclick: (event) => settingsMenu(event.currentTarget) }, icon("more")),
      ),
    ),
    h("div", { class: "layout" }, rail, main),
  );
  view = { kind: "library", rail, main, search: input };
  if (!state.library) main.replaceChildren(h("div", { class: "wall" }, Array.from({ length: 9 }, (_, n) => h("div", { class: n ? "card" : "card lead" }, h("div", { class: "thumb skeleton" })))));
}

function draw() {
  if (view?.kind !== "library" || !state.library) return;
  renderRail(view.rail, state, actions);
  renderMain(view.main, state, actions);
}

// ---- which view the address asks for

function route() {
  closeMenu();
  const address = readAddress();
  if (address.stage) {
    if (view?.kind === "stage" && view.id === address.stage) return;
    // The picture that was clicked is where the video grows from.
    const origin = app.querySelector(`[data-id="${address.stage}"] .thumb`)?.getBoundingClientRect() ?? null;
    if (view?.kind === "library") last = { path: view.path, y: window.scrollY, id: address.stage };
    view = { kind: "stage", id: address.stage };
    paintBar(true);
    player.mount(app, address.stage, origin);
    return;
  }
  const from = view?.kind;
  // Before the page changes under it: the video leaves from where it was.
  if (from === "stage") player.leave();
  paintBar(false);
  state.filter = address.filter;
  state.query = address.query;
  if (from !== "library") mountLibrary();
  else if (view.search.value !== state.query) view.search.value = state.query;
  view.path = location.pathname + location.search;
  draw();
  if (from === "stage") {
    // Back where the wall was, on the video that was opened.
    window.scrollTo(0, view.path === last.path ? last.y : 0);
    if (last.id) focusCard(view.main, last.id);
    refresh(true);
  }
  if (from === "library") window.scrollTo(0, 0);
  if (address.add) {
    // "/?add=<link>": what a share sheet or a shortcut opens. The link is shown, never sent unasked.
    const url = new URL(location.href);
    for (const name of ["add", "link", "title"]) url.searchParams.delete(name);
    history.replaceState(null, "", url);
    actions.add(address.add);
  }
}

// ---- reading the library

let misses = 0;
let readAt = 0; // when the library on screen was read
/** Nothing on screen yet: the library as it was last read here, until the server answers. */
async function showKept() {
  if (state.library) return false;
  const kept = await recall();
  if (!kept || state.library) return false;
  state.library = kept.library;
  state.away = readAt = kept.at;
  draw();
  return true;
}

async function refresh(now = false) {
  clearTimeout(timer);
  if (now || document.visibilityState === "visible") {
    try {
      const answer = await api.library(state.etag);
      const back = state.away !== null;
      misses = 0;
      readAt = Date.now();
      state.away = null;
      if (answer) {
        remember(answer.library);
        state.library = answer.library;
        state.etag = answer.etag;
        // Deleted from elsewhere while it played in its corner.
        if (player.docked() && state.library.metube.ok && !state.library.items.some((i) => i.id === player.docked())) player.forget(player.docked());
        draw();
      } else if (back) draw();
    } catch (error) {
      misses++;
      if (error.kind === "access") {
        // Said once, not at every try; the last library stays on screen.
        if (misses === 1) toast(problem(error), { bad: true, ms: 8000, action: { label: t("signInAgain"), run: () => location.reload() } });
      } else {
        // Opened without a network: the library as it was last read here.
        const kept = await showKept();
        // One poll lost on the way from the wifi to the street is not worth a word.
        if (state.library && !kept && (misses > 1 || !navigator.onLine)) {
          state.away = readAt;
          draw();
        }
      }
      if (!state.library && view?.kind === "library") view.main.replaceChildren(h("div", { class: "blank" }, h("h1", {}, t("troubleTitle")), h("p", {}, problem(error)), h("button", { class: "btn primary big", type: "button", onclick: () => refresh(true) }, t("tryAgain"))));
    }
  }
  // Every 2 s while something downloads, every 15 s otherwise; sooner when the server did not answer.
  timer = setTimeout(refresh, misses ? 5000 : state.library?.active.length ? 2000 : 15000);
}

// ---- the page's own listeners

document.addEventListener("click", (event) => {
  const link = event.target instanceof Element ? event.target.closest("a[data-link]") : null;
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(link.getAttribute("href"));
});
window.addEventListener("popstate", route);
window.addEventListener("online", () => refresh(true));
window.addEventListener("offline", () => refresh(true));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refresh(true);
});
document.addEventListener("keydown", (event) => {
  if (view?.kind !== "library" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  if (document.querySelector("dialog[open], .menu")) return;
  const typing = event.target instanceof HTMLElement && event.target.matches("input, select, textarea");
  if (typing) {
    if (event.key === "Escape" && event.target === view.search) {
      view.search.value = "";
      view.search.dispatchEvent(new Event("input"));
      view.search.blur();
    }
    if (event.key === "ArrowDown" && event.target === view.search) view.main.querySelector(".card-link")?.focus();
    return;
  }
  if (event.key === "/") view.search.focus();
  else if (event.key === "a" || event.key === "A") actions.add();
  else if (event.key === "?") shortcutsSheet();
  else if ((event.key === "k" || event.key === "K") && player.toggle()) { /* the video in its corner */ }
  else if (!walkCards(event, view.main)) return;
  event.preventDefault();
});

route();
refresh(true);
// A server that hangs says neither yes nor no.
setTimeout(showKept, 4000);
