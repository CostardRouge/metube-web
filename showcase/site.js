// The showcase's three gestures: the white line of the first picture, the clip
// that plays while it is on screen, and the copy buttons. The page reads whole
// without any of them. No inline style (the page's CSP): sizes go through the CSSOM.

const calm = matchMedia("(prefers-reduced-motion: reduce)");

// ---- the picture that is printed as one watches

const box = document.getElementById("print");
const range = box.querySelector("input");
const status = document.getElementById("status");
const hint = document.getElementById("hint");
const length = Number(range.max);
const clock = (seconds) => `0:${String(Math.round(seconds)).padStart(2, "0")}`;

function expose(at) {
  box.style.setProperty("--p", String(at / length));
  range.value = String(Math.round(at));
  const seconds = Number(range.value);
  const text = seconds === 0 ? box.dataset.new : seconds === length ? box.dataset.end : box.dataset.at.replace("{at}", clock(seconds)).replace("{left}", clock(length - seconds));
  range.setAttribute("aria-valuetext", text);
  status.textContent = text;
}

let opening = 0;
const settle = () => cancelAnimationFrame(opening);
range.hidden = false;
hint.hidden = false;
box.classList.add("live");
range.addEventListener("input", () => {
  settle();
  expose(Number(range.value));
});

// The pointer takes the line wherever it lands; an iPhone's own range only moves by its thumb.
const follow = (event) => {
  const { left, width } = box.getBoundingClientRect();
  expose(Math.min(1, Math.max(0, (event.clientX - left) / width)) * length);
};
box.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  settle();
  box.setPointerCapture(event.pointerId);
  hint.hidden = true;
  follow(event);
});
box.addEventListener("pointermove", (event) => {
  if (box.hasPointerCapture(event.pointerId)) follow(event);
});

// Once, on arrival: the blue comes in up to where the video stopped.
const stopped = Number(range.value);
if (!calm.matches && scrollY < 100) {
  let from = 0;
  const step = (now) => {
    from ||= now;
    const t = Math.min(1, (now - from) / 1600);
    expose(stopped * (1 - (1 - t) ** 3));
    if (t < 1) opening = requestAnimationFrame(step);
  };
  opening = requestAnimationFrame(step);
  // Where no frame is drawn (a tab opened behind), it does not stay at zero.
  const late = setTimeout(() => {
    settle();
    expose(stopped);
  }, 2500);
  for (const type of ["input", "pointerdown"]) box.addEventListener(type, () => clearTimeout(late), { once: true });
}

// ---- the clip: it plays while it is seen, unless the visitor asked for calm or paused it

const clip = document.getElementById("clip");
let mine = false; // the last play or pause was ours
let refused = false;
clip.addEventListener("pause", () => {
  if (!mine && !clip.ended) refused = true;
  mine = false;
});
new IntersectionObserver(([entry]) => {
  if (calm.matches || refused) return;
  if (entry.isIntersecting) clip.play().catch(() => {});
  else if (!clip.paused) {
    mine = true;
    clip.pause();
  }
}, { threshold: 0.5 }).observe(clip);

// ---- copy a command

const { copy, copied, failed } = document.getElementById("install").dataset;
for (const pre of document.querySelectorAll("pre")) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn copy";
  button.textContent = copy;
  button.setAttribute("aria-live", "polite");
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent.trim());
      button.textContent = copied;
    } catch {
      button.textContent = failed;
    }
    setTimeout(() => {
      button.textContent = copy;
    }, 2000);
  });
  const wrap = document.createElement("div");
  wrap.className = "code";
  pre.replaceWith(wrap);
  wrap.append(pre, button);
}
