// The stage: one video, playing. It resumes where it stopped, remembers where
// it stops, answers the keyboard and the system's media keys, and asks what to
// do with the video once it has been watched to the end.

import { api } from "./api.js";
import { itemActions, itemMenu, thumb } from "./library.js";
import { channelName, clock, facts, h, icon, openMenu, problem, t, toast } from "./ui.js";

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
const SAVE_EVERY_MS = 5000;

const storedSpeed = () => {
  const value = Number(localStorage.getItem("speed"));
  return SPEEDS.includes(value) ? value : 1;
};

/**
 * Puts the player for `id` in `root`. `page` is what it needs of the app:
 * go(path) to leave, refresh() to re-read the library. Returns what to call
 * when the page leaves, so the last position is kept and the stream closed.
 */
export function mountPlayer(root, id, page) {
  const stage = h("div", { class: "stage" }, h("header", { class: "stage-top" }, h("a", { class: "btn quiet", href: "/", "data-link": true }, icon("back"), t("backToLibrary"))));
  root.replaceChildren(stage);
  let leave = () => {};
  let gone = false;

  api.watch(id).then(
    (watch) => {
      if (!gone) leave = play(stage, watch, page);
    },
    (error) => {
      if (gone) return;
      const missing = error.kind === "not_found";
      stage.append(h("div", { class: "blank" }, h("h1", {}, missing ? t("goneTitle") : t("troubleTitle")), h("p", {}, missing ? t("goneBody") : problem(error)), h("a", { class: "btn primary big", href: "/", "data-link": true }, t("backToLibrary"))));
    },
  );

  return () => {
    gone = true;
    leave();
  };
}

