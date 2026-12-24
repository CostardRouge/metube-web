// The small things every view uses: the page's strings, an element builder,
// the house's glyphs, menus, sheets, toasts, and how figures are written.

/** What the server put in the page: language, strings, version. */
export const boot = JSON.parse(document.getElementById("boot")?.textContent ?? "{}");

export function t(key, ...args) {
  const text = boot.strings?.[key] ?? key;
  return text.replace(/\{(\d)\}/g, (_, i) => String(args[Number(i)] ?? ""));
}

const plurals = new Intl.PluralRules(boot.lang);
/** "1 video", "3 videos": the key's _one or _other form. */
export const count = (key, n) => t(`${key}_${plurals.select(n) === "one" ? "one" : "other"}`, n);

/** An element: attributes (on* are listeners, false and null are skipped), then children. */
export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs ?? {})) {
    if (value === false || value === null || value === undefined) continue;
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (name === "class") node.className = value;
    else node.setAttribute(name, value === true ? "" : String(value));
  }
  node.append(...children.flat().filter((c) => c !== false && c !== null && c !== undefined));
  return node;
}

// The house's glyphs: a 24 grid, stroke 1.9. A path prefixed with
// "f:" is filled. Never a Unicode character in their place.
const ICONS = {
  play: ["f:M8 5.5v13l11-6.5z"],
  pause: ["f:M7 5.500h3.600v13H7z", "f:M13.400 5.500H17v13h-3.600z"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  search: ["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "M20 20l-3.9-3.9"],
  plus: ["M12 5v14", "M5 12h14"],
  more: ["f:M5 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z", "f:M12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z", "f:M19 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  trash: ["M4 7h16", "M9 7V4.5h6V7", "M6.5 7l1 12.5h9l1-12.5", "M10 11v5", "M14 11v5"],
  download: ["M12 4v11", "M7.5 11l4.5 4.5 4.5-4.5", "M5 19.5h14"],
  external: ["M14 5h5v5", "M19 5l-8 8", "M18 14v4.5a.5.5 0 0 1-.5.5h-12a.5.5 0 0 1-.5-.5v-12a.5.5 0 0 1 .5-.5H10"],
  out: ["M7 17L17 7", "M8.500 7H17v8.500"],
  rail: ["M3.5 5.500h17v13h-17z", "M9.500 5.500v13"],
  railOpen: ["M3.5 5.500h17v13h-17z", "f:M3.500 5.500h6v13h-6z"],
  back: ["M10.5 5.5L4 12l6.5 6.5", "M4.5 12H20"],
  restart: ["M4.5 12a7.5 7.5 0 1 0 2.4-5.5", "M4 4.5v4h4"],
  alert: ["M12 4l9 15.5H3z", "M12 10v4.5", "M12 17.2v.1"],
  eye: ["M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z", "M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"],
  eyeOff: ["M4 4l16 16", "M9.9 5.8A8.6 8.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.6 3.4", "M6.3 7.6A15.6 15.6 0 0 0 2.5 12S6 18.5 12 18.500a8.8 8.8 0 0 0 3.5-.7"],
  keyboard: ["M3.5 6.500h17v11h-17z", "M7 10h.1", "M10.3 10h.1", "M13.7 10h.1", "M17 10h.1", "M8 14h8"],
  pip: ["M3.5 5.500h17v13h-17z", "f:M12 12h6.500v4.500H12z"],
  sort: ["M7 5v14", "M4 16l3 3 3-3", "M17 19V5", "M14 8l3-3 3 3"],
  music: ["M9 18V6l10-2v12", "M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z", "M19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z"],
  repeat: ["M4.5 11.500v-1A4 4 0 0 1 8.500 6.500H19", "M16 3.500l3 3-3 3", "M19.500 12.500v1a4 4 0 0 1-4 4H5", "M8 20.500l-3-3 3-3"],
  heart: ["M12 19.500S4 15 4 9.300A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 8 2.100c0 5.700-8 10.200-8 10.200z"],
  heartOn: ["f:M12 20.300S3.200 15.500 3.200 9.300A5.100 5.100 0 0 1 12 6a5.100 5.100 0 0 1 8.800 3.300c0 6.200-8.800 11-8.800 11z"],
  offline: ["M4 4l16 16", "M8.500 16.200a5 5 0 0 1 5.300-1", "M5 12.700a10 10 0 0 1 4.300-2.600", "M13.500 9.700a10 10 0 0 1 5.500 3", "M2 9.200a14.500 14.500 0 0 1 4.200-2.700", "M10.500 5.100A14.500 14.500 0 0 1 22 9.200", "f:M12 18.200a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600z"],
  next: ["f:M6 5.500v13l9-6.500z", "M18 5.500v13"],
};

const SVG = "http://www.w3.org/2000/svg";
export function icon(name, size = 18) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("i");
  for (const d of ICONS[name] ?? []) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d.replace(/^f:/, ""));
    if (d.startsWith("f:")) path.classList.add("f");
    svg.append(path);
  }
  return svg;
}

