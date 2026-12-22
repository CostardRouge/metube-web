# Testing and CI

Read before adding a test, touching CI, or deciding a change is done.

## The gate (2026-12-22)

`npm run check`: Biome's recommended rules over `src`, `test`, `scripts` and `public` (the stylesheet included; two CSS rules are off, with their reasons, in `biome.jsonc`), `tsc` (TypeScript 7, checks only), and `node --test`. `ci.yml` runs the same, then builds the image and asks its `/healthz` and `/api/library` in demo mode. No formatter yet, as in Sésame.

## What the tests are made of (2026-12-22)

- **Pure logic**: `/history` in every shape MeTube ever sent, the shelves and their order, positions, the store's tolerance to a damaged file, the configuration's refusals, the same-origin rule.
- **The client against a stand-in MeTube on a real socket** (`test/metube.test.ts`): what travels — the credentials on every request, the bodies of `/add` and `/delete`, a redirect read as a sign-in page.
- **The whole server over HTTP in front of the demo** (`test/app.test.ts`): the page and its headers, ranges through the proxy, a position per person, a refused cross-site write, add and delete end to end. Its clock is injected (`now`), so a demo download finishes when the test says.
- **Drift tests**, the kind that fail when two files stop agreeing: the two dictionaries and the keys the scripts use; the two dark token blocks and their contrast; the manifest and the PNGs it names; the touch icon's size and missing alpha; the page's markup against its own CSP; the changelog's codename for `package.json`'s version.

**Trap**: Node's `fetch` lets a test set `Origin` and `Sec-Fetch-Site`, which a browser forbids — that is what makes the same-origin tests possible, and why they prove the server, not a browser. An assertion on the whole page prints the whole page when it fails: test a slice, or a boolean with a message.

## Looking at a page (2026-12-22)

`npm run demo`, then a browser: the library and the player, light and dark, English and French, at 375 px and at desktop width; play a video to its end (the clip is 30 s), leave one playing and go back to the library, delete one, add a link. A rendering change that was not looked at is not finished (rule 1). There is no browser suite in CI yet: the day there is one, it drives the demo.
