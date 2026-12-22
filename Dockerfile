# MeTube Web's image. Node runs the TypeScript sources directly (type
# stripping), so there is no build stage and nothing to install: the server
# has no dependency. The base tag is exact; its major follows .nvmrc (C14) and
# Dependabot raises the rest. Pulled through Google's mirror, as Winnow and
# Sésame do, because Docker Hub's anonymous limit once broke a build.
FROM mirror.gcr.io/library/node:26.14.0-slim

ENV NODE_ENV=production \
    PORT=4320 \
    DATA_DIR=/data

WORKDIR /app

COPY package.json CHANGELOG.md ./
COPY src ./src
COPY public ./public
COPY demo ./demo

# Positions and channel names live in /data: mount a volume there.
RUN mkdir /data && chown node:node /data
VOLUME /data

USER node
EXPOSE 4320

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

CMD ["node", "src/server.ts"]
