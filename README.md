# Project Name

## Links

- Deployed URL: https://cscc09f26-project-group-15.amazingcloud.space

- Video URL:  https://www.youtube.com/watch?v=qRN4L4RNVcI

## Project Description

A multiplayer lobby where you're able to interact with other players through voice chat. 

You sign up with an email and password or with Google, then pick one of three lobbies. Each lobby drops you into the same 3D map where you can walk around and see everyone else in that lobby moving in real time. Once you turn on voice chat you can talk to the other players, and the audio is spatial so voices come from where that player is standing and get quieter the further away they are.

There's also a friends list. You can add people by username, accept or decline requests, and see which of your friends are online and what lobby they're in so you can jump into the same one. You can also delete your account from the lobby screen.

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
library. We've also introduced minor front end performance improvements since our application doesn't focus on ui heavily so we switched over to a more light weight ui library Preact which improved load times by around 1s. 

Throughout development we've encountered several problems. One of them was a bug where whenever a client disconnects, all users that were already in the server also got disconnected but anyone that joined after was completely fine. When checking the server it seemed to be up and running
so what was happening? Turns out the server would crash but then reboot itself because of tsx watch. So it was an unhandled promise rejection which was very hard to find because I assumed for the longest time that the server wasn't
crashing. 
Another but more interesting bug was that every now and then a clone would appear on top of the player when the user joins in. This clone would then follow him. So it seems like the server was somehow sending his own position 
back to him. This bug was tricky because it would only happen so rarely but after getting lucky I realized that the client wouldn't receive his own id from the server sometimes. Turns out it was because we were transmitting
the clients id through a datagram which would would drop sometimes. The client never knew it's id so it wouldn't skip over it's position when the server sends back the position of all players back. So we made an extra incoming stream instead on join but obviously the player positions were still being transmitted by datagrams. This goes to show that datagrams really are unreliable. 

For sign in we mostly used the ideas from lab 5. Passwords are hashed with bcrypt, the session is stored server side with express-session and the browser just holds a cookie, and we added Google sign in on top of that. The problem is that this only protects the HTTP routes. The game connection is WebTransport on a completely separate UDP port that never goes through Express, so there's no session middleware there to check who's connecting. So we added play tickets. When you join a lobby the client asks the API for a ticket, which only works if you're signed in, and the server gives back a random token that's single use and expires after 60 seconds. The client sends that token when it opens the WebTransport connection and the game server checks it against the database before letting you in. The ticket also stores which lobby you picked.

Adding multiple lobbies ,basically rooms, each with its own players and voice chat, was harder than expected. We had built WebTransport and the voice chat around there being one lobby, so everything assumed every connected player was in the same world. The server just had one list of players and sent everyone's position to everyone, and there was one voice room. To split players up we had to refactor a good amount of it. Every player now has a lobby attached through their ticket, snapshots are built per lobby, join and leave messages only go to people in the same lobby, and each lobby gets its own voice room. Then on the client we needed a lobby picker screen with live player counts and a way to fully disconnect and reconnect when switching lobbies.

For the friends list we wanted updates to show up right away, like when someone sends you a request or a friend comes online. Server-Sent Events was practically perfect for this. Simple to implement. We kept the events really small, the server just says "something changed" and the client refetches the friends list.

Deploying came with its own problems since a few things that worked locally didn't carry over to the VM. Locally the game server uses a self-signed certificate, but on the VM it needs a real one, so it reuses the same Let's Encrypt certificate that nginx uses for the website. Nginx also can't proxy WebTransport or the voice chat since they run over UDP, so the backend opens those ports directly instead of going through nginx. And voice chat didn't work at first because mediasoup has to tell browsers the server's public IP, which locally is just 127.0.0.1, so we had to make that configurable.

