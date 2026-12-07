import { Http3Server } from "@fails-components/webtransport";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { decodeInput, encodeSnapshot } from "../types/binary-protocol.js";
import { consumePlayTicket } from "../play/tickets.js";
import { startVoiceSignaling } from "../voice/voice-signaling.js";
import { publishPresenceChanged } from "../friends/events.js";
import type { VoiceManager } from "../voice/voice-manager.js";
import { env } from "../env.js";
import { createHash, X509Certificate } from "node:crypto";
interface ServerMetrics {
  incomingMessages: number;
  outgoingMessages: number;
  incomingBytes: number;
  outgoingBytes: number;
}
interface PlayerState {
  id: string;
  x: number;
  y: number;
  z: number;
  ry: number;
}
export interface Client {
  id: string;
  userId: string;
  lobbyId: string;
  username: string;
  session: WebTransport;
  writer: WritableStreamDefaultWriter<Uint8Array>;
  state: PlayerState;

  signalWriter?: WritableStreamDefaultWriter<Uint8Array>;
  controlWriter: WritableStreamDefaultWriter<Uint8Array> | null;
  pendingSignals: string[];
  voiceEnabled: boolean;
  voiceRoomId?: string;
}
const metrics: ServerMetrics = {
  incomingMessages: 0,
  outgoingMessages: 0,
  incomingBytes: 0,
  outgoingBytes: 0,
};
const TICK_RATE = 50;
const TICK_INTERVAL = 1000 / TICK_RATE;
const clients = new Map<string, Client>();
let nextId = 1;
const PORT = 4443;
const cert = readFileSync(env.wt.certPath, "utf8");
const privKey = readFileSync(env.wt.keyPath, "utf8");

const server = new Http3Server({
  host: "0.0.0.0",
  port: PORT,
  secret: randomBytes(32).toString("hex"),
  cert,
  privKey,
});
server.setRequestCallback(
  async ({ header }: { header: Record<string, string> }) => {
    const requestPath = header[":path"] ?? "";
    const url = new URL(
      requestPath.startsWith("/") ? requestPath : `/${requestPath}`,
      "https://game.invalid",
    );

    // `path` is used by the server to route the accepted session to the
    // sessionStream("/wt") consumer, so strip the query string.
    const routePath = url.pathname;

    if (routePath !== "/wt") {
      return { status: 404, path: routePath };
    }

    // a single-use ticket minted by POST /api/play/ticket must be presented.
    const ticket = url.searchParams.get("ticket");
    if (!ticket) {
      console.warn("Rejected WebTransport connection without a ticket");
      return { status: 403, path: routePath };
    }

    let admission: Awaited<ReturnType<typeof consumePlayTicket>>;
    try {
      admission = await consumePlayTicket(ticket);
    } catch (error) {
      console.error("Could not verify play ticket:", error);
      return { status: 500, path: routePath };
    }

    if (!admission) {
      console.warn("Rejected WebTransport connection with an invalid ticket");
      return { status: 403, path: routePath };
    }

    return { status: 200, path: routePath, userData: admission };
  },
);
const sessions = server.sessionStream("/wt");

