# Project Name

## Links

> Provide the link to your deployed application. Please make sure the link works.
- Deployed URL: https://cscc09f26-project-group-15.amazingcloud.space

> Provide the link to your youtube video. Please make sure the link works.
- Video URL: 

## Project Description

> Provide a detailed description of your app

## Development

### Prerequisites

- Node.js 24+
- PostgreSQL 16 (Homebrew: `brew install postgresql@16`)

### Setup

1. Install dependencies: `cd server && npm install` and `cd client && npm install`.
2. Create the development database: `createdb webtp`.
3. Copy `server/.env.example` to `server/.env`, then set `SESSION_SECRET`
   (`openssl rand -hex 32`) and, if you want Google sign-in, the Google
   credentials described below.
4. Apply the schema: `cd server && npm run db:migrate`.
5. Start the API/game server: `cd server && npm run dev`.
6. Start the client: `cd client && npm run dev`, then open
   <http://localhost:5173>.

Local multiplayer uses the self-signed certificate in `server/certs/`, pinned by
hash in `client/src/network/webtransport.ts`. It expires Nov 25, 2026;
regenerate it (ECDSA P-256, at most 14 days) and update that hash when it does.

Vite proxies `/api` to `http://localhost:3000`, so the browser sees a single
origin and session cookies behave the same way as in production.

### Google sign-in

Create a **Web application** OAuth 2.0 Client ID in the Google Cloud Console:

- Authorised JavaScript origin: `http://localhost:5173`
- Authorised redirect URI: `http://localhost:5173/api/auth/google/callback`

Put the client ID and secret in `server/.env` (`GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`). Without them the Google button redirects back with an
explanatory message and email/password sign-in still works.

### Architecture

- Client: React 19, TypeScript, Vite, Tailwind CSS 4, three.js.
- Server: Express 5 and TypeScript. Sessions use `express-session` with
  `connect-pg-simple`, passwords use bcrypt, Google OAuth uses
  `google-auth-library`.
- PostgreSQL tables: `users`, `session`, `play_tickets`, `friendships`
  (`server/db/migrations/`).
- HTTP API on port 3000, WebTransport on UDP 4443.
- The game port requires a 60-second, single-use ticket minted by
  `POST /api/play/ticket`, so an account is required to play even outside the
  UI.

### Friends

Friends are managed over the HTTP API; the Friends page is a full-screen
overlay on top of the running game, so opening it never reloads the scene.

| Method | Path | Result |
|---|---|---|
| `GET` | `/api/friends` | `{ friends, incoming, outgoing }` |
| `POST` | `/api/friends/requests` | `{ username }` → 201 sent, 200 auto-accepted |
| `POST` | `/api/friends/requests/:id/accept` | 200, addressee only |
| `DELETE` | `/api/friends/requests/:id` | 204, decline or cancel |
| `DELETE` | `/api/friends/:id` | 204, `:id` is the friend's user id |
| `GET` | `/api/friends/events` | Server-Sent Events stream |

Usernames are matched exactly, ignoring case. If both players request each
other, the second request accepts automatically. Requests are rate limited to
20 per hour per IP.

`GET /api/friends/events` pushes `friends-changed` events; the client then
refetches `GET /api/friends`, so events are hints rather than payloads. The
stream sends a heartbeat every 20 seconds and ends after 5 minutes, which
forces reconnect and re-authentication. Unauthenticated connects get `204`
so `EventSource` stops retrying. The stream registry is per-process; running
more than one server instance would require Postgres `LISTEN/NOTIFY` or a
broker.


## Deployment

Runs on a single DigitalOcean VM with Docker Compose (`Dockerfile`,
`docker-compose.yml`):

- `nginx-proxy` and `acme-companion` terminate TLS for the domain.
- `app` serves the built client and the HTTP API on port 3000, and owns
  WebTransport directly on UDP 4443 because nginx cannot proxy HTTP/3
  datagrams.
- `db` is a Postgres 16 container; migrations run automatically on start.
- The game port reuses the Let's Encrypt certificate that acme writes to the
  shared `certs` volume, so browsers validate it normally instead of pinning a
  self-signed hash.
