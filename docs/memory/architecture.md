# Architecture

Read before touching the server (`src/`), MeTube's API, the ids, the positions or the demo.

## A server, because MeTube is behind a gate (2026-12-22)

**Decision**: MeTube Web is a small server that reads MeTube's API and pipes its files, not a static page calling MeTube from the browser. **Why**: the owner's MeTube answers only behind Cloudflare Access (outside) and oauth2-proxy with Sésame (LAN); a page on another origin cannot ride that session, and the extension's way around it — a service token — is a secret no page may hold. On the Docker network the server reaches `http://metube:8081` with no credential at all. It also buys three things a page cannot have: positions shared between devices, channel names asked once for everyone, and one origin for the video, its subtitles and the page (a `<track>` must be same-origin). **Rejected**: GitHub Pages plus CORS on MeTube (needs the gate opened), a browser extension (exists already, and is not a phone).

## No dependency, no build (2026-12-22)

**Decision**: `node:http`, `fetch` and `node:test`; the pages are ES modules served as written. **Why**: the thing is twenty routes and a proxy, and every dependency is a Dependabot pull request for ever (C20's lesson). `metube-extension` already runs the portfolio's "no build, no dependency" way. **How to apply**: routes are plain `if`s in `route()` (`src/app.ts`), matched with `match()`; a new one states its method first. Assets are read into memory at boot and answered with an ETag and `no-cache` (the offline worker does not change that, see `frontend.md`) — modules import each other by relative path, so a hash in the URL would need a build; fonts alone are `immutable`. Outside production (`NODE_ENV`), they are read again at each request so an edit shows on reload.

## Ids are opaque, and nothing from a browser reaches MeTube (2026-12-22)

**Decision**: a download's public name is `idOf(key)`, the first 16 base64url characters of the SHA-256 of MeTube's key (the URL it was sent). Every route that takes an id calls `found()`, which looks it up in MeTube's own list, read again if it is not there. The file's path is built from that entry (`filePath`), each segment encoded, `.` and `..` dropped. **Why**: the server holds MeTube's credentials when there are some; a route that forwarded a client's path would be an open proxy into MeTube and whatever is behind it. **How to apply**: never add a route that takes a path, a file name or a URL to fetch. `/api/add` takes a URL, checks it is http(s) without credentials, and hands it to MeTube's `/add` as data — it is never fetched here.

## The same rules as the extension and the TV app (2026-12-22)

`src/history.ts` and `src/library.ts` are ports of `metube-tv`'s `History.kt` and `Library.kt`, themselves ports of the extension's `lib/history.js`: three buckets (`queue`, `pending`, `done`), the older shapes (pairs, an object keyed by URL), a finished entry without a file is an error, captions-only and thumbnail-only entries are left out, audio lives under `/audio_download`, a redirect is never followed (MeTube's API never redirects: a 3xx is a sign-in page). **How to apply**: a rule about MeTube's answers learned in one of the three is checked in the other two. MeTube's `timestamp` is in nanoseconds; `Download.added` is milliseconds.

## Positions: on the server, per person when the gate names one (2026-12-22)

**Decision**: `DATA_DIR/state.json` holds `progress[profile][key]` and `channels[videoId]`. The profile is the first header of `PROFILE_HEADERS` the request carries (the email Cloudflare Access or oauth2-proxy writes), else `everyone`. **Why**: the TV app keeps positions on the TV, which is why a video started there does not resume elsewhere; here resuming elsewhere is the point. A household shares one MeTube, and two people do not stop at the same minute. **How it works**: `nextProgress()` cleans what a page sends and marks a video watched in its last 5 % or 30 s, or at `ended`; a position of a download MeTube no longer lists is pruned after 30 days unplayed; deleting through the page forgets it at once. The file is written whole, to a temporary name then renamed, at most every 800 ms. A damaged file starts an empty store instead of stopping the server. **Trap**: those headers are trusted because the container publishes no port and only the gate's proxy reaches it; a deployment that exposes the port must leave `PROFILE_HEADERS` empty.

## Polling with a 304, not a socket (2026-12-22)

**Decision**: the page asks `/api/library` every 2 s while something downloads and every 15 s otherwise, not at all in a hidden tab; the server reads MeTube's `/history` at most every 1.5 s whoever asks, and answers 304 when the JSON's hash did not change. **Why**: MeTube pushes through socket.io, which would be a dependency and a second connection to keep alive through two proxies; the TV app polls at the same pace and nobody waits. When MeTube does not answer, the last list is kept and the answer says `metube.ok: false`: yesterday's library beats an empty page.

## Favourites sit beside the positions (2026-12-22)

`favourites[profile][key]` in the same file holds the moment each was chosen, so the list opens on the last one. `POST /api/favourite/<id>` sets or clears it; deleting through the page forgets it for everyone. **Not pruned**: a favourite whose download left MeTube costs a line and comes back with the video if it is downloaded again, and a MeTube that answers an empty list for a moment must not empty them.

## Whose a video is: a list of people per video, and one person by default (2026-12-31)

**Decision**: `owners[key]` in `state.json` lists the people who have a video among theirs; a key that is absent belongs to `MAIN_PROFILE`, and to nobody when that is empty (an empty list is a real answer: everybody took it out). **Why**: MeTube never says who asked for a download, and neither the extension nor the TV app names anybody, so only the links pasted here can be attributed; the owner accepted that MeTube itself stays undivided. A list, not one owner, because two people may both want the same video. **How it works**: `claim()` (`src/app.ts`) reads the history before and after `/add`, recognises the video by its address or its YouTube id (`isFrom`), and for a playlist takes what is new and unclaimed. Known limit: two playlists pasted by two people at the same second, or something the extension sends during a playlist's `/add`, may land on the wrong person; the video's menu repairs it. A retry (`retry: true`) changes nothing. Not pruned, for the reason favourites are not. **It is a sorting, not a protection**: anyone still sees and deletes everything, accepted by the owner for now.

## No sign-in of its own, no OIDC here (2026-12-31)

**Decision**: who is there comes from a header the gate writes, never from a login screen or an OIDC client in this repository. **Why**: the owner asked whether an optional OIDC sign-in was worth having for the people who self-host this; sessions, secrets, callbacks and providers would weigh on a server that has no dependency, for what oauth2-proxy, Authelia, Cloudflare Access or a proxy's basic auth already do. The README gives the header of each. **How to apply**: reopen it only if people who use it ask.

## Channel names come from YouTube's oEmbed (2026-12-22)

`/history` carries no channel. `src/channels.ts` asks `youtube.com/oembed` per video ID, four at a time, in the background: a name is stored; a 4xx (private, removed, embedding off) is stored as `""` and not asked again; a network error is asked again after five minutes. The first answer of a new library therefore files everything under "Other", and the next poll sorts it. `CHANNEL_LOOKUP=off` contacts nothing but MeTube. Another site's "channel" is its host name. The same answer gives the channel's page (`channelUrls`), kept only when it starts with `https://www.youtube.com/`, since it becomes a link; a name stored by 0.1.0 without its page is asked for once more, and a video gone private since keeps its name.

## Views and likes come from the video's own page (2026-12-24)

**Decision**: `src/figures.ts` reads `youtube.com/watch?v=…` for the two counts, on `GET /api/figures/<id>`, which the page asks apart from `/api/watch` so the video never waits. Kept in the store with their date, asked again after 24 h, only when somebody opens the video; a page that says nothing leaves the last figures and is not asked again for an hour. **Why this source**: nothing else gives both without a key (`/history` and oEmbed carry none). *Rejected*: YouTube's Data API, stable but it needs a key, and its developer policies forbid an API client to keep copies of videos, which is what stands behind this app; the Return YouTube Dislike service, a third party that would learn what is watched. **Traps**: the page is not made for this and may change, `readFigures()` is the one place to mend; `videoDetails.viewCount` and the `likeCount` beside `externalVideoId` are the video's own, every other count on the page is a suggestion's, hence the "same braces" rule when the likes are hidden. **Never in bulk**: two dozen pages read within seconds from one address made YouTube answer "Sign in to confirm you're not a bot"; MeTube downloads from that same address, so that answer (or a 429) stops every question for an hour, and is not worked around. Do not prefetch the library's figures.

## Adding asks for what a browser plays (2026-12-22)

`/api/add` sends `format: "mp4"` (`"m4a"` for audio), `quality: "best"`. **Why**: MeTube's "any" is often VP9 or AV1 in WebM, which Safari and older phones do not decode — the TV app's README has the same warning. A video sent by the extension keeps the extension's own choice; the player says so plainly when a file cannot be decoded and offers the download.

## The demo is a MeTube inside the process (2026-12-22)

`METUBE_URL=demo` swaps `fetch` for `createDemo().fetch` (`src/demo.ts`): the same paths (`/version`, `/history`, `/add`, `/delete`, the files with HTTP ranges), a made-up library, one generated clip, subtitles for two videos, a download in flight. Everything above the client runs unchanged, which is why the tests use it too. It keeps no file and resets at each start. It is visited by an invented person (`visitor`, `camille@example.org`) and a few of its videos are another's, so the switch shows without a gate.