function play(stage, { item, tracks, next }, page) {
  const video = h("video", { controls: true, playsinline: true, preload: "metadata", poster: item.thumb.large, src: `/media/${item.id}`, "aria-label": item.title });
  // The 1280 px picture is missing for some videos: fall back before the poster shows a broken frame.
  const probe = new Image();
  probe.addEventListener("error", () => {
    video.poster = item.thumb.small;
  });
  probe.src = item.thumb.large;
  for (const track of tracks) video.append(h("track", { kind: "subtitles", src: track.src, srclang: track.lang, label: new Intl.DisplayNames([document.documentElement.lang], { type: "language" }).of(track.lang) ?? track.lang }));

  const screen = h("div", { class: "screen" }, video);
  const speed = h("select", { "aria-label": t("speed"), title: t("speed") }, SPEEDS.map((value) => h("option", { value: String(value), selected: value === storedSpeed() }, `${value}×`)));
  const setSpeed = (value) => {
    video.playbackRate = value;
    speed.value = String(value);
    localStorage.setItem("speed", String(value));
  };
  speed.addEventListener("change", () => setSpeed(Number(speed.value)));

  const goNext = () => next[0] && page.go(`/watch/${next[0].id}`);
  const actions = itemActions({
    open: () => {
      video.currentTime = 0;
      video.play().catch(() => {});
    },
    after: async (deleted) => {
      if (deleted) page.go("/");
      else await page.refresh();
    },
  });

  const pip = document.pictureInPictureEnabled || typeof video.webkitSetPresentationMode === "function";
  const togglePip = () => {
    if (video.webkitSetPresentationMode && !document.pictureInPictureEnabled) video.webkitSetPresentationMode(video.webkitPresentationMode === "picture-in-picture" ? "inline" : "picture-in-picture");
    else if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    else video.requestPictureInPicture?.().catch(() => {});
  };

  // Repeat is this video's: the next one plays once. The browser loops the file
  // itself, so a song starts again with the screen locked or the tab hidden.
  const repeat = h("button", { class: "btn toggle", type: "button", "aria-label": t("repeat"), title: t("repeat"), "aria-pressed": "false", onclick: () => toggleRepeat() }, icon("repeat"), h("span", { class: "wide" }, t("repeat")));
  const toggleRepeat = () => {
    // Read before: a looping video never says it has ended.
    const over = video.ended;
    video.loop = !video.loop;
    repeat.setAttribute("aria-pressed", String(video.loop));
    if (video.loop && over) again();
  };

  let favourite = item.favourite === true;
  const heart = h("button", { class: "btn toggle", type: "button", "aria-label": t("favourite"), title: t("favourite"), onclick: () => setFavourite(!favourite) });
  const drawHeart = () => {
    heart.setAttribute("aria-pressed", String(favourite));
    heart.replaceChildren(icon(favourite ? "heartOn" : "heart"), h("span", { class: "wide" }, t("favourite")));
  };
  drawHeart();
  const sendFavourite = actions.favourite;
  const setFavourite = async (on) => {
    if (await sendFavourite(item, on)) {
      favourite = on;
      drawHeart();
    }
  };
  actions.favourite = (_, on) => setFavourite(on);

  const tools = [
    heart,
    repeat,
    h("span", { class: "spacer" }),
    speed,
    pip ? h("button", { class: "btn square", type: "button", "aria-label": t("pip"), title: t("pip"), onclick: togglePip }, icon("pip")) : null,
    h("button", { class: "btn square", type: "button", "aria-label": t("actionsFor", item.title), "aria-haspopup": "menu", onclick: (event) => openMenu(event.currentTarget, () => itemMenu({ ...item, favourite, progress: { position: video.currentTime, duration: video.duration || 0, watched: watched, lastPlayed: 0 } }, actions)) }, icon("more")),
  ];
  const bar = h("div", { class: "player-bar", role: "group", "aria-label": t("playerControls") }, tools);

  let watched = item.progress?.watched === true;
  // Out to where the video comes from, and to its channel. The sound does not follow twice.
  const away = (href, attrs, ...children) => h("a", { href, target: "_blank", rel: "noreferrer noopener", onclick: () => video.pause(), ...attrs }, ...children);
  const source = /^https?:\/\//i.test(item.source) ? away(item.source, { class: "source", "aria-label": t("openSource", item.host ?? t("otherChannel")), title: t("openSource", item.host ?? t("otherChannel")) }, icon("out", 16)) : null;
  const channel = item.channelUrl ? away(item.channelUrl, { title: t("openChannel", channelName(item)) }, channelName(item), icon("out", 14)) : channelName(item);

  stage.append(
    h(
      "div",
      { class: "stage-body" },
      h("div", {}, screen, bar, h("section", { class: "stage-info" }, h("h1", { tabindex: "-1" }, item.title, source ? ["\u00a0", source] : null), h("p", { class: "stage-channel" }, channel), h("p", { class: "spot-meta mono" }, facts(item)))),
      next.length
        ? h(
            "aside",
            { class: "next", "aria-label": t("upNext") },
            h("h2", {}, t("upNext")),
            next.map((other) => h("a", { href: `/watch/${other.id}`, "data-link": true }, thumb(other, { hint: false }), h("span", {}, h("strong", {}, other.title), h("small", {}, channelName(other))))),
          )
        : null,
    ),
  );
  document.title = `${item.title} · MeTube`;

  // ---- where it stopped, and where it stops

  let savedAt = 0;
  let ended = false;
  const position = () => ({ position: video.currentTime, duration: Number.isFinite(video.duration) ? video.duration : 0 });
  const save = (force = false) => {
    if (ended || !Number.isFinite(video.duration) || (!force && Date.now() - savedAt < SAVE_EVERY_MS)) return;
    savedAt = Date.now();
    api.progress(item.id, position()).catch(() => {});
  };
  const finish = () => {
    api.progress(item.id, { ...position(), ended: true }).catch(() => {});
    ended = true;
    watched = true;
  };
  const again = () => {
    ended = false;
    video.currentTime = 0;
    video.play().catch(() => {});
  };

  video.addEventListener(
    "loadedmetadata",
    () => {
      video.playbackRate = storedSpeed();
      const at = item.progress?.position ?? 0;
      if (!item.progress?.watched && at > 5 && at < video.duration - 5) {
        // Two seconds back: a sentence is rarely cut where it stopped.
        video.currentTime = Math.max(0, at - 2);
        const chip = h("div", { class: "chip" }, t("resumedAt", clock(at)), h("button", { type: "button", onclick: () => { video.currentTime = 0; chip.remove(); } }, t("startOver")));
        screen.append(chip);
        setTimeout(() => chip.remove(), 8000);
      }
      video.play().catch(() => {});
    },
    { once: true },
  );
  // A loop never says "ended", only that it went back to the start: played once
  // to the end is watched, and the rounds after it leave no position to resume.
  let last = 0;
  video.addEventListener("seeking", () => {
    if (video.loop && !ended && video.currentTime < 1 && last > video.duration - 3) finish();
  });
  video.addEventListener("timeupdate", () => {
    last = video.currentTime;
    save();
  });
  video.addEventListener("pause", () => save(true));
  video.addEventListener("seeked", () => save(true));
  video.addEventListener("play", () => screen.querySelector(".ended")?.remove());
  video.addEventListener("ended", () => {
    finish();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    screen.querySelector(".chip")?.remove();
    const keep = h("button", { class: "btn", type: "button", onclick: () => page.go("/") }, t("keep"));
    screen.append(
      h(
        "div",
        { class: "ended" },
        h("h2", {}, t("endedTitle")),
        h("p", {}, t("endedBody")),
        h("div", {}, keep, h("button", { class: "btn", type: "button", onclick: again }, icon("restart"), t("watchAgain")), h("button", { class: "btn danger", type: "button", onclick: () => actions.remove(item) }, icon("trash"), t("deleteFromMeTube"))),
        next[0] ? h("button", { class: "btn primary big", type: "button", onclick: goNext }, icon("next", 20), t("playNext", next[0].title.length > 48 ? `${next[0].title.slice(0, 47)}…` : next[0].title)) : null,
      ),
    );
    // Keep has the focus: Enter never deletes by accident.
    keep.focus();
  });
  video.addEventListener("error", () => {
    if (!video.error) return;
    screen.append(h("div", { class: "ended" }, h("h2", {}, t("cannotPlayTitle")), h("p", {}, t("cannotPlayBody")), h("div", {}, h("a", { class: "btn", href: `/media/${item.id}?download=1`, download: "" }, icon("download"), t("downloadFile")))));
  });

  // ---- the system's media keys and lock screen

  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: item.title, artist: channelName(item), album: "MeTube", artwork: item.thumb.small.endsWith(".svg") ? [{ src: item.thumb.small, type: "image/svg+xml" }] : [{ src: item.thumb.small, sizes: "320x180", type: "image/jpeg" }] });
    const set = (name, handler) => {
      try {
        navigator.mediaSession.setActionHandler(name, handler);
      } catch {
        // An action this browser does not know: nothing to set.
      }
    };
    set("seekbackward", (d) => seek(-(d.seekOffset ?? 10)));
    set("seekforward", (d) => seek(d.seekOffset ?? 10));
    set("nexttrack", next[0] ? goNext : null);
  }

  // ---- the keyboard

  const seek = (delta) => {
    if (Number.isFinite(video.duration)) video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + delta));
  };
  const toggle = () => (video.paused ? video.play().catch(() => {}) : video.pause());
  const captions = () => {
    const track = [...video.textTracks].find((tt) => tt.kind === "subtitles");
    if (!track) return toast(t("noCaptions"));
    track.mode = track.mode === "showing" ? "hidden" : "showing";
  };
  const step = (by) => setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, SPEEDS.indexOf(video.playbackRate) + by))] ?? 1);
  const keys = {
    k: toggle,
    " ": toggle,
    j: () => seek(-10),
    l: () => seek(10),
    ArrowLeft: () => seek(-5),
    ArrowRight: () => seek(5),
    ArrowUp: () => { video.volume = Math.min(1, video.volume + 0.1); },
    ArrowDown: () => { video.volume = Math.max(0, video.volume - 0.1); },
    m: () => { video.muted = !video.muted; },
    f: () => (document.fullscreenElement ? document.exitFullscreen() : (video.requestFullscreen?.() ?? video.webkitEnterFullscreen?.())),
    c: captions,
    p: () => pip && togglePip(),
    r: toggleRepeat,
    h: () => setFavourite(!favourite),
    n: goNext,
    "<": () => step(-1),
    ">": () => step(1),
    Escape: () => !document.fullscreenElement && page.go("/"),
  };
  const onKey = (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.querySelector("dialog[open], .menu")) return;
    const target = event.target;
    const typing = target instanceof HTMLElement && target.matches("input, select, textarea");
    const pressing = target instanceof HTMLElement && target.matches("button, a") && (event.key === " " || event.key === "Enter");
    if (typing || pressing) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (/^\d$/.test(key) && Number.isFinite(video.duration)) video.currentTime = (video.duration * Number(key)) / 10;
    else if (keys[key]) keys[key]();
    else return;
    event.preventDefault();
  };
  document.addEventListener("keydown", onKey);

  // A page that closes or goes to the background says where it was: a beacon outlives it.
  const onHide = () => {
    if (!ended && document.visibilityState === "hidden" && video.currentTime > 0) api.beacon(item.id, position());
  };
  document.addEventListener("visibilitychange", onHide);

  stage.querySelector("h1")?.focus({ preventScroll: true });

  return () => {
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("visibilitychange", onHide);
    if (!ended && video.currentTime > 0) api.beacon(item.id, position());
    if (document.pictureInPictureElement === video) document.exitPictureInPicture().catch(() => {});
    video.pause();
    // Stops the download of the rest of the file.
    video.removeAttribute("src");
    video.load();
    if ("mediaSession" in navigator) navigator.mediaSession.metadata = null;
  };
}