/** The mark: a play button half printed in blue, half on unexposed paper. */
export function mark() {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 512 512");
  svg.setAttribute("aria-hidden", "true");
  const paths = [["M0 0h256v512H0z", "#0e3f73"], ["M256 0h256v512H256z", "#dfe76a"], ["M168 120l88 50.700v170.600l-88 50.700z", "#fff"], ["M256 170.700L404 256l-148 85.300z", "#0e3f73"]];
  for (const [d, fill] of paths) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", fill);
    svg.append(path);
  }
  return svg;
}

/** The system's bar takes the page's tone: the chosen theme's, or the device's. */
export function paintBar() {
  const { theme } = document.documentElement.dataset;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = (theme ?? (meta.media.includes("dark") ? "dark" : "light")) === "dark" ? "#061a30" : "#ffffff";
}

// ---- figures

const number = (n, digits = 0) => new Intl.NumberFormat(boot.lang, { maximumFractionDigits: digits }).format(n);

/** "412 MB", "1.2 GB": decimal units, as MeTube's own page writes them. */
export function bytes(n) {
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 1e9) return t("unitGB", number(n / 1e9, 1));
  if (n >= 1e6) return t("unitMB", number(n / 1e6));
  return t("unitKB", number(Math.max(1, n / 1e3)));
}

/** "12:04", "1:02:33". */
export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (v) => String(v).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

const relative = new Intl.RelativeTimeFormat(boot.lang, { numeric: "auto" });
/** "3 days ago", "yesterday". */
export function ago(ms) {
  if (!ms) return "";
  const seconds = (ms - Date.now()) / 1000;
  const steps = [["year", 31_536_000], ["month", 2_592_000], ["week", 604_800], ["day", 86_400], ["hour", 3600], ["minute", 60]];
  for (const [unit, size] of steps) if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  return t("justNow");
}

export const quality = (item) => (item.audio ? "" : /^\d+$/.test(item.quality ?? "") ? `${item.quality}p` : "");
export const container = (item) => (item.format && item.format !== "any" ? item.format.toUpperCase() : "");

/** "Added 3 days ago · 412 MB · 1080p · MP4": only what is known. */
export function facts(item) {
  return [item.added ? t("added", ago(item.added)) : "", bytes(item.size), quality(item), container(item)].filter(Boolean).join(" · ");
}

const rounded = new Intl.NumberFormat(boot.lang, { notation: "compact" });
/** "1.2M views", "48K likes", each with its exact figure on hover; nothing for what is not known. */
export function audience({ views, likes }) {
  const figure = (n, word) => (Number.isFinite(n) ? h("span", { title: `${number(n)} ${word}` }, h("b", {}, rounded.format(n)), " ", word) : null);
  return [figure(views, count("views", views)), figure(likes, count("likes", likes))].filter(Boolean);
}

