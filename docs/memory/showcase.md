# The showcase (GitHub Pages)

Read before touching `showcase/`, `scripts/showcase.ts`, `pages.yml`, or the repository's visibility.

## One page put together from the app, in its own folder (2026-12-22)

**Decision**: `showcase/` holds one template and two dictionaries; `scripts/showcase.ts` writes `/` (English) and `/fr/` into `_site/` with the app's font, icons, version and `docker-compose.yml`. **Why**: the owner asked for a GitHub page reusing the pictures made for his portfolio. The sister repositories publish `docs/` whole, which here is the project's memory: only `_site/` may leave. Two real pages rather than a language switched by script, so each one is found and shared in its own language. The app itself still has no build step. **How to apply**: a sentence goes in both dictionaries of `showcase/strings.ts`; the colours are the app's tokens, held to `public/app.css` by the test; no inline style or script; no manifest, since installing the showcase would pass for installing the app. The texts describe the app: a behaviour that changes is corrected there and in `showcase/llms.txt` too.

**The page proves the idea instead of telling it**: the first picture is a real cyanotype whose white line one drags. It is a range input for the keyboard and a screen reader, and pointer events for the rest, because an iPhone's own range only moves by its thumb.

**The pictures** (`showcase/screens/`, `showcase/covers/`) are the demo library, never the owner's: no address, title or thumbnail of his. The link preview (`og.png`) is `scripts/showcase-card.html` photographed at 1200 × 630 by hand.

**How they are taken** (again on 2026-12-24, for the lines under the video): a headless Chromium driven from outside the repository, in front of the demo started on an empty `DATA_DIR`; 1280 × 800 and 390 × 844 at twice the density, in English, then WebP at quality 86 and a copy 1280 px wide. The clip is a screencast of 1600 × 1000 whose first frame is the poster. **Traps**: that Chromium cannot decode H.264, so a VP9 film stands in for `demo/clip.mp4` in a copy of the repository (a drawn loom, which also looks better than the gradient); playing writes positions, so stills and clip each start from fresh data. **How to apply**: a change to the player's page means `player`, `end`, `phone-player`, the clip and `docs/screenshots/player.jpg` together.

**No visitor count**, unlike the sister pages (Umami): it needs a site id only the owner can create. The legal notice says that nothing is counted; both change together.

## The repository is public (2026-12-22)

**Decision**: the owner made the repository public so that GitHub Pages could serve the showcase. The image is a separate setting of the package, with no API: only its page on GitHub changes it, and until it is public the page's install commands fail. **What this means**: this memory, the pull requests, the workflow logs and the whole history are readable. The address of his own instance was taken out of the files, but it stands in earlier commits and in two pull request descriptions; the gate in front of it is what protects it, not the secret of its name. A search of the history and of the workflow logs found no key or password. **Trap**: `configure-pages` with `enablement: true` cannot create the Pages site with the workflow's own token (403, "Resource not accessible by integration"); it took `gh api -X POST repos/CostardRouge/metube-web/pages -f build_type=workflow`, once. `pages.yml` still skips itself if the repository is ever private again.
