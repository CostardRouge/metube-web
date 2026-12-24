// One video at a time, and it outlives the page it was opened from: on its
// stage it lies over the slot the page left for it; back in the library, still
// playing, it goes and sits in a corner. The <video> is never moved in the
// document (a browser stops a video it moves), only placed. It resumes where
// it stopped, remembers where it stops, answers the keyboard and the system's
// media keys, and asks what to do with it once it has been watched to the end.

import { api } from "./api.js";
import { filterHref, itemActions, itemMenu, live, printLive, standing, thumb } from "./library.js";
import { audience, channelName, clock, facts, h, icon, openMenu, problem, t, toast } from "./ui.js";

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
const SAVE_EVERY_MS = 5000;

const storedSpeed = () => {
  const value = Number(localStorage.getItem("speed"));
  return SPEEDS.includes(value) ? value : 1;
};

const calm = matchMedia("(prefers-reduced-motion: reduce)");
/** Lets `node`, already in its new place, travel there from the box it had. */
function travel(node, from) {
  const to = node.getBoundingClientRect();
  if (!from?.width || !to.width || calm.matches) return;
  node.animate([{ transformOrigin: "0 0", transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` }, { transformOrigin: "0 0", transform: "none" }], { duration: 340, easing: "cubic-bezier(.2,.8,.2,1)" });
}

/** Is `video` in the system's floating window? Safari on an iPhone only knows its own way to say it. */
const floating = (video) => document.pictureInPictureElement === video || video.webkitPresentationMode === "picture-in-picture";
/**
 * Can this video leave for the system's floating window? Safari answers for the
 * video itself, once it is loaded. An app on an iPhone's home screen has no such
 * window, though `pictureInPictureEnabled` still says yes there (WebKit 303885).
 */
function floats(video) {
  if (typeof video.webkitSupportsPresentationMode !== "function") return document.pictureInPictureEnabled === true;
  return video.readyState > 0 ? video.webkitSupportsPresentationMode("picture-in-picture") : navigator.standalone !== true;
}
function land(video) {
  if (document.pictureInPictureElement === video) document.exitPictureInPicture().catch(() => {});
  else if (floating(video)) video.webkitSetPresentationMode("inline");
}

/**
 * The page's one player. `page` is what it needs of the app: go(path), home()
 * to go back to where the library was, item(id) as the library knows it,
 * refresh() to re-read it, draw() to show a change made here.
 */
export function createPlayer(page) {
  const tv = h("section", { class: "tv", id: "tv", "aria-label": t("nowPlaying"), hidden: true });
  document.body.append(tv);
  let on = null; // the video in hand
  let stage = null; // the page it is watched on
  let pulled = false; // pulled down by hand: to its corner even when paused

  // ---- the video

  function start(item, details) {
    const video = h("video", { controls: true, playsinline: true, preload: "metadata", poster: item.thumb.large, src: `/media/${item.id}`, "aria-label": item.title });
    // The 1280 px picture is missing for some videos: fall back before the poster shows a broken frame.
    const probe = new Image();
    probe.addEventListener("error", () => {
      video.poster = item.thumb.small;
    });
    probe.src = item.thumb.large;

    // In its corner the picture is the way back too. The title beside it is the
    // link a keyboard and a screen reader meet; this one only answers a pointer.
    const reopen = h("a", { class: "reopen", href: `/watch/${item.id}`, "data-link": true, tabindex: "-1", "aria-hidden": "true", title: t("backToVideo") });
    const screen = h("div", { class: "screen" }, video, reopen);
    const loop = h("button", { type: "button", "aria-label": t("repeat"), title: t("repeat"), onclick: () => s.repeat() }, icon("repeat", 20));
    const playing = h("button", { type: "button", onclick: () => s.toggle() });
    const dock = h("div", { class: "dock" }, h("a", { href: `/watch/${item.id}`, "data-link": true, title: t("backToVideo") }, h("span", {}, item.title)), loop, playing, h("button", { type: "button", "aria-label": t("stopPlaying"), title: t("stopPlaying"), onclick: () => close() }, icon("close", 20)));

    let savedAt = 0;
    let last = 0;
    const s = {
      item,
      video,
      screen,
      next: [],
      favourite: item.favourite === true,
      watched: item.progress?.watched === true,
      ended: false,
      alone: false, // floating by the browser's own doing
      position: () => ({ position: video.currentTime, duration: Number.isFinite(video.duration) ? video.duration : 0 }),
      toggle: () => (video.paused ? video.play().catch(() => {}) : video.pause()),
      seek: (delta) => {
        if (Number.isFinite(video.duration)) video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + delta));
      },
      again: () => {
        s.ended = false;
        video.currentTime = 0;
        video.play().catch(() => {});
      },
      // Repeat is this video's: the next one plays once. The browser loops the file
      // itself, so a song starts again with the screen locked or the tab hidden.
      repeat: () => {
        // Read before: a looping video never says it has ended.
        const over = video.ended;
        video.loop = !video.loop;
        if (video.loop && over) s.again();
        s.paint();
      },
      paint: () => {
        loop.setAttribute("aria-pressed", String(video.loop));
        playing.setAttribute("aria-label", video.paused ? t("play") : t("pause"));
        playing.replaceChildren(icon(video.paused ? "play" : "pause", 24));
        stage?.paint();
      },
      learn: ({ tracks, next }) => {
        s.next = next;
        if (!video.querySelector("track")) for (const track of tracks) video.append(h("track", { kind: "subtitles", src: track.src, srclang: track.lang, label: new Intl.DisplayNames([document.documentElement.lang], { type: "language" }).of(track.lang) ?? track.lang }));
        mediaKeys();
      },
    };

    const save = (force = false) => {
      if (s.ended || !Number.isFinite(video.duration) || (!force && Date.now() - savedAt < SAVE_EVERY_MS)) return;
      savedAt = Date.now();
      api.progress(item.id, s.position()).catch(() => {});
    };
    const finish = () => {
      api.progress(item.id, { ...s.position(), ended: true }).catch(() => {});
      s.ended = true;
      s.watched = true;
    };

    // The library may be a few seconds old: the position is the one the server gives now.
    const ready = new Promise((resolve) => video.addEventListener("loadedmetadata", resolve, { once: true }));
    Promise.all([ready, details.catch(() => null)]).then(([, fresh]) => {
      if (on !== s) return;
      const progress = (fresh?.item ?? item).progress;
      const at = progress?.position ?? 0;
      video.playbackRate = storedSpeed();
      if (!progress?.watched && at > 5 && at < video.duration - 5) {
        // Two seconds back: a sentence is rarely cut where it stopped.
        video.currentTime = Math.max(0, at - 2);
        const chip = h("div", { class: "chip" }, t("resumedAt", clock(at)), h("button", { type: "button", onclick: () => { video.currentTime = 0; chip.remove(); } }, t("startOver")));
        screen.append(chip);
        setTimeout(() => chip.remove(), 8000);
      }
      video.play().catch(() => {});
    });

    // A loop never says "ended", only that it went back to the start: played once
    // to the end is watched, and the rounds after it leave no position to resume.
    video.addEventListener("seeking", () => {
      if (video.loop && !s.ended && video.currentTime < 1 && last > video.duration - 3) finish();
    });
    video.addEventListener("timeupdate", () => {
      last = video.currentTime;
      save();
      if (!live.id || !video.duration) return;
      live.at = video.currentTime / video.duration;
      tv.style.setProperty("--p", String(live.at));
      printLive();
    });
    video.addEventListener("pause", () => {
      save(true);
      s.paint();
    });
    video.addEventListener("loadedmetadata", s.paint);
    video.addEventListener("seeked", () => save(true));
    video.addEventListener("play", () => {
      screen.querySelector(".ended")?.remove();
      s.paint();
    });
    // Out of the floating window. Its "back to tab" leaves the video playing: from
    // the library, that means its page. Its cross pauses the video, perhaps just
    // after this event, hence the short wait: it then stays in its corner.
    // A window the browser opened by itself closes by itself: nobody asked for the page.
    const landed = () => setTimeout(() => {
      const alone = s.alone;
      if (!floating(video)) s.alone = false;
      if (on === s && !alone && !stage && !floating(video) && !video.paused) page.go(`/watch/${item.id}`);
    }, 150);
    video.addEventListener("leavepictureinpicture", landed);
    video.addEventListener("webkitpresentationmodechanged", landed);
    video.addEventListener("ended", () => {
      finish();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      screen.querySelector(".chip")?.remove();
      if (stage) return askAtEnd(s);
      // In its corner there is no room to ask: it leaves, and the toast offers the one thing worth doing.
      close();
      toast(t("endedToast", short(item.title)), { ms: 9000, action: { label: t("delete"), run: () => page.remove(item) } });
    });
    video.addEventListener("error", () => {
      if (!video.error) return;
      const cut = video.error.code === MediaError.MEDIA_ERR_NETWORK;
      const at = last;
      // The browser says "cannot play" for a file it never received too: the server settles it.
      api.watch(item.id).then(() => cut, (error) => error.kind !== "not_found").then((lost) => {
        if (on !== s || !video.error) return;
        if (!stage) {
          close();
          return toast(lost ? t("lostTitle") : t("cannotPlayTitle"), { bad: true });
        }
        screen.querySelector(".ended")?.remove();
        screen.append(
          lost
            ? h("div", { class: "ended" }, h("h2", {}, t("lostTitle")), h("p", {}, t("lostBody")), h("div", {}, h("button", { class: "btn", type: "button", onclick: () => reload(at) }, icon("restart"), t("tryAgain"))))
            : h("div", { class: "ended" }, h("h2", {}, t("cannotPlayTitle")), h("p", {}, t("cannotPlayBody")), h("div", {}, h("a", { class: "btn", href: `/media/${item.id}?download=1`, download: "" }, icon("download"), t("downloadFile")))),
        );
      });
    });
    /** After a cut: the file is asked again, from where it stopped. */
    const reload = (at) => {
      screen.querySelector(".ended")?.remove();
      if (at > 0) video.addEventListener("loadedmetadata", () => {
        video.playbackRate = storedSpeed();
        video.currentTime = at;
      }, { once: true });
      video.load();
      video.play().catch(() => {});
    };

    const mediaKeys = () => {
      if (!("mediaSession" in navigator)) return;
      navigator.mediaSession.metadata = new MediaMetadata({ title: item.title, artist: channelName(item), album: "MeTube", artwork: item.thumb.small.startsWith("/") ? [{ src: item.thumb.small, type: "image/svg+xml" }] : [{ src: item.thumb.small, sizes: "320x180", type: "image/jpeg" }] });
      const set = (name, handler) => {
        try {
          navigator.mediaSession.setActionHandler(name, handler);
        } catch {
          // An action this browser does not know: nothing to set.
        }
      };
      set("seekbackward", (d) => s.seek(-(d.seekOffset ?? 10)));
      set("seekforward", (d) => s.seek(d.seekOffset ?? 10));
      // The tab is left while the video plays: Chrome and its kin then let it float by
      // itself, once the person agreed, and take it back when the tab returns.
      set("enterpictureinpicture", () => {
        if (on !== s) return;
        s.alone = true;
        video.requestPictureInPicture().catch(() => {
          s.alone = false;
        });
      });
      set("nexttrack", s.next[0] ? () => page.go(`/watch/${s.next[0].id}`) : null);
    };

    on = s;
    pull(s);
    tv.replaceChildren(screen, dock);
    tv.hidden = false;
    s.paint();
    mediaKeys();
    return s;
  }

  /** Where the picture sits once docked, read without showing it there. */
  function corner(screen) {
    const placed = tv.style.cssText;
    tv.classList.add("docked");
    for (const name of ["left", "top", "width", "height"]) tv.style.removeProperty(name);
    const box = screen.getBoundingClientRect();
    tv.classList.remove("docked");
    tv.style.cssText = placed;
    return box;
  }

  /**
   * A finger pulls the video down to its corner: it follows, shrinking on the
   * way, and goes there when let go far enough or fast enough, else returns to
   * its place. Touch events, not pointer events: only their first move can still
   * be taken from the page's scroll, and Safari has no `touch-action: pan-up`.
   */
  function pull(s) {
    const { screen, video } = s;
    let drag = null;
    const shape = (dy) => {
      const { from, to } = drag;
      const way = to.top + to.height / 2 - (from.top + from.height / 2);
      const p = Math.min(1, Math.max(0, dy / way));
      const scale = 1 + (to.width / from.width - 1) * p;
      const x = (to.left + to.width / 2 - (from.left + from.width / 2)) * p;
      return { p, transform: `translate(${x}px, ${way * p}px) scale(${scale})` };
    };
    const fade = (value) => {
      const page = document.querySelector(".stage");
      page?.style.setProperty("opacity", String(value));
      page?.classList.toggle("pulled", value < 1);
    };
    const back = () => {
      const { transform } = screen.style;
      drag = null;
      screen.style.removeProperty("transform");
      fade(1);
      if (transform && !calm.matches) screen.animate([{ transform }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
    };
    screen.addEventListener("touchstart", (event) => {
      if (drag?.to) back();
      drag = null;
      const touch = event.touches[0];
      // Still on its way to its place: it is caught there.
      for (const move of screen.getAnimations()) move.cancel();
      const box = screen.getBoundingClientRect();
      // Not over the browser's own bar at the bottom of the picture, nor while the page is scrolled or zoomed.
      if (!stage || event.touches.length > 1 || s.ended || video.error || document.fullscreenElement || window.scrollY > 0 || (window.visualViewport?.scale ?? 1) > 1.01 || touch.clientY > box.bottom - 48) return;
      drag = { x: touch.clientX, y: touch.clientY, from: box, to: null, trail: [] };
    }, { passive: true });
    screen.addEventListener("touchmove", (event) => {
      if (!drag) return;
      if (event.touches.length > 1) {
        if (drag.to) back();
        drag = null;
        return;
      }
      const touch = event.touches[0];
      const dy = touch.clientY - drag.y;
      if (!drag.to) {
        // The first move says what the finger wants: down is ours, the rest is the page's or the player's.
        if (dy <= Math.abs(touch.clientX - drag.x) || !event.cancelable) {
          drag = null;
          return;
        }
        drag.to = corner(screen);
        screen.querySelector(".chip")?.remove();
      }
      event.preventDefault();
      drag.trail = [...drag.trail.filter((point) => event.timeStamp - point.at < 100), { at: event.timeStamp, y: touch.clientY }];
      const { p, transform } = shape(dy);
      drag.p = p;
      screen.style.setProperty("transform", transform);
      fade(1 - p * 0.9);
    }, { passive: false });
    const drop = (event) => {
      if (!drag?.to) {
        drag = null;
        return;
      }
      const [first] = drag.trail;
      const latest = drag.trail.at(-1);
      const speed = first && latest.at > first.at && event.timeStamp - latest.at < 100 ? (latest.y - first.y) / (latest.at - first.at) : 0;
      if (event.type === "touchcancel" || speed < -0.2 || (drag.p < 0.25 && speed < 0.6)) return back();
      event.preventDefault();
      drag = null;
      pulled = true;
      page.home();
    };
    screen.addEventListener("touchend", drop);
    screen.addEventListener("touchcancel", drop);
  }

  const short = (title) => (title.length > 48 ? `${title.slice(0, 47)}…` : title);

  function askAtEnd(s) {
    const keep = h("button", { class: "btn", type: "button", onclick: () => page.home() }, t("keep"));
    s.screen.append(
      h(
        "div",
        { class: "ended" },
        h("h2", {}, t("endedTitle")),
        h("p", {}, t("endedBody")),
        h("div", {}, keep, h("button", { class: "btn", type: "button", onclick: s.again }, icon("restart"), t("watchAgain")), h("button", { class: "btn danger", type: "button", onclick: () => page.remove(s.item) }, icon("trash"), t("deleteFromMeTube"))),
        s.next[0] ? h("button", { class: "btn primary big", type: "button", onclick: () => page.go(`/watch/${s.next[0].id}`) }, icon("next", 20), h("span", {}, t("playNext", short(s.next[0].title)))) : null,
      ),
    );
    // Keep has the focus: Enter never deletes by accident.
    keep.focus();
  }

  /** Puts the video away: its last position kept, the rest of the file not asked for. */
  function stop() {
    if (!on) return;
    const { item, video, ended, position } = on;
    const at = position();
    if (!ended && at.position > 0) api.beacon(item.id, at);
    // The library on screen says so without waiting to be read again.
    const known = page.item(item.id);
    if (known && (ended || at.position > 0)) known.progress = { position: ended ? 0 : at.position, duration: at.duration, lastPlayed: Date.now(), watched: ended };
    land(video);
    on = null;
    live.id = null;
    video.pause();
    // Stops the download of the rest of the file.
    video.removeAttribute("src");
    video.load();
    if ("mediaSession" in navigator) navigator.mediaSession.metadata = null;
    tv.classList.remove("docked");
    tv.hidden = true;
    tv.replaceChildren();
  }

  /** Closed from its corner. */
  function close() {
    stop();
    page.draw();
    page.refresh();
  }

  // ---- the stage

  function mount(root, id, origin) {
    leaveStage();
    const same = on?.item.id === id;
    const from = same ? on.screen.getBoundingClientRect() : origin;
    if (!same) stop();
    // Asked for on its page, it leaves the floating window for it.
    else land(on.video);
    live.id = null;
    tv.classList.remove("docked");

    const frame = h("div", { class: "stage" }, h("header", { class: "stage-top" }, h("a", { class: "btn quiet", href: page.back(), onclick: (event) => { if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey) { event.preventDefault(); page.home(); } } }, icon("back"), t("backToLibrary"))));
    root.replaceChildren(frame);
    window.scrollTo(0, 0);
    const here = { id, paint: () => {}, off: () => {} };
    stage = here;

    const details = api.watch(id);
    // Known already: it plays at once, and what the server adds (subtitles, what comes next) follows.
    const known = page.item(id);
    if (same) furnish(here, frame, on, from);
    else if (known?.state === "done") furnish(here, frame, start(known, details), from);
    details.then(
      (watch) => {
        if (stage !== here) return;
        if (on?.item.id !== id) furnish(here, frame, start(watch.item, details), null);
        on.learn(watch);
        here.fill();
      },
      (error) => {
        if (stage !== here) return;
        const missing = error.kind === "not_found";
        if (on && !missing) return;
        stop();
        frame.querySelector(".stage-body")?.remove();
        frame.append(h("div", { class: "blank" }, h("h1", {}, missing ? t("goneTitle") : t("troubleTitle")), h("p", {}, missing ? t("goneBody") : problem(error)), h("a", { class: "btn primary big", href: "/", "data-link": true }, t("backToLibrary"))));
      },
    );
  }

  /** The stage around the video: the slot it lies over, its buttons, what it is, what comes next. */
  function furnish(here, frame, s, from) {
    const { item, video } = s;
    const slot = h("div", { class: "slot", "aria-owns": "tv" });
    const speed = h("select", { "aria-label": t("speed"), title: t("speed") }, SPEEDS.map((value) => h("option", { value: String(value) }, `${value}×`)));
    speed.value = String(storedSpeed());
    const setSpeed = (value) => {
      video.playbackRate = value;
      speed.value = String(value);
      localStorage.setItem("speed", String(value));
    };
    speed.addEventListener("change", () => setSpeed(Number(speed.value)));

    const goNext = () => s.next[0] && page.go(`/watch/${s.next[0].id}`);
    const actions = itemActions({ open: s.again, after: async (deleted) => (deleted ? page.gone(deleted) : page.refresh()) });

    const togglePip = () => {
      if (floating(video)) land(video);
      else if (video.webkitSetPresentationMode && !document.pictureInPictureEnabled) video.webkitSetPresentationMode("picture-in-picture");
      else video.requestPictureInPicture?.().catch(() => {});
    };

    const repeat = h("button", { class: "btn toggle", type: "button", "aria-label": t("repeat"), title: t("repeat"), onclick: s.repeat }, icon("repeat"), h("span", { class: "wide" }, t("repeat")));
    const heart = h("button", { class: "btn toggle", type: "button", "aria-label": t("favourite"), title: t("favourite"), onclick: () => setFavourite(!s.favourite) });
    const pip = h("button", { class: "btn square", type: "button", "aria-label": t("pip"), title: t("pip"), onclick: togglePip }, icon("pip"));
    here.paint = () => {
      pip.hidden = !floats(video);
      repeat.setAttribute("aria-pressed", String(video.loop));
      heart.setAttribute("aria-pressed", String(s.favourite));
      heart.replaceChildren(icon(s.favourite ? "heartOn" : "heart"), h("span", { class: "wide" }, t("favourite")));
    };
    const sendFavourite = actions.favourite;
    const setFavourite = async (favourite) => {
      if (await sendFavourite(item, favourite)) {
        s.favourite = favourite;
        here.paint();
      }
    };
    actions.favourite = (_, favourite) => setFavourite(favourite);
    here.paint();

    const tools = [
      heart,
      repeat,
      h("span", { class: "spacer" }),
      speed,
      pip,
      h("button", { class: "btn square", type: "button", "aria-label": t("actionsFor", item.title), "aria-haspopup": "menu", onclick: (event) => openMenu(event.currentTarget, () => itemMenu({ ...item, favourite: s.favourite, progress: { position: video.currentTime, duration: video.duration || 0, watched: s.watched, lastPlayed: 0 } }, actions)) }, icon("more")),
    ];
    const bar = h("div", { class: "player-bar", role: "group", "aria-label": t("playerControls") }, tools);

    // A red arrow leaves for where the video comes from, or for its channel's page: the sound does not
    // follow twice. The channel's name stays here, on its videos, and the video goes on in its corner.
    const away = (href, attrs, ...children) => h("a", { href, target: "_blank", rel: "noreferrer noopener", onclick: () => video.pause(), ...attrs }, ...children);
    const arrow = (href, label, size, name = "source") => away(href, { class: name, "aria-label": label, title: label }, icon("out", size));
    const source = /^https?:\/\//i.test(item.source) ? arrow(item.source, t("openSource", item.host ?? t("otherChannel")), 18) : null;
    const channel = h("p", { class: "stage-channel" }, h("a", { href: filterHref({ kind: "channel", name: item.channel }), "data-link": true, title: t("channelHere", channelName(item)) }, channelName(item)), item.channelUrl ? arrow(item.channelUrl, t("openChannel", channelName(item)), 15, "source small") : null);

    // Read apart, after the video has started. Asked again at the next visit only when the answer was lost.
    const figures = h("p", { class: "figures", hidden: true });
    s.figures ??= api.figures(item.id).catch(() => {
      s.figures = null;
      return {};
    });
    s.figures.then((known) => {
      figures.replaceChildren(...audience(known));
      figures.hidden = !figures.firstChild;
    });

    const aside = h("aside", { class: "next", "aria-label": t("upNext") });
    here.fill = () => {
      // What was deleted since is left out; the rest is as the library has it now.
      const next = s.next.map((other) => page.item(other.id) ?? other);
      aside.replaceChildren(...(next.length ? [h("h2", {}, t("upNext")), ...next.map((other) => h("a", { href: `/watch/${other.id}`, "data-link": true, "data-id": other.id }, thumb(other), h("span", {}, h("strong", {}, other.title), h("small", {}, h("span", { class: "from" }, channelName(other)), " ", standing(other)))))] : []));
    };
    here.fill();

    frame.append(h("div", { class: "stage-body" }, h("div", {}, slot, bar, h("section", { class: "stage-info" }, h("h1", { tabindex: "-1" }, item.title, source ? ["\u00a0", source] : null), h("div", { class: "stage-by" }, channel, figures), h("p", { class: "facts" }, facts(item)))), aside));
    document.title = `${item.title} · MeTube`;

    // ---- the video over its slot

    const place = () => {
      const box = slot.getBoundingClientRect();
      tv.style.left = `${box.left + window.scrollX}px`;
      tv.style.top = `${box.top + window.scrollY}px`;
      tv.style.width = `${box.width}px`;
      tv.style.height = `${box.height}px`;
    };
    place();
    travel(s.screen, from);
    video.controls = true;
    const watching = new ResizeObserver(place);
    watching.observe(slot);
    window.addEventListener("resize", place);

    // ---- the keyboard

    const captions = () => {
      const track = [...video.textTracks].find((tt) => tt.kind === "subtitles");
      if (!track) return toast(t("noCaptions"));
      track.mode = track.mode === "showing" ? "hidden" : "showing";
    };
    const step = (by) => setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, SPEEDS.indexOf(video.playbackRate) + by))] ?? 1);
    const keys = {
      k: s.toggle,
      " ": s.toggle,
      j: () => s.seek(-10),
      l: () => s.seek(10),
      ArrowLeft: () => s.seek(-5),
      ArrowRight: () => s.seek(5),
      ArrowUp: () => { video.volume = Math.min(1, video.volume + 0.1); },
      ArrowDown: () => { video.volume = Math.max(0, video.volume - 0.1); },
      m: () => { video.muted = !video.muted; },
      f: () => (document.fullscreenElement ? document.exitFullscreen() : (video.requestFullscreen?.() ?? video.webkitEnterFullscreen?.())),
      c: captions,
      p: () => floats(video) && togglePip(),
      r: s.repeat,
      h: () => setFavourite(!s.favourite),
      n: goNext,
      "<": () => step(-1),
      ">": () => step(1),
      Escape: () => !document.fullscreenElement && page.home(),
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

    here.off = () => {
      watching.disconnect();
      window.removeEventListener("resize", place);
      document.removeEventListener("keydown", onKey);
    };
    frame.querySelector("h1")?.focus({ preventScroll: true });
  }

  function leaveStage() {
    stage?.off();
    stage = null;
  }

  // A page that closes or goes to the background says where it was: a beacon outlives it.
  document.addEventListener("visibilitychange", () => {
    if (on && !on.ended && document.visibilityState === "hidden" && on.video.currentTime > 0) api.beacon(on.item.id, on.position());
  });

  return {
    mount,
    /** Back to the library: a video that plays, or that a finger pulled down, goes to its corner; one that is stopped is put away. */
    leave() {
      const from = on?.screen.getBoundingClientRect();
      const kept = pulled && !on?.ended;
      pulled = false;
      leaveStage();
      if (!on) return;
      on.screen.style.removeProperty("transform");
      if ((on.video.paused && !kept) || on.video.error) return stop();
      live.id = on.item.id;
      live.at = on.video.duration ? on.video.currentTime / on.video.duration : 0;
      on.video.controls = false;
      on.screen.querySelector(".chip")?.remove();
      tv.classList.add("docked");
      for (const name of ["left", "top", "width", "height"]) tv.style.removeProperty(name);
      tv.style.setProperty("--p", String(live.at));
      travel(on.screen, from);
    },
    /** The video in its corner answers K from the library. */
    toggle() {
      if (!live.id) return false;
      on.toggle();
      return true;
    },
    /** "Play from the start", for the one already in hand. */
    restart(id) {
      if (on?.item.id !== id) return false;
      on.again();
      return true;
    },
    /** Deleted, here or elsewhere: nothing left to play, nor to remember. */
    forget(id) {
      if (on?.item.id !== id) return;
      on.ended = true;
      stop();
    },
    docked: () => live.id,
  };
}