export const channelName = (item) => item.channel || t("otherChannel");

// ---- menus: one popover in the top layer, so nothing clips it

let menu = null;
export function closeMenu() {
  menu?.remove();
  menu = null;
}

/** Opens a menu under `anchor`. `build` returns its children; focus goes to the first one and comes back on close. */
export function openMenu(anchor, build) {
  const wasOpen = menu?.anchor === anchor;
  closeMenu();
  if (wasOpen) return;
  const node = h("div", { class: "menu", role: "menu", popover: "auto" }, build());
  node.anchor = anchor;
  document.body.append(node);
  node.addEventListener("toggle", (event) => {
    if (event.newState !== "closed") return;
    if (menu === node) closeMenu();
    if (document.activeElement === document.body) anchor.focus();
  });
  node.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = [...node.querySelectorAll("button, a")];
    const at = items.indexOf(document.activeElement);
    items[(at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    event.preventDefault();
  });
  node.showPopover();
  const box = anchor.getBoundingClientRect();
  const width = node.offsetWidth;
  const height = node.offsetHeight;
  const left = Math.max(8, Math.min(box.right - width, window.innerWidth - width - 8));
  const below = box.bottom + 6 + height <= window.innerHeight - 8;
  node.style.left = `${left}px`;
  node.style.top = `${below ? box.bottom + 6 : Math.max(8, box.top - 6 - height)}px`;
  menu = node;
  node.querySelector("button, a")?.focus();
}

export const menuItem = (glyph, label, action, attrs = {}) =>
  h(
    "button",
    {
      type: "button",
      role: "menuitem",
      ...attrs,
      onclick: () => {
        closeMenu();
        action();
      },
    },
    icon(glyph),
    label,
  );

// ---- sheets and toasts

/** A modal sheet. Resolves with the value of the button that closed it, "" on Escape. */
export function sheet(build) {
  return new Promise((resolve) => {
    const dialog = h("dialog", { class: "sheet" });
    dialog.append(build(dialog));
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue);
    });
    // A click on the backdrop closes, like Escape.
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close("");
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** "Delete?": Cancel has the focus, so Enter never deletes by accident. */
export async function confirmSheet({ title, body, quote, confirm }) {
  const answer = await sheet((dialog) =>
    h(
      "form",
      { method: "dialog" },
      h("h2", {}, title),
      h("p", {}, body),
      quote ? h("p", { class: "quote" }, quote) : null,
      h("footer", {}, h("button", { class: "btn", value: "", autofocus: true, type: "button", onclick: () => dialog.close("") }, t("cancel")), h("button", { class: "btn danger", value: "yes" }, confirm)),
    ),
  );
  return answer === "yes";
}

let toasts = null;
export function toast(message, { bad = false, action = null, ms = 4500 } = {}) {
  if (!toasts) {
    toasts = h("div", { class: "toasts", role: "status", "aria-live": "polite" });
    document.body.append(toasts);
  }
  // A popover or a dialog in the top layer would cover it: stay above them.
  (document.querySelector("dialog[open]") ?? document.body).append(toasts);
  const node = h("div", { class: bad ? "toast bad" : "toast" }, message);
  if (action) node.append(h("button", { type: "button", onclick: () => { node.remove(); action.run(); } }, action.label));
  toasts.append(node);
  setTimeout(() => node.remove(), ms);
}

/** What went wrong, in the reader's words. */
export function problem(error) {
  const kind = error?.kind ?? "network";
  const known = ["network", "auth", "access", "forbidden", "not_found", "bad_request", "http", "bad_response", "metube", "offline", "invalid_url", "gone"];
  const text = t(`err_${known.includes(kind) ? kind : "http"}`);
  return error?.detail && (kind === "metube" || kind === "http") ? `${text} (${error.detail})` : text;
}
