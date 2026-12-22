# Frontend

Read before touching a page (`public/`), `src/html.ts`, `src/i18n.ts` or `src/thumb.ts`.

## "Cyanotype" is the design system (2026-12-22)

**Decision**: a picture is printed in Prussian blue where it was watched and stays in colour where it is left to see; a white line stands at the minute where it stopped. A download is colour arriving on unexposed paper (`--raw`, a yellow-green). White page, blue ink, one family (Familjen Grotesk, variable, OFL, in `public/fonts/`), square pictures, pill controls. **Why**: the owner found the first look, the portfolio's "Papier" (cream, ink, vermilion, Instrument Serif), too close to his other apps and asked for something original and above all practical; of three mock-ups (a test card, video cassettes, this one) he chose this. The look *is* the information: no progress bar, no "watched" tick, and it survives loud YouTube thumbnails, since it recolours them instead of sitting beside them. **How to apply**: do not bring the paper, its serif or its vermilion back. `--raw` means "not there yet" (a download, the played part of the corner's video, a toast), never a decoration. Colour never speaks alone: the card also writes "watched" or "12:04 left". The red arrow to YouTube stays red (the owner's ask); the orange is the focus ring's alone. Controls are 44 px at least, 48 under the video, 52 for a big one. A glyph comes from `icon()` in `public/ui.js` (a 24 grid, stroke 1.9), never a Unicode character.

**How it is made**: `thumb()` in `public/library.js` lays the same file twice, `.print` (grayscale, `mix-blend-mode: screen` over `--print`) and `.colour` (clipped at `--p`), the first only when it shows. Filters and blends work on YouTube's pictures without CORS; reading their pixels would not. **A watched favourite goes back to full colour** (a favourite is kept, not used up); one half watched shows its blue like any other.

## A rail and a wall (2026-12-22)

**Decision**: the rail of lists and channels, with what is left to watch in each, then one wall: what is started (last played first, the first one large), what downloads, what was never seen (newest first), what failed, and below, smaller and blue, what was watched, with the room it takes. **Why**: the owner wanted the rail kept, it saves him time; the rows by channel of the first version (and of MeTube TV) left most of the width empty for a channel of one or two videos, and the rail already leads to each channel. He was shown rows, rail and wall, and the wall alone, and chose this. **How to apply**: a new list is a line of the rail, not a row of the page. Favourites keep the order they were chosen in and are not split.

## Light, dark or the device's; the stage is always dark (2026-12-22)

Three states, System by default, chosen in the ⋯ menu and kept in a cookie the server reads (`theme`), so the page is painted in its tone from the first byte — the rule and the reason are Sésame's. The dark tokens (the night of the same blue) are written twice in `app.css` (the device's block, and `:root[data-theme="dark"], .tv, .stage`); `test/tokens.test.ts` holds the two together and checks the contrast of every text colour in both tones. `.stage` and `.tv` take the dark tokens whatever the theme: a video is watched in the dark.

## A video without a picture gets a drawn cover (2026-12-22)

**Decision**: `src/thumb.ts` draws a small poster from the id (a disc, a band or steps, an ink stroke) in full colour, the same every time, served at `/thumb/<id>.svg?v=2`. YouTube's own thumbnails come straight from `i.ytimg.com` (the one foreign origin the CSP allows); everything else — another site, the whole demo — wears a cover. A picture steps down when one is missing: the 1280 px one (absent on some videos), the 320 px one, the cover. **Trap**: a cover is cached for a year as immutable; a change to the drawing takes a new `?v=` in `src/library.ts`.

## One video for the whole page, over its slot or in its corner (2026-12-22)