- `VITE_WEBTRANSPORT_URL` is baked into the client at build time, so changing
  the domain requires a rebuild.

Redeploy by copying the repo to `/srv/cscc09f26-project-group-15` and running
`docker compose up -d --build`.


## Challenges

>What is the top 3 most challenging things that you have learned/developed for you app? Please restrict your answer to only three items. 

1.
2.
3.

## Contributions

> Describe the contribution of each team member to the project. Please provide the full name of each team member (but no student number).

## One more thing? 

# Project Name

## Links

> Provide the link to your deployed application. Please make sure the link works.
- Deployed URL:

> Provide the link to your youtube video. Please make sure the link works.
- Video URL: 

## Project Description

> Provide a detailed description of your app

## Development

### Prerequisites

- Node.js 24+
- PostgreSQL 16 (Homebrew: `brew install postgresql@16`)

### Setup

1. Install dependencies: `cd server && npm install` and `cd client && npm install`.
2. Create the development database: `createdb webtp`.
3. Copy `server/.env.example` to `server/.env`, then set `SESSION_SECRET`
   (`openssl rand -hex 32`) and, if you want Google sign-in, the Google
   credentials described below.
4. Apply the schema: `cd server && npm run db:migrate`.
5. Start the API/game server: `cd server && npm run dev`.
6. Start the client: `cd client && npm run dev`, then open
   <http://localhost:5173>.

Vite proxies `/api` to `http://localhost:3000`, so the browser sees a single
origin and session cookies behave the same way as in production.

### Google sign-in

Create a **Web application** OAuth 2.0 Client ID in the Google Cloud Console:

- Authorised JavaScript origin: `http://localhost:5173`
- Authorised redirect URI: `http://localhost:5173/api/auth/google/callback`

Put the client ID and secret in `server/.env` (`GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`). Without them the Google button redirects back with an
explanatory message and email/password sign-in still works.

### Architecture

- Client: React 19, TypeScript, Vite, Tailwind CSS 4, three.js.
- Server: Express 5 and TypeScript. Sessions use `express-session` with
  `connect-pg-simple`, passwords use bcrypt, Google OAuth uses
  `google-auth-library`.
- PostgreSQL tables: `users`, `session`, `play_tickets`, `friendships`
  (`server/db/migrations/`).
- HTTP API on port 3000, WebTransport on UDP 4443.
- The game port requires a 60-second, single-use ticket minted by
  `POST /api/play/ticket`, so an account is required to play even outside the
  UI.

### Friends

Friends are managed over the HTTP API; the Friends page is a full-screen
overlay on top of the running game, so opening it never reloads the scene.

| Method | Path | Result |
|---|---|---|
| `GET` | `/api/friends` | `{ friends, incoming, outgoing }` |
| `POST` | `/api/friends/requests` | `{ username }` → 201 sent, 200 auto-accepted |
| `POST` | `/api/friends/requests/:id/accept` | 200, addressee only |
| `DELETE` | `/api/friends/requests/:id` | 204, decline or cancel |
| `DELETE` | `/api/friends/:id` | 204, `:id` is the friend's user id |
| `GET` | `/api/friends/events` | Server-Sent Events stream |

Usernames are matched exactly, ignoring case. If both players request each
other, the second request accepts automatically. Requests are rate limited to
20 per hour per IP.

`GET /api/friends/events` pushes `friends-changed` events; the client then
refetches `GET /api/friends`, so events are hints rather than payloads. The
stream sends a heartbeat every 20 seconds and ends after 5 minutes, which
forces reconnect and re-authentication. Unauthenticated connects get `204`
so `EventSource` stops retrying. The stream registry is per-process; running
more than one server instance would require Postgres `LISTEN/NOTIFY` or a
broker.


## Deployment

> Explain how you have deployed your application.


## Challenges

>What is the top 3 most challenging things that you have learned/developed for you app? Please restrict your answer to only three items. 

1.
2.
3.

## Contributions

> Describe the contribution of each team member to the project. Please provide the full name of each team member (but no student number).

## One more thing? 

> Any additional comment you want to share with the course staff