/** The lobby a user is playing in, or null if they are not in the game. */
export function getUserLobby(userId: string): string | null {
  for (const client of clients.values()) {
    if (client.userId === userId) return client.lobbyId;
  }
  return null;
}
/** Drops a user from the game, e.g. after their account is deleted. */
export function disconnectUser(userId: string): void {
  for (const client of clients.values()) {
    if (client.userId === userId) {
      client.session.close({ closeCode: 4001, reason: "Account deleted" });
    }
  }
}
export function getLobbyPlayerCounts(): Map<string, number> {
  const counts = new Map<string, number>();
  for (const client of clients.values()) {
    counts.set(client.lobbyId, (counts.get(client.lobbyId) ?? 0) + 1);
  }
  return counts;
}
async function broadcast(message: object, lobbyId: string, excludeId?: string) {
  const payload = new TextEncoder().encode(JSON.stringify(message) + "\n");
  await Promise.all(
    Array.from(clients.values(), async (client) => {
      if (client.lobbyId !== lobbyId) return;
      if (client.id === excludeId || !client.controlWriter) return;
      try {
        await client.controlWriter.write(payload);
        metrics.outgoingMessages++;
        metrics.outgoingBytes += payload.byteLength;
      } catch (err) {
        console.error(`Failed to send message to ${client.id}: `, err);
      }
    }),
  );
}
async function broadcastBinary(payload: Buffer, recipients: Client[]) {
  const sends: Promise<void>[] = [];
  for (const client of recipients) {
    const send = client.writer
      .write(payload)
      .then(() => {
        metrics.outgoingMessages++;
        metrics.outgoingBytes += payload.byteLength;
      })
      .catch((err) => {
        console.error(`Failed to send binary message to ${client.id}: `, err);
      });
    sends.push(send);
  }
  // await Promise.all(sends);
}
let tickCount = 0;
let broadcasting = false;
async function broadcastSnapshot() {
  if (clients.size === 0 || broadcasting) return;
  broadcasting = true;
  try {
    // Each lobby only sees its own players.
    const lobbies = new Map<string, Client[]>();
    for (const client of clients.values()) {
      const members = lobbies.get(client.lobbyId);
      if (members) members.push(client);
      else lobbies.set(client.lobbyId, [client]);
    }
    for (const members of lobbies.values()) {
      const payload = encodeSnapshot(members.map((client) => client.state));
      await broadcastBinary(payload, members);
    }
    tickCount++;
  } finally {
    broadcasting = false;
  }
}
setInterval(() => {
  broadcastSnapshot();
}, TICK_INTERVAL);
setInterval(() => {
  //console.log(`Tick rate: ${tickCount}`);
  tickCount = 0;
}, 1000);
async function handleSession(session: any, voiceManager: VoiceManager) {
  // console.log("Webtransport session established");

  // const reader = session.datagrams.readable.getReader();
  // const writer = session.datagrams.createWritable().getWriter();
  // const decoder = new TextDecoder();
  // try {
  //   while (true) {
  //     const { value, done } = await reader.read();
  //     if (done) break;
  //     console.log("Received:", decoder.decode(value));
  //     await writer.write(value);
  //   }
  // } catch (error) {
  //   console.error("Datagram error: ", error);
  // } finally {
  //   reader.releaseLock();
  //   writer.releaseLock();
  // }
  const userId =
    typeof session.userData?.userId === "string" ? session.userData.userId : "";
  const lobbyId =
    typeof session.userData?.lobbyId === "string"
      ? session.userData.lobbyId
      : "";
  if (!userId || !lobbyId) {
    console.warn("Closing WebTransport session without an authenticated user");
    session.close?.({ closeCode: 403, reason: "Sign in required" });
    return;
  }
  // One player per account: a new connection replaces the older one.
  for (const existing of clients.values()) {
    if (existing.userId === userId) {
      existing.session.close({ closeCode: 4000, reason: "Signed in elsewhere" });
    }
  }

  const id = `p${nextId++}`;
  const username =
    typeof session.userData?.username === "string"
      ? session.userData.username
      : id;
  session.closed.catch(() => {});
  const writer = session.datagrams.createWritable().getWriter();
  const controlStream = await session.createUnidirectionalStream();
  const controlWriter = controlStream.getWriter();
  const client: Client = {
    id,
    userId,
    lobbyId,
    username,
    session,
    writer,
    controlWriter,
    pendingSignals: [],
    state: {
      id,
      x: 0,
      y: 0,
      z: 0,
      ry: 0,
    },
    voiceEnabled: false,
  };
  clients.set(id, client);
  void publishPresenceChanged(userId);
  startVoiceSignaling(session, client, voiceManager, clients);
  const players = Array.from(clients.values())
    .filter((c) => c.id !== id && c.lobbyId === lobbyId)
    .map((c) => ({ ...c.state, username: c.username }));
  await controlWriter.write(
    new TextEncoder().encode(
      JSON.stringify({
        type: "welcome",
        id,
        players,
      }) + "\n",
    ),
  );
  await broadcast(
    {
      type: "join",
      player: { ...client.state, username },
    },
    lobbyId,
    id,
  );
  console.log(
    `${id} connected (user ${userId.slice(0, 8)}) to ${lobbyId}. Players: ${clients.size}`,
  );
  const reader = session.datagrams.readable.getReader();
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      metrics.incomingMessages++;
      metrics.incomingBytes += value.byteLength;
      //JSON messages start with '{' (0x7b)
      if (value[0] === 0x7b) {
        let msg: any;
        try {
          msg = JSON.parse(new TextDecoder().decode(value));
        } catch {
          continue;
        }
        if (msg.type !== "input") continue;
        const { x, y, z, ry } = msg;
        if (![x, y, z, ry].every(Number.isFinite)) continue;
        client.state.x = x;
        client.state.y = y;
        client.state.z = z;
        client.state.ry = ry;
        continue;
      }
      const buffer = Buffer.from(
        value.buffer,
        value.byteOffset,
        value.byteLength,
      );
      const input = decodeInput(buffer);
      if (!input) continue;
      client.state.x = input.x;
      client.state.y = input.y;
      client.state.z = input.z;
      client.state.ry = input.ry;
    }
  } catch (err) {
    console.error(`Session error for ${id}: `, err);
  } finally {
    clients.delete(id);
    void publishPresenceChanged(userId);
    reader.releaseLock();
    writer.releaseLock();
    await broadcast(
      {
        type: "leave",
        id,
      },
      lobbyId,
    );
    console.log(`${id} disconnected. Players: ${clients.size}`);
  }
}
export async function startWebTransportServer(voiceManager: VoiceManager) {
  server.startServer();
  await server.ready;
  console.log(`WebTransport server listening on UDP ${PORT}`);
  for await (const session of sessions) {
    session.closed.catch((err: Error) => {
      console.error("Webtransport closed with session error: ", err);
    });

    session.ready
      .then(() => handleSession(session, voiceManager))
      .catch((err: Error) => console.error("Sesstion setup failed: ", err));
  }
}