Our git usage was extremely messy and probably the unintended way to use git, we had an error early on where we could not merge with main and so we kept using other branches to push and merge, before using roundabout ways to get those files into main, our proposal says we would aim to learn to git efficiently and the exact opposite of that has probably happened here, however it isnt large bottleneck since only two people are working on the project.

### Architecture

- Client: Preact, TypeScript, Vite, Tailwind CSS 4, three.js.
- Server: Node.js, TypeScript, Express, WebTransport over HTTP/3, and mediasoup SFU for WebRTC voice media routing
- PostgreSQL tables: `users`, `session`, `play_tickets`, `friendships`
  (`server/db/migrations/`).

### Running locally

You need Node.js 24+ and PostgreSQL 16.

1. `npm install` in both `server/` and `client/`.
2. Create a database called `webtp`.
3. Copy `server/.env.example` to `server/.env` and fill in `DATABASE_URL` and `SESSION_SECRET`. Google sign-in also needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. `cd server && npm run db:migrate && npm run dev`
5. `cd client && npm run dev`, then open http://localhost:5173.

The game server uses the self-signed certificate in `server/certs/` locally, and its hash is pinned in `client/src/network/webtransport.ts`. It only lasts 14 days, so when it expires make a new one and update the hash.

## Deployment

The app runs on a DigitalOcean VM with Docker Compose. There are five containers:

- `nginx-proxy` and `acme` handle HTTPS with a Let's Encrypt certificate.
- `frontend` serves the built client with nginx and forwards `/api` to the backend.
- `backend` runs the API, the game server (UDP 4443) and voice chat (UDP 40000). Those UDP ports are opened directly since nginx can't proxy them.
- `db` is Postgres. Migrations run when the backend starts.

The VM has a `.env` next to `docker-compose.yml` with the settings listed in `.env.example`.

To deploy, copy the code over and rebuild:

```sh
rsync -avz --delete \
  --exclude .git --exclude node_modules --exclude dist --exclude .env \
  --exclude .DS_Store --exclude server/certs --exclude '*.pem' --exclude SSH_KEYS \
  --include README.md --exclude '*.md' \
  -e "ssh -i ~/.ssh/id_ed25519" \
  ./ root@cscc09f26-project-group-15.amazingcloud.space:/srv/cscc09f26-project-group-15/

ssh -i ~/.ssh/id_ed25519 root@cscc09f26-project-group-15.amazingcloud.space
cd /srv/cscc09f26-project-group-15
docker compose up -d --build 
```

`docker compose ps` and `docker compose logs -f backend` are useful for checking on it.


## Challenges

>What is the top 3 most challenging things that you have learned/developed for you app? Please restrict your answer to only three items. 

1. WebRtc Integration + SFU server. Learning the fundamentals of webrtc is a relatively different field but the api does abstract a lot of it. However, there's a lot of moving pieces which must be managed carefully and cleanly. 
2. Asynchronous programming is painful sometimes especially with the unique bugs that occur. Accounting for race conditions, control flow, etc.. when then project becomes really large.
3. Software Design. Making sure the software is scalable and easier to integrate when adding new features which is a big thing we learned along the way because as the project grows it becomes a lot harder to debug and add new features. For example: creating new lobbies as mentioned earlier, or delete account 

## Contributions

### Shakhriyor Abdullaev
  - Built the overall architecture of multiplayer (websockets -> webtransport, webrtc and voicechat)
  - Load tester
  - Integrated the SFU server
### Rayyan Naseer
  - Did all the user interface
  - Authentication (Signup, login, tickets)
  - Friends list
  - Database
  - Integrated the SFU server
  - Built the system for multiple lobbies
## One more thing? 

### Assumptions and limitations

- Each email can only have one account. If you signed up with a password you can't later use Google sign in with the same email, and the other way around.
- There's no two-factor authentication.
- If your connection drops you might not realize it. The game doesn't refresh or show anything, you just stay in the world, but other players stop moving and nobody sees you. Refreshing the page fixes it.
