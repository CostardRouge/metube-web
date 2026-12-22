# Deployment

Read before touching the Dockerfile, the compose example, the image workflow or anything about the home lab.

## State on 2026-12-22: the image is published, nothing is deployed

The first push to `main` built the image, `ci.yml` got its `/healthz` to answer, and `docker-build.yml` published it to `ghcr.io/costardrouge/metube-web`; no `DEPLOY_WEBHOOK_URL` is set, and no machine runs it. The home lab steps below are the plan, not a record. The home lab's own files live in the `homelab` repository, which no session of this repo edits (its rule: nothing that arrives through git runs on a machine without the owner applying it).

## The image (2026-12-22)

`mirror.gcr.io/library/node:26.14.0-slim`, an exact tag whose major follows `.nvmrc` (C14); no `npm ci`, because the server has no dependency — the image is the sources, `public/`, the demo clip, `package.json` and `CHANGELOG.md` (the version and its codename are read from those two at boot, which is why `.dockerignore` lets that one Markdown file through). It runs as `node`, read-only, with `/data` as its only writable place. `docker-build.yml` is Sésame's: a push to `main` publishes `ghcr.io/costardrouge/metube-web` (`main`, `latest`, the short sha), and calls Watchtower when `DEPLOY_WEBHOOK_URL` is set.

## Behind MeTube's gate, never beside it (2026-12-22)

**Decision**: the container publishes no port and the pages have no sign-in of their own. In the home lab it is a service of the `apps-personal-projects` stack (`docker-compose-optiplex.yml`, the reference and the order of the steps), which shares the network `edge` with `metube`, so `METUBE_URL=http://metube:8081` and no credential. One public name goes through the Cloudflare tunnel, guarded by a Cloudflare Access application whose policy reads Sésame's `groups`; a `*.lan` one behind oauth2-proxy can come later. **Why**: anyone who reaches these pages can watch, add and delete what MeTube holds — the same power as MeTube's own page, so the same lock. **How to apply**: in Sésame it is an app of its own (gated outside, a client on the LAN — `homelab`'s `docs/lan-sso.md` and `docs/cloudflare-access.md` have MeTube's own recipe to copy), or it shares MeTube's if the same people use both. `PROFILE_HEADERS=cf-access-authenticated-user-email` gives each person their positions; add `x-forwarded-email` only once oauth2-proxy stands in front too (with `--pass-user-headers`), since a header no gate sets is one a caller may write.

## It listens on this machine only, except in the image (2026-12-22)

`HOST` defaults to `127.0.0.1`, and to `0.0.0.0` when `NODE_ENV=production`, which the Dockerfile sets. **Why**: the pages have no sign-in, so `npm run dev` against the real MeTube on a laptop would otherwise hand its delete button to the whole network. In the image the container's own network is the boundary, and the gate stands in front.

## Data and its backup (C18)

`/data/state.json`, in a named volume. Losing it loses where each video stopped and the channel names (asked again within a minute); the videos are MeTube's. The home lab's backup takes the Docker volumes; nothing here needs a dump or a restore script.
