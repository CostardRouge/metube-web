# Project memory — decisions, reasons, traps

Long-term memory of this repo, read at the start of **every** agent session (imported by `CLAUDE.md`). It holds what the code and `git log` cannot tell you: the choices made and their reasons, what was tried and rejected, the traps that cost time, how the maintainer likes to work.

This file is the **always-loaded index**. The detail lives in `docs/memory/<topic>.md`, one file per area, loaded **on demand**: read the topic file(s) matching the area you are about to touch **before** acting (table at the bottom). Do not `@import` them into `CLAUDE.md` — the split exists to keep the per-session prompt small.

## How to maintain (mandatory — CLAUDE.md rule 2)

- **When**: at the end of every task, before its commit, in the same commit. Writing is the **default**; only skip if there is truly nothing a future agent could use, and say so explicitly in the final message.
- **What**: a design/product decision, a non-obvious technical choice, an explicit rejection ("the maintainer did not want X because Y"), a trap (browser, tooling, framework, hosting) and its remedy, a working preference. Not implementation detail readable in the diff, not what `git log` already says, not history — once a fix is committed, keep only the rule it taught.
- **Where**: the matching `docs/memory/<topic>.md`; a new file only when no topic fits (kebab-case name, add it to the table below with a "read when"). Cross-cutting rules, working style, decisions-at-a-glance and open items stay in this index.
- **How**: search first and **update** the existing entry rather than adding a near-duplicate; delete what became false. One entry = one short paragraph: *decision → why → how to apply*, dated `YYYY-MM-DD` on first write and on each revision. Say the same thing **once** — cross-reference other files by name instead of repeating.
- **Language**: **English**, dense, factual. No session narration. No test counts (they rot).
- Budget: keep this index under ~200 lines and each topic file under ~150; if one outgrows that, split it.

## Working with Steeve Pommier

- 2026-12-22 — The project was asked for in one sentence («do a web project like the app we did for the metube for tv, make something nice, you can use my second brain to know more about what I expect»): the second brain's `COMMON-PROJECT-SPEC.md` and the sister repos (`sesame`, `metube-extension`, `metube-tv`) were the brief. **How to apply**: for a choice he did not make, take what the portfolio already does (Papier, no build, the spec's contracts) rather than asking; lay out what was assumed in the final message, where he corrects in few words.
- 2026-12-22 — For this app's look he did **not** want the portfolio's own ("Papier"): he asked for something original and above all practical, and chose from clickable mock-ups. **How to apply**: for a visual choice, show him two or three working directions before touching the app, then build the one he names.
- 2026-12-22 — He wants results he can look at: a running demo and screenshots at phone and desktop width, not a walkthrough. `npm run demo` exists for that.
- The portfolio's habits hold here too: work reaches `main` through pull requests; commit bodies explain the why and end with what was actually observed; verification is empirical, never asserted.

## Direction in five lines

- A place to **watch** what MeTube downloaded, in any browser: MeTube's own page is for downloading, this one is for the sofa, the desk and the phone.
- It mirrors MeTube TV (channels, resume, delete once watched) and adds what a browser has and a TV has not: search, a keyboard, pasting a link, the same position on every device.
- Small on purpose: one process without dependencies, one data file, nothing in the background.
- It stands behind MeTube's own gate and adds no account of its own.
- MeTube stays the source of truth: nothing is kept but positions, favourites, whose each video is and what YouTube gave (channel names, views, likes).

## Decisions at a glance (details in the topic files)

