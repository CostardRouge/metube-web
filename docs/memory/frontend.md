# Frontend

Read before touching a page (`public/`), `src/html.ts`, `src/i18n.ts` or `src/thumb.ts`.

## "Papier" is the design system (2026-12-22)

**Decision**: MeTube Web wears the portfolio's paper, as Sésame, Winnow and Atelier do: paper `#f4f0e7`, ink `#1b1813`, vermilion `#d9442a`; Instrument Serif titles, Space Grotesk interface, JetBrains Mono figures; the fonts are Sésame's files, committed in `public/fonts/`. **Why**: the owner opens it from the same house, and the second brain's spec asks a new project to take what exists. A streaming service's black-and-red was the obvious look and was not taken. **How to apply**: ink is the primary action; **vermilion is the mark's dot, a kicker's dot, the focus ring and the red arrow out to YouTube (the owner asked for that one, 2026-12-22), nothing else** — a progress bar is ink, a "downloading" dot is ink; three control heights 36 · 44 · 52 (44 under `pointer: coarse`); type steps 12 · 13 · 15 · 17 · 22 · 32, and 44 for the spotlight's title; a glyph comes from `icon()` in `public/ui.js` (a 24 grid, stroke 1.7), never a Unicode character.

## Light, dark or the device's; the stage is always dark (2026-12-22)

Three states, System by default, chosen in the ⋯ menu and kept in a cookie the server reads (`theme`), so the page is painted in its tone from the first byte — the rule and the reason are Sésame's. The dark tokens are written twice in `app.css` (the device's block, and `:root[data-theme="dark"], .stage`); `test/tokens.test.ts` holds the two together and checks the contrast of every text colour in both tones. `.stage` — the player's page — takes the dark tokens whatever the theme: a video is watched in the dark.

## A video without a picture gets a drawn cover (2026-12-22)

**Decision**: `src/thumb.ts` draws a small poster from the id (a disc, a band or steps, an ink stroke, in six paper tints), the same every time, served at `/thumb/<id>.svg`. YouTube's own thumbnails come straight from `i.ytimg.com` (the one foreign origin the CSP allows); everything else — another site, the whole demo — wears a cover. A picture steps down when one is missing: the 1280 px one (absent on some videos), the 320 px one, the cover. **Why**: the TV app shows the host's name on a grey tile; a row of grey tiles is the ugliest thing a library can show, and the owner draws generative posters himself.

## The browser's own player (2026-12-22)

**Decision**: `<video controls>`, not a custom control bar and not Media Chrome (which the extension vendors). **Why**: the native controls bring AirPlay, picture in picture, the subtitles menu, full screen and a correct touch behaviour on every platform for free, and are the accessible ones. What is added on top: resuming two seconds before where it stopped (with a chip, "Start over", for eight seconds), a position saved every 5 s, on pause, on seek, and by a beacon when the page hides or leaves; speed (kept per browser); shortcuts; the Media Session, so the system's media keys and lock screen work; and at the end a sheet — Keep, Watch again, Delete, Next — with **Keep focused**, as on the TV, so Enter never deletes. Every keydown the page handles is `preventDefault`ed, which also stops Chromium's own video shortcuts from firing twice.

## Under the video: what the native controls lack (2026-12-22)

**Decision**: `.player-bar` sits right under the video: favourite and repeat on the left, speed, picture in picture and ⋯ on the right; the page's top keeps only the way back. **Why**: the owner found them out of reach at the top. The title follows, with a red arrow after its last word (the source page), then the channel's name, a link when YouTube gave its page. Leaving by either pauses the video. **Repeat is `video.loop`**, not a replay at `ended`: the browser loops by itself with the screen locked. It belongs to the video on screen, the next one plays once. **Traps**: a looping video never fires `ended` and `video.ended` is always false, so the first return to the start (`seeking`) marks it watched and stops saving positions; and "has it ended?" is read before `loop` is set.

## No inline anything, so the DOM is built by hand (2026-12-22)

The CSP is `script-src 'self'; style-src 'self'`. Markup is built with `h(tag, attrs, ...children)`; a width or a position goes through the CSSOM (`style.setProperty`), which the policy allows where a `style` attribute is refused. The page's strings and settings arrive in a `<script type="application/json" id="boot">`, which is data, not script. **Trap**: `h()` drops `null` and `false` children, `Element.append()` does not — it prints "null". Build a list and filter it (`tools.filter(Boolean)` in `player.js`).

## Menus live in the top layer (2026-12-22)

A card's ⋯ sits in a row that scrolls sideways, and a scrolling box clips an absolutely positioned child in both directions. `openMenu()` (`public/ui.js`) makes one `popover="auto"` element, placed with fixed coordinates from the button's box, above or below as it fits; Escape and a click outside close it, focus returns to the button, the arrows walk its items. A toast is appended inside an open `<dialog>` when there is one, or it would sit under it.

## The library redraws whole, and keeps your place (2026-12-22)

`renderMain()` rebuilds the page from the library each time it changed (the poll's 304 means it did not). Before replacing, it notes each shelf's horizontal scroll and the focused card, and puts both back. The header and the search field are built once and never redrawn, so typing is never interrupted. The arrows walk the cards (`walkCards`): along a row, and to the nearest card of the row above or below.

## Strings (2026-12-22)

English and French, "vous" and the typographic apostrophe in French, as the extension writes. A page gets the dictionary of its language in the boot block; `t("key", …)` fills `{0}`, `count("videos", n)` picks `_one` or `_other`. `test/i18n.test.ts` fails on a key missing from either language, a placeholder that differs, a key a script asks for that does not exist, and a key nobody asks for — so `t()` is always called with the key spelled whole. The language is the `lang` cookie, else `Accept-Language`, else English; changing it reloads the page.

## The icon set, C11 (2026-12-22)

Three SVG sources in `public/icons/` (the mark on ink: `icon.svg` with its corner, `icon-maskable.svg` full bleed with the art inside the 80 % safe zone, `icon-apple.svg` full bleed), seven PNGs made by `scripts/gen-icons.mjs` and committed (`npm i --no-save sharp`, never a dependency). `public/manifest.webmanifest` is served at `/manifest.webmanifest` with paths relative to it, `display: standalone` (the state is on the server), and a `share_target` that opens `/?add=…`: the Add sheet, prefilled, never sent unasked. iOS has no share target; a Shortcut opening `https://…/?link=<url>` does the same there.

## The manifest is fetched with credentials (2026-12-22)

A browser reads `rel="manifest"` without cookies unless the link says `crossorigin="use-credentials"`; behind Cloudflare Access the answer is then the sign-in redirect, and the app cannot be installed. **How to apply**: keep the attribute; a test holds it.
