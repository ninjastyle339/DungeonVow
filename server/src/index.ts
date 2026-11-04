import express from "express";
import { createServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";

interface PlayerState {
  id: string;
  x: number;
  y: number;
  z: number;
  ry: number;
}

interface Client {
  id: string;
  socket: WebSocket;
  state: PlayerState;
}

const app = express();
const server = createServer(app);
const PORT = 3000;

const wss = new WebSocketServer({
  server,
  perMessageDeflate: false,
});

const clients = new Map<string, Client>();
let nextId = 1;

function broadcast(message: object, excludeId?: string) {
  const data = JSON.stringify(message);

  for (const client of clients.values()) {
    if (
      client.id !== excludeId &&
      client.socket.readyState === WebSocket.OPEN
    ) {
      client.socket.send(data);
    }
  }
}

wss.on("connection", (socket: WebSocket) => {
  const id = `p${nextId++}`;

  const client: Client = {
    id,
    socket,
    state: { id, x: 0, y: 0, z: 0, ry: 0 },
  };

  clients.set(id, client);

  const players = Array.from(clients.values())
    .filter((c) => c.id !== id)
    .map((c) => c.state);

  socket.send(
    JSON.stringify({
      type: "welcome",
      id,
      players,
    }),
  );

  broadcast(
    {
      type: "join",
      player: client.state,
    },
    id,
  );

  socket.on("message", (raw) => {
    let msg: any;

    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type !== "input") return;

    const { x, y, z, ry } = msg;

    if (![x, y, z, ry].every(Number.isFinite)) return;

    client.state.x = x;
    client.state.y = y;
    client.state.z = z;
    client.state.ry = ry;

    broadcast(
      {
        type: "update",
        player: client.state,
      },
      id,
    );
  });

  socket.on("close", () => {
    clients.delete(id);

    broadcast({
      type: "leave",
      id,
    });
  });

  socket.on("error", (err) => {
    console.error(`Socket error for ${id}:`, err);
  });

  console.log(`${id} connected. Players: ${clients.size}`);
});

app.get("/", (_req, res) => {
  res.send("Game server running");
});

server.listen(PORT, () => {
  console.log(`HTTP server listening on port ${PORT}`);
});
