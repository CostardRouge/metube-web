# The showcase (GitHub Pages)

Read before touching `showcase/`, `scripts/showcase.ts`, `pages.yml`, or the repository's visibility.

## One page put together from the app, in its own folder (2026-12-22)

**Decision**: `showcase/` holds one template and two dictionaries; `scripts/showcase.ts` writes `/` (English) and `/fr/` into `_site/` with the app's font, icons, version and `docker-compose.yml`. **Why**: the owner asked for a GitHub page reusing the pictures made for his portfolio. The sister repositories publish `docs/` whole, which here is the project's memory: only `_site/` may leave. Two real pages rather than a language switched by script, so each one is found and shared in its own language. The app itself still has no build step. **How to apply**: a sentence goes in both dictionaries of `showcase/strings.ts`; the colours are the app's tokens, held to `public/app.css` by the test; no inline style or script; no manifest, since installing the showcase would pass for installing the app. The texts describe the app: a behaviour that changes is corrected there and in `showcase/llms.txt` too.

**The page proves the idea instead of telling it**: the first picture is a real cyanotype whose white line one drags. It is a range input for the keyboard and a screen reader, and pointer events for the rest, because an iPhone's own range only moves by its thumb.

**The pictures** (`showcase/screens/`, `showcase/covers/`) are the demo library, never the owner's: no address, title or thumbnail of his. The link preview (`og.png`) is `scripts/showcase-card.html` photographed at 1200 × 630 by hand.

**No visitor count**, unlike the sister pages (Umami): it needs a site id only the owner can create. The legal notice says that nothing is counted; both change together.

## What going public takes (2026-12-22, his call, nothing done)

GitHub Pages needs a public repository on the free plan; `pages.yml` skips itself while the repository is private, because the page links to the source, the README and the image, which would answer 404. To publish: (1) the repository public, (2) the image public too, a separate setting of the package (GitHub answers 403 to an anonymous pull today), else the install commands fail, (3) `CLAUDE.md`'s line on the private repository and the Registry rule that goes with it. **What becomes readable**: this memory, the whole history, and the address of his own instance, which stands in `CLAUDE.md`, `docs/memory/deployment.md` and `test/security.test.ts`; taking it out of the files leaves it in the history. A search of the history for keys and passwords found none. If it must stay private: a paid plan, or a second public repository holding only `_site/`, and in both cases the links to the source and the install section have to change.
