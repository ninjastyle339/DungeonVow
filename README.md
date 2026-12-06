# Project Name

## Links

- Deployed URL: https://cscc09f26-project-group-15.amazingcloud.space

- Video URL: 

## Project Description

> Provide a detailed description of your app
A multiplayer lobby where you're able to interact with other players through voice chat. A big part of this project was load testing.

## Development
Our first main task/challenge was making sure client server interaction was efficient. After finishing local player development we added multiplayer through websockets which we then load tested. Essentially every 20ms 
the user would send their input (player position) to the server which the server would then send back to every other player right away. After building a load tester which would generate x user connections and constantly
send input to the server mimicking the local client. We looked at event loop delay, RTT(round trip time), outward messages, bandwidth, and more but those were the main metrics. At around x = 30 the event loop delay was sitting at 
around 31-33 ms and outgoing messages were around 20,000/s! I won't get too much into the math but it's just 1000/20 * 30 * 29 per sec. Something interesting which I also won't really get into is that these numbers don't actually match
up but the reason is because the setInterval in node js behaves differently depending on operating system. RTT is also consistently at around 2-3ms. So everything seems fine no lag but as soon as x = 50 we notice that RTT jumps significantly
to 45ms for RTTp95. For x = 80 the server completely froze!

First Optimization: Using a binary protocol. So when analyzing cpu usage when x = 80 one of my cores was consistently at 100% and a lot of other cores were jumping up and down to 100%. 
So first bottleneck was cpu usage. The only intensive cpu operation we were doing on the server at a scale of around 46,000+ msg/s was converting all these messages to json. Instead of json we can use a binary protocol
which defines how these numbers are sent through an array buffer. To keep in concise, the server reduced total bandwidth by a third and the server was now able to handle 80 users.
For our next optimization we used a server tick rate which is probably the most obvious. Just send player updates every 50ms instead of sending it right away when server received input. This allows total outgoing messages
to remain constant instead of quadratic. 

After this we migrated over to using web transport since it's more modern, secure, and performant. We also started incorporating webrtc into the project which was a big task in of itself since these two migrations 
essentially rewrote the entire server client interaction code. With around 15 players the entire voice chat system broke and voices were being delayed by more than 10 seconds. So we then implemented an SFU server using the media soup 
library.
### Prerequisites

- Node.js 24+
- PostgreSQL 16 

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
- Server: Node.js, TypeScript, Express, WebTransport over HTTP/3, and mediasoup SFU for WebRTC voice media routing
- PostgreSQL tables: `users`, `session`, `play_tickets`, `friendships`
  (`server/db/migrations/`).
- HTTP API on port 3000, WebTransport on UDP 4443.
- The game port requires a 60-second, single-use ticket minted by
  `POST /api/play/ticket`, so an account is required to play even outside the
  UI.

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



> Any additional comment you want to share with the course staff