- A server, not a static page: MeTube sits behind a gate a page from another origin cannot pass, so the server reads MeTube's API and pipes its files → `architecture.md`.
- No runtime dependency; Node runs the `.ts` sources; the pages are unbuilt ES modules → `architecture.md`.
- A download is named by an opaque id and looked up again in MeTube's list at every request; no path or URL from a browser reaches MeTube → `architecture.md`.
- Positions live on the server, per person when the gate names one (`PROFILE_HEADERS`), so a video resumes on another device → `architecture.md`.
- A video belongs to whoever pasted its link, else to `MAIN_PROFILE`; a switch shows one's own or everyone's; it sorts and protects nothing → `architecture.md`, `frontend.md`.
- No OIDC sign-in here: the header any gate writes is enough; reopen only if users ask → `architecture.md`.
- The page polls (2 s while something downloads, 15 s otherwise) and the server answers 304 while nothing changed; no socket → `architecture.md`.
- The browser's own `<video controls>`, with shortcuts and the Media Session on top; no custom player; what they lack (favourite, repeat, speed, picture in picture, ⋯) sits right under the video → `frontend.md`.
- The look is "Cyanotype", chosen by the owner over the portfolio's "Papier": a picture is blue where it was watched, in colour where it is left to see; a rail that folds and one wall of pictures → `frontend.md`.
- One header and one rail for the library and the page of a video, which follows the theme too → `frontend.md`.
- A video that plays goes on in a corner when one returns to the library; the one `<video>` never moves in the document → `frontend.md`.
- Installable behind the gate, and it opens offline on the last library read; the icons are inside the page because iOS asks for them without the session; no video is kept offline → `frontend.md`.
- English and French from the start, the theme and the language in cookies the server reads → `frontend.md`.
- A demo MeTube inside the process (`METUBE_URL=demo`) serves the screenshots, the tests and anyone who wants to try → `testing.md`.
- The showcase is `showcase/`, never `docs/` (that is this memory), served by GitHub Pages since the repository went public → `showcase.md`.
- It deploys as an image beside MeTube, behind the same gates, with no published port → `deployment.md`.

## Open items (dated; remove when done)

- 2026-12-31 — **The pictures are behind**: the showcase's and the README's do not show the switch nor the initial → `showcase.md` says how they are taken.
- 2026-12-31 — **Whose a video is was tried on the demo and a stand-in MeTube only**: a link and a playlist pasted by two people on the real one remain to see, and `MAIN_PROFILE` to set in the home lab's stack.
- 2026-12-22 — **Not wired to the register yet**: the repository exists, but `bin/registry-setup.sh metube-web` in `second-brain` (his token, his machine) has not been run, so `registry.yml` reports nothing.
- 2026-12-24 — **The data volume's backup is to confirm on the machine**: it was missing from the home lab's list of volumes → `deployment.md`.
- 2026-12-22 — **Read against the real MeTube, never written to it**: the whole history parses and every finished file answers, accented and special names, Matroska and a range into a 3 GB file included. Not tried: a delete with `DELETE_FILE_ON_TRASHCAN`, an add, and a person's own visit through the gate (sign-in, playback, the install on a phone).
- 2026-12-22 — **Most real files are WebM or Matroska**, since MeTube's default takes the best format: a browser may refuse them, Safari and iOS first. To look at once deployed; asking MeTube for MP4 is what the add sheet does already.
- 2026-12-22 — **Looked at in Chromium and in the iOS 18.3 simulator's Safari** (behind a stand-in gate: sign-in, playback, the video in its corner, offline, the home-screen icon and name). Untried: a real iPhone or Android, the installed app opened on its own window, AirPlay, Safari on a Mac, the pull-down gesture under a real thumb, a video floating by itself in a real Chrome (2026-12-23).
- 2026-12-22 — **The name and the codenames are his to confirm**: "MeTube Web" is the working name; the codenames are words of the projection booth, French, alphabetical (0.1.0 Amorce).
- 2026-12-22 — **The image is still private** although the repository is public: only the owner can change it, on the package's settings page. Until then the showcase's install commands fail for a visitor.
- 2026-12-22 — Not built, each its own commit when asked: keeping a video on the phone to watch it offline; MeTube TV reading and writing its positions here, so the TV and the browsers share them; choosing quality and format when adding; a playlist view.

## Topic files — read before touching the area

| File | Read when you touch… |
| --- | --- |
| `docs/memory/architecture.md` | the server, MeTube's API, ids, positions, the store, the demo |
| `docs/memory/frontend.md` | a page, the stylesheet, a script, the player, the design system, the strings |
| `docs/memory/deployment.md` | the Dockerfile, the compose example, the image workflow, the home lab, the gates |
| `docs/memory/showcase.md` | the presentation page, GitHub Pages, what a public repository may say |
| `docs/memory/testing.md` | tests, CI, deciding a change is done, looking at a page |
