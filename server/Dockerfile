# trixie (Debian 13): the WebTransport native module needs glibc >= 2.38.
FROM node:24-trixie-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Compile TypeScript, then drop dev dependencies.
RUN npm run build && npm prune --omit=dev

EXPOSE 3000 4443/udp 40000/udp
# Migrations are idempotent, so running them on every start is safe.
CMD ["sh", "-c", "node dist/db/migrate.js && node dist/index.js"]