**Decision**: leaving the stage while a video plays (the back link, Escape, the browser's back) sends it to a corner of the library, where it goes on; paused or ended, it is put away. On a phone it is a bar along the bottom. **Why**: the owner asked for it by name ("super interesting to support"). **How it works**: `createPlayer()` (`public/player.js`) owns one `.tv` element, a sibling of `#app`, for the life of the page. **A `<video>` moved in the document stops**, so it never moves: the stage leaves an empty `.slot` and `.tv` is placed over it (a ResizeObserver follows), or fixed in the corner by `.docked`. What outlives a page (saving, repeat, media keys, the end) belongs to the video in hand; what the stage shows (speed, heart, shortcuts, up next) is furnished again at each visit. While docked, `live` (exported by `library.js`) names the video and its picture turns blue as it plays; `K` pauses it; at its end it leaves and a toast offers Delete. A video deleted here or elsewhere stops. **Not to confuse** with the system's picture in picture, which keeps its own button and floats over other apps.

**Trap**: a video known to the library starts at once, before the server answers, which is what keeps the click's permission to play with sound; its position waits for `/api/watch`, since the library on screen may be a few seconds old.

## The browser's own player (2026-12-22)

**Decision**: `<video controls>`, not a custom control bar and not Media Chrome (which the extension vendors). **Why**: the native controls bring AirPlay, picture in picture, the subtitles menu, full screen and a correct touch behaviour on every platform for free, and are the accessible ones. What is added on top: resuming two seconds before where it stopped (with a chip, "Start over", for eight seconds), a position saved every 5 s, on pause, on seek, and by a beacon when the page hides or leaves; speed (kept per browser); shortcuts; the Media Session, so the system's media keys and lock screen work; and at the end, on the stage, a sheet — Keep, Watch again, Delete, Next — with **Keep focused**, as on the TV, so Enter never deletes. Every keydown the page handles is `preventDefault`ed, which also stops Chromium's own video shortcuts from firing twice.

## Under the video: what the native controls lack (2026-12-22)

**Decision**: `.player-bar` sits right under the video: favourite and repeat on the left, speed, picture in picture and ⋯ on the right; the page's top keeps only the way back. **Why**: the owner found them out of reach at the top. The title follows, with a red arrow after its last word (the source page), then the channel's name, a link when YouTube gave its page. Following either pauses the video. **Repeat is `video.loop`**, not a replay at `ended`: the browser loops by itself with the screen locked. It belongs to the video on screen, the next one plays once. **Traps**: a looping video never fires `ended` and `video.ended` is always false, so the first return to the start (`seeking`) marks it watched and stops saving positions; and "has it ended?" is read before `loop` is set.

## No inline anything, so the DOM is built by hand (2026-12-22)

The CSP is `script-src 'self'; style-src 'self'`. Markup is built with `h(tag, attrs, ...children)`; a width or a position goes through the CSSOM (`style.setProperty`), which the policy allows where a `style` attribute is refused. The page's strings and settings arrive in a `<script type="application/json" id="boot">`, which is data, not script. **Trap**: `h()` drops `null` and `false` children, `Element.append()` does not — it prints "null". Build a list and filter it (`tools.filter(Boolean)` in `player.js`).

## Menus live in the top layer (2026-12-22)

A card's ⋯ can sit in a box that clips or at the edge of the window. `openMenu()` (`public/ui.js`) makes one `popover="auto"` element, placed with fixed coordinates from the button's box, above or below as it fits; Escape and a click outside close it, focus returns to the button, the arrows walk its items. A toast is appended inside an open `<dialog>` when there is one, or it would sit under it.

## The library redraws whole, but keeps its cards and your place (2026-12-22)

`renderMain()` lays the page out again each time the library changed (the poll's 304 means it did not). A card is built again only when its own video changed (`cardOf`, by a stamp); a download's card is kept and only its figures move, or its picture would blink every two seconds. The focused card, and the focused line of the rail, get the focus back. The header and the search field are built once and never redrawn, so typing is never interrupted. Coming back from a video returns to the same list, the same scroll and the same card. **Trap**: `main` has `overflow-anchor: none`; without it the browser follows the card that just moved to the top of the wall and the page jumps. The arrows walk the cards (`walkCards`): beside is whatever shares some height, since the first card is two rows tall.

## Strings (2026-12-22)

English and French, "vous" and the typographic apostrophe in French, as the extension writes. A page gets the dictionary of its language in the boot block; `t("key", …)` fills `{0}`, `count("videos", n)` picks `_one` or `_other`. `test/i18n.test.ts` fails on a key missing from either language, a placeholder that differs, a key a script asks for that does not exist, and a key nobody asks for — so `t()` is always called with the key spelled whole. The language is the `lang` cookie, else `Accept-Language`, else English; changing it reloads the page.

## The icon set, C11 (2026-12-22)

The mark is a play button printed half in blue, half on unexposed paper; `mark()` in `public/ui.js` draws the same paths. Three SVG sources in `public/icons/` (`icon.svg`, `icon-maskable.svg`, `icon-apple.svg`), the same square full-bleed art, inside the 80 % safe zone, seven PNGs made by `scripts/gen-icons.mjs` and committed (`npm i --no-save sharp`, never a dependency). `public/manifest.webmanifest` is served at `/manifest.webmanifest` with paths relative to it, `display: standalone` (the state is on the server), and a `share_target` that opens `/?add=…`: the Add sheet, prefilled, never sent unasked. iOS has no share target; a Shortcut opening `https://…/?link=<url>` does the same there.

## Installed behind a gate: the icon is in the page (2026-12-22)

**Decision**: `src/html.ts` writes the favicon and the `apple-touch-icon` into the page as `data:` URLs, and the manifest link says `crossorigin="use-credentials"`. **Why**: behind Cloudflare Access whatever is asked without the session gets the sign-in page. WebKit's `IconLoader` omits credentials by design, and iOS asks for the manifest's icons without them too (seen in the simulator: `icon-192.png` requested without the cookie), so an installed app had a screenshot or a letter for an icon. Chrome asks for the manifest's icons with the session: those stay files. **How to apply**: never turn the touch icon back into a URL; tests hold both. To check: a small proxy that redirects every request without a cookie to another port, then Share, Add to Home Screen in the simulator. **Trap**: in the EU region the simulator refuses to open a home-screen app on its own ("web apps now open in your default browser"), so `display: standalone` cannot be looked at there.

## Offline: the page, the last library and its pictures, never a video (2026-12-22)

**Decision**: `public/sw.js` keeps the page's files and falls back to them when the network fails, takes more than 4 s, or answers 5xx (what the tunnel says when the home lab is down). `public/offline.js` keeps the last library read and tells the worker which pictures to hold, exactly the library's. The library then says it is offline and as of when, and catches up by itself. **Why**: the owner asked for "a minimum of offline" for the app on his phone. Keeping a video for offline is another feature (gigabytes, a quota, iOS evicting), not built. **How it works**: network first, always, so a deploy still shows at once; the server writes the worker's first line (`self.SHELL`: the files and a hash of them all), so any change makes a new worker. `/api`, `/media` and `/subs` never go through it.

**Traps**: a redirect must reach the browser untouched (`opaqueredirect`, status 0), or an expired session could never sign in again; and it must never be kept, hence `redirect: "error"` at install. A request given up on is aborted, not just ignored: Chrome makes the next request for the same address wait behind it. The worker reads `i.ytimg.com` under its own policy (`WORKER_CSP`, on `/sw.js` alone), with CORS, because an opaque answer counts as megabytes of quota. A browser says "cannot play" for a file it never received: the player asks the server before blaming the format.
