# syntax=docker/dockerfile:1

# ---------- client: Vite production build ----------
FROM node:24-trixie-slim AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
# Baked in at build time; Vite inlines import.meta.env at compile time.
ARG VITE_WEBTRANSPORT_URL=https://127.0.0.1:4443/wt
ARG VITE_WEBTRANSPORT_CERT_HASH=
ENV VITE_WEBTRANSPORT_URL=$VITE_WEBTRANSPORT_URL
ENV VITE_WEBTRANSPORT_CERT_HASH=$VITE_WEBTRANSPORT_CERT_HASH
RUN npm run build

# ---------- server: TypeScript build + production deps ----------
FROM node:24-trixie-slim AS server
WORKDIR /app/server
# bcrypt and the WebTransport QUIC binary both ship linux-x64 prebuilds, so no
# compiler is needed here. This only matters if a prebuild ever fails to download.
COPY server/package.json server/package-lock.json ./
RUN npm ci
COPY server/ ./
# tsc runs before the prune, otherwise the dev dependency would be gone.
RUN npm run build && npm prune --omit=dev

# ---------- runtime ----------
FROM node:24-trixie-slim
ENV NODE_ENV=production
WORKDIR /app/server
COPY --from=server /app/server/node_modules ./node_modules
COPY --from=server /app/server/dist ./dist
# dist/db/migrate.js reads ../../db/migrations at runtime.
COPY --from=server /app/server/db ./db
COPY --from=server /app/server/package.json ./
# dist/index.ts resolves ../../client/dist for the SPA.
COPY --from=client /app/client/dist /app/client/dist
EXPOSE 3000
EXPOSE 4443/udp
# Migrations are idempotent, so running them on every boot is safe.
CMD ["sh", "-c", "node dist/db/migrate.js && node dist/index.js"]
